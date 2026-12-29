import { CenterId, CHANNELS, GATE_BY_NUMBER } from './mandalaData';

export type CircuitGroupName = '個體迴路' | '集體迴路' | '家族迴路' | '特殊';
export type SubCircuitName =
  | '個體-領悟'
  | '個體-定位'
  | '集體-理性'
  | '集體-體驗'
  | '家族-合作'
  | '家族-守護'
  | '整合通道'
  | '特殊-神秘'
  | '特殊-物質'
  | '特殊-創意';

export interface DrawerMenuItem {
  id: string;
  label: string;
  category: 'Circuit' | 'Channel';
  value: string;
  displayValue: string;
  siblingChannels?: string[];
  highlightGates: number[];
  highlightCenters: CenterId[];
}

/** 36 條通道對應之大迴路與子電路（嚴格對齊 Notion「七、通道一覽」與「八、迴路與電路」） */
const CHANNEL_SUBCIRCUIT_MAP: Record<string, { group: CircuitGroupName; sub: SubCircuitName }> = {
  // 個體-領悟（Knowing）
  '61-24': { group: '個體迴路', sub: '個體-領悟' },
  '43-23': { group: '個體迴路', sub: '個體-領悟' },
  '1-8': { group: '個體迴路', sub: '個體-領悟' },
  '2-14': { group: '個體迴路', sub: '個體-領悟' },
  '3-60': { group: '個體迴路', sub: '個體-領悟' },
  '28-38': { group: '個體迴路', sub: '個體-領悟' },
  '39-55': { group: '個體迴路', sub: '個體-領悟' },
  '12-22': { group: '個體迴路', sub: '個體-領悟' },
  '20-57': { group: '個體迴路', sub: '個體-領悟' },
  // 個體-定位（Centering）
  '25-51': { group: '個體迴路', sub: '個體-定位' },
  '10-34': { group: '個體迴路', sub: '個體-定位' },
  // 整合通道（4 條純整合通道：10-20、10-57、20-34、34-57）
  '10-20': { group: '個體迴路', sub: '整合通道' },
  '10-57': { group: '個體迴路', sub: '整合通道' },
  '20-34': { group: '個體迴路', sub: '整合通道' },
  '34-57': { group: '個體迴路', sub: '整合通道' },
  // 集體-理性（Logic / Understanding）
  '63-4': { group: '集體迴路', sub: '集體-理性' },
  '17-62': { group: '集體迴路', sub: '集體-理性' },
  '16-48': { group: '集體迴路', sub: '集體-理性' },
  '7-31': { group: '集體迴路', sub: '集體-理性' },
  '5-15': { group: '集體迴路', sub: '集體-理性' },
  '9-52': { group: '集體迴路', sub: '集體-理性' },
  '18-58': { group: '集體迴路', sub: '集體-理性' },
  // 集體-體驗（Abstract / Sensing）
  '64-47': { group: '集體迴路', sub: '集體-體驗' },
  '11-56': { group: '集體迴路', sub: '集體-體驗' },
  '35-36': { group: '集體迴路', sub: '集體-體驗' },
  '13-33': { group: '集體迴路', sub: '集體-體驗' },
  '29-46': { group: '集體迴路', sub: '集體-體驗' },
  '42-53': { group: '集體迴路', sub: '集體-體驗' },
  '30-41': { group: '集體迴路', sub: '集體-體驗' },
  // 家族-合作（Ego）
  '21-45': { group: '家族迴路', sub: '家族-合作' },
  '26-44': { group: '家族迴路', sub: '家族-合作' },
  '37-40': { group: '家族迴路', sub: '家族-合作' },
  '19-49': { group: '家族迴路', sub: '家族-合作' },
  '32-54': { group: '家族迴路', sub: '家族-合作' },
  // 家族-守護（Defense）
  '6-59': { group: '家族迴路', sub: '家族-守護' },
  '27-50': { group: '家族迴路', sub: '家族-守護' },
};

export type SpecialCircuitId = 'mystical' | 'material' | 'creative';

/** 三組跨迴路特殊電路／通道（獨立於標準 36 條主歸屬表，避免重複 key） */
export const SPECIAL_CIRCUIT_META: Record<
  SpecialCircuitId,
  {
    id: SpecialCircuitId;
    label: string;
    sub: SubCircuitName;
    notionTitle: string;
    channels: Array<[number, number]>;
  }
> = {
  mystical: {
    id: 'mystical',
    label: '神秘',
    sub: '特殊-神秘',
    notionTitle: '神秘電路',
    channels: [
      [19, 49],
      [37, 40],
      [51, 25],
      [10, 20],
    ],
  },
  material: {
    id: 'material',
    label: '物質',
    sub: '特殊-物質',
    notionTitle: '物質電路',
    channels: [
      [54, 32],
      [44, 26],
      [21, 45],
    ],
  },
  creative: {
    id: 'creative',
    label: '創意',
    sub: '特殊-創意',
    notionTitle: '創意通道',
    channels: [
      [1, 8],
      [6, 59],
      [10, 57],
      [16, 48],
      [25, 51],
      [36, 35],
      [44, 26],
    ],
  },
};

export function getSpecialCircuitHighlight(id: SpecialCircuitId): {
  gates: number[];
  centers: CenterId[];
  notionTitle: string;
  label: string;
  sub: SubCircuitName;
} {
  const meta = SPECIAL_CIRCUIT_META[id];
  const gates = new Set<number>();
  const centers = new Set<CenterId>();
  for (const [a, b] of meta.channels) {
    gates.add(a);
    gates.add(b);
    const info = findChannelInfo(a, b);
    if (info) {
      centers.add(info.centers[0]);
      centers.add(info.centers[1]);
    }
  }
  return {
    gates: Array.from(gates),
    centers: Array.from(centers),
    notionTitle: meta.notionTitle,
    label: meta.label,
    sub: meta.sub,
  };
}

const INTEGRATION_GATES = new Set([10, 20, 34, 57]);

const INTEGRATION_CHANNELS_BY_GATE: Record<number, Array<[number, number]>> = {
  10: [
    [10, 20],
    [10, 34],
    [10, 57],
  ],
  20: [
    [10, 20],
    [34, 20],
    [57, 20],
  ],
  34: [
    [10, 34],
    [20, 34],
    [57, 34],
  ],
  57: [
    [10, 57],
    [20, 57],
    [34, 57],
  ],
};

function findChannelMeta(a: number, b: number) {
  return CHANNEL_SUBCIRCUIT_MAP[`${a}-${b}`] || CHANNEL_SUBCIRCUIT_MAP[`${b}-${a}`];
}

function findChannelInfo(a: number, b: number) {
  return CHANNELS.find(
    (ch) => (ch.gates[0] === a && ch.gates[1] === b) || (ch.gates[0] === b && ch.gates[1] === a)
  );
}

function collectByGroup(group: CircuitGroupName): { gates: number[]; centers: CenterId[] } {
  const gates = new Set<number>();
  const centers = new Set<CenterId>();
  for (const ch of CHANNELS) {
    const meta = findChannelMeta(ch.gates[0], ch.gates[1]);
    if (meta?.group === group) {
      gates.add(ch.gates[0]);
      gates.add(ch.gates[1]);
      centers.add(ch.centers[0]);
      centers.add(ch.centers[1]);
    }
  }
  return { gates: Array.from(gates), centers: Array.from(centers) };
}

function collectBySub(sub: SubCircuitName): { gates: number[]; centers: CenterId[] } {
  const gates = new Set<number>();
  const centers = new Set<CenterId>();
  for (const ch of CHANNELS) {
    const meta = findChannelMeta(ch.gates[0], ch.gates[1]);
    if (meta?.sub === sub) {
      gates.add(ch.gates[0]);
      gates.add(ch.gates[1]);
      centers.add(ch.centers[0]);
      centers.add(ch.centers[1]);
    }
  }
  return { gates: Array.from(gates), centers: Array.from(centers) };
}

/**
 * 依據在人體圖上點擊的通道閘門編號，產生 5 層（整合通道）或 3 層（一般通道）奶油色抽屜選單項目，
 * 每一項皆預先附帶該層涵蓋的全部閘門與經過的能量中心，供游標／手指滑動時即時金色發光高亮。
 */
export function buildChannelDrawerItems(gateNum: number): DrawerMenuItem[] {
  // 整合通道（10 / 20 / 34 / 57）：5 層（大迴路 → 整合通道 → 該閘門連出的 3 條通道）
  if (INTEGRATION_GATES.has(gateNum)) {
    const groupData = collectByGroup('個體迴路');
    const subData = collectBySub('整合通道');
    const pairs = INTEGRATION_CHANNELS_BY_GATE[gateNum];
    const siblingCodes = pairs.map(([a, b]) => {
      const info = findChannelInfo(a, b);
      return info ? `${info.gates[0]}-${info.gates[1]}` : `${a}-${b}`;
    });

    const channelItems: DrawerMenuItem[] = pairs.map(([a, b]) => {
      const info = findChannelInfo(a, b);
      const canonical = info ? `${info.gates[0]}-${info.gates[1]}` : `${a}-${b}`;
      return {
        id: `ch-${canonical}`,
        label: `${a}-${b}`,
        category: 'Channel',
        value: canonical,
        displayValue: `Channel ${canonical}`,
        siblingChannels: siblingCodes,
        highlightGates: [a, b],
        highlightCenters: info ? [...info.centers] : [],
      };
    });

    return [
      {
        id: 'grp-個體迴路',
        label: '個體迴路',
        category: 'Circuit',
        value: '個體迴路',
        displayValue: '個體迴路',
        highlightGates: groupData.gates,
        highlightCenters: groupData.centers,
      },
      {
        id: 'sub-整合通道',
        label: '整合通道',
        category: 'Circuit',
        value: '整合通道',
        displayValue: '整合通道',
        highlightGates: subData.gates,
        highlightCenters: subData.centers,
      },
      ...channelItems,
    ];
  }

  // 一般 32 條通道：3 層（大迴路 → 子電路 → 該通道）
  const ch = CHANNELS.find((c) => c.gates[0] === gateNum || c.gates[1] === gateNum);
  if (!ch) return [];
  const meta = findChannelMeta(ch.gates[0], ch.gates[1]);
  if (!meta) return [];

  const groupData = collectByGroup(meta.group);
  const subData = collectBySub(meta.sub);
  const canonical = `${ch.gates[0]}-${ch.gates[1]}`;

  return [
    {
      id: `grp-${meta.group}`,
      label: meta.group,
      category: 'Circuit',
      value: meta.group,
      displayValue: meta.group,
      highlightGates: groupData.gates,
      highlightCenters: groupData.centers,
    },
    {
      id: `sub-${meta.sub}`,
      label: meta.sub,
      category: 'Circuit',
      value: meta.sub,
      displayValue: meta.sub,
      highlightGates: subData.gates,
      highlightCenters: subData.centers,
    },
    {
      id: `ch-${canonical}`,
      label: canonical,
      category: 'Channel',
      value: canonical,
      displayValue: `Channel ${canonical}`,
      highlightGates: [...ch.gates],
      highlightCenters: [...ch.centers],
    },
  ];
}

export type LayerPresetCategory = 'special' | 'channelType' | 'gateTheme';

export type LayerPresetId =
  | 'incarnation-cross'
  | 'mystical'
  | 'material'
  | 'creative'
  | 'generative'
  | 'manifested'
  | 'projected'
  | 'gates-of-love'
  | 'role-gates'
  | 'melancholy-gates'
  | 'gk-wisdom'
  | 'gk-love'
  | 'gk-power'
  | 'root-cravings';

export interface LayerPresetDef {
  id: LayerPresetId;
  category: LayerPresetCategory;
  label: string;
  description: string;
  specialCircuitId?: SpecialCircuitId;
  gates?: number[];
  /** 若為 true，只強調閘門圓圈（不連帶高亮整個能量中心），適合跨多中心的閘門分組 */
  circleFocus?: boolean;
}

const MANIFESTED_CHANNEL_KEYS = new Set(['21-45', '45-21', '12-22', '22-12', '35-36', '36-35']);

function collectChannelsGatesAndCenters(predicate: (ch: (typeof CHANNELS)[number]) => boolean) {
  const gates = new Set<number>();
  const centers = new Set<CenterId>();
  for (const ch of CHANNELS) {
    if (!predicate(ch)) continue;
    gates.add(ch.gates[0]);
    gates.add(ch.gates[1]);
    centers.add(ch.centers[0]);
    centers.add(ch.centers[1]);
  }
  return { gates: Array.from(gates), centers: Array.from(centers) };
}

export const LAYER_PRESETS: ReadonlyArray<LayerPresetDef> = [
  // 1. 核心與特殊電路
  { id: 'incarnation-cross', category: 'special', label: '人生主題', description: '意識與無意識太陽／地球四個閘門' },
  { id: 'mystical', category: 'special', label: '神秘電路', description: '19-49、37-40、25-51、10-20', specialCircuitId: 'mystical' },
  { id: 'material', category: 'special', label: '物質電路', description: '32-54、26-44、21-45', specialCircuitId: 'material' },
  { id: 'creative', category: 'special', label: '創意通道', description: '1-8、6-59、10-57、16-48、25-51、35-36、26-44', specialCircuitId: 'creative' },

  // 2. 通道能量類型
  { id: 'generative', category: 'channelType', label: '產生型', description: '所有連接薦骨中心的產生型通道' },
  { id: 'manifested', category: 'channelType', label: '顯化型', description: '21-45、12-22、35-36 三條顯化型通道' },
  { id: 'projected', category: 'channelType', label: '投射型', description: '其餘全部投射型通道' },

  // 3. 進階閘門主題分組
  {
    id: 'gates-of-love',
    category: 'gateTheme',
    label: '愛的十個閘門',
    description: '超越之愛 10/15/25/46 ＋ 世俗之愛 10/28/40/41/44/55/58',
    gates: [10, 15, 25, 46, 28, 40, 41, 44, 55, 58],
    circleFocus: true,
  },
  {
    id: 'role-gates',
    category: 'gateTheme',
    label: '8 角色閘門',
    description: '10/7/13/1（G 中心）＋ 59/27/6/50（人生角色原型）',
    gates: [10, 7, 13, 1, 59, 27, 6, 50],
    circleFocus: true,
  },
  {
    id: 'melancholy-gates',
    category: 'gateTheme',
    label: '個體憂鬱',
    description: '個體迴路全體 22 個閘門（突變前的化學憂鬱）',
    gates: [1, 2, 3, 8, 10, 12, 14, 20, 22, 23, 24, 25, 28, 34, 38, 39, 43, 51, 55, 57, 60, 61],
    circleFocus: true,
  },
  {
    id: 'gk-wisdom',
    category: 'gateTheme',
    label: '三原力·智慧',
    description: 'Gene Keys Wisdom (Truth) 21 個閘門',
    gates: [4, 11, 12, 17, 18, 20, 23, 24, 26, 31, 32, 33, 35, 43, 47, 56, 57, 61, 62, 63, 64],
    circleFocus: true,
  },
  {
    id: 'gk-love',
    category: 'gateTheme',
    label: '三原力·愛',
    description: 'Gene Keys Love 21 個閘門',
    gates: [2, 6, 7, 8, 10, 13, 15, 19, 22, 25, 27, 30, 36, 37, 41, 44, 46, 48, 49, 55, 58],
    circleFocus: true,
  },
  {
    id: 'gk-power',
    category: 'gateTheme',
    label: '三原力·力量',
    description: 'Gene Keys Power (Energy) 22 個閘門',
    gates: [1, 3, 5, 9, 14, 16, 21, 28, 29, 34, 38, 39, 40, 42, 45, 50, 51, 52, 53, 54, 59, 60],
    circleFocus: true,
  },
  {
    id: 'root-cravings',
    category: 'gateTheme',
    label: '根部飲食壓力',
    description: '53 脂肪、60 碳水、52 蛋白、19 紅肉、58 鹽、41 糖',
    gates: [53, 60, 52, 19, 58, 41],
    circleFocus: true,
  },
];

export function getLayerPresetHighlight(
  id: LayerPresetId,
  incarnationCrossGates?: number[]
): { gates: number[]; centers: CenterId[]; highlightGateCircles?: number[] } {
  if (id === 'incarnation-cross') {
    const gates = Array.from(new Set(incarnationCrossGates || []));
    const centers = Array.from(
      new Set(gates.map((gn) => GATE_BY_NUMBER[gn]?.centerId).filter((c): c is CenterId => Boolean(c)))
    );
    return { gates, centers, highlightGateCircles: gates };
  }
  if (id === 'mystical' || id === 'material' || id === 'creative') {
    const sp = getSpecialCircuitHighlight(id);
    return { gates: sp.gates, centers: sp.centers };
  }
  if (id === 'generative') {
    return collectChannelsGatesAndCenters((ch) => ch.centers.includes('sacral'));
  }
  if (id === 'manifested') {
    return collectChannelsGatesAndCenters((ch) => MANIFESTED_CHANNEL_KEYS.has(`${ch.gates[0]}-${ch.gates[1]}`));
  }
  if (id === 'projected') {
    return collectChannelsGatesAndCenters(
      (ch) => !ch.centers.includes('sacral') && !MANIFESTED_CHANNEL_KEYS.has(`${ch.gates[0]}-${ch.gates[1]}`)
    );
  }
  const def = LAYER_PRESETS.find((p) => p.id === id);
  const gates = def?.gates || [];
  const centers = def?.circleFocus
    ? []
    : Array.from(
        new Set(gates.map((gn) => GATE_BY_NUMBER[gn]?.centerId).filter((c): c is CenterId => Boolean(c)))
      );
  return { gates, centers, highlightGateCircles: gates };
}
