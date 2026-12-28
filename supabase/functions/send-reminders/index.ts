/**
 * Supabase Edge Function: send-reminders
 * 職責：搭配 pg_cron 每 5 分鐘觸發一次，透過 Resend 精準寄送 4 封通知信：
 *  1. 預約前 60 分鐘提醒
 *  2. 預約前 30 分鐘提醒
 *  3. 預約時段結束邀請填寫回饋表單
 *  4. 預約結束後 24 小時再次邀請填寫回饋表單
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

async function sendEmail(to: string, subject: string, html: string) {
  const apiKey = Deno.env.get('RESEND_API_KEY');
  const from = Deno.env.get('RESEND_FROM_EMAIL') || 'onboarding@resend.dev';
  if (!apiKey) return;
  await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [to], subject, html }),
  });
}

Deno.serve(async () => {
  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  );
  const now = Date.now();
  const appUrl = (Deno.env.get('VITE_BOOKING_APP_URL') || '').replace(/\/$/, '');

  // 1. 優先釋出已超過 5 分鐘未完成付款的 pending_payment 訂單
  const expiredCutoff = new Date(now - 5 * 60 * 1000).toISOString();
  await supabase
    .from('bookings')
    .update({ status: 'cancelled', updated_at: new Date().toISOString() })
    .eq('status', 'pending_payment')
    .lt('created_at', expiredCutoff);

  const { data: list } = await supabase
    .from('bookings')
    .select('*')
    .eq('status', 'confirmed');

  let sentCount = 0;
  for (const b of list ?? []) {
    const startMs = Date.parse(b.start_iso);
    const endMs = Date.parse(b.end_iso);
    const minToStart = (startMs - now) / 60000;
    const minSinceEnd = (now - endMs) / 60000;
    const recipient = b.is_proxy && b.proxy_email ? b.proxy_email : b.email;

    if (!b.reminded_60m_at && minToStart <= 60 && minToStart > 30) {
      await sendEmail(
        recipient,
        `【1 小時後開始】${b.start_label} 人類設計預約提醒`,
        `<div style="font-family: 'Noto Sans TC', sans-serif; max-width: 520px; margin: 0 auto; color: #2c1409; line-height: 1.75;"><h3 style="margin: 0 0 10px; color: #a44918;">1 小時後開始｜預約提醒</h3><p>嗨 ${b.nickname}，提醒您 1 小時後（${b.event_date} ${b.start_label}）於亞洲身心靈文化祭（攤位 A5-3）報到！</p><p style="margin-top: 16px;"><a href="${appUrl}/?tab=my" style="display: inline-block; background: #a44918; color: #fff7eb; text-decoration: none; padding: 9px 18px; border-radius: 999px; font-weight: 600;">查看我的預約</a></p></div>`
      );
      await supabase.from('bookings').update({ reminded_60m_at: new Date().toISOString() }).eq('id', b.id);
      sentCount++;
    } else if (!b.reminded_30m_at && minToStart <= 30 && minToStart > 0) {
      await sendEmail(
        recipient,
        `【30 分鐘後開始】${b.start_label} 請準備報到`,
        `<div style="font-family: 'Noto Sans TC', sans-serif; max-width: 520px; margin: 0 auto; color: #2c1409; line-height: 1.75;"><h3 style="margin: 0 0 10px; color: #a44918;">30 分鐘後開始｜準備報到</h3><p>嗨 ${b.nickname}，您的時段將於 30 分鐘後（${b.start_label}）開始，請提前至亞洲身心靈文化祭（攤位 A5-3）向老師或工讀生報到。</p></div>`
      );
      await supabase.from('bookings').update({ reminded_30m_at: new Date().toISOString() }).eq('id', b.id);
      sentCount++;
    } else if (!b.feedback_0h_sent_at && minSinceEnd >= 0 && minSinceEnd < 1440) {
      await sendEmail(
        recipient,
        `感謝今日參與！邀請填寫 1 分鐘回饋表單`,
        `<div style="font-family: 'Noto Sans TC', sans-serif; max-width: 520px; margin: 0 auto; color: #2c1409; line-height: 1.75;"><h3 style="margin: 0 0 10px; color: #a44918;">感謝今日參與</h3><p>嗨 ${b.nickname}，感謝今天來到亞洲身心靈文化祭（攤位 A5-3）！歡迎花 1 分鐘分享你的體驗與想法：</p><p style="margin-top: 16px;"><a href="${appUrl}/?feedback=${b.id}" style="display: inline-block; background: #a44918; color: #fff7eb; text-decoration: none; padding: 9px 18px; border-radius: 999px; font-weight: 600;">前往填寫心得回饋</a></p></div>`
      );
      await supabase.from('bookings').update({ feedback_0h_sent_at: new Date().toISOString() }).eq('id', b.id);
      sentCount++;
    } else if (!b.feedback_24h_sent_at && minSinceEnd >= 1440) {
      await sendEmail(
        recipient,
        `【24H 沉澱回訪】這段時間有什麼新感受嗎？`,
        `<div style="font-family: 'Noto Sans TC', sans-serif; max-width: 520px; margin: 0 auto; color: #2c1409; line-height: 1.75;"><h3 style="margin: 0 0 10px; color: #a44918;">24H 沉澱回訪</h3><p>嗨 ${b.nickname}，經過一天沉澱後，歡迎把新的體會填寫在回饋表單裡與我們分享：</p><p style="margin-top: 16px;"><a href="${appUrl}/?feedback=${b.id}" style="display: inline-block; background: #a44918; color: #fff7eb; text-decoration: none; padding: 9px 18px; border-radius: 999px; font-weight: 600;">前往填寫心得回饋</a></p></div>`
      );
      await supabase.from('bookings').update({ feedback_24h_sent_at: new Date().toISOString() }).eq('id', b.id);
      sentCount++;
    }
  }

  return new Response(JSON.stringify({ ok: true, sentCount }), {
    headers: { 'Content-Type': 'application/json' },
  });
});
