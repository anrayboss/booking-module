import { CenterId, ChannelInfo, CHANNELS } from '../data/mandalaData';
import { DerivedBodygraphProps, GateActivationStatus } from './hdCalculator';

/** 依 Victor Notion「二十、合圖 Composite」之通道互動分類與正體中文術語 */
export type CompositeChannelKind = 'electromagnetic' | 'companionship' | 'dominance' | 'compromise';

export interface CompositeChannelItem {
  channel: ChannelInfo;
  code: string;
  kind: CompositeChannelKind;
  kindZh: string;
  kindEn: string;
  /** 主導／妥協角色標記（例如「A 主導」「B 妥協」） */
  ownerNote?: string;
}

export interface CompositeRelationshipTheme {
  ratio: string;
  lifestyleTitle: string;
  marketTitle: string;
  enTitle: string;
}

export interface CompositeAnalysisResult {
  /** 合併後之 2D 人體圖衍生資料（d 側 = A 的啟動閘門、p 側 = B 的啟動閘門，直接驅動 BodyGraph2DChart） */
  mergedDerived: DerivedBodygraphProps;
  definedCount: number;
  openCount: number;
  theme: CompositeRelationshipTheme;
  channels: CompositeChannelItem[];
  counts: Record<CompositeChannelKind, number>;
}

const KIND_LABELS: Record<CompositeChannelKind, { zh: string; en: string }> = {
  electromagnetic: { zh: '火花', en: 'Electromagnetic' },
  companionship: { zh: '友誼', en: 'Companionship' },
  dominance: { zh: '主導', en: 'Dominance' },
  compromise: { zh: '妥協', en: 'Compromise' },
};

/** 依 Victor Notion「二十、合圖 Composite」之關係主題對照表 */
export function resolveRelationshipTheme(definedCount: number): CompositeRelationshipTheme {
  const openCount = Math.max(0, 9 - definedCount);
  const ratio = `${definedCount}-${openCount}`;
  if (definedCount === 9) {
    return { ratio, lifestyleTitle: '量子糾纏、相愛相殺', marketTitle: '無處可去', enTitle: 'Nowhere To Go' };
  }
  if (definedCount === 8) {
    return { ratio, lifestyleTitle: '恰到好處、共同遊樂', marketTitle: '有些樂趣', enTitle: 'Have Some Fun' };
  }
  if (definedCount === 7) {
    return { ratio, lifestyleTitle: '一起努力經營關係', marketTitle: '有功課要做', enTitle: 'Work To Do' };
  }
  if (definedCount === 6) {
    return { ratio, lifestyleTitle: '自由玩耍', marketTitle: '不如自由', enTitle: 'Better To Be Free' };
  }
  return { ratio, lifestyleTitle: '無限可能', marketTitle: '不再有關係', enTitle: 'Not A Relationship Anymore' };
}

function computeConnectedComponents(definedCenters: CenterId[], activeChannels: ChannelInfo[]): number {
  if (definedCenters.length === 0) return 0;
  const adj = new Map<CenterId, Set<CenterId>>();
  definedCenters.forEach((c) => adj.set(c, new Set()));
  for (const ch of activeChannels) {
    adj.get(ch.centers[0])?.add(ch.centers[1]);
    adj.get(ch.centers[1])?.add(ch.centers[0]);
  }
  const visited = new Set<CenterId>();
  let comps = 0;
  for (const c of definedCenters) {
    if (visited.has(c)) continue;
    comps++;
    const q: CenterId[] = [c];
    visited.add(c);
    while (q.length > 0) {
      const cur = q.shift()!;
      for (const nxt of adj.get(cur) || []) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          q.push(nxt);
        }
      }
    }
  }
  return comps;
}

function computeCompositeDefinition(comps: number): string {
  if (comps === 0) return 'No Definition';
  if (comps === 1) return 'Single Definition';
  if (comps === 2) return 'Split Definition';
  if (comps === 3) return 'Triple Split Definition';
  return 'Quadruple Split Definition';
}

/**
 * 合併 A 盤與 B 盤（適用於「本命＋回歸合盤」與「雙人合盤」）：
 * - 在合併圖中以 d 側代表 A 盤啟動閘門（橘色）、p 側代表 B 盤啟動閘門（深墨色），雙方共有則雙色並列。
 * - 自動判讀每條接通通道的火花／友誼／主導／妥協互動關係與中心比例關係主題。
 */
export function analyzeCompositeCharts(
  chartA: DerivedBodygraphProps,
  chartB: DerivedBodygraphProps,
  labelA = 'A',
  labelB = 'B'
): CompositeAnalysisResult {
  const gatesA = new Set(chartA.activeGates);
  const gatesB = new Set(chartB.activeGates);
  const unionGates = new Set<number>([...gatesA, ...gatesB]);

  const gateStatus: Record<number, GateActivationStatus> = {};
  unionGates.forEach((g) => {
    gateStatus[g] = { d: gatesA.has(g), p: gatesB.has(g) };
  });

  const activeChannels: ChannelInfo[] = [];
  const definedCenterSet = new Set<CenterId>();
  const classified: CompositeChannelItem[] = [];
  const counts: Record<CompositeChannelKind, number> = {
    electromagnetic: 0,
    companionship: 0,
    dominance: 0,
    compromise: 0,
  };

  for (const ch of CHANNELS) {
    const [g1, g2] = ch.gates;
    const a1 = gatesA.has(g1);
    const a2 = gatesA.has(g2);
    const b1 = gatesB.has(g1);
    const b2 = gatesB.has(g2);

    const aHasFull = a1 && a2;
    const bHasFull = b1 && b2;
    const aHasAny = a1 || a2;
    const bHasAny = b1 || b2;
    const unionHasFull = (a1 || b1) && (a2 || b2);

    if (!unionHasFull) continue;

    activeChannels.push(ch);
    definedCenterSet.add(ch.centers[0]);
    definedCenterSet.add(ch.centers[1]);

    let kind: CompositeChannelKind;
    let ownerNote: string | undefined;

    if (aHasFull && bHasFull) {
      kind = 'companionship';
    } else if (!aHasFull && !bHasFull) {
      kind = 'electromagnetic';
    } else if (aHasFull && !bHasAny) {
      kind = 'dominance';
      ownerNote = `${labelA} 主導`;
    } else if (bHasFull && !aHasAny) {
      kind = 'dominance';
      ownerNote = `${labelB} 主導`;
    } else if (aHasFull && bHasAny) {
      kind = 'compromise';
      ownerNote = `${labelA} 主導 · ${labelB} 妥協`;
    } else {
      kind = 'compromise';
      ownerNote = `${labelB} 主導 · ${labelA} 妥協`;
    }

    counts[kind]++;
    classified.push({
      channel: ch,
      code: `${g1}-${g2}`,
      kind,
      kindZh: KIND_LABELS[kind].zh,
      kindEn: KIND_LABELS[kind].en,
      ownerNote,
    });
  }

  const definedCenters = Array.from(definedCenterSet);
  const comps = computeConnectedComponents(definedCenters, activeChannels);
  const definedCount = definedCenters.length;
  const openCount = 9 - definedCount;

  const mergedDerived: DerivedBodygraphProps = {
    ...chartA,
    Definition: computeCompositeDefinition(comps),
    activeGates: Array.from(unionGates).sort((a, b) => a - b),
    gateStatus,
    activeChannels,
    definedCenters,
  };

  return {
    mergedDerived,
    definedCount,
    openCount,
    theme: resolveRelationshipTheme(definedCount),
    channels: classified,
    counts,
  };
}
