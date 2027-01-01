/**
 * Supabase Edge Function: payuni-checkout
 * 職責：將前端建立的 pending_payment 訂單以 PayUni UPP AES-256-GCM 加密，
 *       回傳可直接 POST 導向 PayUni 收銀台之 MerID / Version / EncryptInfo / HashInfo。
 *
 * 部署指令：supabase functions deploy payuni-checkout --no-verify-jwt
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

async function encryptPayUni(plainQuery: string, hashKey: string, hashIv: string) {
  const enc = new TextEncoder();
  const keyBytes = enc.encode(hashKey);
  const ivBytes = enc.encode(hashIv);
  const cryptoKey = await crypto.subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, ['encrypt']);
  const encryptedBuf = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: ivBytes, tagLength: 128 }, cryptoKey, enc.encode(plainQuery))
  );
  // AES-GCM output = ciphertext + 16-byte authTag
  const tagStart = encryptedBuf.length - 16;
  const cipher = encryptedBuf.slice(0, tagStart);
  const tag = encryptedBuf.slice(tagStart);
  const b64Cipher = btoa(String.fromCharCode(...cipher));
  const b64Tag = btoa(String.fromCharCode(...tag));
  const combined = `${b64Cipher}:::${b64Tag}`;
  const encryptInfo = Array.from(enc.encode(combined))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  const hashBuf = await crypto.subtle.digest('SHA-256', enc.encode(`${hashKey}${encryptInfo}${hashIv}`));
  const hashInfo = Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();

  return { encryptInfo, hashInfo };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const { bookingId } = await req.json();
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    const { data: booking, error } = await supabase
      .from('bookings')
      .select('*')
      .eq('id', bookingId)
      .single();
    if (error || !booking) {
      return new Response(JSON.stringify({ error: 'Booking not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const merId = Deno.env.get('PAYUNI_MER_ID')!;
    const hashKey = Deno.env.get('PAYUNI_HASH_KEY')!;
    const hashIv = Deno.env.get('PAYUNI_HASH_IV')!;
    const isProd = Deno.env.get('PAYUNI_ENV') === 'production';
    const appUrl = Deno.env.get('VITE_BOOKING_APP_URL') || 'https://example.com';
    const fnBaseUrl = `${Deno.env.get('SUPABASE_URL')}/functions/v1`;

    const params = new URLSearchParams({
      MerID: merId,
      MerTradeNo: `HD${booking.id.replace(/-/g, '').slice(0, 18)}`,
      TradeAmt: String(booking.base_price),
      Timestamp: String(Math.floor(Date.now() / 1000)),
      ProdDesc:
        booking.service_type === 'reading'
          ? '人類圖解讀 15min'
          : booking.service_type === 'annual_transit'
            ? '流年 15min'
            : booking.service_type === 'composite'
              ? '合盤 15min'
              : booking.service_type === 'ear_rental'
                ? '耳朵出租 15min'
                : '流程測試 15min',
      UsrMail: booking.email,
      ReturnURL: `${appUrl}/?payuni_return=${booking.id}`,
      NotifyURL: `${fnBaseUrl}/payuni-notify`,
      BackURL: `${appUrl}/?payuni_cancel=${booking.id}`,
    });

    const { encryptInfo, hashInfo } = await encryptPayUni(params.toString(), hashKey, hashIv);
    const endpoint = isProd
      ? 'https://api.payuni.com.tw/api/upp'
      : 'https://sandbox-api.payuni.com.tw/api/upp';

    return new Response(
      JSON.stringify({
        endpoint,
        fields: { MerID: merId, Version: '1.0', EncryptInfo: encryptInfo, HashInfo: hashInfo },
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
