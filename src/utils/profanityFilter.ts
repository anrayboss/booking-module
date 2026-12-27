/**
 * 惡意留言／髒字過濾工具
 * 適用於預約表單「想問的問題」與「1 分鐘體驗回饋」送出前檢查。
 */

export const PROFANITY_BLOCK_MESSAGE = '我們對任何留言都虛心受教，除了惡意留言外';

/** 中文與拆字類禁用詞（去除空白與零寬字元後進行子字串比對） */
const CJK_BANNED_TERMS: readonly string[] = [
  '白癡',
  '廢物',
  '沒用',
  '垃圾',
  '拉基',
  '去死',
  '死一死',
  '滾蛋',
  '蛋雕',
  '亂搞',
  '丟臉',
  '黑市',
  '下三濫',
  '醜',
  '笨',
  '不推',
  '檢舉',
  '封鎖',
  '投訴',
  '抗議',
  '王八',
  '可悲',
  '可笑',
  '廢到笑',
  '狗屎',
  '大便',
  '北七',
  '智障',
  '製丈',
  '製杖',
  '犯賤',
  '販劍',
  '販箭',
  '賤',
  '貝戈戈',
  '米田共',
  '豬狗不如',
  '狗娘',
  '渣',
  '廢',
  '遜',
  '婊',
  '妓',
  '女表',
  '女支',
  '白口乞',
  '土立土及',
  '水查',
  '水表',
  '肉便器',
];

/** 外文（英／德）禁用詞（以獨立詞邊界比對，避免誤殺如 optimist、badminton 等正常單字） */
const LATIN_BANNED_TERMS: readonly string[] = [
  'useless',
  'nonsense',
  'shit',
  'trash',
  'idiot',
  'dumb',
  'ugly',
  'bitch',
  'bad',
  'worse',
  'scheisse',
  'scheiße',
  'fuck',
  'schlecht',
  'mist',
  'damn',
  'abysaml',
  'abysmal',
  'appalling',
  'dreadful',
  'waful',
  'awful',
  'terrible',
  'rubbish',
  'poor',
];

/** 數字諧音禁用詞（須為獨立數字詞，避免誤殺如 1987 年、380 元） */
const NUMERIC_BANNED_TERMS: readonly string[] = ['74', '38', '87'];

/** 白名單語境：比對前先濾除人類圖正常術語（如 38號、38閘門、28-38 通道）避免誤殺 */
const WHITELIST_PATTERNS: readonly RegExp[] = [
  /38\s*(?:號閘門|號|閘門|通道)/gi,
  /(?:閘門|gate|通道)\s*38/gi,
  /(?:38\s*[-–—/]\s*28|28\s*[-–—/]\s*38)/g,
];

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const LATIN_REGEX = new RegExp(
  `(?<![a-zA-Z0-9ß])(?:${LATIN_BANNED_TERMS.map(escapeRegex).join('|')})(?![a-zA-Z0-9ß])`,
  'i'
);

const NUMERIC_REGEX = new RegExp(
  `(?<![0-9])(?:${NUMERIC_BANNED_TERMS.map(escapeRegex).join('|')})(?![0-9])`
);

/**
 * 檢查輸入文字是否包含惡意字詞
 */
export function containsProfanity(raw: string): boolean {
  if (!raw || !raw.trim()) return false;

  // NFKC 正規化（全形轉半形、相容字統一）並移除零寬隱藏字元
  let normalized = raw.normalize('NFKC').replace(/[\u200B-\u200D\uFEFF]/g, '');

  // 先濾除白名單正常語境（例如 38號 / 38閘門 / 28-38 通道）
  for (const pattern of WHITELIST_PATTERNS) {
    normalized = normalized.replace(pattern, ' ');
  }

  // 1. 外文與獨立數字詞邊界比對
  if (LATIN_REGEX.test(normalized) || NUMERIC_REGEX.test(normalized)) {
    return true;
  }

  // 2. 中文與拆字類去除穿插空白後比對（防「白 癡」「肉 便 器」繞過）
  const compact = normalized.replace(/\s+/g, '');
  for (const term of CJK_BANNED_TERMS) {
    if (compact.includes(term)) {
      return true;
    }
  }

  return false;
}
