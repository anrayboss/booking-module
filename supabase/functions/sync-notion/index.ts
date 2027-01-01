/**
 * Supabase Edge Function: sync-notion
 * 職責：將指定 bookingId 單向鏡像新建／更新至共用 Notion「身心靈文化祭客戶DB」
 *       (DB ID: 442ae6b597028090aaaed4bde8ba0092)
 *
 * 對應真實欄位：
 * 稱呼(title) / Email(email) / Phone(phone_number) / 預約老師(rich_text) /
 * 預約時段(rich_text) / 預約服務(rich_text) / 收費(number, 僅計實收金額) /
 * 付款方式(select: 線上付款|付現) / 出生時間(date) / 出生城市(rich_text) /
 * 報到(checkbox) / 報到(代)(checkbox) / 付現(checkbox) / 用券(checkbox) / 想問的問題(rich_text)
 *
 * 部署指令：npx supabase functions deploy sync-notion --no-verify-jwt
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function calcCollectedNtd(b: Record<string, unknown>): number {
  if (b.status !== 'confirmed' || b.refund_pending) return 0;
  const basePaid =
    (b.payment_method === 'online' && Boolean(b.online_paid)) ||
    (b.payment_method === 'cash' && Boolean(b.cash_paid));
  const base = basePaid ? Number(b.base_price ?? 0) : 0;
  const overtime = b.overtime_added ? Number(b.overtime_fee ?? 500) : 0;
  const voucher = basePaid ? Number(b.voucher_discount ?? 0) : 0;
  return Math.max(0, base + overtime - voucher);
}

function resolveServiceLabel(serviceType: unknown): string {
  switch (serviceType) {
    case 'annual_transit':
      return '流年';
    case 'composite':
      return '合盤';
    case 'ear_rental':
      return '耳朵出租';
    case 'test_zero':
      return '流程測試（0元）';
    default:
      return '人類圖解讀';
  }
}

function buildNotionProperties(b: Record<string, unknown>) {
  const teacherName = b.teacher_id === 'mendy' ? 'Mendy' : 'Victor';
  const serviceName = resolveServiceLabel(b.service_type);
  const slotText = `${b.event_date} ${b.start_label}–${b.end_label}${b.overtime_added ? ' (+15m)' : ''}`;
  const collected = calcCollectedNtd(b);

  const notes: string[] = [];
  if (b.question) notes.push(String(b.question));
  if (b.is_proxy && b.proxy_name) {
    notes.push(`【代報名】${b.proxy_name} / ${b.proxy_phone ?? ''} / ${b.proxy_email ?? ''}`);
  }
  if (b.refund_pending) {
    notes.push('【待退款】已線上付款，待市集後統一退款');
  }

  const isPresent = b.attendance === 'present';
  const props: Record<string, unknown> = {
    稱呼: { title: [{ text: { content: String(b.nickname ?? '') } }] },
    預約老師: { rich_text: [{ text: { content: teacherName } }] },
    預約時段: { rich_text: [{ text: { content: slotText } }] },
    預約服務: { rich_text: [{ text: { content: serviceName } }] },
    收費: { number: collected },
    付款方式: { select: { name: b.payment_method === 'online' ? '線上付款' : '付現' } },
    出生城市: {
      rich_text: b.birth_city ? [{ text: { content: String(b.birth_city) } }] : [],
    },
    報到: { checkbox: isPresent },
    '報到(代)': { checkbox: Boolean(b.is_proxy && isPresent) },
    付現: { checkbox: Boolean(b.cash_paid) },
    用券: { checkbox: Number(b.voucher_discount ?? 0) > 0 },
    想問的問題: { rich_text: [{ text: { content: notes.join('\n').slice(0, 1900) } }] },
  };

  if (b.email) props.Email = { email: String(b.email) };
  if (b.phone) props.Phone = { phone_number: String(b.phone) };
  if (b.birth_date) {
    const startVal = b.birth_time
      ? `${b.birth_date}T${String(b.birth_time).slice(0, 5)}:00+08:00`
      : String(b.birth_date);
    props.出生時間 = { date: { start: startVal } };
  }
  return props;
}

const EVENT_TAG_VALUE = '2027-nordic-fest';

function sanitizeResendTag(val: unknown, fallback = 'unknown'): string {
  const cleaned = String(val ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

/**
 * 將已確認之正式客人自動寫入 Resend Audience（Contacts）以利後續分眾 EDM／Broadcasts。
 * - 需使用具 Full access 權限的 RESEND_API_KEY；若目前為 Sending-only Key 則靜默跳過不影響寄信。
 * - 自動跳過 test_zero 測試單，避免測試資料污染正式名單。
 */
async function syncContactToResendAudience(
  b: Record<string, unknown>
): Promise<{ synced: boolean; reason?: string }> {
  if (b.status !== 'confirmed') return { synced: false, reason: 'not_confirmed' };
  if (b.service_type === 'test_zero') return { synced: false, reason: 'skipped_test_zero' };

  const apiKey = Deno.env.get('RESEND_CONTACTS_API_KEY') || Deno.env.get('RESEND_API_KEY');
  if (!apiKey) return { synced: false, reason: 'no_api_key' };

  const isMendy = b.teacher_id === 'mendy';
  const teacherName = isMendy ? 'Mendy' : 'Victor';
  const serviceName = resolveServiceLabel(b.service_type);

  try {
    let audienceId =
      (isMendy ? Deno.env.get('RESEND_AUDIENCE_ID_MENDY') : Deno.env.get('RESEND_AUDIENCE_ID_VICTOR')) ||
      Deno.env.get('RESEND_AUDIENCE_ID') ||
      '';

    if (!audienceId) {
      const listRes = await fetch('https://api.resend.com/audiences', {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      if (!listRes.ok) {
        return { synced: false, reason: `audiences_http_${listRes.status}` };
      }
      const listData = await listRes.json();
      const audiences = Array.isArray(listData?.data) ? listData.data : [];
      if (audiences.length === 0) {
        const createRes = await fetch('https://api.resend.com/audiences', {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: '2027 北流身心靈文化祭客戶名單' }),
        });
        if (!createRes.ok) {
          return { synced: false, reason: `create_audience_http_${createRes.status}` };
        }
        const created = await createRes.json();
        audienceId = created?.id || '';
      } else {
        // 優先找名稱含該老師的 Audience，否則落回第一個（如 General）
        const matched = audiences.find((a: { name?: string }) =>
          String(a.name || '').toLowerCase().includes(teacherName.toLowerCase())
        );
        audienceId = (matched || audiences[0])?.id || '';
      }
    }

    if (!audienceId) return { synced: false, reason: 'no_audience_id' };

    const targets: Array<{ email: string; firstName: string; lastName: string }> = [];
    if (b.email) {
      targets.push({
        email: String(b.email).trim().toLowerCase(),
        firstName: String(b.nickname || '').trim() || '客人',
        lastName: `${teacherName} | ${serviceName} | 2027北流`,
      });
    }
    if (b.is_proxy && b.proxy_email) {
      const proxyEmail = String(b.proxy_email).trim().toLowerCase();
      if (!targets.some((t) => t.email === proxyEmail)) {
        targets.push({
          email: proxyEmail,
          firstName: String(b.proxy_name || '').trim() || '代報名聯絡人',
          lastName: `${teacherName} | 代報名 | 2027北流`,
        });
      }
    }

    let okCount = 0;
    for (const t of targets) {
      const res = await fetch(`https://api.resend.com/audiences/${audienceId}/contacts`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: t.email,
          first_name: t.firstName,
          last_name: t.lastName,
          unsubscribed: false,
        }),
      });
      if (res.ok) okCount++;
    }
    return { synced: okCount > 0, reason: okCount > 0 ? undefined : 'contact_post_failed' };
  } catch (err) {
    console.error('Resend contact sync error:', err);
    return { synced: false, reason: 'exception' };
  }
}

/** 預約確認完成後即時透過 Resend 寄出預約細節確認信（防重發：依 confirmation_sent_at 判斷） */
async function sendConfirmationEmailIfNeeded(
  supabase: ReturnType<typeof createClient>,
  b: Record<string, unknown>
): Promise<boolean> {
  if (b.status !== 'confirmed' || b.confirmation_sent_at) return false;
  const apiKey = Deno.env.get('RESEND_API_KEY');
  const from = Deno.env.get('RESEND_FROM_EMAIL') || 'onboarding@resend.dev';
  if (!apiKey) return false;

  const recipients = new Set<string>();
  if (b.email) recipients.add(String(b.email).trim().toLowerCase());
  if (b.is_proxy && b.proxy_email) recipients.add(String(b.proxy_email).trim().toLowerCase());
  if (recipients.size === 0) return false;

  const teacherName = b.teacher_id === 'mendy' ? 'Mendy' : 'Victor';
  const serviceName = resolveServiceLabel(b.service_type);
  const payText =
    b.payment_method === 'online'
      ? Number(b.base_price ?? 0) <= 0
        ? '0 元流程測試（已完成）'
        : `已線上付款（NT$${b.base_price}）`
      : `現場付現（NT$${b.base_price}，請直接付款給 ${teacherName} 老師）`;
  const appUrl = (Deno.env.get('VITE_BOOKING_APP_URL') || 'https://booking.humandesignalive.com').replace(
    /\/$/,
    ''
  );
  const birthLine = b.birth_date
    ? `${b.birth_date} ${b.birth_time || ''} · ${b.birth_city || ''}`.trim()
    : '未填寫';

  const html = `
    <div style="font-family: 'Noto Sans TC', sans-serif; max-width: 520px; margin: 0 auto; color: #2c1409; line-height: 1.75;">
      <h2 style="margin: 0 0 8px; color: #a44918;">預約成功｜Victor &amp; Mendy 的人類圖天命相談室</h2>
      <p style="margin: 0 0 16px; color: #5c3d2e;">嗨 ${b.nickname}，我們已為您保留以下亞洲身心靈文化祭（攤位 A5-3）的預約時段：</p>
      <div style="background: #faf5ef; border: 1px solid #e6d5c5; border-radius: 12px; padding: 14px 16px; margin-bottom: 16px;">
        <div><strong>預約老師：</strong>${teacherName} 老師</div>
        <div><strong>預約時段：</strong>${b.event_date} ${b.start_label}–${b.end_label}</div>
        <div><strong>預約服務：</strong>${serviceName}</div>
        <div><strong>付款方式：</strong>${payText}</div>
        <div><strong>出生資料：</strong>${birthLine}</div>
        ${b.question ? `<div><strong>想問的問題：</strong>${String(b.question).replace(/</g, '&lt;')}</div>` : ''}
        ${
          b.is_proxy && b.proxy_name
            ? `<div style="margin-top: 6px; color: #a44918;"><strong>代報名提醒：</strong>代報名者（${b.proxy_name}）當日亦須一同至現場報到。</div>`
            : ''
        }
      </div>
      <p style="font-size: 13.5px; color: #5c3d2e;">
        • 預約前 <strong>60 分鐘、30 分鐘</strong>將再次寄送 Email 提醒。<br/>
        • 現場持實體折抵券將退還 NT$100 現金。<br/>
        • 預約完成不予更改時段；若已線上付款但缺席／取消，一律於市集結束後統一退款。
      </p>
      <p style="margin-top: 18px;">
        <a href="${appUrl}/?tab=my" style="display: inline-block; background: #a44918; color: #fff7eb; text-decoration: none; padding: 10px 20px; border-radius: 999px; font-weight: 600;">
          查看我的預約（修改聯絡方式／出生資料限一次）
        </a>
      </p>
    </div>
  `;

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from,
      to: Array.from(recipients),
      subject: `【預約成功】${b.event_date} ${b.start_label}｜Victor & Mendy 的人類圖天命相談室`,
      html,
      tags: [
        { name: 'event', value: EVENT_TAG_VALUE },
        { name: 'teacher', value: sanitizeResendTag(b.teacher_id, 'victor') },
        { name: 'service', value: sanitizeResendTag(b.service_type, 'reading') },
        { name: 'email_kind', value: 'confirmation' },
      ],
    }),
  });

  if (res.ok) {
    await supabase
      .from('bookings')
      .update({ confirmation_sent_at: new Date().toISOString() })
      .eq('id', b.id);
    return true;
  }
  console.error('Resend confirmation email failed:', await res.text());
  return false;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const { bookingId } = await req.json();
    const notionKey = Deno.env.get('NOTION_API_KEY');
    const dbId = Deno.env.get('NOTION_BOOKINGS_DB_ID');
    if (!notionKey || !dbId) {
      return new Response(JSON.stringify({ skipped: true, reason: 'Notion env not set' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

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

    // 預約確認完成後立刻寄送預約細節確認信（不阻塞 Notion 同步，且依 confirmation_sent_at 防重發）
    const confirmationSent = await sendConfirmationEmailIfNeeded(supabase, booking);
    // 正式預約單自動寫入 Resend Audience 名單池（若 Key 為 Sending-only 則安全跳過）
    const resendContact = await syncContactToResendAudience(booking);

    const properties = buildNotionProperties(booking);
    const headers = {
      Authorization: `Bearer ${notionKey}`,
      'Notion-Version': '2022-06-28',
      'Content-Type': 'application/json',
    };

    if (booking.notion_page_id) {
      const res = await fetch(`https://api.notion.com/v1/pages/${booking.notion_page_id}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          properties,
          archived: booking.status === 'cancelled' && !booking.refund_pending,
        }),
      });
      if (!res.ok) {
        const txt = await res.text();
        return new Response(JSON.stringify({ error: `Notion PATCH failed: ${txt}` }), {
          status: 502,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          ok: true,
          action: 'updated',
          pageId: booking.notion_page_id,
          confirmationSent,
          resendContact,
        }),
        {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    // 取消且未付款的廢單不寫進 Notion
    if (booking.status === 'cancelled' && !booking.refund_pending) {
      return new Response(JSON.stringify({ ok: true, action: 'skipped_cancelled' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const res = await fetch('https://api.notion.com/v1/pages', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        parent: { database_id: dbId },
        properties,
      }),
    });
    if (!res.ok) {
      const txt = await res.text();
      return new Response(JSON.stringify({ error: `Notion POST failed: ${txt}` }), {
        status: 502,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const created = await res.json();
    await supabase.from('bookings').update({ notion_page_id: created.id }).eq('id', bookingId);

    return new Response(
      JSON.stringify({
        ok: true,
        action: 'created',
        pageId: created.id,
        confirmationSent,
        resendContact,
      }),
      {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
