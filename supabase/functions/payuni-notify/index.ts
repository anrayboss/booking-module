/**
 * Supabase Edge Function: payuni-notify
 * 職責：接收 PayUni UPP NotifyURL Webhook：
 *  1. 驗證 HashInfo = SHA256(HashKey + EncryptInfo + HashIV).toUpperCase()
 *  2. 以 AES-256-GCM 解密 EncryptInfo
 *  3. Status === 'SUCCESS' → 更新 Supabase bookings 為 confirmed + online_paid = true，並同步寫入 Notion
 *  4. 失敗／取消 → 更新 bookings 為 cancelled（馬上釋出時段）
 *
 * 部署指令：npx supabase functions deploy payuni-notify --no-verify-jwt
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.slice(i, i + 2), 16);
  }
  return bytes;
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function verifyAndDecryptPayUni(
  encryptInfo: string,
  hashInfo: string,
  hashKey: string,
  hashIv: string
): Promise<Record<string, string>> {
  const enc = new TextEncoder();
  const hashBuf = await crypto.subtle.digest('SHA-256', enc.encode(`${hashKey}${encryptInfo}${hashIv}`));
  const expectedHash = Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();

  if (expectedHash !== hashInfo.toUpperCase()) {
    throw new Error('PayUni HashInfo signature mismatch');
  }

  const decodedText = new TextDecoder().decode(hexToBytes(encryptInfo));
  const [b64Cipher, b64Tag] = decodedText.split(':::');
  if (!b64Cipher || !b64Tag) throw new Error('Malformed PayUni EncryptInfo');

  const cipherBytes = base64ToBytes(b64Cipher);
  const tagBytes = base64ToBytes(b64Tag);
  const combined = new Uint8Array(cipherBytes.length + tagBytes.length);
  combined.set(cipherBytes, 0);
  combined.set(tagBytes, cipherBytes.length);

  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(hashKey),
    { name: 'AES-GCM' },
    false,
    ['decrypt']
  );
  const plainBuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: enc.encode(hashIv), tagLength: 128 },
    cryptoKey,
    combined
  );
  const plainText = new TextDecoder().decode(plainBuf);
  const params = new URLSearchParams(plainText);
  const out: Record<string, string> = {};
  params.forEach((v, k) => {
    out[k] = v;
  });
  return out;
}

Deno.serve(async (req) => {
  try {
    let encryptInfo = '';
    let hashInfo = '';
    const ct = req.headers.get('content-type') || '';
    if (ct.includes('application/json')) {
      const body = await req.json();
      encryptInfo = String(body.EncryptInfo ?? '');
      hashInfo = String(body.HashInfo ?? '');
    } else {
      const text = await req.text();
      const params = new URLSearchParams(text);
      encryptInfo = params.get('EncryptInfo') || '';
      hashInfo = params.get('HashInfo') || '';
    }

    if (!encryptInfo || !hashInfo) {
      return new Response('Missing EncryptInfo/HashInfo', { status: 400 });
    }

    const hashKey = Deno.env.get('PAYUNI_HASH_KEY')!;
    const hashIv = Deno.env.get('PAYUNI_HASH_IV')!;
    const payload = await verifyAndDecryptPayUni(encryptInfo, hashInfo, hashKey, hashIv);

    // MerTradeNo 格式：HD + booking.id 去連字號前 18 碼
    const merTradeNo = payload.MerTradeNo || '';
    const idPrefix = merTradeNo.startsWith('HD') ? merTradeNo.slice(2).toLowerCase() : '';
    const tradeStatus = payload.TradeStatus || payload.Status || '';
    const tradeNo = payload.TradeNo || '';

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, serviceKey);

    const { data: candidates } = await supabase
      .from('bookings')
      .select('id, status')
      .order('created_at', { ascending: false })
      .limit(100);

    const matched = (candidates ?? []).find(
      (row) => row.id.replace(/-/g, '').toLowerCase().startsWith(idPrefix)
    );
    if (!matched) {
      return new Response('Booking not matched', { status: 404 });
    }

    const isPaid = payload.Status === 'SUCCESS' && (tradeStatus === '1' || tradeStatus === 'SUCCESS' || tradeStatus === '');
    if (isPaid) {
      await supabase
        .from('bookings')
        .update({
          status: 'confirmed',
          online_paid: true,
          payuni_trade_no: tradeNo,
          updated_at: new Date().toISOString(),
        })
        .eq('id', matched.id);

      // 非同步觸發寫入共用 Notion DB
      await fetch(`${supabaseUrl}/functions/v1/sync-notion`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${serviceKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ bookingId: matched.id }),
      });
    } else {
      // 付款失敗／取消 → 馬上釋出時段
      await supabase
        .from('bookings')
        .update({
          status: 'cancelled',
          online_paid: false,
          updated_at: new Date().toISOString(),
        })
        .eq('id', matched.id);
    }

    return new Response('OK', { status: 200 });
  } catch (err) {
    console.error('payuni-notify error:', err);
    return new Response(`ERROR: ${String(err)}`, { status: 400 });
  }
});
