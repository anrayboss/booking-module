/**
 * Supabase Edge Function: sync-notion
 * 職責：將指定 bookingId 單向鏡像新建／更新至共用 Notion「身心靈文化祭客戶DB」
 *       (DB ID: 442ae6b597028090aaaed4bde8ba0092)
 *
 * 對應真實欄位：
 * 稱呼(title) / Email(email) / Phone(phone_number) / 預約老師(rich_text) /
 * 預約時段(rich_text) / 預約服務(rich_text) / 收費(number, 僅計實收金額) /
 * 付款方式(select: 線上付款|付現) / 出生時間(date) / 想問的問題(rich_text)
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

function buildNotionProperties(b: Record<string, unknown>) {
  const teacherName = b.teacher_id === 'mendy' ? 'Mendy' : 'Victor';
  const serviceName =
    b.service_type === 'ear_rental'
      ? '耳朵出租'
      : b.service_type === 'test_zero'
        ? '流程測試（0元）'
        : '人類設計解讀';
  const slotText = `${b.event_date} ${b.start_label}–${b.end_label}${b.overtime_added ? ' (+15m)' : ''}`;
  const collected = calcCollectedNtd(b);

  const notes: string[] = [];
  if (b.question) notes.push(String(b.question));
  if (b.birth_city) notes.push(`【出生城市】${b.birth_city}`);
  if (b.is_proxy && b.proxy_name) {
    notes.push(`【代報名】${b.proxy_name} / ${b.proxy_phone ?? ''} / ${b.proxy_email ?? ''}`);
  }
  if (b.attendance && b.attendance !== 'pending') {
    notes.push(`【報到】${b.attendance === 'present' ? '已出席' : '缺席'}`);
  }
  if (b.voucher_discount) {
    notes.push(`【實體折抵券】現場退現金 NT$${b.voucher_discount}`);
  }
  if (b.refund_pending) {
    notes.push('【待退款】已線上付款，待市集後統一退款');
  }

  const props: Record<string, unknown> = {
    稱呼: { title: [{ text: { content: String(b.nickname ?? '') } }] },
    預約老師: { rich_text: [{ text: { content: teacherName } }] },
    預約時段: { rich_text: [{ text: { content: slotText } }] },
    預約服務: { rich_text: [{ text: { content: serviceName } }] },
    收費: { number: collected },
    付款方式: { select: { name: b.payment_method === 'online' ? '線上付款' : '付現' } },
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
      return new Response(JSON.stringify({ ok: true, action: 'updated', pageId: booking.notion_page_id }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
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

    return new Response(JSON.stringify({ ok: true, action: 'created', pageId: created.id }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
