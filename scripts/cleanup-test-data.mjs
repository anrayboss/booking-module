/**
 * 一鍵清除 Supabase 與 Notion 測試資料腳本
 *
 * 用法（在 D:\Git\booking-module 目錄下執行）：
 *   預覽將清除的資料（安全模式，不會刪除）：
 *     npm run cleanup:test
 *   確認真的清除（預設清除 service_type = 'test_zero'）：
 *     npm run cleanup:test -- --execute
 *   額外指定清除某個測試 Email 或全部資料：
 *     npm run cleanup:test -- --email test@example.com --execute
 *     npm run cleanup:test -- --all --execute
 */

import fs from 'node:fs';
import path from 'node:path';

function loadEnv(envPath) {
  const env = {};
  if (!fs.existsSync(envPath)) return env;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq < 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    env[key] = val;
  }
  return env;
}

const args = process.argv.slice(2);
const execute = args.includes('--execute');
const cleanAll = args.includes('--all');
const emailIdx = args.indexOf('--email');
const targetEmail = emailIdx >= 0 ? (args[emailIdx + 1] || '').trim().toLowerCase() : '';

const env = loadEnv(path.resolve(process.cwd(), '.env'));
const supabaseUrl = env.VITE_SUPABASE_URL || env.SUPABASE_URL;
const supabaseKey = env.VITE_SUPABASE_ANON_KEY;
const notionKey = env.NOTION_API_KEY;
const notionDbId = env.NOTION_DATABASE_ID;

if (!supabaseUrl || !supabaseKey) {
  console.error('缺少 VITE_SUPABASE_URL 或 VITE_SUPABASE_ANON_KEY，請確認 .env');
  process.exit(1);
}

async function main() {
  const modeLabel = cleanAll
    ? '【全部預約資料】'
    : targetEmail
      ? `【Email = ${targetEmail} 或 0 元測試單】`
      : '【0 元測試單 (service_type = test_zero)】';

  console.log(`\n模式：${execute ? '🔥 正式執行清除' : '👀 預覽模式（加 --execute 才真的刪）'}｜範圍：${modeLabel}\n`);

  // 1. 查詢 Supabase bookings
  const res = await fetch(`${supabaseUrl}/rest/v1/bookings?select=*`, {
    headers: {
      apikey: supabaseKey,
      Authorization: `Bearer ${supabaseKey}`,
    },
  });
  if (!res.ok) {
    throw new Error(`查詢 Supabase 失敗 (${res.status}): ${await res.text()}`);
  }
  const allRows = await res.json();
  const targets = allRows.filter((r) => {
    if (cleanAll) return true;
    if (r.service_type === 'test_zero') return true;
    if (targetEmail && String(r.email || '').toLowerCase() === targetEmail) return true;
    return false;
  });

  console.log(`Supabase 共找到 ${targets.length} 筆符合條件的紀錄：`);
  for (const r of targets) {
    console.log(`  - [${r.id}] ${r.date || ''} ${r.start_label || ''} | ${r.nickname} (${r.email}) | ${r.service_type} | status=${r.status} | notion=${r.notion_page_id || '無'}`);
  }

  // 2. 收集要歸檔的 Notion Page ID（包含從 Supabase 帶出 + 直接查 Notion DB 裡「0 元測試」或同 Email）
  const notionPageIds = new Set(targets.map((r) => r.notion_page_id).filter(Boolean));

  if (notionKey && notionDbId) {
    const nRes = await fetch(`https://api.notion.com/v1/databases/${notionDbId}/query`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${notionKey}`,
        'Notion-Version': '2022-06-28',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ page_size: 100 }),
    });
    if (nRes.ok) {
      const nData = await nRes.json();
      for (const page of nData.results || []) {
        const props = page.properties || {};
        const emailVal = (props.Email?.email || '').toLowerCase();
        const serviceVal =
          props['預約服務']?.select?.name ||
          (props['預約服務']?.rich_text || []).map((t) => t.plain_text).join('');
        const priceVal = props['收費']?.number;
        const isTestRow =
          cleanAll ||
          priceVal === 0 ||
          serviceVal.includes('測試') ||
          (targetEmail && emailVal === targetEmail);
        if (isTestRow) {
          notionPageIds.add(page.id);
        }
      }
    }
  }

  console.log(`Notion 共找到 ${notionPageIds.size} 筆符合條件的卡片。`);

  if (!execute) {
    console.log('\n👀 以上為預覽清單，尚未刪除任何資料。確認無誤請執行：');
    console.log('   npm run cleanup:test -- --execute\n');
    return;
  }

  // 3. 清除 Supabase（優先 DELETE，若 RLS 擋 DELETE 則降級為 cancelled 釋出時段）
  let sbDeleted = 0;
  let sbCancelled = 0;
  for (const r of targets) {
    const delRes = await fetch(`${supabaseUrl}/rest/v1/bookings?id=eq.${encodeURIComponent(r.id)}`, {
      method: 'DELETE',
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
        Prefer: 'return=representation',
      },
    });
    const deletedRows = delRes.ok ? await delRes.json() : [];
    if (Array.isArray(deletedRows) && deletedRows.length > 0) {
      sbDeleted++;
    } else if (r.status !== 'cancelled') {
      const patchRes = await fetch(`${supabaseUrl}/rest/v1/bookings?id=eq.${encodeURIComponent(r.id)}`, {
        method: 'PATCH',
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ status: 'cancelled' }),
      });
      if (patchRes.ok) sbCancelled++;
    }
  }

  // 4. 歸檔 Notion 測試卡片
  let notionArchived = 0;
  if (notionKey) {
    for (const pageId of notionPageIds) {
      const aRes = await fetch(`https://api.notion.com/v1/pages/${pageId}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${notionKey}`,
          'Notion-Version': '2022-06-28',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ archived: true }),
      });
      if (aRes.ok) notionArchived++;
    }
  }

  console.log(`\n✅ 清理完成！Supabase 刪除 ${sbDeleted} 筆（釋出 cancelled ${sbCancelled} 筆），Notion 歸檔 ${notionArchived} 筆。\n`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
