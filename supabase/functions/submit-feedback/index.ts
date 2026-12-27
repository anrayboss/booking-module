/**
 * Supabase Edge Function: submit-feedback
 * 職責：接收客人回饋表單（?feedback=<bookingId>），更新 Supabase 並同步寫入
 *       共用 Notion「身心靈文化祭客戶DB」的「心得回饋」欄位。
 *
 * 部署指令：npx supabase functions deploy submit-feedback --no-verify-jwt
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const { bookingId, rating, feedback } = await req.json();
    if (!bookingId || !feedback || !String(feedback).trim()) {
      return new Response(JSON.stringify({ error: '缺少必要欄位' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const stars = Math.max(1, Math.min(5, Number(rating) || 5));
    const formatted = `【★${stars}/5】${String(feedback).trim()}`;
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, serviceKey);

    const { data: booking, error } = await supabase
      .from('bookings')
      .select('id, notion_page_id')
      .eq('id', bookingId)
      .single();

    if (error || !booking) {
      return new Response(JSON.stringify({ error: '找不到對應的預約紀錄' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 寫入 Supabase（若 schema 尚未補欄位不阻擋 Notion 同步）
    await supabase
      .from('bookings')
      .update({
        feedback_rating: stars,
        feedback_text: String(feedback).trim(),
        feedback_submitted_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', bookingId);

    // 若該筆尚未同步至 Notion，先呼叫 sync-notion 建列
    let notionPageId = booking.notion_page_id as string | null;
    if (!notionPageId) {
      const syncRes = await fetch(`${supabaseUrl}/functions/v1/sync-notion`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookingId }),
      });
      if (syncRes.ok) {
        const syncJson = await syncRes.json();
        notionPageId = syncJson.pageId ?? null;
      }
    }

    const notionKey = Deno.env.get('NOTION_API_KEY');
    if (notionKey && notionPageId) {
      const res = await fetch(`https://api.notion.com/v1/pages/${notionPageId}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${notionKey}`,
          'Notion-Version': '2022-06-28',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          properties: {
            心得回饋: { rich_text: [{ text: { content: formatted.slice(0, 1900) } }] },
          },
        }),
      });
      if (!res.ok) {
        const txt = await res.text();
        return new Response(JSON.stringify({ error: `Notion 更新心得回饋失敗：${txt}` }), {
          status: 502,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    }

    return new Response(JSON.stringify({ ok: true }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
