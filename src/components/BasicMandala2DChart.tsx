import { useMemo, useRef, useState } from 'react';
import { CenterId, CHANNELS, GATE_BY_NUMBER, MANDALA_GATES, QuadrantId } from '../data/mandalaData';
import { buildChannelDrawerItems, SpecialCircuitId } from '../data/channelCircuits';
import {
  CelestialBodyKey,
  DerivedBodygraphProps,
  getMandalaPlanetList,
  isAngleBody,
  PLANET_SYMBOLS,
  PlanetaryActivation,
} from '../engine/hdCalculator';
import { BodyGraph2DChart, BodyGraphHighlight, CenterHoverMode, ChartElementClick } from './BodyGraph2DChart';
import { PLANET_GLYPH_PATHS } from './PlanetGlyph';
import { pickRandomGlowColor } from '../utils/glowPalette';

const PLANET_DISPLAY_ZH: Partial<Record<CelestialBodyKey, string>> = {
  Sun: 'Sun 太陽',
  Earth: 'Earth 地球',
  'North Node': 'North Node 北交點',
  'South Node': 'South Node 南交點',
  Moon: 'Moon 月亮',
  Mercury: 'Mercury 水星',
  Venus: 'Venus 金星',
  Mars: 'Mars 火星',
  Jupiter: 'Jupiter 木星',
  Saturn: 'Saturn 土星',
  Uranus: 'Uranus 天王星',
  Neptune: 'Neptune 海王星',
  Pluto: 'Pluto 冥王星',
  Chiron: 'Chiron 凱龍',
  Lilith: 'Lilith 莉莉絲',
};

const ANGLE_SUP_MAP: Partial<Record<CelestialBodyKey, [string, string]>> = {
  ASC: ['A', 'SC'],
  DSC: ['D', 'SC'],
  MC: ['M', 'C'],
  IC: ['I', 'C'],
};

/** 純向量 12 星座天文符號（零系統 Emoji），順序對齊 Rave Mandala */
const ZODIAC_RING: ReadonlyArray<{ name: string; path: string }> = [
  { name: '水瓶', path: 'M-5,-2 L-3,-4 L-1,-2 L1,-4 L3,-2 L5,-4 M-5,2 L-3,0 L-1,2 L1,0 L3,2 L5,0' },
  { name: '雙魚', path: 'M-4,-5 C-1,-2 -1,2 -4,5 M4,-5 C1,-2 1,2 4,5 M-5,0 L5,0' },
  { name: '牡羊', path: 'M-5,-2 C-5,-5.5 -1,-5.5 0,-1 C1,-5.5 5,-5.5 5,-2 M0,-1 L0,5' },
  { name: '金牛', path: 'M-4,-5 C-3,-2 3,-2 4,-5 M0,-2 A3.4,3.4 0 1,0 0,4.8 A3.4,3.4 0 1,0 0,-2' },
  { name: '雙子', path: 'M-5,-5 Q0,-3 5,-5 M-5,5 Q0,3 5,5 M-2.2,-4 L-2.2,4 M2.2,-4 L2.2,4' },
  { name: '巨蟹', path: 'M-3.5,-2.5 A1.8,1.8 0 1,0 -3.5,-2.49 M-3.5,-4.3 C1,-4.3 4,-2.5 5,0 M3.5,2.5 A1.8,1.8 0 1,0 3.5,2.49 M3.5,4.3 C-1,4.3 -4,2.5 -5,0' },
  { name: '獅子', path: 'M-3.2,2.2 A2,2 0 1,0 -3.2,2.19 M-1.5,1 C-1.5,-4 3.5,-5 3.5,-1 C3.5,2 1.5,4.5 3.8,4.8' },
  { name: '處女', path: 'M-5,-4 L-5,3 M-5,-2 C-5,-4.5 -2,-4.5 -2,-2 L-2,3 M-2,-2 C-2,-4.5 1,-4.5 1,-2 L1,3 C1,4.8 3.5,4.5 4.8,2 M1,-1 C4,-3.5 5.2,-1 2.2,4.5' },
  { name: '天秤', path: 'M-5,3.5 L5,3.5 M-5,1 L-2.2,1 A2.6,2.6 0 1,1 2.2,1 L5,1' },
  { name: '天蠍', path: 'M-5,-4 L-5,3 M-5,-2 C-5,-4.5 -2,-4.5 -2,-2 L-2,3 M-2,-2 C-2,-4.5 1,-4.5 1,-2 L1,2.5 C1,4.5 3.2,4.5 4.5,3 M3,2 L4.8,3 L3.6,4.8' },
  { name: '射手', path: 'M-4.5,4.5 L4.5,-4.5 M0.5,-4.5 L4.5,-4.5 L4.5,-0.5 M-2.8,-0.2 L0.2,2.8' },
  { name: '摩羯', path: 'M-5,-4 L-2.5,3 L0.5,-2.5 C2,-4.5 4.5,-3 3.5,0 C2.5,2.5 0.5,4 3.8,4.5 C5.2,4.5 5.2,1.5 3,2' },
];

const CX = 500;
const CY = 500;
const R_HEX_CENTER = 470;
const R_QUAD_OUTER = 442;
const R_QUAD_INNER = 412;
const R_LINE_BAND_OUTER = 412;
const R_LINE_BAND_INNER = 398;
const R_GATE_INNER = 356;
// 宮位圈厚度由 46 縮小 1/4 至 34（356 → 322），讓出更多半徑空間給中央星體與人體圖
const R_ZODIAC_INNER = 322;
const R_PLANET_START = 305;
const R_PLANET_STEP = 19;
const R_INNER_RING = 186;
const SECTOR_RAD = (Math.PI * 2) / 64;
const LINE_RAD = SECTOR_RAD / 6;

/** 同步元宇宙（hd-metaverse-proto/src/data/sceneConfig.json）四象限與閘門環數字配色 */
const QUADRANT_RING_META: ReadonlyArray<{
  id: QuadrantId;
  startWheelFloat: number;
  label: string;
  notionValue: string;
  fill: string;
  textColor: string;
}> = [
  { id: 'initiation', startWheelFloat: 1.5, label: 'I. 開創 Initiation', notionValue: 'I. 開創 Initiation', fill: 'rgba(166, 52, 42, 0.10)', textColor: '#a6342a' },
  { id: 'civilization', startWheelFloat: 17.5, label: 'II. 文明 Civilization', notionValue: 'II. 文明 Civilization', fill: 'rgba(63, 115, 55, 0.10)', textColor: '#3f7337' },
  { id: 'duality', startWheelFloat: 33.5, label: 'III. 二元 Duality', notionValue: 'III. 二元 Duality', fill: 'rgba(163, 93, 30, 0.10)', textColor: '#a35d1e' },
  { id: 'mutation', startWheelFloat: 49.5, label: 'IV. 突變 Mutation', notionValue: 'IV. 突變 Mutation', fill: 'rgba(36, 72, 107, 0.10)', textColor: '#24486b' },
];

const QUAD_NUM_COLOR: Record<QuadrantId, string> = {
  initiation: '#a6342a',
  civilization: '#3f7337',
  duality: '#a35d1e',
  mutation: '#24486b',
};

/** 預先計算 12 星座各涵蓋的 5～6 個閘門（以 64 閘門環角區間交集判定） */
const ZODIAC_GATES_MAP: number[][] = ZODIAC_RING.map((_, i) => {
  const zStart = i * (64 / 12) - 5 / 6;
  const zEnd = (i + 1) * (64 / 12) - 5 / 6;
  const hits: number[] = [];
  for (const g of MANDALA_GATES) {
    // 檢查 gate [idx - 0.5, idx + 0.5] 與 [zStart, zEnd] 在 mod 64 圓周上是否重疊
    for (const shift of [-64, 0, 64]) {
      const gs = g.wheelIndex - 0.5 + shift;
      const ge = g.wheelIndex + 0.5 + shift;
      if (ge > zStart + 0.01 && gs < zEnd - 0.01) {
        hits.push(g.gate);
        break;
      }
    }
  }
  return hits;
});

/** 預先計算四象限各涵蓋的 16 個閘門 */
const QUADRANT_GATES_MAP: Record<QuadrantId, number[]> = {
  initiation: MANDALA_GATES.filter((g) => g.quadrant === 'initiation').map((g) => g.gate),
  civilization: MANDALA_GATES.filter((g) => g.quadrant === 'civilization').map((g) => g.gate),
  duality: MANDALA_GATES.filter((g) => g.quadrant === 'duality').map((g) => g.gate),
  mutation: MANDALA_GATES.filter((g) => g.quadrant === 'mutation').map((g) => g.gate),
};

interface MandalaOuterHl {
  radialGates: number[];
  zodiacIdx: number | null;
  quadrantId: QuadrantId | null;
  color?: string;
  bodygraphHl: BodyGraphHighlight | null;
}

const EMPTY_OUTER_HL: MandalaOuterHl = {
  radialGates: [],
  zodiacIdx: null,
  quadrantId: null,
  color: undefined,
  bodygraphHl: null,
};

function wheelIndexToSvgRad(wheelFloat: number): number {
  return -Math.PI / 2 - ((wheelFloat - 57.5) / 64) * Math.PI * 2;
}

function polar(r: number, rad: number): [number, number] {
  return [CX + Math.cos(rad) * r, CY + Math.sin(rad) * r];
}

function describeArcWedge(rInner: number, rOuter: number, startRad: number, endRad: number): string {
  const [x1, y1] = polar(rOuter, startRad);
  const [x2, y2] = polar(rOuter, endRad);
  const [x3, y3] = polar(rInner, endRad);
  const [x4, y4] = polar(rInner, startRad);
  const largeArc = Math.abs(endRad - startRad) > Math.PI ? 1 : 0;
  return `M ${x1} ${y1} A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${x2} ${y2} L ${x3} ${y3} A ${rInner} ${rInner} 0 ${largeArc} 0 ${x4} ${y4} Z`;
}

/** 繪製供 <textPath> 使用的圓弧路徑（自動依上下半圓方向翻轉，確保文字永遠正向好讀） */
function describeTextArc(r: number, startRad: number, endRad: number): string {
  const midRad = (startRad + endRad) / 2;
  const isBottomHalf = Math.sin(midRad) > 0;
  if (isBottomHalf) {
    const [x1, y1] = polar(r, endRad);
    const [x2, y2] = polar(r, startRad);
    return `M ${x1} ${y1} A ${r} ${r} 0 0 0 ${x2} ${y2}`;
  }
  const [x1, y1] = polar(r, startRad);
  const [x2, y2] = polar(r, endRad);
  return `M ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2}`;
}

export interface CompositeMandalaInput {
  labelA: string;
  labelB: string;
  designA: Record<CelestialBodyKey, PlanetaryActivation>;
  personalityA: Record<CelestialBodyKey, PlanetaryActivation>;
  designB: Record<CelestialBodyKey, PlanetaryActivation>;
  personalityB: Record<CelestialBodyKey, PlanetaryActivation>;
  gatesA: Set<number>;
  gatesB: Set<number>;
}

/**
 * 基礎 2D 曼陀羅（行星符號＋12 星座純向量環＋64 閘門數字與 6 爻定義環＋最外圈 64 易經卦象＋中央 2D 人體圖）
 * 支援單人盤（設計／個性雙色）與合盤（單軌完整 4 組星體＋人物色／雙色分半閘門）無縫切換
 */
export function BasicMandala2DChart({
  derived,
  design,
  personality,
  compositeData = null,
  mandalaDisplayMode = 'bodygraph',
  showNodes = true,
  showChiron = false,
  showLilith = false,
  showAngles = false,
  channelCardMode = 'channel',
  centerHoverMode = 'centerWithGates',
  activeSpecialCircuit = null,
  forcedHighlight = null,
  mandalaSvgRef,
  coreSvgRef,
  onElementClick,
}: {
  derived: DerivedBodygraphProps;
  design: Record<CelestialBodyKey, PlanetaryActivation>;
  personality: Record<CelestialBodyKey, PlanetaryActivation>;
  compositeData?: CompositeMandalaInput | null;
  /** 合盤曼陀羅檢視模式：'bodygraph'（顯示人體圖，單閘門 >4 星折疊為最外 1 星＋黑色 ...）｜'allPlanets'（隱藏人體圖與白漸層圓，全星體完整展開） */
  mandalaDisplayMode?: 'bodygraph' | 'allPlanets';
  showNodes?: boolean;
  showChiron?: boolean;
  showLilith?: boolean;
  showAngles?: boolean;
  channelCardMode?: 'channel' | 'subcircuit' | 'circuit';
  centerHoverMode?: CenterHoverMode;
  activeSpecialCircuit?: SpecialCircuitId | null;
  forcedHighlight?: BodyGraphHighlight | null;
  mandalaSvgRef?: React.MutableRefObject<SVGSVGElement | null>;
  coreSvgRef?: React.MutableRefObject<SVGSVGElement | null>;
  onElementClick?: (item: ChartElementClick) => void;
}) {
  const isComposite = Boolean(compositeData);
  const showAllPlanetsMode = isComposite && mandalaDisplayMode === 'allPlanets';
  const designColor = 'var(--wb-design-color, #ffa946)';
  const personalityColor = 'var(--wb-personality-color, #1e293b)';
  const compAColor = 'var(--wb-comp-a-color, #0d9488)';
  const compBColor = 'var(--wb-comp-b-color, #7c3aed)';
  const bothColor = '#7c2d12';
  const strokeColor = '#4a2c1c';
  const softStroke = 'rgba(74, 44, 28, 0.14)';

  const { activeLineMap, gatePlanetsMap } = useMemo(() => {
    const lineMap = new Map<string, { d: boolean; p: boolean }>();
    const byGate = new Map<
      number,
      Array<{ body: CelestialBodyKey; sym: string; side: 'd' | 'p'; person?: 'a' | 'b' }>
    >();
    const bodies = getMandalaPlanetList({
      nodes: showNodes,
      chiron: showChiron,
      lilith: showLilith,
      angles: showAngles,
    });

    if (compositeData) {
      // 合盤模式：單軌完整呈現 A（無意識+意識）與 B（無意識+意識）全部星體；lineMap 以 d=A, p=B 記錄人物落點
      const pushSet = (
        table: Record<CelestialBodyKey, PlanetaryActivation>,
        side: 'd' | 'p',
        person: 'a' | 'b',
        allowAngles: boolean
      ) => {
        for (const body of bodies) {
          if (!allowAngles && isAngleBody(body)) continue;
          const item = table[body];
          if (!item) continue;
          const key = `${item.gate}.${item.line}`;
          const cur = lineMap.get(key) || { d: false, p: false };
          if (person === 'a') cur.d = true;
          else cur.p = true;
          lineMap.set(key, cur);
          const arr = byGate.get(item.gate) || [];
          arr.push({ body, sym: PLANET_SYMBOLS[body], side, person });
          byGate.set(item.gate, arr);
        }
      };
      pushSet(compositeData.designA, 'd', 'a', false);
      pushSet(compositeData.personalityA, 'p', 'a', true);
      pushSet(compositeData.designB, 'd', 'b', false);
      pushSet(compositeData.personalityB, 'p', 'b', true);
      return { activeLineMap: lineMap, gatePlanetsMap: byGate };
    }

    for (const body of bodies) {
      const sym = PLANET_SYMBOLS[body];
      const dItem = design[body];
      if (dItem && !isAngleBody(body)) {
        const key = `${dItem.gate}.${dItem.line}`;
        const cur = lineMap.get(key) || { d: false, p: false };
        cur.d = true;
        lineMap.set(key, cur);
        const arr = byGate.get(dItem.gate) || [];
        arr.push({ body, sym, side: 'd' });
        byGate.set(dItem.gate, arr);
      }
      const pItem = personality[body];
      if (pItem) {
        const key = `${pItem.gate}.${pItem.line}`;
        const cur = lineMap.get(key) || { d: false, p: false };
        cur.p = true;
        lineMap.set(key, cur);
        const arr = byGate.get(pItem.gate) || [];
        arr.push({ body, sym, side: 'p' });
        byGate.set(pItem.gate, arr);
      }
    }
    return { activeLineMap: lineMap, gatePlanetsMap: byGate };
  }, [compositeData, design, personality, showNodes, showChiron, showLilith, showAngles]);

  // 凱龍已計入 derived.activeGates 故同步放射填滿；莉莉絲不計入 activeGates，只秀符號與 6 爻色塊
  const activeGateSet = useMemo(() => new Set(derived.activeGates), [derived.activeGates]);

  // 曼陀羅外環／星體 ↔ 中央人體圖 雙向 hover／長按連動狀態
  const [outerHl, setOuterHl] = useState<MandalaOuterHl>(EMPTY_OUTER_HL);
  const [coreHl, setCoreHl] = useState<BodyGraphHighlight | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressFiredRef = useRef(false);

  const hlColorDefault = 'var(--wb-glow-inner, rgb(255, 0, 0))';

  const makeTouchLongPress = (activate: () => void) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (e.pointerType !== 'touch') return;
      longPressFiredRef.current = false;
      if (longPressTimerRef.current !== null) window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = window.setTimeout(() => {
        longPressFiredRef.current = true;
        longPressTimerRef.current = null;
        activate();
      }, 260);
    },
    onPointerUp: () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
      if (longPressFiredRef.current) {
        setOuterHl(EMPTY_OUTER_HL);
      }
    },
    onPointerCancel: () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
      setOuterHl(EMPTY_OUTER_HL);
    },
  });

  const buildGateHover = (gateNum: number): MandalaOuterHl => {
    const color = pickRandomGlowColor();
    const drawer = buildChannelDrawerItems(gateNum);
    if (channelCardMode === 'circuit' && drawer[0]) {
      return {
        radialGates: drawer[0].highlightGates,
        zodiacIdx: null,
        quadrantId: null,
        color,
        bodygraphHl: {
          gates: drawer[0].highlightGates,
          centers: drawer[0].highlightCenters,
          color,
        },
      };
    }
    if (channelCardMode === 'subcircuit' && drawer[1]) {
      return {
        radialGates: drawer[1].highlightGates,
        zodiacIdx: null,
        quadrantId: null,
        color,
        bodygraphHl: {
          gates: drawer[1].highlightGates,
          centers: drawer[1].highlightCenters,
          color,
        },
      };
    }
    const ch =
      derived.activeChannels.find((c) => c.gates[0] === gateNum || c.gates[1] === gateNum) ||
      CHANNELS.find((c) => c.gates[0] === gateNum || c.gates[1] === gateNum);
    if (ch) {
      return {
        radialGates: [...ch.gates],
        zodiacIdx: null,
        quadrantId: null,
        color,
        bodygraphHl: {
          gates: [...ch.gates],
          centers: [...ch.centers],
          color,
          highlightGateCircles: [gateNum],
        },
      };
    }
    const cid = GATE_BY_NUMBER[gateNum]?.centerId;
    return {
      radialGates: [gateNum],
      zodiacIdx: null,
      quadrantId: null,
      color,
      bodygraphHl: {
        gates: [gateNum],
        centers: cid ? [cid] : [],
        color,
        highlightGateCircles: [gateNum],
      },
    };
  };

  const buildPlanetHover = (gateNum: number): MandalaOuterHl => {
    const color = pickRandomGlowColor();
    const cid = GATE_BY_NUMBER[gateNum]?.centerId;
    return {
      radialGates: [gateNum],
      zodiacIdx: null,
      quadrantId: null,
      color,
      bodygraphHl: {
        gates: [gateNum],
        centers: cid ? [cid] : [],
        color,
        highlightGateCircles: [gateNum],
      },
    };
  };

  const buildZodiacHover = (zIdx: number): MandalaOuterHl => {
    const color = pickRandomGlowColor();
    const gates = ZODIAC_GATES_MAP[zIdx] || [];
    const centers = Array.from(
      new Set(gates.map((gn) => GATE_BY_NUMBER[gn]?.centerId).filter(Boolean) as CenterId[])
    );
    return {
      radialGates: gates,
      zodiacIdx: zIdx,
      quadrantId: null,
      color,
      bodygraphHl: { gates, centers, color },
    };
  };

  const buildQuadrantHover = (qid: QuadrantId): MandalaOuterHl => {
    const color = pickRandomGlowColor();
    const gates = QUADRANT_GATES_MAP[qid] || [];
    const centers = Array.from(
      new Set(gates.map((gn) => GATE_BY_NUMBER[gn]?.centerId).filter(Boolean) as CenterId[])
    );
    return {
      radialGates: gates,
      zodiacIdx: null,
      quadrantId: qid,
      color,
      bodygraphHl: { gates, centers, color },
    };
  };

  const activeRadialGateSet = useMemo(() => {
    // 選中整個星座或象限時，只以該單位單一放射扇區外框描邊，不再對內部 5～16 個閘門各自畫放射細框以免眼花
    if (outerHl.zodiacIdx !== null || outerHl.quadrantId !== null) return new Set<number>();
    if (outerHl.radialGates.length > 0) return new Set(outerHl.radialGates);
    if (coreHl) return new Set(coreHl.linkedGates ?? coreHl.gates);
    if (forcedHighlight) return new Set(forcedHighlight.linkedGates ?? forcedHighlight.gates);
    return new Set<number>();
  }, [outerHl.zodiacIdx, outerHl.quadrantId, outerHl.radialGates, coreHl, forcedHighlight]);

  const activeHlColor = outerHl.color || coreHl?.color || forcedHighlight?.color || hlColorDefault;
  const radialGateColors = coreHl?.gateColors ?? forcedHighlight?.gateColors;

  // 將 64 閘門圓環上「相鄰且同色」的高亮閘門自動合併為單一連續扇區（含首尾 63↔0 跨界合併），避免多餘分隔線
  const mergedRadialRuns = useMemo(() => {
    if (activeRadialGateSet.size === 0) return [];
    const byWheel = new Array<string | null>(64).fill(null);
    for (const gate of MANDALA_GATES) {
      if (activeRadialGateSet.has(gate.gate)) {
        byWheel[gate.wheelIndex] = radialGateColors?.[gate.gate] || activeHlColor;
      }
    }
    const runs: Array<{ startIdx: number; len: number; color: string }> = [];
    let i = 0;
    while (i < 64) {
      const c = byWheel[i];
      if (!c) {
        i++;
        continue;
      }
      const start = i;
      while (i < 64 && byWheel[i] === c) i++;
      runs.push({ startIdx: start, len: i - start, color: c });
    }
    // 若第 0 格與第 63 格皆高亮且同色（非全滿 64 格），將首尾區段合併為單一跨界扇區
    if (runs.length > 1 && runs[0].startIdx === 0) {
      const last = runs[runs.length - 1];
      if (last.startIdx + last.len === 64 && last.color === runs[0].color) {
        last.len += runs[0].len;
        runs.shift();
      }
    }
    return runs;
  }, [activeRadialGateSet, radialGateColors, activeHlColor]);

  return (
    <div className="wb-mandala-wrap">
      <svg
        ref={(el) => {
          if (mandalaSvgRef) mandalaSvgRef.current = el;
        }}
        viewBox="0 0 1000 1000"
        className="wb-mandala-svg"
        role="img"
        aria-label="基礎版 2D 人類設計曼陀羅"
      >
        <defs>
          {/* 中央實心暖白漸層遮罩圓：讓放射狀閘門填色自然藏入中央白色實心圓底下 */}
          <radialGradient id="wb-mandala-center-fade" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fffaf5" stopOpacity="1" />
            <stop offset="68%" stopColor="#fffaf5" stopOpacity="1" />
            <stop offset="100%" stopColor="#fffaf5" stopOpacity="0" />
          </radialGradient>
          {/* 四象限弧形路徑文字（<textPath> 用，各精準跨 16 閘門 = 90°） */}
          {QUADRANT_RING_META.map((qm) => {
            const endRad = wheelIndexToSvgRad(qm.startWheelFloat);
            const startRad = wheelIndexToSvgRad(qm.startWheelFloat + 16);
            const rText = (R_QUAD_INNER + R_QUAD_OUTER) / 2;
            return (
              <path
                key={`qarc-${qm.id}`}
                id={`wb-quad-arc-${qm.id}`}
                d={describeTextArc(rText, startRad, endRad)}
                fill="none"
              />
            );
          })}
        </defs>

        {/* 暖白紙底圓（合盤模式延伸至象限環外緣，使象限與閘門環皆為純 #fffaf5 底） */}
        <circle cx={CX} cy={CY} r={isComposite ? R_QUAD_OUTER : R_LINE_BAND_INNER} fill="#fffaf5" />

        {/* 1. 有星體的閘門放射狀填色（單人維持原淡暖橘至 6 爻內緣；合盤依人物 A／B 色延伸填色至象限環外緣，共有閘門左右分半扇形、不用斜紋） */}
        {MANDALA_GATES.map((gate) => {
          if (!activeGateSet.has(gate.gate)) return null;
          const a0 = gate.angleRad - SECTOR_RAD / 2;
          const a1 = gate.angleRad + SECTOR_RAD / 2;
          if (compositeData) {
            const hasA = compositeData.gatesA.has(gate.gate);
            const hasB = compositeData.gatesB.has(gate.gate);
            if (hasA && hasB) {
              const aMid = gate.angleRad;
              return (
                <g key={`gb-${gate.gate}`}>
                  <path d={describeArcWedge(0, R_QUAD_OUTER, a0, aMid)} fill={compAColor} fillOpacity={0.2} />
                  <path d={describeArcWedge(0, R_QUAD_OUTER, aMid, a1)} fill={compBColor} fillOpacity={0.2} />
                </g>
              );
            }
            return (
              <path
                key={`gb-${gate.gate}`}
                d={describeArcWedge(0, R_QUAD_OUTER, a0, a1)}
                fill={hasA ? compAColor : compBColor}
                fillOpacity={0.18}
              />
            );
          }
          return (
            <path
              key={`gb-${gate.gate}`}
              d={describeArcWedge(0, R_LINE_BAND_INNER, a0, a1)}
              fill="rgba(217, 119, 6, 0.16)"
            />
          );
        })}

        {/* 1.2 放射狀高亮遮罩層（無粗邊，以 0.1 透明度隨機色遮罩覆蓋選中範圍並隱沒於中央白色漸層圓底下） */}
        {mergedRadialRuns.map((run) => {
          if (run.len >= 64) {
            return (
              <circle
                key="hl-rad-full"
                cx={CX}
                cy={CY}
                r={R_QUAD_OUTER}
                fill={run.color}
                fillOpacity={0.1}
                style={{ pointerEvents: 'none' }}
              />
            );
          }
          const endRad = wheelIndexToSvgRad(run.startIdx - 0.5);
          const startRad = wheelIndexToSvgRad(run.startIdx + run.len - 0.5);
          return (
            <path
              key={`hl-rad-${run.startIdx}-${run.len}`}
              d={describeArcWedge(0, R_QUAD_OUTER, startRad, endRad)}
              fill={run.color}
              fillOpacity={0.1}
              style={{ pointerEvents: 'none' }}
            />
          );
        })}

        {/* 1.3 星座／象限單一單位放射遮罩（無粗邊，0.1 透明度隨機色覆蓋並隱沒進中央白圓） */}
        {outerHl.zodiacIdx !== null && (() => {
          const i = outerHl.zodiacIdx;
          const startRad = wheelIndexToSvgRad(i * (64 / 12) - 5 / 6);
          const endRad = wheelIndexToSvgRad((i + 1) * (64 / 12) - 5 / 6);
          return (
            <path
              d={describeArcWedge(0, R_QUAD_OUTER, endRad, startRad)}
              fill={activeHlColor}
              fillOpacity={0.1}
              style={{ pointerEvents: 'none' }}
            />
          );
        })()}
        {outerHl.quadrantId !== null && (() => {
          const qm = QUADRANT_RING_META.find((q) => q.id === outerHl.quadrantId);
          if (!qm) return null;
          const endRad = wheelIndexToSvgRad(qm.startWheelFloat);
          const startRad = wheelIndexToSvgRad(qm.startWheelFloat + 16);
          return (
            <path
              d={describeArcWedge(0, R_QUAD_OUTER, startRad, endRad)}
              fill={activeHlColor}
              fillOpacity={0.1}
              style={{ pointerEvents: 'none' }}
            />
          );
        })()}

        {/* 1.5 中央白色漸層實心圓：僅在顯示人體圖時繪製；「顯示全星體」模式隱藏以利完整展開星體 */}
        {!showAllPlanetsMode && (
          <circle cx={CX} cy={CY} r={245} fill="url(#wb-mandala-center-fade)" />
        )}

        {/* 2. 內圈 64 條輕量放射格線 */}
        {MANDALA_GATES.map((gate) => {
          const a = gate.angleRad + SECTOR_RAD / 2;
          const [x1, y1] = polar(R_INNER_RING, a);
          const [x2, y2] = polar(R_ZODIAC_INNER, a);
          return <line key={`ir-${gate.gate}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke={softStroke} strokeWidth={0.75} />;
        })}

        {/* 3. 6 爻細環定義色塊（合盤模式依人物 A/B 分色，共有爻對半分；單人維持設計/個性分色） */}
        {MANDALA_GATES.map((gate) => {
          const startAngle = gate.angleRad + SECTOR_RAD / 2;
          return [1, 2, 3, 4, 5, 6].map((line) => {
            const st = activeLineMap.get(`${gate.gate}.${line}`);
            if (!st) return null;
            const aStart = startAngle - (line - 1) * LINE_RAD;
            const aEnd = startAngle - line * LINE_RAD;
            if (isComposite) {
              if (st.d && st.p) {
                const rMid = (R_LINE_BAND_INNER + R_LINE_BAND_OUTER) / 2;
                return (
                  <g key={`lb-${gate.gate}-${line}`}>
                    <path d={describeArcWedge(R_LINE_BAND_INNER, rMid, aEnd, aStart)} fill={compAColor} />
                    <path d={describeArcWedge(rMid, R_LINE_BAND_OUTER, aEnd, aStart)} fill={compBColor} />
                  </g>
                );
              }
              return (
                <path
                  key={`lb-${gate.gate}-${line}`}
                  d={describeArcWedge(R_LINE_BAND_INNER, R_LINE_BAND_OUTER, aEnd, aStart)}
                  fill={st.d ? compAColor : compBColor}
                />
              );
            }
            const fill = st.d && st.p ? bothColor : st.d ? designColor : personalityColor;
            return (
              <path
                key={`lb-${gate.gate}-${line}`}
                d={describeArcWedge(R_LINE_BAND_INNER, R_LINE_BAND_OUTER, aEnd, aStart)}
                fill={fill}
              />
            );
          });
        })}

        {/* 4. 384 條 6 爻細刻度線 */}
        {MANDALA_GATES.map((gate) => {
          const startAngle = gate.angleRad + SECTOR_RAD / 2;
          return [1, 2, 3, 4, 5].map((line) => {
            const a = startAngle - line * LINE_RAD;
            const [x1, y1] = polar(R_LINE_BAND_INNER, a);
            const [x2, y2] = polar(R_LINE_BAND_OUTER, a);
            return (
              <line
                key={`tk-${gate.gate}-${line}`}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke="rgba(74, 44, 28, 0.28)"
                strokeWidth={0.6}
              />
            );
          });
        })}

        {/* 5. 64 條閘門分隔線 */}
        {MANDALA_GATES.map((gate) => {
          const a = gate.angleRad + SECTOR_RAD / 2;
          const [x1, y1] = polar(R_GATE_INNER, a);
          const [x2, y2] = polar(R_LINE_BAND_OUTER, a);
          return <line key={`gd-${gate.gate}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke={strokeColor} strokeWidth={0.9} opacity={0.78} />;
        })}

        {/* 6. 12 星座純向量符號環（無 Emoji；支援 hover／長按連動人體圖涵蓋閘門） */}
        {ZODIAC_RING.map((z, i) => {
          const startIdx = i * (64 / 12) - 5 / 6;
          const endIdx = (i + 1) * (64 / 12) - 5 / 6;
          const midIdx = (i + 0.5) * (64 / 12) - 5 / 6;
          const startRad = wheelIndexToSvgRad(startIdx);
          const endRad = wheelIndexToSvgRad(endIdx);
          const midRad = wheelIndexToSvgRad(midIdx);
          const [lx1, ly1] = polar(R_ZODIAC_INNER, startRad);
          const [lx2, ly2] = polar(R_GATE_INNER, startRad);
          const [tx, ty] = polar((R_ZODIAC_INNER + R_GATE_INNER) / 2, midRad);
          const rawDeg = (midRad * 180) / Math.PI + 90;
          // 牡羊（i=2）至處女（i=7）位於下半圓，旋轉 180° 使符號與中文正向好讀
          const deg = i >= 2 && i <= 7 ? rawDeg + 180 : rawDeg;

          return (
            <g
              key={z.name}
              style={{ cursor: 'pointer' }}
              onMouseEnter={() => setOuterHl(buildZodiacHover(i))}
              onMouseLeave={() => setOuterHl(EMPTY_OUTER_HL)}
              {...makeTouchLongPress(() => setOuterHl(buildZodiacHover(i)))}
              onClick={
                onElementClick
                  ? () => {
                      if (longPressFiredRef.current) {
                        longPressFiredRef.current = false;
                        return;
                      }
                      onElementClick({
                        category: 'Zodiac',
                        value: `${z.name}座`,
                        displayValue: `${z.name}座`,
                      });
                    }
                  : undefined
              }
            >
              <path
                d={describeArcWedge(R_ZODIAC_INNER, R_GATE_INNER, endRad, startRad)}
                fill="transparent"
              />
              <line x1={lx1} y1={ly1} x2={lx2} y2={ly2} stroke={strokeColor} strokeWidth={1.2} />
              <g transform={`translate(${tx}, ${ty}) rotate(${deg})`}>
                <g transform="translate(-13, 0) scale(1.28)">
                  <path d={z.path} stroke={strokeColor} strokeWidth={1.1} fill="none" strokeLinecap="round" strokeLinejoin="round" />
                </g>
                <text x={13} y={1} textAnchor="middle" dominantBaseline="middle" fontSize="13.5" fill={strokeColor} fontWeight={600}>
                  {z.name}
                </text>
              </g>
            </g>
          );
        })}

        {/* 同心圓細邊線 */}
        <circle cx={CX} cy={CY} r={R_QUAD_OUTER} fill="none" stroke={strokeColor} strokeWidth={1.1} />
        <circle cx={CX} cy={CY} r={R_QUAD_INNER} fill="none" stroke={strokeColor} strokeWidth={1.1} />
        <circle cx={CX} cy={CY} r={R_LINE_BAND_INNER} fill="none" stroke={strokeColor} strokeWidth={1.1} />
        <circle cx={CX} cy={CY} r={R_GATE_INNER} fill="none" stroke={strokeColor} strokeWidth={1.3} />
        <circle cx={CX} cy={CY} r={R_ZODIAC_INNER} fill="none" stroke={strokeColor} strokeWidth={1.3} />

        {/* 6.5 閘門與卦象之間的四象限環（同步元宇宙配色＋hover／長按連動 16 閘門＋點擊開啟象限 Notion 資訊卡） */}
        {QUADRANT_RING_META.map((qm) => {
          const endRad = wheelIndexToSvgRad(qm.startWheelFloat);
          const startRad = wheelIndexToSvgRad(qm.startWheelFloat + 16);
          const [lx1, ly1] = polar(R_QUAD_INNER, endRad);
          const [lx2, ly2] = polar(R_QUAD_OUTER, endRad);

          return (
            <g
              key={`quad-${qm.id}`}
              style={onElementClick ? { cursor: 'pointer' } : undefined}
              onMouseEnter={() => setOuterHl(buildQuadrantHover(qm.id))}
              onMouseLeave={() => setOuterHl(EMPTY_OUTER_HL)}
              {...makeTouchLongPress(() => setOuterHl(buildQuadrantHover(qm.id)))}
              onClick={
                onElementClick
                  ? () => {
                      if (longPressFiredRef.current) {
                        longPressFiredRef.current = false;
                        return;
                      }
                      onElementClick({
                        category: 'Quadrant',
                        value: qm.notionValue,
                        displayValue: qm.label,
                      });
                    }
                  : undefined
              }
            >
              <path
                d={describeArcWedge(R_QUAD_INNER, R_QUAD_OUTER, startRad, endRad)}
                fill={isComposite ? 'transparent' : qm.fill}
              />
              <line x1={lx1} y1={ly1} x2={lx2} y2={ly2} stroke={strokeColor} strokeWidth={1.35} />
              <text
                fontSize="14"
                fontWeight={700}
                letterSpacing="0.1em"
                fill={isComposite ? strokeColor : qm.textColor}
                dominantBaseline="central"
              >
                <textPath href={`#wb-quad-arc-${qm.id}`} startOffset="50%" textAnchor="middle">
                  {qm.label}
                </textPath>
              </text>
            </g>
          );
        })}

        {/* 7. 行星符號放射列（顯示人體圖模式下單閘門 >4 顆只留最外第 1 顆＋黑色 ... 向圓心延伸；顯示全星體模式無上限完整排列） */}
        {MANDALA_GATES.map((gate) => {
          const list = gatePlanetsMap.get(gate.gate);
          if (!list || list.length === 0) return null;

          const shouldCollapseOverflow = isComposite && !showAllPlanetsMode && list.length > 4;
          const visibleList = shouldCollapseOverflow ? list.slice(0, 1) : list;
          const count = visibleList.length;
          const innerLimit = showAllPlanetsMode ? 52 : R_INNER_RING + 12;
          const maxSpan = R_PLANET_START - innerLimit;
          const requiredSpan = (count - 1) * R_PLANET_STEP;
          const shrink = requiredSpan > maxSpan && requiredSpan > 0 ? Math.max(0.55, maxSpan / requiredSpan) : 1;
          const step = count > 1 ? Math.min(R_PLANET_STEP, maxSpan / (count - 1)) : 0;

          const renderedEntries = visibleList.map((entry, idx) => {
            const [px, py] = polar(R_PLANET_START - idx * step, gate.angleRad);
            const angleSup = ANGLE_SUP_MAP[entry.body];
            const personBadgeColor =
              entry.person === 'a' ? compAColor : entry.person === 'b' ? compBColor : undefined;
            const fill = personBadgeColor
              ? '#ffffff'
              : entry.side === 'd'
              ? designColor
              : personalityColor;
            if (angleSup) {
              return (
                <text
                  key={`ps-${gate.gate}-${entry.person || 's'}-${entry.side}-${entry.body}-${idx}`}
                  x={px}
                  y={py}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize={(13 * shrink).toFixed(1)}
                  fontWeight={700}
                  fill={personBadgeColor || fill}
                  style={{ cursor: 'pointer' }}
                  onMouseEnter={() => setOuterHl(buildPlanetHover(gate.gate))}
                  onMouseLeave={() => setOuterHl(EMPTY_OUTER_HL)}
                  {...makeTouchLongPress(() => setOuterHl(buildPlanetHover(gate.gate)))}
                >
                  {angleSup[0]}
                  <tspan fontSize={(8.5 * shrink).toFixed(1)} dy={(-4 * shrink).toFixed(1)}>
                    {angleSup[1]}
                  </tspan>
                </text>
              );
            }
            const glyph = PLANET_GLYPH_PATHS[entry.body];
            const planetLabel = PLANET_DISPLAY_ZH[entry.body] || entry.body;
            const sidePrefix = entry.side === 'd' ? 'Design' : 'Personality';
            const sideZh = entry.side === 'd' ? '無意識/設計' : '意識/個性';
            const personPrefix =
              entry.person === 'a'
                ? `${compositeData?.labelA || 'A'} · `
                : entry.person === 'b'
                ? `${compositeData?.labelB || 'B'} · `
                : '';
            const handlePlanetClick = onElementClick
              ? (e: React.MouseEvent) => {
                  e.stopPropagation();
                  if (longPressFiredRef.current) {
                    longPressFiredRef.current = false;
                    return;
                  }
                  onElementClick({
                    category: 'Planet',
                    value: `${sidePrefix}::${entry.body}`,
                    displayValue: `${personPrefix}${sideZh} · ${planetLabel}`,
                  });
                }
              : undefined;
            const planetHoverProps = {
              onMouseEnter: () => setOuterHl(buildPlanetHover(gate.gate)),
              onMouseLeave: () => setOuterHl(EMPTY_OUTER_HL),
              ...makeTouchLongPress(() => setOuterHl(buildPlanetHover(gate.gate))),
            };
            if (glyph) {
              const s = (personBadgeColor ? 1.05 : 1.28) * shrink;
              return (
                <g
                  key={`ps-${gate.gate}-${entry.person || 's'}-${entry.side}-${entry.body}-${idx}`}
                  transform={`translate(${px}, ${py}) scale(${s.toFixed(3)})`}
                  style={handlePlanetClick ? { cursor: 'pointer' } : undefined}
                  onClick={handlePlanetClick}
                  {...planetHoverProps}
                >
                  <title>{`${personPrefix}${sideZh} · ${planetLabel}`}</title>
                  {personBadgeColor ? (
                    <circle
                      cx={0}
                      cy={0}
                      r={8.4}
                      fill={personBadgeColor}
                      stroke={entry.side === 'd' ? designColor : '#ffffff'}
                      strokeWidth={entry.side === 'd' ? 1.8 : 0.9}
                    />
                  ) : (
                    <circle cx={0} cy={0} r={10} fill="transparent" />
                  )}
                  <path
                    d={glyph.d}
                    stroke={fill}
                    strokeWidth={1.35}
                    fill="none"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {glyph.dot && <circle cx={glyph.dot[0]} cy={glyph.dot[1]} r={1.15} fill={fill} />}
                </g>
              );
            }
            return (
              <text
                key={`ps-${gate.gate}-${entry.person || 's'}-${entry.side}-${entry.body}-${idx}`}
                x={px}
                y={py}
                textAnchor="middle"
                dominantBaseline="middle"
                fontSize={(16.5 * shrink).toFixed(1)}
                fontWeight={700}
                fill={personBadgeColor || fill}
                style={handlePlanetClick ? { cursor: 'pointer' } : undefined}
                onClick={handlePlanetClick}
                {...planetHoverProps}
              >
                {entry.sym}
              </text>
            );
          });

          if (!shouldCollapseOverflow) return renderedEntries;

          // 單閘門超過 4 顆且處於「顯示人體圖」模式：在最外第 1 顆後方往圓心延伸三個無樣式黑點（...）
          const dots = [0, 1, 2].map((di) => {
            const [dx, dy] = polar(R_PLANET_START - 21 - di * 7.5, gate.angleRad);
            return (
              <circle
                key={`ps-ellipsis-${gate.gate}-${di}`}
                cx={dx}
                cy={dy}
                r={1.7}
                fill="#111111"
                style={{ pointerEvents: 'none' }}
              />
            );
          });

          return [...renderedEntries, ...dots];
        })}

        {/* 8. 64 閘門數字 ＋ 最外圈 64 易經六爻卦象 */}
        {MANDALA_GATES.map((gate) => {
          const a = gate.angleRad;
          const isActive = activeGateSet.has(gate.gate);
          const [numX, numY] = polar((R_GATE_INNER + R_LINE_BAND_INNER) / 2, a);
          const [hexX, hexY] = polar(R_HEX_CENTER, a);
          const rotDeg = (a * 180) / Math.PI + 90;

          const a0 = a - SECTOR_RAD / 2;
          const a1 = a + SECTOR_RAD / 2;
          return (
            <g
              key={`gn-${gate.gate}`}
              style={onElementClick ? { cursor: 'pointer' } : undefined}
              onMouseEnter={() => setOuterHl(buildGateHover(gate.gate))}
              onMouseLeave={() => setOuterHl(EMPTY_OUTER_HL)}
              {...makeTouchLongPress(() => setOuterHl(buildGateHover(gate.gate)))}
              onClick={
                onElementClick
                  ? () => {
                      if (longPressFiredRef.current) {
                        longPressFiredRef.current = false;
                        return;
                      }
                      onElementClick({
                        category: 'Gate',
                        value: `Gate ${gate.gate}`,
                        displayValue: `Gate ${gate.gate}（${gate.gate} 號閘門）`,
                      });
                    }
                  : undefined
              }
            >
              {onElementClick && (
                <path d={describeArcWedge(R_GATE_INNER, R_LINE_BAND_OUTER, a0, a1)} fill="transparent" />
              )}
              {onElementClick && (
                <path d={describeArcWedge(R_QUAD_OUTER, 492, a0, a1)} fill="transparent" />
              )}
              <g transform={`translate(${numX}, ${numY})`}>
                <text
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize={isActive ? '16' : '14'}
                  fontWeight={isActive ? 800 : 600}
                  fill={isComposite ? strokeColor : QUAD_NUM_COLOR[gate.quadrant]}
                >
                  {gate.gate}
                </text>
              </g>
              <g transform={`translate(${hexX}, ${hexY}) rotate(${rotDeg})`}>
                {gate.lines.map((isYang, idx) => {
                  const y = (2.5 - idx) * 4.4;
                  if (isYang === 1) {
                    return <line key={idx} x1={-10} y1={y} x2={10} y2={y} stroke={strokeColor} strokeWidth={2.2} />;
                  }
                  return (
                    <g key={idx}>
                      <line x1={-10} y1={y} x2={-2.2} y2={y} stroke={strokeColor} strokeWidth={2.2} />
                      <line x1={2.2} y1={y} x2={10} y2={y} stroke={strokeColor} strokeWidth={2.2} />
                    </g>
                  );
                })}
              </g>
            </g>
          );
        })}
      </svg>

      {/* 正中央內嵌 2D 人體圖（「顯示全星體」模式下隱藏以讓出整個圓心空間） */}
      {!showAllPlanetsMode && (
        <div className="wb-mandala-core">
          <BodyGraph2DChart
            derived={derived}
            isComposite={isComposite}
            showArrows={false}
            showArrowValues={false}
            channelCardMode={channelCardMode}
            centerHoverMode={centerHoverMode}
            activeSpecialCircuit={activeSpecialCircuit}
            svgRef={coreSvgRef}
            onElementClick={onElementClick}
            externalHighlight={outerHl.bodygraphHl || forcedHighlight}
            onHighlightChange={setCoreHl}
          />
        </div>
      )}
    </div>
  );
}
