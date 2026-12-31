/**
 * Supabase Edge Function: save-chart-notion
 * 職責：
 * 1. 接收老師工作臺送出的 2D 人類圖 PNG（base64）與基礎曼陀羅 PNG（base64），上傳至 Supabase Storage `hd-charts` 取得永久圖片網址
 * 2. 更新該客戶 Notion Page 的 7 個英文原名屬性（Type / Profile / Authority / Definition / Incarnation Cross / Variables / Zen HD Mode）
 * 3. 在該客戶 Notion Page Body 追加雙欄排版（column_list：左欄放 2D 本命圖＋曼陀羅圖檔、右欄放老師解讀筆記）
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function decodeBase64ToBytes(dataUrlOrBase64: string): Uint8Array {
  const pure = dataUrlOrBase64.includes(',') ? dataUrlOrBase64.split(',')[1] : dataUrlOrBase64;
  const bin = atob(pure);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function richText(content: string) {
  return [{ type: 'text', text: { content: content.slice(0, 1900) } }];
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  try {
    const body = await req.json();
    const { bookingId, properties, notes, bodygraphPng, mandalaPng, mode, notesColumnId } = body as {
      bookingId: string;
      properties: {
        Type: string;
        Profile: string;
        Authority: string;
        Definition: string;
        'Incarnation Cross': string;
        Variables: string;
        'Zen HD Mode': string;
        星體週期?: string;
      };
      notes?: string;
      bodygraphPng?: string;
      mandalaPng?: string;
      mode?: 'initial' | 'update-notes';
      notesColumnId?: string;
    };

    if (!bookingId || !properties) {
      return new Response(JSON.stringify({ ok: false, error: '缺少 bookingId 或人類設計屬性' }), {
        status: 400,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const notionKey = Deno.env.get('NOTION_API_KEY');
    const supabase = createClient(supabaseUrl, serviceKey);

    // 1. 取得該筆預約（含 notion_page_id）
    const { data: booking, error: fetchErr } = await supabase
      .from('bookings')
      .select('id, nickname, notion_page_id')
      .eq('id', bookingId)
      .single();

    if (fetchErr || !booking) {
      return new Response(JSON.stringify({ ok: false, error: '找不到對應的預約紀錄' }), {
        status: 404,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      });
    }

    // 2. 僅初次存檔（或顯式帶圖檔）時上傳 2D 本命圖與曼陀羅 PNG 至 Supabase Storage `hd-charts`
    const isNotesOnly = mode === 'update-notes' && !bodygraphPng && !mandalaPng;
    const stamp = Date.now();
    let bodygraphUrl = '';
    let mandalaUrl = '';

    if (!isNotesOnly && bodygraphPng) {
      const path = `${bookingId}/bodygraph-${stamp}.png`;
      const { error: upErr } = await supabase.storage
        .from('hd-charts')
        .upload(path, decodeBase64ToBytes(bodygraphPng), {
          contentType: 'image/png',
          upsert: true,
        });
      if (!upErr) {
        const { data: pub } = supabase.storage.from('hd-charts').getPublicUrl(path);
        bodygraphUrl = pub.publicUrl;
      }
    }

    if (!isNotesOnly && mandalaPng) {
      const path = `${bookingId}/mandala-${stamp}.png`;
      const { error: upErr } = await supabase.storage
        .from('hd-charts')
        .upload(path, decodeBase64ToBytes(mandalaPng), {
          contentType: 'image/png',
          upsert: true,
        });
      if (!upErr) {
        const { data: pub } = supabase.storage.from('hd-charts').getPublicUrl(path);
        mandalaUrl = pub.publicUrl;
      }
    }

    if (!notionKey || !booking.notion_page_id) {
      return new Response(
        JSON.stringify({
          ok: false,
          error: !notionKey ? '未設定 NOTION_API_KEY' : '此筆預約尚未建立 Notion 頁面（請先確認同步完成）',
          bodygraphUrl,
          mandalaUrl,
        }),
        { status: 400, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }

    // 3. 更新 Notion Page 8 個屬性（含星體週期）；若目標頁曾被歸檔（archived），自動解除歸檔再寫入避免 500
    const notionHeaders = {
      Authorization: `Bearer ${notionKey}`,
      'Notion-Version': '2022-06-28',
      'Content-Type': 'application/json',
    };
    const propPayload: Record<string, unknown> = {
      Type: { rich_text: richText(properties.Type || '') },
      Profile: { rich_text: richText(properties.Profile || '') },
      Authority: { rich_text: richText(properties.Authority || '') },
      Definition: { rich_text: richText(properties.Definition || '') },
      'Incarnation Cross': { rich_text: richText(properties['Incarnation Cross'] || '') },
      Variables: { rich_text: richText(properties.Variables || '') },
      'Zen HD Mode': { rich_text: richText(properties['Zen HD Mode'] || '') },
    };
    if (properties.星體週期 !== undefined) {
      propPayload['星體週期'] = { rich_text: richText(properties.星體週期 || '') };
    }

    let patchRes = await fetch(`https://api.notion.com/v1/pages/${booking.notion_page_id}`, {
      method: 'PATCH',
      headers: notionHeaders,
      body: JSON.stringify({ properties: propPayload }),
    });

    if (!patchRes.ok) {
      const errText = await patchRes.text();
      if (errText.includes('archived')) {
        // 先解除歸檔再重試寫入屬性
        await fetch(`https://api.notion.com/v1/pages/${booking.notion_page_id}`, {
          method: 'PATCH',
          headers: notionHeaders,
          body: JSON.stringify({ archived: false }),
        });
        patchRes = await fetch(`https://api.notion.com/v1/pages/${booking.notion_page_id}`, {
          method: 'PATCH',
          headers: notionHeaders,
          body: JSON.stringify({ properties: propPayload }),
        });
      } else {
        return new Response(JSON.stringify({ ok: false, error: `更新 Notion 屬性失敗: ${errText}` }), {
          status: 500,
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        });
      }
    }

    if (!patchRes.ok) {
      const errText = await patchRes.text();
      return new Response(JSON.stringify({ ok: false, error: `更新 Notion 屬性失敗: ${errText}` }), {
        status: 500,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      });
    }

    // 4. 處理 Notion Page Body：
    //    - 若 mode === 'update-notes'：只就地更新右欄「老師現場解讀筆記」段落，不重複塞圖檔！
    //    - 否則：追加雙欄區塊（左欄：含星體列表 2D 本命圖＋曼陀羅圖檔，右欄：老師解讀筆記），並回傳右欄 ID 供後續就地更新
    const noteLines = (notes || '').trim().split(/\r?\n/).filter((l) => l.trim().length > 0);
    const noteParagraphBlocks: Array<Record<string, unknown>> =
      noteLines.length > 0
        ? noteLines.map((line) => ({
            object: 'block',
            type: 'paragraph',
            paragraph: { rich_text: richText(line) },
          }))
        : [
            {
              object: 'block',
              type: 'paragraph',
              paragraph: { rich_text: richText('（尚未填寫筆記）') },
            },
          ];

    // 協助從 Notion 頁面找出最後一個雙欄的右欄（老師現場解讀筆記 column ID）
    async function findExistingNotesColumnId(): Promise<string | null> {
      if (notesColumnId) return notesColumnId;
      const listRes = await fetch(
        `https://api.notion.com/v1/blocks/${booking.notion_page_id}/children?page_size=50`,
        { headers: notionHeaders }
      );
      if (!listRes.ok) return null;
      const listJson = await listRes.json();
      const blocks = Array.isArray(listJson?.results) ? listJson.results : [];
      const colLists = blocks.filter((blk: { type?: string }) => blk.type === 'column_list');
      if (colLists.length === 0) return null;
      const lastColList = colLists[colLists.length - 1];
      const colsRes = await fetch(
        `https://api.notion.com/v1/blocks/${lastColList.id}/children?page_size=10`,
        { headers: notionHeaders }
      );
      if (!colsRes.ok) return null;
      const colsJson = await colsRes.json();
      const cols = Array.isArray(colsJson?.results) ? colsJson.results : [];
      return cols.length >= 2 ? String(cols[1].id) : null;
    }

    if (isNotesOnly) {
      const targetColId = await findExistingNotesColumnId();
      if (targetColId) {
        // 讀取右欄既有子區塊，刪除標題以外的舊筆記段落後寫入新筆記
        const existingRes = await fetch(
          `https://api.notion.com/v1/blocks/${targetColId}/children?page_size=100`,
          { headers: notionHeaders }
        );
        if (existingRes.ok) {
          const existingJson = await existingRes.json();
          const existingBlocks = Array.isArray(existingJson?.results) ? existingJson.results : [];
          for (const blk of existingBlocks) {
            if (blk.type === 'heading_3') continue;
            await fetch(`https://api.notion.com/v1/blocks/${blk.id}`, {
              method: 'DELETE',
              headers: notionHeaders,
            });
          }
        }
        const appendRes = await fetch(
          `https://api.notion.com/v1/blocks/${targetColId}/children`,
          {
            method: 'PATCH',
            headers: notionHeaders,
            body: JSON.stringify({ children: noteParagraphBlocks }),
          }
        );
        if (!appendRes.ok) {
          const errText = await appendRes.text();
          return new Response(JSON.stringify({ ok: false, error: `更新 Notion 筆記失敗: ${errText}` }), {
            status: 500,
            headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({ ok: true, mode: 'update-notes', notesColumnId: targetColId }),
          { headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
        );
      }
    }

    const leftChildren: Array<Record<string, unknown>> = [
      {
        object: 'block',
        type: 'heading_3',
        heading_3: { rich_text: richText('2D 本命圖與基礎曼陀羅') },
      },
    ];
    if (bodygraphUrl) {
      leftChildren.push({
        object: 'block',
        type: 'image',
        image: { type: 'external', external: { url: bodygraphUrl } },
      });
    }
    if (mandalaUrl) {
      leftChildren.push({
        object: 'block',
        type: 'image',
        image: { type: 'external', external: { url: mandalaUrl } },
      });
    }
    if (leftChildren.length === 1) {
      leftChildren.push({
        object: 'block',
        type: 'paragraph',
        paragraph: { rich_text: richText('（未附圖檔）') },
      });
    }

    const rightChildren: Array<Record<string, unknown>> = [
      {
        object: 'block',
        type: 'heading_3',
        heading_3: { rich_text: richText('老師現場解讀筆記') },
      },
      ...noteParagraphBlocks,
    ];

    const bodyRes = await fetch(
      `https://api.notion.com/v1/blocks/${booking.notion_page_id}/children`,
      {
        method: 'PATCH',
        headers: notionHeaders,
        body: JSON.stringify({
          children: [
            { object: 'block', type: 'divider', divider: {} },
            {
              object: 'block',
              type: 'column_list',
              column_list: {
                children: [
                  { object: 'block', type: 'column', column: { children: leftChildren } },
                  { object: 'block', type: 'column', column: { children: rightChildren } },
                ],
              },
            },
          ],
        }),
      }
    );

    if (!bodyRes.ok) {
      const errText = await bodyRes.text();
      return new Response(JSON.stringify({ ok: false, error: `寫入 Notion Page Body 失敗: ${errText}` }), {
        status: 500,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      });
    }

    // 取得剛建立之右欄（老師現場解讀筆記）ID 回傳前端，供後續改按鈕為「更新筆記」就地編輯
    let createdNotesColId: string | null = null;
    try {
      const bodyJson = await bodyRes.json();
      const colListBlock = (bodyJson?.results || []).find(
        (blk: { type?: string }) => blk.type === 'column_list'
      );
      if (colListBlock?.id) {
        const colsRes = await fetch(
          `https://api.notion.com/v1/blocks/${colListBlock.id}/children?page_size=5`,
          { headers: notionHeaders }
        );
        if (colsRes.ok) {
          const colsJson = await colsRes.json();
          const cols = Array.isArray(colsJson?.results) ? colsJson.results : [];
          if (cols.length >= 2) createdNotesColId = String(cols[1].id);
        }
      }
    } catch {
      // 忽略解析例外，下次更新時會自動掃描頁面
    }

    return new Response(
      JSON.stringify({
        ok: true,
        mode: 'initial',
        notesColumnId: createdNotesColId,
        bodygraphUrl,
        mandalaUrl,
      }),
      { headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }),
      { status: 500, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
    );
  }
});
