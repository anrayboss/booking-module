import { CelestialBodyKey, PLANET_ORDER_CORE, PlanetaryActivation } from '../engine/hdCalculator';
import { PLANET_KEYWORDS } from './planetKeywords';

export type BodySystemId =
  | 'nervous'
  | 'endocrine'
  | 'digestive'
  | 'respiratory'
  | 'reproductive'
  | 'immune'
  | 'circulatory'
  | 'sensory'
  | 'urinary'
  | 'musculoskeletal';

export interface BodySystemMeta {
  id: BodySystemId;
  label: string;
  gates: number[];
  description: string;
}

/**
 * 同步自 Victor Notion「九、閘門 64 Gates」DB（collection://e0fd8e9c-9d93-4d4c-9c0f-c2fcdb343685）
 * 之「生理對應選用」屬性（完整 64 閘門 100% 對應）
 */
export const GATE_PHYSIOLOGY_MAP: Readonly<Record<number, string>> = {
  1: '肝臟左葉',
  2: '胸骨',
  3: '肚臍/肛門括約肌',
  4: '前額葉皮質 | 橫膈膜',
  5: '頂葉皮質',
  6: '腸繫膜叢 | 腰神經節',
  7: '橫膈膜',
  8: '喉 | 喉結',
  9: '脊髓',
  10: '左心耳/心室',
  11: '左眼 | 腦下垂體',
  12: '咽 | 甲狀腺',
  13: '頂下小葉 | 扁桃腺',
  14: '小腸',
  15: '肝臟右葉',
  16: '(副)甲狀腺',
  17: '右眼 | 腦下垂體',
  18: '淋巴結',
  19: '陰莖/陰道管',
  20: '延腦 | 腦幹',
  21: '竇房結 | 肺',
  22: '顏面神經',
  23: '甲狀腺',
  24: '腹側紋狀體 | 新皮質',
  25: '右心耳/心室',
  26: '胸腺',
  27: '子宮/前列腺囊',
  28: '腎臟',
  29: '陰道尾/攝護腺後筋膜',
  30: '消化',
  31: '副甲狀腺',
  32: '右杏仁核',
  33: '喉 | 甲狀腺',
  34: '迷走神經',
  35: '食道 | 甲狀腺',
  36: '臟腑經絡(腎、胰)',
  37: '背神經節',
  38: '右腎上腺',
  39: '左腎上腺',
  40: '胃',
  41: '腦脊髓液 | 腎上腺',
  42: '薦骨神經叢',
  43: '內在之耳',
  44: '鼻 | 免疫系統',
  45: '肺 | 甲狀腺',
  46: '血液',
  47: '腦幹網狀結構 | 胃',
  48: '骨髓 | 淋巴',
  49: '肥大細胞',
  50: '細胞凋亡 | 免疫系統',
  51: '膽囊',
  52: '攝護腺 | 會陰',
  53: '泌尿生殖隔膜',
  54: '尾椎骨',
  55: '背神經節',
  56: '氣管 | 副甲狀腺',
  57: '左杏仁核',
  58: '會陰',
  59: '卵巢/睪丸',
  60: '結腸',
  61: '松果體',
  62: '甲狀腺',
  63: 'vmPFC | 松果體',
  64: '松果體',
};

/** 依現代醫學常用人體系統分組之 64 閘門生理對應 */
export const BODY_SYSTEM_GROUPS: ReadonlyArray<BodySystemMeta> = [
  {
    id: 'nervous',
    label: '神經系統',
    gates: [4, 5, 6, 9, 13, 20, 22, 24, 32, 34, 37, 41, 42, 47, 55, 57, 63],
    description: '大腦皮質、杏仁核、腦幹、脊髓、迷走神經與自律神經節',
  },
  {
    id: 'endocrine',
    label: '內分泌系統',
    gates: [11, 12, 16, 17, 23, 26, 31, 33, 35, 36, 38, 39, 41, 45, 56, 59, 61, 62, 63, 64],
    description: '松果體、腦下垂體、甲狀腺、副甲狀腺、胸腺、腎上腺、胰與性腺',
  },
  {
    id: 'digestive',
    label: '消化系統',
    gates: [1, 3, 12, 14, 15, 30, 35, 36, 40, 47, 51, 60],
    description: '咽、食道、胃、小腸、結腸、肝臟、膽囊、胰與消化道括約肌',
  },
  {
    id: 'respiratory',
    label: '呼吸系統',
    gates: [4, 7, 8, 12, 21, 33, 44, 45, 56],
    description: '鼻、咽、喉、氣管、肺與橫膈膜',
  },
  {
    id: 'reproductive',
    label: '生殖系統',
    gates: [19, 27, 29, 52, 53, 58, 59],
    description: '卵巢/睪丸、子宮/前列腺、陰道/陰莖、會陰與骨盆底隔膜',
  },
  {
    id: 'immune',
    label: '免疫淋巴系統',
    gates: [13, 18, 26, 44, 48, 49, 50],
    description: '扁桃腺、淋巴結、胸腺、骨髓、肥大細胞與免疫凋亡防線',
  },
  {
    id: 'circulatory',
    label: '循環系統',
    gates: [10, 21, 25, 46],
    description: '心耳/心室、竇房結與血液循環',
  },
  {
    id: 'sensory',
    label: '感覺器官',
    gates: [11, 17, 43, 44],
    description: '左眼、右眼、內耳與鼻腔嗅覺',
  },
  {
    id: 'urinary',
    label: '泌尿系統',
    gates: [28, 36, 53],
    description: '腎臟與泌尿生殖隔膜',
  },
  {
    id: 'musculoskeletal',
    label: '骨骼肌肉系統',
    gates: [2, 4, 7, 48, 54],
    description: '胸骨、尾椎骨、骨髓與橫膈膜肌群',
  },
];

const GATE_TO_SYSTEMS: Record<number, BodySystemMeta[]> = {};
for (let g = 1; g <= 64; g++) {
  GATE_TO_SYSTEMS[g] = BODY_SYSTEM_GROUPS.filter((sys) => sys.gates.includes(g));
}

export interface HealthVulnerabilityRow {
  index: string; // '01' ~ '13'
  sideLabel: '紅';
  body: CelestialBodyKey;
  planetZh: string;
  gate: number;
  line: number;
  physiology: string;
  systems: BodySystemMeta[];
}

export interface HealthSystemStat {
  system: BodySystemMeta;
  count: number;
}

export interface HealthVulnerabilityAnalysis {
  rows: HealthVulnerabilityRow[];
  systemStats: HealthSystemStat[];
  top3: HealthSystemStat[];
}

/**
 * 依據 Notion「健康弱點分析表-空白」（249ae6b59702803198e1d044b9444fab）規則：
 * 取無意識／設計側（紅）13 顆核心星體（太陽→冥王星），對應 64 閘門「生理對應選用」，
 * 並統計各人體系統出現次數由多到少排序，產出前三多摘要（XX系統(N) > XX系統(N) > XX系統(N)）。
 */
export function computeHealthVulnerabilities(
  designPlanets: Record<CelestialBodyKey, PlanetaryActivation>,
  options?: { includeNodes?: boolean; includeChiron?: boolean }
): HealthVulnerabilityAnalysis {
  const includeNodes = options?.includeNodes ?? true;
  const includeChiron = options?.includeChiron ?? false;
  const activeBodies: CelestialBodyKey[] = PLANET_ORDER_CORE.filter(
    (b) => includeNodes || (b !== 'North Node' && b !== 'South Node')
  );
  if (includeChiron && designPlanets.Chiron) {
    activeBodies.push('Chiron');
  }

  const counts = new Map<BodySystemId, number>();
  const rows: HealthVulnerabilityRow[] = activeBodies.map((body, idx) => {
    const act = designPlanets[body];
    const gate = act.gate;
    const systems = GATE_TO_SYSTEMS[gate] || [];
    for (const sys of systems) {
      counts.set(sys.id, (counts.get(sys.id) || 0) + 1);
    }
    return {
      index: String(idx + 1).padStart(2, '0'),
      sideLabel: '紅',
      body,
      planetZh: PLANET_KEYWORDS[body]?.zhName || body,
      gate,
      line: act.line,
      physiology: GATE_PHYSIOLOGY_MAP[gate] || '—',
      systems,
    };
  });

  const systemStats: HealthSystemStat[] = BODY_SYSTEM_GROUPS.map((sys) => ({
    system: sys,
    count: counts.get(sys.id) || 0,
  }))
    .filter((s) => s.count > 0)
    .sort((a, b) => b.count - a.count);

  return {
    rows,
    systemStats,
    top3: systemStats.slice(0, 3),
  };
}
