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
const supabaseAnonKey = env.VITE_SUPABASE_ANON_KEY;
const supabaseServiceKey = env.SUPABASE_SERVICE_ROLE_KEY;
const notionKey = env.NOTION_API_KEY;
const notionDbId = env.NOTION_BOOKINGS_DB_ID || env.NOTION_DATABASE_ID;

if (!supabaseUrl || (!supabaseAnonKey && !supabaseServiceKey)) {
  console.error('缺少 VITE_SUPABASE_URL 或 Supabase Key，請確認 .env');
  process.exit(1);
}

function buildSupabaseHeaders(key, extra = {}) {
  const headers = { apikey: key, ...extra };
  // 新版 sb_secret_ / sb_publishable_ 金鑰不可放 Authorization: Bearer，僅傳統 JWT (eyJ...) 才加
  if (key && key.startsWith('eyJ')) {
    headers.Authorization = `Bearer ${key}`;
  }
  return headers;
}

const sbReadKey = supabaseServiceKey || supabaseAnonKey;

async function main() {
  const modeLabel = cleanAll
    ? '【全部預約資料】'
    : targetEmail
      ? `【Email = ${targetEmail} 或 0 元測試單】`
      : '【0 元測試單 (service_type = test_zero)】';

  console.log(`\n模式：${execute ? '🔥 正式執行清除' : '👀 預覽模式（加 --execute 才真的刪）'}｜範圍：${modeLabel}\n`);

  // 1. 查詢 Supabase bookings
  const res = await fetch(`${supabaseUrl}/rest/v1/bookings?select=*`, {
    headers: buildSupabaseHeaders(sbReadKey),
  });
  if (!res.ok) {
    throw new Error(`查詢 Supabase 失敗 (${res.status}): ${await res.text()}`);
  }
  const allRows = await res.json();
  const targets = allRows.filter((r) => {
    if (cleanAll) return true;
    if (r.service_type === 'test_zero') return true;
    if (String(r.slot_id || '').endsWith('_2020') || r.start_label === '20:20') return true;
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

  // 3. 清除 Supabase（優先用 service key 真刪除，若失敗才降級為 cancelled 釋出時段）
  let sbDeleted = 0;
  let sbCancelled = 0;
  let sbFailed = 0;
  const sbWriteKey = supabaseServiceKey || supabaseAnonKey;

  for (const r of targets) {
    const delRes = await fetch(`${supabaseUrl}/rest/v1/bookings?id=eq.${encodeURIComponent(r.id)}`, {
      method: 'DELETE',
      headers: buildSupabaseHeaders(sbWriteKey, { Prefer: 'return=representation' }),
    });
    const delText = await delRes.text();
    let deletedRows = [];
    try {
      deletedRows = delRes.ok ? JSON.parse(delText) : [];
    } catch {
      deletedRows = [];
    }

    if (Array.isArray(deletedRows) && deletedRows.length > 0) {
      sbDeleted++;
      continue;
    }

    if (!delRes.ok) {
      console.warn(`  ⚠️ Supabase DELETE [${r.id}] 失敗 (${delRes.status}): ${delText}`);
    }

    if (r.status !== 'cancelled') {
      const patchRes = await fetch(`${supabaseUrl}/rest/v1/bookings?id=eq.${encodeURIComponent(r.id)}`, {
        method: 'PATCH',
        headers: buildSupabaseHeaders(supabaseAnonKey || sbWriteKey, {
          'Content-Type': 'application/json',
          Prefer: 'return=representation',
        }),
        body: JSON.stringify({ status: 'cancelled' }),
      });
      const patchText = await patchRes.text();
      if (patchRes.ok) {
        sbCancelled++;
      } else {
        sbFailed++;
        console.error(`  ❌ Supabase PATCH cancelled [${r.id}] 失敗 (${patchRes.status}): ${patchText}`);
      }
    } else {
      sbFailed++;
    }
  }

  // 4. 歸檔 Notion 測試卡片
  let notionArchived = 0;
  let notionAlreadyArchived = 0;
  let notionFailed = 0;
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
      if (aRes.ok) {
        notionArchived++;
      } else {
        const errText = await aRes.text();
        if (errText.includes('block that is archived')) {
          notionAlreadyArchived++;
        } else {
          notionFailed++;
          console.error(`  ❌ Notion 歸檔 [${pageId}] 失敗 (${aRes.status}): ${errText}`);
        }
      }
    }
  } else if (notionPageIds.size > 0) {
    notionFailed = notionPageIds.size;
    console.error('  ❌ 缺少 NOTION_API_KEY，無法歸檔 Notion 卡片');
  }

  const hasError = sbFailed > 0 || notionFailed > 0;
  console.log(
    `\n${hasError ? '⚠️ 部分清理失敗' : '✅ 清理完成'}！Supabase 真正刪除 ${sbDeleted} 筆（釋出 cancelled ${sbCancelled} 筆、失敗 ${sbFailed} 筆），Notion 新歸檔 ${notionArchived} 筆（原已歸檔 ${notionAlreadyArchived} 筆、失敗 ${notionFailed} 筆）。\n`
  );
  if (hasError) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
