/**
 * Supabase Edge Function: hd-knowledge-card
 * 職責：
 * 1. action = "get"：依人類設計屬性（Type / Profile / Authority / Definition / Incarnation Cross / Variables / Zen HD Mode）
 *    查詢 Victor 的 Notion「人類設計資料庫」對應子資料庫，回傳一句話描述（如 Profile 的「人類設計 Lifestyle」）
 *    與 Page Body「解說(自學手冊)」內的完整內文。
 * 2. action = "save"：當資訊卡抓不到內文（或老師要補充）時，將文字直接寫回 Notion 對應頁面內的「解說(自學手冊)」區塊。
 */

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const NOTION_VERSION = '2022-06-28';
const ROOT_PAGE_ID = '4688a268-1712-420b-9167-567a66776a7f';

const CATEGORY_DB_MAP: Record<string, string> = {
  Type: '7ae4839c-2d32-4eb8-a82e-d55640e6936b',
  Authority: 'b55dca3a-e837-4fac-8d80-e9676c833e18',
  Profile: 'e4d2d37a-de4b-4ca0-9e0d-35a2ccf354ba',
  Definition: '00c7ed7f-6129-4b1e-b2d7-c73a948df94a',
  'Incarnation Cross': 'c4b5cf49-ac56-4da0-887a-fbaa76bb1e94',
  Variables: '2af736c4-1b9c-4a96-9977-955e3191d273',
  Variables16: 'b99ba3ff-8918-481b-a0db-20c60344fffb',
  Center: '888c7cc0-4a7e-4526-b986-97c9a4ffb2ab',
  Channel: '09084c47-7394-425d-a56f-442f1fe13d35',
  Gate: '30fc1e20-990d-412d-926a-1a9512209536',
  Planet: '7f4ec3b3-0389-4a4e-91d7-1d608ec554a8',
  Circuit: '444ae6b5-9702-8171-b2fe-e7dbf5a67224',
  Quadrant: '445ae6b5-9702-8119-9a60-ec73026aaa8b',
  AminoAcid: '12fae6b5-9702-8078-a6fc-c76bd342bf0e',
  GKSphere: '1a6ae6b5-9702-8023-bdf6-ef1c47cc936c',
  Zodiac: '446ae6b5-9702-812c-8737-fca74b2b427c',
  ReturnCycle: '447ae6b5-9702-81dc-add0-e88199e23b0e',
  CareerAptitude: '448ae6b5-9702-81b8-b74a-cc91872db22e',
};

/** 22 種胺基酸／終止密碼子的淺顯易懂白話解說（生理角色＋能量主題） */
const AMINO_ACID_PLAIN_EXPLAIN: Record<string, string> = {
  Arginine: '精胺酸是身體製造「一氧化氮」的關鍵原料，負責讓血管放鬆、促進循環與免疫修復。在基因天命裡代表「人性之環」，提醒我們透過開放與流動，把內在力量轉化為真實的愛與連結。',
  Glycine: '甘胺酸是最輕巧的胺基酸，負責安定神經、幫助深層睡眠並構成膠原蛋白。對應「煉金術之環」，象徵在日常的平靜與細微調整中，把混亂提煉成穩定與智慧。',
  Leucine: '白胺酸是啟動肌肉修復與能量代謝的總開關，決定身體何時進入重建模式。對應「生死之環」，代表生命中不斷淘汰舊模式、啟動新生的更新節奏。',
  Proline: '脯胺酸是維持膠原蛋白彈性與關節韌帶結構的主力，讓身體既有支撐又有柔軟度。對應「神性之環」，象徵在壓力下仍能保持彈性與優雅的承載力。',
  Serine: '絲胺酸參與大腦神經傳導物質與細胞膜合成，影響專注力、記憶與情緒穩定。對應「探索之環」，驅動我們對世界保持好奇、在經驗中不斷校正方向。',
  Valine: '纈胺酸與體力耐力、肌肉協調及神經鎮定息息相關，幫助身體在忙碌後快速回穩。對應「同盟之環」，代表透過合作與互助建立長久穩定的節奏。',
  Threonine: '蘇胺酸守護腸道黏膜與免疫防線，同時幫助肝臟代謝脂肪。對應「光之環」，象徵守好內在界線，讓生命能量清澈明亮地向外流露。',
  Alanine: '丙胺酸負責把肌肉中的能量轉回肝臟再利用，是身體維持血糖穩定的幕後推手。對應「物質之環」，代表把抽象靈感落實為可持續的日常行動。',
  Lysine: '離胺酸幫助鈣質吸收、膠原生成與抗體製造，是身體防禦與成長不可或缺的基石。對應「火之環」，象徵點燃內在創造力並把它轉化為實質成果。',
  Isoleucine: '異白胺酸專責調節血糖與血紅素生成，讓大腦與身體在關鍵時刻擁有穩定續航力。對應「蓋亞之環」，提醒我們扎根大地、尊重身體的自然節律。',
  Methionine: '蛋胺酸是每一段蛋白質合成的「第一個起跑訊號」，也負責肝臟排毒與抗氧化。對應「起源之環」，象徵所有新循環與夢想萌芽的起點。',
  Tryptophan: '色胺酸是合成「血清素（快樂荷爾蒙）」與「褪黑激素（睡眠荷爾蒙）」的原料，直接影響情緒與好眠。對應「奇蹟之環」，代表當身心放鬆愉悅時，好運與靈感會自然發生。',
  Tyrosine: '酪胺酸是製造多巴胺、腎上腺素與甲狀腺素的關鍵前驅物，掌管動力、專注與應變力。對應「不回首之環」，象徵一旦看清方向就果斷前進、不內耗。',
  Phenylalanine: '苯丙胺酸協助神經訊號傳遞與情緒調節，是讓大腦保持清醒敏銳的營養基礎。對應「水之環」，象徵如水般順應變化、在流動中滋養生命。',
  Histidine: '組胺酸是組織胺的前驅物，參與免疫警覺、胃酸分泌與保護神經髓鞘。對應「旋風之環」，代表對環境變化極為敏銳，能迅速察覺轉機。',
  Cysteine: '半胱胺酸富含硫元素，是身體最強抗氧化劑「穀胱甘肽」的核心原料，幫助深層排毒與細胞保護。對應「豐盛之環」，象徵透過淨化與累積，讓內外資源自然豐足。',
  Glutamine: '麩醯胺酸是腸道細胞與免疫細胞最愛用的能量來源，壓力大時消耗最快。對應「淨化之環」，提醒我們在忙碌中替身心留出修復與歸零的空間。',
  'Glutamic acid': '麩胺酸是大腦最重要的興奮性神經傳導物質，負責學習、記憶與快速思考。對應「啟迪者之環」，象徵靈光乍現的洞察與清晰表達。',
  Asparagine: '天門冬醯胺協助神經系統維持平衡，並參與蛋白質折疊與細胞溝通。對應「命運之環」，代表在看似偶然的相遇中，精準串起人生的重要轉折。',
  'Aspartic acid': '天門冬胺酸參與細胞能量循環（檸檬酸循環）與荷爾蒙調節，幫助消除疲勞。對應「幻象之環」，提醒我們看穿頭腦的焦慮劇本，把力氣留給真正重要的事。',
  Terminator: '終止密碼子像樂譜上的休止符，告訴細胞「這段蛋白質已經完整、可以收尾了」。對應「秘密之環」，代表懂得適時停頓與留白，讓能量沉澱並完整呈現。',
  'Stop-Codons': '終止密碼子負責為基因轉譯畫下清楚句點，避免能量過度耗散。對應「試煉之環」，象徵每一次結束都是為了迎接下一階段的蛻變與升級。',
};

/** 真實解剖／生理部位白話功能詞典（取代泛用模板，直接講清楚該器官／腺體／神經在做什麼） */
const PHYSIOLOGY_TERM_EXPLAIN: Array<[RegExp, string]> = [
  [/vmPFC/i, 'vmPFC（腹內側前額葉）負責把情緒感受和理性判斷整合起來，幫你評估風險、做價值決策'],
  [/前額葉皮質/, '前額葉皮質是大腦的總指揮官，掌管專注、規劃、衝動控制與長期思考'],
  [/腹側紋狀體/, '腹側紋狀體是大腦的獎賞與動機中樞，驅動你去追求有成就感或愉悅的事'],
  [/新皮質/, '新皮質負責語言、抽象思考、感官整合與有意識的學習'],
  [/頂下小葉/, '頂下小葉負責整合視覺、聽覺與語言，幫你把零碎資訊拼成理解'],
  [/頂葉皮質/, '頂葉皮質負責處理觸覺、空間定位與身體在環境中的位置感'],
  [/松果體/, '松果體透過分泌褪黑激素調節晝夜節律、睡眠週期與對光線的敏感度'],
  [/腦下垂體/, '腦下垂體是內分泌系統的總開關，指揮甲狀腺、腎上腺與性腺分泌荷爾蒙'],
  [/右杏仁核|左杏仁核|杏仁核/, '杏仁核是情緒警報器，負責瞬間偵測威脅、處理恐懼與保存強烈的情緒記憶'],
  [/扁桃腺/, '扁桃腺是咽喉入口的第一道免疫防線，幫身體辨識並攔截外來病原體'],
  [/延腦/, '延腦掌管呼吸、心跳、血壓與吞嚥等維持生命的自動節律'],
  [/腦幹網狀結構/, '腦幹網狀結構像大腦的喚醒濾網，控制清醒程度、睡眠切換與專注過濾'],
  [/腦幹/, '腦幹連接大腦與脊髓，維持所有不用思考就能自動運作的基礎生命功能'],
  [/腦脊髓液/, '腦脊髓液包覆並緩衝大腦與脊髓，同時負責輸送養分與清除神經代謝廢物'],
  [/顏面神經/, '顏面神經控制臉部表情肌肉、淚腺與舌前味覺，把內在情緒直接呈現在臉上'],
  [/迷走神經/, '迷走神經是副交感神經主幹，串連大腦與心肺腸胃，負責讓身體從緊繃切回放鬆修復'],
  [/背神經節/, '背神經節是感覺神經訊號回傳脊髓的中繼站，把觸覺、痛覺與溫度傳給大腦'],
  [/薦骨神經叢/, '薦骨神經叢支配骨盆與下肢神經，連結身體的行動力、生殖區與扎根感'],
  [/腸繫膜叢/, '腸繫膜叢是腹部的自律神經網，調節腸道蠕動與消化血流，也就是常說的「腹腦」'],
  [/腰神經節/, '腰神經節負責協調下腹部與下肢的自律神經反應，影響身體的壓力調節'],
  [/脊髓/, '脊髓是中樞神經的高速公路，負責大腦與全身的雙向訊號傳遞與即時反射'],
  [/右眼|左眼/, '眼睛不只是看東西，光線訊號也直接牽動大腦的專注、警覺與生理時鐘'],
  [/內在之耳/, '內耳掌管聽覺與身體平衡感，讓你對聲音頻率、震動與空間重心保持敏銳'],
  [/副甲狀腺|\(副\)甲狀腺/, '副甲狀腺精準調節血液中的鈣磷濃度，維持神經傳導、肌肉收縮與骨骼強韌'],
  [/甲狀腺/, '甲狀腺控制全身新陳代謝的速度，決定能量燃燒快慢、體溫與精力節奏'],
  [/胸腺/, '胸腺是訓練免疫 T 細胞成熟的基地，守護身體辨識「自己 vs 外來物」的免疫界線'],
  [/竇房結/, '竇房結是心臟的天然節律器，主動發出電訊號決定每一次心跳的節拍'],
  [/右心耳|左心耳|心室/, '心房與心室像雙幫浦接力運作，把含氧血送往全身並回收代謝血液'],
  [/胸骨/, '胸骨位在胸口正中，保護心臟與大血管，也是呼吸時肋骨擴張的支撐軸心'],
  [/肺/, '肺臟負責吸進氧氣、排出二氧化碳，呼吸深淺直接連動自律神經的鬆緊'],
  [/橫膈膜/, '橫膈膜是主要的呼吸肌肉，每次深呼吸的升降都會按摩內臟並啟動副交感放鬆'],
  [/喉結|喉/, '喉部是發聲與氣流通道，負責把內在想法轉成聲音與語言向外表達'],
  [/咽/, '咽部是呼吸與進食的交會處，協調吞嚥與發聲共鳴'],
  [/食道/, '食道以規律蠕動把食物送進胃裡，代表把外界資訊「吞下並開始消化」的過程'],
  [/氣管/, '氣管是空氣進出肺部的主幹道，維持呼吸順暢與過濾吸入微粒'],
  [/鼻/, '鼻腔負責嗅覺、過濾與溫濕化空氣，是身體第一時間感受環境氛圍的入口'],
  [/右腎上腺|左腎上腺|腎上腺/, '腎上腺分泌腎上腺素與皮質醇，負責應對壓力、啟動戰逃反應與調節體力續航'],
  [/腎臟/, '腎臟過濾血液、排出代謝廢物並調節水分與電解質平衡，是身體深層的濾淨站'],
  [/肝臟右葉|肝臟左葉|肝臟/, '肝臟是全身最大的代謝與解毒工廠，負責儲存能量、合成蛋白並過濾毒素'],
  [/膽囊/, '膽囊儲存並濃縮肝臟製造的膽汁，在進食油脂時收縮釋放以協助消化吸收'],
  [/胃/, '胃透過胃酸與蠕動初步分解食物，是身體把外界養分轉化為自身能量的第一站'],
  [/小腸/, '小腸負責吸收絕大部分營養素，同時擁有大量免疫組織來分辨什麼該留、什麼該排'],
  [/結腸/, '結腸（大腸）負責回收水分、發酵益生菌並把不需要的殘渣排出體外'],
  [/消化/, '消化系統負責把吃進來的食物拆解成身體能用的養分，並決定吸收與代謝的節奏'],
  [/骨髓/, '骨髓是造血工廠，持續生成紅血球、白血球與血小板來更新血液與免疫力'],
  [/淋巴結|淋巴/, '淋巴系統負責回收組織液、過濾病原體並動員免疫細胞，是身體的清道夫與巡邏網'],
  [/肥大細胞/, '肥大細胞是免疫系統的哨兵，遇到過敏原或刺激時會立刻釋放組織胺發出警報'],
  [/細胞凋亡/, '細胞凋亡是身體主動淘汰老舊或受損細胞的更新機制，讓組織保持健康再生'],
  [/免疫系統/, '免疫系統負責辨識並防禦外來威脅，同時維持體內環境的平衡與修復'],
  [/血液/, '血液在全身循環運送氧氣、養分與荷爾蒙，是串連每個器官即時溝通的載體'],
  [/卵巢\/睪丸/, '卵巢與睪丸負責生殖細胞生成與性荷爾蒙分泌，掌管生命力、創造動能與繁衍節律'],
  [/子宮\/前列腺囊|攝護腺/, '骨盆核心生殖器官承載著親密連結、生命孕育與深層安全感的生理基礎'],
  [/陰莖\/陰道管|陰道尾/, '骨盆底與生殖通道連結感官體驗、親密互動與生命能量的流動'],
  [/泌尿生殖隔膜|會陰/, '骨盆底肌與會陰撐住整個腹腔臟器，是身體核心穩定與呼吸共鳴的底盤'],
  [/肚臍\/肛門括約肌/, '腹部核心與括約肌負責體內張力控制與收放自如的排泄節律'],
  [/尾椎骨/, '尾椎骨是脊椎最末端的錨點，與骨盆底肌相連，提供坐姿支撐與身體重心穩定'],
  [/臟腑經絡/, '對應腎與胰的代謝與能量調節，關乎血糖穩定、精力儲備與深層修復力'],
];

function lookupPhysiologyExplain(rawPhys: string): string {
  const parts = rawPhys
    .split(/[|｜]/)
    .map((s) => s.trim())
    .filter(Boolean);
  const explained: string[] = [];
  const used = new Set<string>();

  for (const part of parts) {
    for (const [re, desc] of PHYSIOLOGY_TERM_EXPLAIN) {
      if (re.test(part) && !used.has(desc)) {
        used.add(desc);
        explained.push(desc);
        break;
      }
    }
  }
  return explained.join('；');
}

function lookupAminoAcidExplain(titleOrVal: string): string {
  const low = titleOrVal.toLowerCase();
  for (const [key, desc] of Object.entries(AMINO_ACID_PLAIN_EXPLAIN)) {
    if (low.includes(key.toLowerCase())) return desc;
  }
  return '';
}

const UNCONSCIOUS_TONE_PAGE_ID = '327785d0-1fe3-4f71-9e2b-fa6101662f52';
const CONSCIOUS_TONE_PAGE_ID = '5bb336dc-6b82-4cff-a556-aaaad5d5a5b6';

async function fetchToneLabelFromPage(
  pageId: string,
  toneNum: number,
  notionKey: string
): Promise<string> {
  try {
    const res = await fetch(`https://api.notion.com/v1/pages/${pageId}`, {
      headers: notionHeaders(notionKey),
    });
    if (!res.ok) return `T${toneNum}`;
    const page = (await res.json()) as Record<string, unknown>;
    const propName = toneNum <= 3 ? '左箭頭' : '右箭頭';
    const raw = getPageTextProperty(page, propName);
    if (!raw) return `T${toneNum}`;
    const parts = raw
      .split(/[；;\n]/)
      .map((s) => s.trim())
      .filter(Boolean);
    const matched = parts.find((p) => new RegExp(`^T${toneNum}\\b`, 'i').test(p));
    return matched || `T${toneNum}`;
  } catch {
    return `T${toneNum}`;
  }
}

const ARROW_LABEL_TO_NOTION_POS: Record<string, string> = {
  吸收: '左上',
  消化: '左上',
  環境: '左下',
  動機: '右上',
  視角: '右下',
  觀點: '右下',
};

type RichTextItem = { plain_text?: string };
type NotionBlock = {
  id: string;
  type: string;
  has_children?: boolean;
  [key: string]: unknown;
};

function jsonRes(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

function notionHeaders(notionKey: string) {
  return {
    Authorization: `Bearer ${notionKey}`,
    'Notion-Version': NOTION_VERSION,
    'Content-Type': 'application/json',
  };
}

function normalize(str: string): string {
  return str
    .toLowerCase()
    .replace(/[\s\-_/（）()「」『』：:，,、·｜|]/g, '')
    .trim();
}

function extractPlainText(items?: RichTextItem[]): string {
  if (!Array.isArray(items)) return '';
  return items.map((t) => t?.plain_text || '').join('');
}

function getPageTitle(page: Record<string, unknown>): string {
  const props = (page.properties || {}) as Record<string, Record<string, unknown>>;
  for (const prop of Object.values(props)) {
    if (prop?.type === 'title') {
      return extractPlainText(prop.title as RichTextItem[]);
    }
  }
  return '';
}

function getPageTextProperty(page: Record<string, unknown>, propName: string): string {
  const props = (page.properties || {}) as Record<string, Record<string, unknown>>;
  const prop = props[propName];
  if (!prop) return '';
  if (prop.type === 'rich_text') return extractPlainText(prop.rich_text as RichTextItem[]);
  if (prop.type === 'title') return extractPlainText(prop.title as RichTextItem[]);
  if (prop.type === 'select' && prop.select && typeof prop.select === 'object') {
    return String((prop.select as { name?: string }).name || '');
  }
  return '';
}

type RelationRef = {
  id: string;
  title: string;
  targetCategory?: string;
  badge?: string;
  tone?: 'design' | 'personality';
};

type CardPropertyItem = {
  key: string;
  propType: string;
  value: string;
  group: string;
  editable: boolean;
  stacked?: boolean;
  relations?: RelationRef[];
};

const HIDDEN_PROP_PATTERNS = [
  /客戶/,
  /^SOL/i,
  /^Related to/i,
  /^素材$/,
  /^潤稿$/,
  /^謝頓書內容$/,
  /^高低頻描述$/,
  /^最後更新$/,
  /^更新時間$/,
];

const STACKED_PROP_KEYS = new Set([
  'Gift',
  'Shadow',
  'Shiddi',
  '通道技能(參考64keys)',
  '基礎解釋',
  '開放時的低頻',
  '開放祝福語',
]);

const RELATION_TARGET_CATEGORY: Record<string, string> = {
  通道: 'Channel',
  通道構成: 'Gate',
  閘門: 'Gate',
  輪軸對向: 'Gate',
  黑太陽: 'Gate',
  人生主題: 'Incarnation Cross',
  胺基酸: 'AminoAcid',
  'GK 球體': 'GKSphere',
};

const GATE_GROUPS: Array<{ name: string; keys: string[] }> = [
  { name: '基因天命', keys: ['陰影', '天賦', '悉地', 'Shadow', 'Gift', 'Shiddi', '陰影經驗'] },
  { name: 'Dream Arc', keys: ['恐懼鍵', '願景鍵', '生命鍵', '礦石鍵'] },
  { name: '易經', keys: ['卦名', 'Ra易經名/中譯', '易經原名', '易經原意'] },
  { name: '生理對應', keys: ['生理對應選用', 'Biology(Unlock網站)', 'Physiology(Unlock網站)', 'Physiology(GK官網)', '經絡(Star HD)'] },
  { name: '遺傳學', keys: ['密碼子環', '胺基酸', '3碼', '鹼基'] },
  { name: '人體圖', keys: ['中心', '通道', '通道構成', '迴路', '動能/狀態'] },
  { name: '曼陀羅', keys: ['象限', '星座', '日期(±1)', '輪軸對向', '人生主題'] },
  { name: '爻辭', keys: ['一爻', '二爻', '三爻', '四爻', '五爻', '六爻'] },
  { name: '其他', keys: ['64Keys 名稱', '瑪雅曆', '案例'] },
];

const PRIMARY_PROP_ORDER: Record<string, string[]> = {
  Type: ['4. 真我 Signature', '5. 非自己主題 Not-Self Theme'],
  Profile: ['人類設計 Lifestyle'],
  Center: ['新翻譯', '中心定位', '定義(%)', '未定義(%)', '基礎解釋', '開放時的低頻', '開放祝福語'],
  Channel: [
    'Design of ~',
    '閘門',
    '迴路電路',
    '特殊通道',
    '五感通道',
    '通道技能(參考64keys)',
    '陰影',
    '天賦',
    '悉地',
  ],
  'Incarnation Cross': ['RA 原文', '黑太陽', '日期(±1)', '黑太陽星座', '代表人物'],
};

const EDITABLE_TYPES = new Set(['rich_text', 'number', 'url', 'select', 'multi_select']);

function formatPropertyValue(prop: Record<string, unknown>): string {
  const type = String(prop?.type || '');
  if (type === 'rich_text') return extractPlainText(prop.rich_text as RichTextItem[]).trim();
  if (type === 'select') {
    const sel = prop.select as { name?: string } | null;
    return sel?.name ? String(sel.name).trim() : '';
  }
  if (type === 'multi_select') {
    const arr = (prop.multi_select || []) as Array<{ name?: string }>;
    return arr.map((x) => x?.name || '').filter(Boolean).join('、');
  }
  if (type === 'number') {
    return typeof prop.number === 'number' ? String(prop.number) : '';
  }
  if (type === 'url') return typeof prop.url === 'string' ? prop.url.trim() : '';
  if (type === 'formula') {
    const f = prop.formula as Record<string, unknown> | undefined;
    if (!f) return '';
    if (f.type === 'string') return String(f.string || '').trim();
    if (f.type === 'number' && typeof f.number === 'number') return String(f.number);
    return '';
  }
  if (type === 'rollup') {
    const r = prop.rollup as Record<string, unknown> | undefined;
    if (!r) return '';
    if (r.type === 'number' && typeof r.number === 'number') return String(r.number);
    if (r.type === 'array' && Array.isArray(r.array)) {
      return (r.array as Array<Record<string, unknown>>)
        .map((item) => formatPropertyValue(item))
        .filter(Boolean)
        .join('、');
    }
    return '';
  }
  return '';
}

type ResolvedRelationMeta = {
  title: string;
  perspective?: string;
};

async function resolveRelationTitles(
  ids: string[],
  notionKey: string
): Promise<Map<string, ResolvedRelationMeta>> {
  const unique = Array.from(new Set(ids)).slice(0, 24);
  const titleMap = new Map<string, ResolvedRelationMeta>();
  await Promise.all(
    unique.map(async (id) => {
      try {
        const res = await fetch(`https://api.notion.com/v1/pages/${id}`, {
          headers: notionHeaders(notionKey),
        });
        if (!res.ok) return;
        const page = (await res.json()) as Record<string, unknown>;
        const title = getPageTitle(page).trim();
        const perspective = getPageTextProperty(page, '視角').trim();
        if (title) titleMap.set(id, { title, perspective });
      } catch {
        // 單筆失敗不影響整體回傳
      }
    })
  );
  return titleMap;
}

async function extractPageProperties(
  page: Record<string, unknown>,
  category: string,
  notionKey: string,
  planetSide?: 'design' | 'personality'
): Promise<CardPropertyItem[]> {
  const props = (page.properties || {}) as Record<string, Record<string, unknown>>;

  // 先蒐集所有非隱藏 relation 欄位的目標 page_id 並行反查標題
  const relIdsToFetch: string[] = [];
  for (const [key, prop] of Object.entries(props)) {
    if (prop?.type !== 'relation') continue;
    if (HIDDEN_PROP_PATTERNS.some((re) => re.test(key))) continue;
    const arr = (prop.relation || []) as Array<{ id?: string }>;
    for (const item of arr.slice(0, 8)) {
      if (item?.id) relIdsToFetch.push(item.id);
    }
  }
  const relTitleMap =
    relIdsToFetch.length > 0
      ? await resolveRelationTitles(relIdsToFetch, notionKey)
      : new Map<string, ResolvedRelationMeta>();

  const buildItem = (key: string, prop: Record<string, unknown>, group: string): CardPropertyItem | null => {
    const propType = String(prop?.type || '');
    if (
      !propType ||
      propType === 'title' ||
      propType === 'files' ||
      propType === 'checkbox' ||
      propType === 'last_edited_time' ||
      propType === 'created_time'
    ) {
      return null;
    }
    if (HIDDEN_PROP_PATTERNS.some((re) => re.test(key))) return null;

    if (propType === 'relation') {
      const arr = ((prop.relation || []) as Array<{ id?: string }>).slice(0, 8);
      const targetCategory = RELATION_TARGET_CATEGORY[key];
      let relations: RelationRef[] = arr
        .map((r) => {
          const id = r?.id || '';
          const meta = relTitleMap.get(id);
          if (!id || !meta?.title) return null;
          let badge: string | undefined;
          let tone: 'design' | 'personality' | undefined;
          if (key === 'GK 球體' && meta.perspective) {
            if (meta.perspective.includes('無意識') || meta.perspective.includes('紅')) {
              badge = '無意識';
              tone = 'design';
            } else if (meta.perspective.includes('意識') || meta.perspective.includes('黑')) {
              badge = '意識';
              tone = 'personality';
            }
          }
          return { id, title: meta.title, targetCategory, badge, tone };
        })
        .filter((x): x is RelationRef => Boolean(x));

      // 星體依意識／無意識側過濾對應的 GK 球體（差 88° 各自獨立），若該側無對應球體則顯示 N/A
      if (category === 'Planet' && key === 'GK 球體' && planetSide) {
        relations = relations.filter((rel) => rel.tone === planetSide);
      }
      const isNoGkSphere = category === 'Planet' && key === 'GK 球體' && relations.length === 0;

      return {
        key,
        propType,
        value: isNoGkSphere ? 'N/A' : relations.map((r) => r.title).join('、'),
        group,
        editable: false,
        relations,
      };
    }

    const val = formatPropertyValue(prop);

    // 迴路電路／迴路欄位自動轉為可點擊跳轉至「八、迴路與電路 Circuits」卡片的膠囊標籤（含大迴路＋子電路）
    if ((key === '迴路電路' || key === '迴路') && val) {
      const tokens = Array.from(
        new Set(
          val
            .split(/[、,，/]/)
            .map((s) => s.trim())
            .filter(Boolean)
        )
      );
      const circuitRefs: RelationRef[] = [];
      const seenTitles = new Set<string>();
      for (const tk of tokens) {
        // 若是「個體-領悟」等子電路，一併提供所屬大迴路「個體迴路」膠囊方便跳看
        if (tk.startsWith('個體-') && !seenTitles.has('個體迴路')) {
          seenTitles.add('個體迴路');
          circuitRefs.push({ id: `circuit-group-個體迴路`, title: '個體迴路', targetCategory: 'Circuit' });
        } else if (tk.startsWith('集體-') && !seenTitles.has('集體迴路')) {
          seenTitles.add('集體迴路');
          circuitRefs.push({ id: `circuit-group-集體迴路`, title: '集體迴路', targetCategory: 'Circuit' });
        } else if (tk.startsWith('家族-') && !seenTitles.has('家族迴路')) {
          seenTitles.add('家族迴路');
          circuitRefs.push({ id: `circuit-group-家族迴路`, title: '家族迴路', targetCategory: 'Circuit' });
        }
        if (!seenTitles.has(tk)) {
          seenTitles.add(tk);
          circuitRefs.push({ id: `circuit-${tk}`, title: tk, targetCategory: 'Circuit' });
        }
      }
      return {
        key,
        propType: 'relation',
        value: val,
        group,
        editable: false,
        relations: circuitRefs,
      };
    }

    // Gate 內的「象限」欄位也轉為可點擊跳轉至「四象限 Quadrants」卡片的膠囊
    if (key === '象限' && val) {
      return {
        key,
        propType: 'relation',
        value: val,
        group,
        editable: false,
        relations: [{ id: `quadrant-${val}`, title: val, targetCategory: 'Quadrant' }],
      };
    }

    // 密碼子環欄位（Gate 內的 rollup「密碼子環」或 AminoAcid 內的「Ring of ... 之環」）轉為可跳轉至胺基酸／密碼子環卡片
    if (key === '密碼子環' && val) {
      return {
        key,
        propType: 'relation',
        value: val,
        group,
        editable: false,
        relations: [{ id: `codon-ring-${val}`, title: val, targetCategory: 'AminoAcid' }],
      };
    }

    return {
      key,
      propType,
      value: val,
      group,
      editable: EDITABLE_TYPES.has(propType),
      stacked: STACKED_PROP_KEYS.has(key),
    };
  };

  // Gate 專屬：完全還原 Notion 9 大摺疊分組（保留空值屬性供前端填寫回存）
  if (category === 'Gate') {
    const result: CardPropertyItem[] = [];
    const seen = new Set<string>();

    for (const grp of GATE_GROUPS) {
      for (const key of grp.keys) {
        const prop = props[key];
        if (!prop) continue;
        seen.add(key);
        const item = buildItem(key, prop, grp.name);
        if (item) result.push(item);
      }
    }

    // 任何其餘未列出的屬性統一放進「其他」
    for (const [key, prop] of Object.entries(props)) {
      if (seen.has(key)) continue;
      const item = buildItem(key, prop, '其他');
      if (item) result.push(item);
    }

    return result;
  }

  // 其他 DB：主要常駐屬性（primary）＋其餘摺疊（more），同樣保留空值可編輯屬性
  const primaryOrder = PRIMARY_PROP_ORDER[category] || [];
  const primarySet = new Set(primaryOrder);
  const primaryList: CardPropertyItem[] = [];
  const moreList: CardPropertyItem[] = [];

  for (const key of primaryOrder) {
    const prop = props[key];
    if (!prop) continue;
    const item = buildItem(key, prop, 'primary');
    if (item) primaryList.push(item);
  }

  for (const [key, prop] of Object.entries(props)) {
    if (primarySet.has(key)) continue;
    const grp = primaryOrder.length === 0 && primaryList.length < 4 ? 'primary' : 'more';
    const item = buildItem(key, prop, grp);
    if (!item) continue;
    if (grp === 'primary') primaryList.push(item);
    else moreList.push(item);
  }

  return [...primaryList, ...moreList];
}

function getTitlePropertyKey(dbSchema: Record<string, unknown>): string {
  const props = (dbSchema.properties || {}) as Record<string, Record<string, unknown>>;
  for (const [key, prop] of Object.entries(props)) {
    if (prop?.type === 'title') return key;
  }
  return 'Name';
}

async function queryAllDatabasePages(
  dbId: string,
  notionKey: string
): Promise<{ pages: Array<Record<string, unknown>>; error?: string; status?: number }> {
  const pages: Array<Record<string, unknown>> = [];
  let cursor: string | undefined = undefined;
  let guard = 0;

  while (guard < 5) {
    guard++;
    const body: Record<string, unknown> = { page_size: 100 };
    if (cursor) body.start_cursor = cursor;

    const res = await fetch(`https://api.notion.com/v1/databases/${dbId}/query`, {
      method: 'POST',
      headers: notionHeaders(notionKey),
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const txt = await res.text();
      return { pages: [], error: txt, status: res.status };
    }

    const data = (await res.json()) as {
      results?: Array<Record<string, unknown>>;
      has_more?: boolean;
      next_cursor?: string;
    };
    if (Array.isArray(data.results)) pages.push(...data.results);
    if (!data.has_more || !data.next_cursor) break;
    cursor = data.next_cursor;
  }

  return { pages };
}

async function fetchBlockChildren(blockId: string, notionKey: string): Promise<NotionBlock[]> {
  const blocks: NotionBlock[] = [];
  let cursor: string | undefined = undefined;
  let guard = 0;

  while (guard < 4) {
    guard++;
    const url = new URL(`https://api.notion.com/v1/blocks/${blockId}/children`);
    url.searchParams.set('page_size', '100');
    if (cursor) url.searchParams.set('start_cursor', cursor);

    const res = await fetch(url.toString(), { headers: notionHeaders(notionKey) });
    if (!res.ok) break;
    const data = (await res.json()) as {
      results?: NotionBlock[];
      has_more?: boolean;
      next_cursor?: string;
    };
    if (Array.isArray(data.results)) blocks.push(...data.results);
    if (!data.has_more || !data.next_cursor) break;
    cursor = data.next_cursor;
  }

  return blocks;
}

function blockToLine(block: NotionBlock): string {
  const b = block[block.type] as { rich_text?: RichTextItem[] } | undefined;
  const text = extractPlainText(b?.rich_text).trim();
  if (!text) return '';
  if (block.type === 'bulleted_list_item' || block.type === 'numbered_list_item') {
    return `• ${text}`;
  }
  return text;
}

function isNoiseToggleHeading(text: string): boolean {
  const t = text.trim();
  if (!t) return true;
  if (/^\d{4}-\d{2}-\d{2}\s+.*(untitled|內文|草稿)/i.test(t)) return true;
  if (/^(untitled|原文|內文|解說(\(自學手冊\))?)$/i.test(t)) return true;
  return false;
}

async function collectTextRecursively(
  blocks: NotionBlock[],
  notionKey: string,
  depth = 0
): Promise<string[]> {
  const lines: string[] = [];
  for (const blk of blocks) {
    const line = blockToLine(blk);
    const skipSelf = blk.type === 'toggle' && isNoiseToggleHeading(line);
    if (line && !skipSelf) lines.push(line);
    if (blk.has_children && depth < 2) {
      const children = await fetchBlockChildren(blk.id, notionKey);
      const childLines = await collectTextRecursively(children, notionKey, depth + 1);
      lines.push(...childLines);
    }
  }
  return lines;
}

function buildSearchTokens(category: string, rawValue: string): string[] {
  const v = rawValue.trim();
  const lower = v.toLowerCase();
  const tokens: string[] = [v];

  if (category === 'Profile') {
    const m = v.match(/(\d)\s*\/\s*(\d)/);
    if (m) tokens.unshift(`${m[1]}/${m[2]}`);
  } else if (category === 'Type') {
    if (lower.includes('manifesting generator') || v.includes('顯示生產') || v.includes('顯示建造')) {
      tokens.unshift('manifesting generator', '顯示生產者', '顯示建造者');
    } else if (lower.includes('generator') || v.includes('生產') || v.includes('建造')) {
      tokens.unshift('generator', '生產者', '建造者');
    } else if (lower.includes('manifestor') || v.includes('顯示')) {
      tokens.unshift('manifestor', '顯示者', '發起者');
    } else if (lower.includes('projector') || v.includes('投射')) {
      tokens.unshift('projector', '投射者', '引導者');
    } else if (lower.includes('reflector') || v.includes('反映')) {
      tokens.unshift('reflector', '反映者', '反映鏡');
    }
  } else if (category === 'Authority') {
    if (lower.includes('emotional') || v.includes('情緒')) tokens.push('emotional', '情緒');
    if (lower.includes('sacral') || v.includes('薦骨')) tokens.push('sacral', '薦骨');
    if (lower.includes('splenic') || v.includes('直覺') || v.includes('脾')) tokens.push('splenic', '直覺');
    if (lower.includes('ego') || v.includes('意志力')) tokens.push('ego', '意志力');
    if (lower.includes('self') || v.includes('自我')) tokens.push('self', '自我投射');
    if (lower.includes('mental') || lower.includes('environment') || v.includes('環境')) {
      tokens.push('mental', 'environmental', '環境', '無內在');
    }
    if (lower.includes('lunar') || v.includes('月亮')) tokens.push('lunar', '月亮');
  } else if (category === 'Definition') {
    if (lower.includes('quadruple') || v.includes('四分')) tokens.push('quadruple', '四分');
    else if (lower.includes('triple') || v.includes('三分')) tokens.push('triple', '三分');
    else if (lower.includes('single') || v.includes('單一')) tokens.push('single', '單一');
    else if (lower.includes('split') || v.includes('二分')) tokens.push('split', '二分');
    else if (lower.includes('no') || v.includes('無')) tokens.push('no definition', '無定義');
  } else if (category === 'Variables') {
    // 例：PLR DLL｜... → 取前段四箭頭代碼
    const code = v.split(/[｜|]/)[0]?.trim() || v;
    tokens.unshift(code);
    const m = code.match(/P([LR])([LR])\s*D([LR])([LR])/i);
    if (m) {
      // 常見四箭頭表示法：PLR DLL、DRR PRL、LRRL 等
      tokens.push(`P${m[1]}${m[2]}D${m[3]}${m[4]}`);
      tokens.push(`D${m[3]}${m[4]}P${m[1]}${m[2]}`);
      tokens.push(`${m[3]}${m[4]}${m[1]}${m[2]}`);
    }
  } else if (category === 'Incarnation Cross') {
    // 抽出 4 個閘門編號（例如 "(37/40 | 5/35)" → "37-40-5-35"）優先精準比對 Notion 標題
    const gm = v.match(/(\d+)\s*\/\s*(\d+)\s*\|\s*(\d+)\s*\/\s*(\d+)/);
    if (gm) {
      tokens.unshift(`${gm[1]}-${gm[2]}-${gm[3]}-${gm[4]}`);
    }
    // 去掉括號內的閘門編號，只留主名稱也加入比對
    const stripped = v.replace(/[（(][^）)]*[）)]/g, '').trim();
    if (stripped && stripped !== v) tokens.push(stripped);
  } else if (category === 'Center') {
    if (lower.includes('head') || v.includes('頂')) tokens.push('head', '頂輪', '頭頂');
    if (lower.includes('ajna') || v.includes('邏輯') || v.includes('眉心')) tokens.push('ajna', '邏輯', '眉心');
    if (lower.includes('throat') || v.includes('喉嚨')) tokens.push('throat', '喉嚨');
    if (lower.includes('g') || v.includes('自我')) tokens.push('g center', 'g中心', '自我中心', 'g');
    if (lower.includes('ego') || lower.includes('heart') || v.includes('意志力') || v.includes('心臟')) {
      tokens.push('heart', 'ego', '意志力', '心臟');
    }
    if (lower.includes('sacral') || v.includes('薦骨')) tokens.push('sacral', '薦骨');
    if (lower.includes('spleen') || lower.includes('splenic') || v.includes('直覺') || v.includes('脾')) {
      tokens.push('spleen', 'splenic', '直覺', '脾臟');
    }
    if (lower.includes('solar') || v.includes('情緒')) tokens.push('solar plexus', '情緒');
    if (lower.includes('root') || v.includes('根部')) tokens.push('root', '根部');
  } else if (category === 'Channel') {
    const m = v.match(/(\d+)\s*[-/]\s*(\d+)/);
    if (m) {
      const a = String(Number(m[1]));
      const b = String(Number(m[2]));
      const a0 = a.padStart(2, '0');
      const b0 = b.padStart(2, '0');
      tokens.unshift(`${a}-${b}`, `${b}-${a}`, `${a0}-${b0}`, `${b0}-${a0}`);
    }
  } else if (category === 'Gate') {
    const m = v.match(/(\d+)/);
    if (m) {
      tokens.unshift(`gate ${m[1]}`, `${m[1]}閘門`, `${m[1]}號閘門`, m[1]);
    }
  } else if (category === 'Planet') {
    const planetAlias: Record<string, string[]> = {
      sun: ['sun', '太陽'],
      earth: ['earth', '地球'],
      'north node': ['north node', '北交點', '北交'],
      'south node': ['south node', '南交點', '南交'],
      moon: ['moon', '月亮'],
      mercury: ['mercury', '水星'],
      venus: ['venus', '金星'],
      mars: ['mars', '火星'],
      jupiter: ['jupiter', '木星'],
      saturn: ['saturn', '土星'],
      uranus: ['uranus', '天王星'],
      neptune: ['neptune', '海王星'],
      pluto: ['pluto', '冥王星'],
      chiron: ['chiron', '凱龍'],
      lilith: ['lilith', '莉莉絲'],
    };
    for (const [k, aliases] of Object.entries(planetAlias)) {
      if (lower.includes(k) || aliases.some((a) => v.includes(a))) {
        tokens.unshift(...aliases);
      }
    }
  }

  return Array.from(new Set(tokens.filter(Boolean)));
}

function matchBestPage(
  pages: Array<Record<string, unknown>>,
  category: string,
  rawValue: string
): Record<string, unknown> | null {
  const tokens = buildSearchTokens(category, rawValue);
  const normTokens = tokens.map(normalize).filter(Boolean);

  // Type 特例：避免 "Generator" 誤中 "Manifesting Generator"
  const isPureGenerator =
    category === 'Type' &&
    rawValue.toLowerCase().includes('generator') &&
    !rawValue.toLowerCase().includes('manifesting');

  // Gate 特例：用精準數字邊界比對，避免 "Gate 1" 誤中 "Gate 10" 或 "Gate 61"
  const gateNumMatch = category === 'Gate' ? rawValue.match(/(\d+)/) : null;
  const targetGateNum = gateNumMatch ? gateNumMatch[1] : '';

  let best: { page: Record<string, unknown>; score: number } | null = null;

  for (const page of pages) {
    const title = getPageTitle(page);
    if (!title) continue;
    const normTitle = normalize(title);

    if (
      isPureGenerator &&
      (normTitle.includes('manifesting') || normTitle.includes('顯示'))
    ) {
      continue;
    }

    if (category === 'Gate' && targetGateNum) {
      // 支援前導零（如 "01 Self-Expression"～"09 Focus"）與非數字邊界精準比對
      const exactNumRegex = new RegExp(`(^|[^0-9])0?${targetGateNum}([^0-9]|$)`);
      if (exactNumRegex.test(title.trim())) {
        const startsWithNum = new RegExp(`^(gate\\s*)?0?${targetGateNum}([^0-9]|$)`, 'i').test(title.trim());
        const score = startsWithNum ? 120 : 90;
        if (!best || score > best.score) best = { page, score };
      }
      continue;
    }

    if (category === 'AminoAcid') {
      const ringProp = getPageTextProperty(page, 'Ring of ... 之環');
      const normRing = normalize(ringProp);
      let aScore = 0;
      for (let i = 0; i < normTokens.length; i++) {
        const tk = normTokens[i];
        if (!tk) continue;
        if (normTitle === tk || (normRing && normRing === tk)) {
          aScore = Math.max(aScore, 110);
        } else if (normTitle.includes(tk) || tk.includes(normTitle)) {
          aScore = Math.max(aScore, 80);
        } else if (normRing && (normRing.includes(tk) || tk.includes(normRing))) {
          aScore = Math.max(aScore, 95);
        }
      }
      if (aScore > 0 && (!best || aScore > best.score)) {
        best = { page, score: aScore };
      }
      continue;
    }

    let score = 0;
    for (let i = 0; i < normTokens.length; i++) {
      const tk = normTokens[i];
      if (!tk) continue;
      const weight = i === 0 ? 10 : 6;
      if (normTitle === tk) {
        score = Math.max(score, 100 + weight);
      } else if (normTitle.startsWith(tk)) {
        score = Math.max(score, 70 + weight);
      } else if (normTitle.includes(tk) || tk.includes(normTitle)) {
        score = Math.max(score, 45 + weight);
      }
    }

    if (score > 0 && (!best || score > best.score)) {
      best = { page, score };
    }
  }

  return best ? best.page : null;
}

async function handleRootToggleGet(value: string, notionKey: string) {
  const blocks = await fetchBlockChildren(ROOT_PAGE_ID, notionKey);
  if (blocks.length === 0) {
    return {
      ok: true,
      found: false,
      needsConnection: true,
      title: value,
      tagline: '',
      properties: [],
      content: '',
      pageId: ROOT_PAGE_ID,
      toggleBlockId: '',
    };
  }

  const normVal = normalize(value);
  for (const blk of blocks) {
    if (blk.type !== 'toggle') continue;
    const head = blockToLine(blk);
    const normHead = normalize(head);
    if (normHead && (normHead.includes(normVal) || normVal.includes(normHead))) {
      const children = blk.has_children ? await fetchBlockChildren(blk.id, notionKey) : [];
      const lines = await collectTextRecursively(children, notionKey);
      return {
        ok: true,
        found: true,
        title: head || value,
        tagline: '',
        properties: [],
        content: lines.join('\n\n'),
        pageId: ROOT_PAGE_ID,
        toggleBlockId: blk.id,
      };
    }
  }

  return {
    ok: true,
    found: false,
    title: value,
    tagline: '',
    properties: [],
    content: '',
    pageId: ROOT_PAGE_ID,
    toggleBlockId: '',
  };
}

async function handleVariablesGet(value: string, notionKey: string) {
  // 情況 A：四箭頭總代碼（例如 "PRR DLR" / "PLR DLL"）→ 查詢「十六變量」資料庫，僅回傳該動物名稱與專屬說明
  const codeMatch = value.match(/P([LR])([LR])\s*D([LR])([LR])/i);
  if (codeMatch) {
    const pCode = `P${codeMatch[1].toUpperCase()}${codeMatch[2].toUpperCase()}`;
    const dCode = `D${codeMatch[3].toUpperCase()}${codeMatch[4].toUpperCase()}`;
    const fullCode = `${pCode} ${dCode}`;
    const { pages, error, status } = await queryAllDatabasePages(CATEGORY_DB_MAP.Variables16, notionKey);
    if (error) {
      return { ok: true, found: false, needsConnection: status === 404 || status === 403, errorHint: error, title: value, tagline: '', properties: [], content: '', pageId: '', toggleBlockId: '' };
    }
    const matched =
      pages.find((p) => normalize(getPageTitle(p)).includes(normalize(fullCode))) ||
      pages.find((p) => getPageTitle(p).toUpperCase().includes(dCode));
    if (!matched) {
      return { ok: true, found: false, title: value, tagline: '', properties: [], content: '', pageId: '', toggleBlockId: '' };
    }
    const pageId = String(matched.id || '');
    const propsObj = (matched.properties || {}) as Record<string, Record<string, unknown>>;

    // 精準找出對應 pCode（如 PRR）的動物名稱欄位與說明欄位，過濾其他三個動物
    let animalName = '';
    let animalDesc = '';
    for (const [k, prop] of Object.entries(propsObj)) {
      if (!k.toUpperCase().startsWith(pCode)) continue;
      const val = formatPropertyValue(prop);
      if (!val) continue;
      if (k.includes('說明')) {
        animalDesc = val;
      } else {
        animalName = val;
      }
    }

    return {
      ok: true,
      found: true,
      title: animalName ? `${fullCode} · ${animalName}` : fullCode,
      tagline: '',
      properties: [],
      content: animalDesc,
      pageId,
      toggleBlockId: '',
    };
  }

  // 情況 B：單一箭頭值（例如 "吸收 L 5.2.5" → 位置=左上, Color=5, Tone=2, Base=5）
  const arrowMatch = value.match(/(吸收|消化|環境|動機|視角|觀點)\s*([LR])\s*(\d)\.(\d)\.(\d)/i);
  if (arrowMatch) {
    const labelZh = arrowMatch[1];
    const dir = arrowMatch[2].toUpperCase();
    const colorNum = Number(arrowMatch[3]);
    const toneNum = Number(arrowMatch[4]);
    const baseNum = Number(arrowMatch[5]);
    const notionPos = ARROW_LABEL_TO_NOTION_POS[labelZh] || '';

    const { pages, error, status } = await queryAllDatabasePages(CATEGORY_DB_MAP.Variables, notionKey);
    if (error) {
      return { ok: true, found: false, needsConnection: status === 404 || status === 403, errorHint: error, title: value, tagline: '', properties: [], content: '', pageId: '', toggleBlockId: '' };
    }

    const posPages = pages.filter((p) => getPageTextProperty(p, '箭頭位置') === notionPos);
    const colorPage = posPages.find((p) => new RegExp(`^C${colorNum}\\b`, 'i').test(getPageTitle(p).trim()));
    const tonePage = posPages.find((p) => /^Tone\b/i.test(getPageTitle(p).trim()));

    const isUnconsciousSide = notionPos === '左上' || notionPos === '左下';
    const toneSourcePageId = isUnconsciousSide ? UNCONSCIOUS_TONE_PAGE_ID : CONSCIOUS_TONE_PAGE_ID;
    const toneTag = await fetchToneLabelFromPage(toneSourcePageId, toneNum, notionKey);

    const colorPageId = colorPage ? String(colorPage.id || '') : '';
    const colorTitle = colorPage ? getPageTitle(colorPage).trim() : `C${colorNum}`;
    const properties = colorPage ? await extractPageProperties(colorPage, 'Variables', notionKey) : [];

    const sections: string[] = [];
    if (colorPageId) {
      const cBlocks = await fetchBlockChildren(colorPageId, notionKey);
      const cLines = await collectTextRecursively(cBlocks, notionKey);
      if (cLines.length > 0) {
        sections.push(`【Color｜${colorTitle}】\n${cLines.join('\n\n')}`);
      }
    }
    if (tonePage) {
      const tBlocks = await fetchBlockChildren(String(tonePage.id || ''), notionKey);
      const tLines = await collectTextRecursively(tBlocks, notionKey);
      if (tLines.length > 0) {
        sections.push(`【Tone｜${toneTag}（${notionPos}）】\n${tLines.join('\n\n')}`);
      }
    }

    return {
      ok: true,
      found: Boolean(colorPage || tonePage),
      title: `${labelZh} ${dir} · ${colorTitle} · ${toneTag}`,
      tagline: '',
      properties,
      content: sections.join('\n\n────────\n\n').trim(),
      pageId: colorPageId,
      toggleBlockId: '',
    };
  }

  return null;
}

async function handleZenModeGet(value: string, notionKey: string) {
  const blocks = await fetchBlockChildren(ROOT_PAGE_ID, notionKey);
  if (blocks.length === 0) {
    return {
      ok: true,
      found: false,
      needsConnection: true,
      title: value,
      tagline: '',
      content: '',
      pageId: ROOT_PAGE_ID,
      toggleBlockId: '',
    };
  }

  const lower = value.toLowerCase();
  const wantDo = lower.includes('to do') || value.includes('執行');
  const wantBe = lower.includes('to be') || lower.includes('wait') || value.includes('臨在') || value.includes('等候');

  for (const blk of blocks) {
    if (blk.type !== 'toggle') continue;
    const head = blockToLine(blk);
    const headLow = head.toLowerCase();
    const matched =
      (wantDo && (headLow.includes('to do') || head.includes('執行'))) ||
      (wantBe && (headLow.includes('to be') || head.includes('臨在') || head.includes('等候')));
    if (matched) {
      const children = blk.has_children ? await fetchBlockChildren(blk.id, notionKey) : [];
      const lines = await collectTextRecursively(children, notionKey);
      return {
        ok: true,
        found: true,
        title: head || value,
        tagline: '',
        content: lines.join('\n\n'),
        pageId: ROOT_PAGE_ID,
        toggleBlockId: blk.id,
      };
    }
  }

  return {
    ok: true,
    found: false,
    title: value,
    tagline: '',
    content: '',
    pageId: ROOT_PAGE_ID,
    toggleBlockId: '',
  };
}

function toParagraphBlocks(text: string) {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  return lines.map((line) => ({
    object: 'block',
    type: 'paragraph',
    paragraph: {
      rich_text: [{ type: 'text', text: { content: line.slice(0, 1900) } }],
    },
  }));
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  try {
    const notionKey = Deno.env.get('NOTION_API_KEY');
    if (!notionKey) {
      return jsonRes({ ok: false, error: '未設定 NOTION_API_KEY' }, 500);
    }

    const body = (await req.json()) as {
      action?: 'get' | 'save' | 'save-property' | 'save-journal';
      category?: string;
      value?: string;
      pageId?: string;
      toggleBlockId?: string;
      content?: string;
      propKey?: string;
      propType?: string;
      propValue?: string;
      journalText?: string;
    };

    const action = body.action || 'get';

    // ==================== ACTION: SAVE-JOURNAL ====================
    if (action === 'save-journal') {
      const pageId = (body.pageId || '').trim();
      const text = (body.journalText || '').trim();
      if (!pageId || !text) {
        return jsonRes({ ok: false, error: '缺少 Notion 頁面 ID 或覺察日記內容' }, 400);
      }
      const today = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
      const appendRes = await fetch(`https://api.notion.com/v1/blocks/${pageId}/children`, {
        method: 'PATCH',
        headers: notionHeaders(notionKey),
        body: JSON.stringify({
          children: [
            { object: 'block', type: 'divider', divider: {} },
            {
              object: 'block',
              type: 'heading_3',
              heading_3: {
                rich_text: [{ type: 'text', text: { content: `我的實驗/體驗（${today}）` } }],
              },
            },
            ...toParagraphBlocks(text),
          ],
        }),
      });
      if (!appendRes.ok) {
        const txt = await appendRes.text();
        return jsonRes({ ok: false, error: `寫入 Notion 覺察日記失敗：${txt}` }, appendRes.status);
      }
      return jsonRes({ ok: true });
    }

    // ==================== ACTION: SAVE-PROPERTY ====================
    if (action === 'save-property') {
      const pageId = (body.pageId || '').trim();
      const propKey = (body.propKey || '').trim();
      const propType = (body.propType || 'rich_text').trim();
      const rawVal = (body.propValue ?? '').trim();

      if (!pageId || !propKey) {
        return jsonRes({ ok: false, error: '缺少 pageId 或 propKey' }, 400);
      }

      let propPayload: Record<string, unknown>;
      if (propType === 'number') {
        const num = rawVal === '' ? null : Number(rawVal);
        if (num !== null && Number.isNaN(num)) {
          return jsonRes({ ok: false, error: '此屬性須輸入數字' }, 400);
        }
        propPayload = { number: num };
      } else if (propType === 'url') {
        propPayload = { url: rawVal || null };
      } else if (propType === 'select') {
        propPayload = { select: rawVal ? { name: rawVal } : null };
      } else if (propType === 'multi_select') {
        const items = rawVal
          ? rawVal
              .split(/[、,，]/)
              .map((s) => s.trim())
              .filter(Boolean)
              .map((name) => ({ name }))
          : [];
        propPayload = { multi_select: items };
      } else {
        propPayload = {
          rich_text: rawVal ? [{ type: 'text', text: { content: rawVal.slice(0, 1900) } }] : [],
        };
      }

      const patchRes = await fetch(`https://api.notion.com/v1/pages/${pageId}`, {
        method: 'PATCH',
        headers: notionHeaders(notionKey),
        body: JSON.stringify({
          properties: {
            [propKey]: propPayload,
          },
        }),
      });

      if (!patchRes.ok) {
        const txt = await patchRes.text();
        return jsonRes({ ok: false, error: `回存屬性失敗：${txt}` }, patchRes.status);
      }

      return jsonRes({ ok: true, propKey, value: rawVal });
    }

    const category = (body.category || '').trim();
    const value = (body.value || '').trim();

    if (!category || !value) {
      return jsonRes({ ok: false, error: '缺少 category 或 value' }, 400);
    }

    // ==================== ACTION: GET ====================
    if (action === 'get') {
      if (category === 'Zen HD Mode') {
        const res = await handleZenModeGet(value, notionKey);
        return jsonRes(res);
      }

      if (category === 'Concept') {
        const res = await handleRootToggleGet(value, notionKey);
        return jsonRes(res);
      }

      if (category === 'Variables') {
        const vRes = await handleVariablesGet(value, notionKey);
        if (vRes) return jsonRes(vRes);
      }

      const dbId = CATEGORY_DB_MAP[category];
      if (!dbId) {
        return jsonRes({ ok: false, error: `不支援的屬性分類：${category}` }, 400);
      }

      const { pages, error, status } = await queryAllDatabasePages(dbId, notionKey);
      if (error) {
        const needsConnection = status === 404 || status === 403;
        return jsonRes({
          ok: true,
          found: false,
          needsConnection,
          errorHint: needsConnection
            ? 'Notion 整合尚未授權存取「人類設計資料庫」，請至該頁面右上角「⋯ → 連結 (Connections)」加入整合。'
            : error,
          title: value,
          tagline: '',
          content: '',
          pageId: '',
          toggleBlockId: '',
        });
      }

      // 星體支援區分無意識（Design::）與意識（Personality::），差 88° 視為各自獨立卡片
      let planetSide: 'design' | 'personality' | undefined;
      let lookupValue = value;
      if (category === 'Planet') {
        if (/^Design::/i.test(value)) {
          planetSide = 'design';
          lookupValue = value.replace(/^Design::/i, '').trim();
        } else if (/^Personality::/i.test(value)) {
          planetSide = 'personality';
          lookupValue = value.replace(/^Personality::/i, '').trim();
        }
      }

      const matchedPage = matchBestPage(pages, category, lookupValue);
      if (!matchedPage) {
        return jsonRes({
          ok: true,
          found: false,
          title: value,
          tagline: '',
          content: '',
          pageId: '',
          toggleBlockId: '',
        });
      }

      const pageId = String(matchedPage.id || '');
      const rawTitle = getPageTitle(matchedPage) || lookupValue;
      const title =
        category === 'Planet' && planetSide
          ? `${planetSide === 'design' ? '無意識/設計' : '意識/個性'} · ${rawTitle}`
          : rawTitle;
      const tagline =
        category === 'Profile' ? getPageTextProperty(matchedPage, '人類設計 Lifestyle') : '';
      const properties = await extractPageProperties(matchedPage, category, notionKey, planetSide);

      // 抓取 Page Body：
      // - Incarnation Cross：優先抓「Love Your Human Design」區段（含底下「原文」toggle 內所有段落）
      // - 其他屬性：優先抓「解說(自學手冊)」toggle 區塊
      const topBlocks = await fetchBlockChildren(pageId, notionKey);
      let toggleBlockId = '';
      let contentLines: string[] = [];

      if (category === 'Incarnation Cross') {
        const lyhdIdx = topBlocks.findIndex((blk) =>
          blockToLine(blk).toLowerCase().includes('love your human design')
        );
        if (lyhdIdx !== -1) {
          const lyhdBlock = topBlocks[lyhdIdx];
          if (lyhdBlock.type === 'toggle') {
            toggleBlockId = lyhdBlock.id;
            if (lyhdBlock.has_children) {
              const children = await fetchBlockChildren(lyhdBlock.id, notionKey);
              contentLines = await collectTextRecursively(children, notionKey);
            }
          } else {
            // 收集該 heading 之後、直到下一個 divider 或 heading_* 之間的所有內容
            const sectionBlocks: NotionBlock[] = [];
            for (let i = lyhdIdx + 1; i < topBlocks.length; i++) {
              const blk = topBlocks[i];
              if (
                blk.type === 'divider' ||
                blk.type === 'heading_1' ||
                blk.type === 'heading_2' ||
                blk.type === 'heading_3'
              ) {
                break;
              }
              sectionBlocks.push(blk);
            }
            // 若區段內有 toggle（例如「原文」），記住其 blockId 方便寫回，並展開收集子段落（跳過「原文」標籤本身）
            for (const sblk of sectionBlocks) {
              if (sblk.type === 'toggle') {
                if (!toggleBlockId) toggleBlockId = sblk.id;
                if (sblk.has_children) {
                  const children = await fetchBlockChildren(sblk.id, notionKey);
                  const childLines = await collectTextRecursively(children, notionKey);
                  contentLines.push(...childLines);
                }
              } else {
                const line = blockToLine(sblk);
                if (line) contentLines.push(line);
                if (sblk.has_children) {
                  const children = await fetchBlockChildren(sblk.id, notionKey);
                  const childLines = await collectTextRecursively(children, notionKey);
                  contentLines.push(...childLines);
                }
              }
            }
          }
        }
      }

      if (contentLines.length === 0 && category !== 'Incarnation Cross') {
        // 星體卡片若有指定側別，優先找專屬「無意識/設計解說」或「意識/個性解說」折疊塊
        const sideToggle =
          category === 'Planet' && planetSide
            ? topBlocks.find((blk) => {
                if (blk.type !== 'toggle') return false;
                const head = blockToLine(blk);
                return planetSide === 'design'
                  ? head.includes('無意識') || head.includes('設計')
                  : (head.includes('意識') && !head.includes('無意識')) || head.includes('個性');
              })
            : undefined;

        const manualToggle =
          sideToggle ||
          topBlocks.find((blk) => {
            if (blk.type !== 'toggle') return false;
            const head = blockToLine(blk);
            return head.includes('解說') && head.includes('自學手冊');
          });

        if (manualToggle) {
          toggleBlockId = manualToggle.id;
          if (manualToggle.has_children) {
            const children = await fetchBlockChildren(manualToggle.id, notionKey);
            contentLines = await collectTextRecursively(children, notionKey);
          }
        } else {
          // 若無「解說(自學手冊)」折疊塊，先嘗試找任意標題含「解說」的 toggle，否則抓整個 Page Body 文字
          const anyExplainToggle = topBlocks.find((blk) => {
            if (blk.type !== 'toggle') return false;
            return blockToLine(blk).includes('解說');
          });
          if (anyExplainToggle) {
            toggleBlockId = anyExplainToggle.id;
            if (anyExplainToggle.has_children) {
              const children = await fetchBlockChildren(anyExplainToggle.id, notionKey);
              contentLines = await collectTextRecursively(children, notionKey);
            }
          } else {
            contentLines = await collectTextRecursively(topBlocks, notionKey);
          }
        }
      }

      let finalContent = contentLines.join('\n\n').trim();

      // 胺基酸卡片：若 Notion 內文尚空，自動提供淺顯易懂的生理＋能量白話解說
      if (category === 'AminoAcid' && !finalContent) {
        finalContent = lookupAminoAcidExplain(title || value);
      }

      // 閘門卡片：嚴格依序由上到下呈現「生理對應 → 胺基酸 → 密碼子環（與 Page Body 內文）」，Source 統一於卡片底部呈現
      if (category === 'Gate') {
        const physItem = properties.find((p) => p.key === '生理對應選用');
        const aminoItem = properties.find((p) => p.key === '胺基酸');
        const topSections: string[] = [];
        if (physItem?.value) {
          const physPlain = lookupPhysiologyExplain(physItem.value);
          if (physPlain) {
            topSections.push(`【生理對應｜${physItem.value}】\n${physPlain}。`);
          }
        }
        if (aminoItem?.value) {
          const aminoPlain = lookupAminoAcidExplain(aminoItem.value);
          if (aminoPlain) {
            topSections.push(`【胺基酸｜${aminoItem.value}】\n${aminoPlain}`);
          }
        }
        // 移除 Page Body 內文末尾重複的純文字 Source 行（改由卡片底部統一可點 Source 區塊顯示）
        const cleanedBody = finalContent
          .replace(/\n*Source:\s*Gene Keys Codon Rings[^\n]*/gi, '')
          .trim();
        if (cleanedBody) {
          topSections.push(cleanedBody);
        }
        finalContent = topSections.join('\n\n────────\n\n');
      }

      return jsonRes({
        ok: true,
        found: true,
        title,
        tagline,
        properties,
        content: finalContent,
        pageId,
        toggleBlockId,
      });
    }

    // ==================== ACTION: SAVE ====================
    if (action === 'save') {
      const content = (body.content || '').trim();
      if (!content) {
        return jsonRes({ ok: false, error: '請先輸入要寫回 Notion 的內文' }, 400);
      }

      const paragraphs = toParagraphBlocks(content);
      let targetToggleId = body.toggleBlockId || '';
      let targetPageId = body.pageId || '';

      // 1. 已有 toggleBlockId：直接把段落追加進「解說(自學手冊)」折疊區塊內
      if (targetToggleId) {
        const res = await fetch(`https://api.notion.com/v1/blocks/${targetToggleId}/children`, {
          method: 'PATCH',
          headers: notionHeaders(notionKey),
          body: JSON.stringify({ children: paragraphs }),
        });
        if (!res.ok) {
          const txt = await res.text();
          return jsonRes({ ok: false, error: `寫回 Notion 失敗：${txt}` }, res.status);
        }
        return jsonRes({ ok: true, pageId: targetPageId, toggleBlockId: targetToggleId, content });
      }

      // 2. 已有 pageId 但尚未有對應折疊區塊：建立折疊區塊並填入段落
      if (targetPageId) {
        const toggleTitle =
          category === 'Zen HD Mode' || category === 'Concept'
            ? value
            : category === 'Planet' && /^Design::/i.test(value)
              ? '無意識/設計解說'
              : category === 'Planet' && /^Personality::/i.test(value)
                ? '意識/個性解說'
                : '解說(自學手冊)';
        const res = await fetch(`https://api.notion.com/v1/blocks/${targetPageId}/children`, {
          method: 'PATCH',
          headers: notionHeaders(notionKey),
          body: JSON.stringify({
            children: [
              {
                object: 'block',
                type: 'toggle',
                toggle: {
                  rich_text: [{ type: 'text', text: { content: toggleTitle } }],
                  children: paragraphs,
                },
              },
            ],
          }),
        });
        if (!res.ok) {
          const txt = await res.text();
          return jsonRes({ ok: false, error: `寫回 Notion 頁面失敗：${txt}` }, res.status);
        }
        const data = (await res.json()) as { results?: Array<{ id?: string }> };
        targetToggleId = data.results?.[0]?.id || '';
        return jsonRes({ ok: true, pageId: targetPageId, toggleBlockId: targetToggleId, content });
      }

      // 3. 連對應頁面都沒有：在對應子資料庫建立新頁面並建立「解說(自學手冊)」折疊區塊
      const dbId = CATEGORY_DB_MAP[category];
      if (!dbId) {
        return jsonRes({ ok: false, error: '找不到對應的 Notion 資料庫可寫回' }, 400);
      }

      const dbRes = await fetch(`https://api.notion.com/v1/databases/${dbId}`, {
        headers: notionHeaders(notionKey),
      });
      if (!dbRes.ok) {
        const txt = await dbRes.text();
        return jsonRes(
          {
            ok: false,
            error:
              dbRes.status === 404 || dbRes.status === 403
                ? 'Notion 整合尚未授權存取「人類設計資料庫」，請先至該頁面右上角「⋯ → 連結 (Connections)」加入整合。'
                : `讀取資料庫結構失敗：${txt}`,
          },
          dbRes.status
        );
      }
      const dbSchema = (await dbRes.json()) as Record<string, unknown>;
      const titleKey = getTitlePropertyKey(dbSchema);

      const createRes = await fetch('https://api.notion.com/v1/pages', {
        method: 'POST',
        headers: notionHeaders(notionKey),
        body: JSON.stringify({
          parent: { database_id: dbId },
          properties: {
            [titleKey]: {
              title: [{ type: 'text', text: { content: value } }],
            },
          },
          children: [
            {
              object: 'block',
              type: 'toggle',
              toggle: {
                rich_text: [{ type: 'text', text: { content: '解說(自學手冊)' } }],
                children: paragraphs,
              },
            },
          ],
        }),
      });

      if (!createRes.ok) {
        const txt = await createRes.text();
        return jsonRes({ ok: false, error: `建立 Notion 頁面失敗：${txt}` }, createRes.status);
      }

      const created = (await createRes.json()) as { id?: string };
      targetPageId = created.id || '';
      return jsonRes({ ok: true, pageId: targetPageId, toggleBlockId: '', content });
    }

    return jsonRes({ ok: false, error: `未知的 action：${action}` }, 400);
  } catch (err) {
    return jsonRes(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      500
    );
  }
});
