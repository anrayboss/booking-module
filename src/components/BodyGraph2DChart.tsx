import { useEffect, useRef, useState } from 'react';
import { CenterId, CHANNELS, GATE_BY_NUMBER } from '../data/mandalaData';
import { buildChannelDrawerItems, getSpecialCircuitHighlight, SpecialCircuitId } from '../data/channelCircuits';
import { DerivedBodygraphProps } from '../engine/hdCalculator';
import { pickRandomGlowColor, shuffleGlowColors } from '../utils/glowPalette';

export type ChannelCardMode = 'channel' | 'subcircuit' | 'circuit';
export type CenterHoverMode = 'centerOnly' | 'centerWithGates';

const COVERING_GATES = new Set([15, 5, 2, 14, 46, 29]);

const CENTER_ID_TO_SVG_ID: Record<CenterId, string> = {
  head: 'center-head',
  ajna: 'center-ajna',
  throat: 'center-throat',
  g: 'center-g',
  ego: 'center-heart',
  sacral: 'center-sacral',
  spleen: 'center-splenic',
  solar: 'center-solar-plexus',
  root: 'center-root',
};

let cachedSvgMarkup: string | null = null;
let svgFetchPromise: Promise<string> | null = null;

function loadBodyGraphSvg(): Promise<string> {
  if (cachedSvgMarkup) return Promise.resolve(cachedSvgMarkup);
  if (!svgFetchPromise) {
    svgFetchPromise = fetch('/assets/body-graph.svg')
      .then((res) => {
        if (!res.ok) throw new Error(`載入 body-graph.svg 失敗 (${res.status})`);
        return res.text();
      })
      .then((text) => {
        cachedSvgMarkup = text;
        return text;
      });
  }
  return svgFetchPromise;
}

export interface ChartElementClick {
  category:
    | 'Center'
    | 'Channel'
    | 'Gate'
    | 'Planet'
    | 'Variables'
    | 'Circuit'
    | 'Incarnation Cross'
    | 'Concept'
    | 'Quadrant'
    | 'AminoAcid'
    | 'GKSphere'
    | 'Zodiac'
    | 'ReturnCycle'
    | 'CareerAptitude';
  value: string;
  displayValue: string;
  siblingChannels?: string[];
}

const INTEGRATION_BY_GATE: Record<number, string[]> = {
  10: ['10-20', '10-34', '10-57'],
  20: ['10-20', '20-34', '20-57'],
  34: ['10-34', '20-34', '34-57'],
  57: ['10-57', '20-57', '34-57'],
};

const INTEGRATION_GATE_CENTER: Record<number, CenterId> = {
  10: 'g',
  20: 'throat',
  34: 'sacral',
  57: 'spleen',
};

const HIGHLIGHT_DEFAULT_COLOR = 'var(--wb-glow-inner, rgb(255, 0, 0))';

const CENTER_DISPLAY_NAMES: Record<CenterId, string> = {
  head: 'Head 頂輪中心',
  ajna: 'Ajna 邏輯中心',
  throat: 'Throat 喉嚨中心',
  g: 'G Center 自我中心',
  ego: 'Heart / Ego 意志力中心',
  sacral: 'Sacral 薦骨中心',
  spleen: 'Spleen 直覺中心',
  solar: 'Solar Plexus 情緒中心',
  root: 'Root 根部中心',
};

const SVG_ID_TO_CENTER_ID: Record<string, CenterId> = Object.fromEntries(
  Object.entries(CENTER_ID_TO_SVG_ID).map(([k, v]) => [v, k as CenterId])
) as Record<string, CenterId>;

export interface BodyGraphHighlight {
  gates: number[];
  centers: CenterId[];
  /** 此次高亮套用的主描邊色（由動態色池隨機抽選，確保人體圖／星體列／曼陀羅同色同步） */
  color?: string;
  gateColors?: Record<number, string>;
  centerColors?: Partial<Record<CenterId, string>>;
  highlightGateCircles?: number[];
  /** 四箭頭 hover／長按強調位置（支援多箭頭同時套用 0.1 透明度圓角矩形底罩） */
  arrowPositions?: Array<'tl' | 'bl' | 'tr' | 'br'>;
  /** 供星體列表／曼陀羅放射狀同步高亮的閘門清單（若省略則預設等同 gates） */
  linkedGates?: number[];
}

export function BodyGraph2DChart({
  derived,
  isComposite = false,
  showArrows = true,
  showArrowValues = true,
  showNodeArrows = true,
  channelCardMode = 'channel',
  centerHoverMode = 'centerWithGates',
  activeSpecialCircuit = null,
  arrowSourceGates,
  className = '',
  svgRef,
  onElementClick,
  externalHighlight,
  onHighlightChange,
}: {
  derived: DerivedBodygraphProps;
  isComposite?: boolean;
  showArrows?: boolean;
  showArrowValues?: boolean;
  /** 是否顯示與南北交點對應的下排兩顆箭頭（bl 環境／br 觀點）；關閉南北交時同步隱藏 */
  showNodeArrows?: boolean;
  channelCardMode?: ChannelCardMode;
  centerHoverMode?: CenterHoverMode;
  activeSpecialCircuit?: SpecialCircuitId | null;
  arrowSourceGates?: Record<'tl' | 'bl' | 'tr' | 'br', number[]>;
  className?: string;
  svgRef?: React.MutableRefObject<SVGSVGElement | null>;
  onElementClick?: (item: ChartElementClick) => void;
  externalHighlight?: BodyGraphHighlight | null;
  onHighlightChange?: (hl: BodyGraphHighlight | null) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [svgMarkup, setSvgMarkup] = useState<string>(cachedSvgMarkup || '');
  const [hoverHighlight, setHoverHighlight] = useState<BodyGraphHighlight>({
    gates: [],
    centers: [],
  });
  const lastHoverKeyRef = useRef<string | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressPreviewedRef = useRef(false);

  const effectiveHighlight: BodyGraphHighlight =
    hoverHighlight.gates.length > 0 ||
    hoverHighlight.centers.length > 0 ||
    (hoverHighlight.arrowPositions && hoverHighlight.arrowPositions.length > 0) ||
    (hoverHighlight.highlightGateCircles && hoverHighlight.highlightGateCircles.length > 0)
      ? hoverHighlight
      : externalHighlight || { gates: [], centers: [] };

  useEffect(() => {
    if (svgMarkup) return;
    let alive = true;
    loadBodyGraphSvg()
      .then((text) => {
        if (alive) setSvgMarkup(text);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [svgMarkup]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !svgMarkup) return;
    const root = container.querySelector('svg');
    if (!root) return;
    if (svgRef) svgRef.current = root;

    // 獨立 2D 本命圖四周預留光暈安全邊距，避免脾臟／情緒／頂輪／根部中心發光被 SVG 裁切
    if (showArrows) {
      root.setAttribute('viewBox', '-14 -10 228.167 367.237');
    }
    root.style.overflow = 'visible';

    // 直接綁定 CSS 變數以便 Dev CSS 調色盤即時切換配色零延遲重繪
    // 單人盤：設計（無意識）vs 個性（意識）；合盤：人物 A 主色 vs 人物 B 主色（共有閘門管子分半雙色、不用斜紋）
    const primaryColor = isComposite
      ? 'var(--wb-comp-a-color, #0d9488)'
      : 'var(--wb-design-color, #ffa946)';
    const secondaryColor = isComposite
      ? 'var(--wb-comp-b-color, #7c3aed)'
      : 'var(--wb-personality-color, #1e293b)';
    const centerFillColor = isComposite
      ? 'var(--wb-comp-center-color, #ffa946)'
      : 'var(--wb-design-color, #ffa946)';
    const undefCenterColor = '#fffaf5';
    const circleDefColor = isComposite
      ? 'var(--wb-comp-gate-circle-defined, #f9e0be)'
      : 'var(--wb-gate-circle-defined, #f9e0be)';
    const circleUndefColor = isComposite
      ? 'var(--wb-comp-gate-circle-undefined, #f2ba79)'
      : 'var(--wb-gate-circle-undefined, #f2ba79)';

    // 1. 重置九中心與 64 閘門
    Object.values(CENTER_ID_TO_SVG_ID).forEach((svgId) => {
      const el = root.querySelector<SVGElement>(`#${svgId}`);
      if (el) {
        el.style.fill = undefCenterColor;
        el.style.stroke = '#3a1306';
      }
    });

    for (let i = 1; i <= 64; i++) {
      const elD = root.querySelector<SVGElement>(`#gate-${i}-design`);
      const elP = root.querySelector<SVGElement>(`#gate-${i}-personality`);
      const baseFill = COVERING_GATES.has(i) ? '#fffaf5' : 'transparent';
      if (elD) elD.style.fill = baseFill;
      if (elP) elP.style.fill = baseFill;
    }

    root.querySelectorAll<SVGElement>('[id^="gate-circle-"]').forEach((el) => {
      el.style.opacity = '0';
      el.style.fill = 'transparent';
    });
    root.querySelectorAll<SVGElement>('[id^="arrow-"]').forEach((el) => {
      el.style.display = 'none';
      el.style.visibility = 'hidden';
    });
    root.querySelectorAll<SVGElement>('[id^="text-"]').forEach((el) => {
      el.style.opacity = '0';
      el.style.visibility = 'hidden';
    });

    // 2. 著色已定義中心
    const definedSet = new Set(derived.definedCenters);
    derived.definedCenters.forEach((centerId) => {
      const el = root.querySelector<SVGElement>(`#${CENTER_ID_TO_SVG_ID[centerId]}`);
      if (el) el.style.fill = centerFillColor;
    });

    // 3. 著色啟動閘門與圓圈（雙重定義／雙方共有皆採左右半管分色，絕不用斜紋）
    Object.entries(derived.gateStatus).forEach(([gateStr, st]) => {
      const gateNum = Number(gateStr);
      const elD = root.querySelector<SVGElement>(`#gate-${gateNum}-design`);
      const elP = root.querySelector<SVGElement>(`#gate-${gateNum}-personality`);
      const elCircle = root.querySelector<SVGElement>(`#gate-circle-${gateNum}`);

      let dColor = COVERING_GATES.has(gateNum) ? '#fffaf5' : 'transparent';
      let pColor = dColor;
      let showCircle = false;

      if (st.d && st.p) {
        dColor = primaryColor;
        pColor = secondaryColor;
        showCircle = true;
      } else if (st.d) {
        dColor = pColor = primaryColor;
        showCircle = true;
      } else if (st.p) {
        dColor = pColor = secondaryColor;
        showCircle = true;
      }

      if (elD) elD.style.fill = dColor;
      if (elP) elP.style.fill = pColor;

      if (showCircle && elCircle) {
        const centerId = GATE_BY_NUMBER[gateNum]?.centerId;
        if (centerId) {
          elCircle.style.fill = definedSet.has(centerId) ? circleDefColor : circleUndefColor;
          elCircle.style.opacity = '1';
        }
      }
    });

    // 4. 四箭頭（放大 1.5 倍，水平維持原位，上排上提至頂輪底～邏輯頂、下排對齊邏輯中下，曼陀羅內隱藏）與 CTB 數值
    if (!showArrows) return;

    const ARROW_SCALE = 1.5;
    const ARROW_ORIGIN: Record<'tl' | 'bl' | 'tr' | 'br', [number, number]> = {
      tl: [28.92, 41.1],
      bl: [28.92, 67.8],
      tr: [158.02, 39.6],
      br: [158.2, 67.9],
    };
    const ARROW_SHIFT_Y_MAP: Record<'tl' | 'bl' | 'tr' | 'br', number> = {
      tl: 6,
      tr: 7.5,
      bl: 16,
      br: 16,
    };
    const ARROW_TEXT_ANCHOR: Record<'tl' | 'bl' | 'tr' | 'br', [number, number]> = {
      tl: [28.92, 54.6 + ARROW_SHIFT_Y_MAP.tl],
      bl: [28.92, 81.4 + ARROW_SHIFT_Y_MAP.bl],
      tr: [158.02, 53.2 + ARROW_SHIFT_Y_MAP.tr],
      br: [158.2, 81.4 + ARROW_SHIFT_Y_MAP.br],
    };

    derived.variables.forEach((v) => {
      const isNodeArrow = v.position === 'bl' || v.position === 'br';
      const hideThisArrow = isNodeArrow && !showNodeArrows;
      const arrowLeft = root.querySelector<SVGElement>(`#arrow-${v.position}-left`);
      const arrowRight = root.querySelector<SVGElement>(`#arrow-${v.position}-right`);
      const textColor = root.querySelector<SVGElement>(`#text-${v.position}-color`);
      const textTone = root.querySelector<SVGElement>(`#text-${v.position}-tone`);
      const textBase = root.querySelector<SVGElement>(`#text-${v.position}-base`);
      const arrowFill = v.side === 'design' ? primaryColor : secondaryColor;
      const [ox, oy] = ARROW_ORIGIN[v.position];
      const shiftY = ARROW_SHIFT_Y_MAP[v.position];
      const arrowTransform = `translate(${ox}, ${oy + shiftY}) scale(${ARROW_SCALE}) translate(${-ox}, ${-oy})`;

      if (arrowLeft) {
        arrowLeft.setAttribute('transform', arrowTransform);
        arrowLeft.style.display = !hideThisArrow && v.isLeft ? 'block' : 'none';
        arrowLeft.style.visibility = hideThisArrow ? 'hidden' : 'visible';
        arrowLeft.style.opacity = hideThisArrow ? '0' : '1';
        arrowLeft.querySelectorAll('path').forEach((p) => {
          p.style.fill = arrowFill;
        });
      }
      if (arrowRight) {
        arrowRight.setAttribute('transform', arrowTransform);
        arrowRight.style.display = !hideThisArrow && !v.isLeft ? 'block' : 'none';
        arrowRight.style.visibility = hideThisArrow ? 'hidden' : 'visible';
        arrowRight.style.opacity = hideThisArrow ? '0' : '1';
        arrowRight.querySelectorAll('path').forEach((p) => {
          p.style.fill = arrowFill;
        });
      }
      if (textTone) {
        textTone.style.opacity = '0';
        textTone.style.visibility = 'hidden';
      }
      if (textBase) {
        textBase.style.opacity = '0';
        textBase.style.visibility = 'hidden';
      }
      if (textColor) {
        const [ax, ay] = ARROW_TEXT_ANCHOR[v.position];
        textColor.removeAttribute('transform');
        textColor.setAttribute('x', String(ax));
        textColor.setAttribute('y', String(ay));
        textColor.setAttribute('text-anchor', 'middle');
        textColor.style.fontSize = '8.5px';
        textColor.style.fontWeight = '700';
        textColor.style.fill = arrowFill;
        textColor.textContent = `${v.color}.${v.tone}.${v.base}`;
        const showVal = showArrowValues && !hideThisArrow;
        textColor.style.opacity = showVal ? '1' : '0';
        textColor.style.visibility = showVal ? 'visible' : 'hidden';
      }
    });
  }, [svgMarkup, derived, isComposite, showArrows, showArrowValues, showNodeArrows, svgRef]);

  // Hover／長按通道、閘門圓圈、能量中心，或外部（星體列／曼陀羅）傳入高亮時，套用實心粗描邊特效
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !svgMarkup) return;
    const root = container.querySelector('svg');
    if (!root) return;
    const hlGates = new Set(effectiveHighlight.gates);
    const hlCenters = new Set(effectiveHighlight.centers);
    const strokeColor = effectiveHighlight.color || HIGHLIGHT_DEFAULT_COLOR;

    // 移除舊的高亮描邊圖層
    const prevLayer = root.querySelector('#wb-highlight-layer');
    if (prevLayer) prevLayer.remove();

    // 1. 通道實心粗描邊：插入於 <g id="centers"> 正下方（覆蓋通道黑細框但不蓋到九大中心與閘門數字）
    //    下層畫 3.4px 實心粗邊、上層蓋回通道實心底色（含未定義 #fffaf5），徹底消掉 design/personality 中縫
    if (hlGates.size > 0) {
      const centersGroup = root.querySelector('#centers');
      const ns = 'http://www.w3.org/2000/svg';
      const layer = document.createElementNS(ns, 'g');
      layer.setAttribute('id', 'wb-highlight-layer');
      layer.style.pointerEvents = 'none';

      const outlineGroup = document.createElementNS(ns, 'g');
      const fillGroup = document.createElementNS(ns, 'g');

      hlGates.forEach((gateNum) => {
        const st = derived.gateStatus[gateNum];
        const isDefined = Boolean(st?.d || st?.p);
        const gateStroke = effectiveHighlight.gateColors?.[gateNum] || strokeColor;
        (['design', 'personality'] as const).forEach((side) => {
          const orig = root.querySelector<SVGElement>(`#gate-${gateNum}-${side}`);
          if (!orig) return;

          const outlineClone = orig.cloneNode(true) as SVGElement;
          outlineClone.removeAttribute('id');
          outlineClone.style.fill = 'none';
          outlineClone.style.stroke = gateStroke;
          outlineClone.style.strokeWidth = '3.4';
          outlineClone.style.strokeLinejoin = 'round';
          outlineClone.style.strokeLinecap = 'round';
          outlineGroup.appendChild(outlineClone);

          const fillClone = orig.cloneNode(true) as SVGElement;
          fillClone.removeAttribute('id');
          fillClone.style.stroke = 'none';
          fillClone.style.fill = isDefined ? orig.style.fill || '#fffaf5' : '#fffaf5';
          fillGroup.appendChild(fillClone);
        });
      });

      layer.appendChild(outlineGroup);
      layer.appendChild(fillGroup);
      if (centersGroup && centersGroup.parentNode) {
        centersGroup.parentNode.insertBefore(layer, centersGroup);
      } else {
        root.appendChild(layer);
      }
    }

    // 2. 相連能量中心改描同色實心粗邊（閘門小圓圈不描粗邊，避免畫面擁擠）
    (Object.entries(CENTER_ID_TO_SVG_ID) as Array<[CenterId, string]>).forEach(([cid, svgId]) => {
      const el = root.querySelector<SVGElement>(`#${svgId}`);
      if (!el) return;
      el.style.filter = '';
      if (hlCenters.has(cid)) {
        el.style.stroke = effectiveHighlight.centerColors?.[cid] || strokeColor;
        el.style.strokeWidth = '2.2';
        el.style.strokeLinejoin = 'round';
      } else {
        el.style.stroke = '#3a1306';
        el.style.strokeWidth = '';
        el.style.strokeLinejoin = '';
      }
    });

    // 3. 四箭頭 hover／長按強調：墊於箭頭與 CTB 數值底下的無邊框圓角矩形 0.1 透明隨機色遮罩（同曼陀羅放射遮罩）
    const prevArrowMask = root.querySelector('#wb-arrow-mask-layer');
    if (prevArrowMask) prevArrowMask.remove();

    const activeArrows = effectiveHighlight.arrowPositions || [];
    if (showArrows && activeArrows.length > 0) {
      const ARROW_RECT_BOX: Record<'tl' | 'bl' | 'tr' | 'br', { x: number; y: number; w: number; h: number }> = {
        tl: { x: 9, y: 35, w: 40, h: 31 },
        bl: { x: 9, y: 72, w: 40, h: 31 },
        tr: { x: 138, y: 35, w: 40, h: 31 },
        br: { x: 138, y: 72, w: 40, h: 31 },
      };
      const ns = 'http://www.w3.org/2000/svg';
      const maskLayer = document.createElementNS(ns, 'g');
      maskLayer.setAttribute('id', 'wb-arrow-mask-layer');
      maskLayer.style.pointerEvents = 'none';

      activeArrows.forEach((pos) => {
        const box = ARROW_RECT_BOX[pos];
        const rect = document.createElementNS(ns, 'rect');
        rect.setAttribute('x', String(box.x));
        rect.setAttribute('y', String(box.y));
        rect.setAttribute('width', String(box.w));
        rect.setAttribute('height', String(box.h));
        rect.setAttribute('rx', '6');
        rect.setAttribute('ry', '6');
        rect.style.fill = strokeColor;
        rect.style.fillOpacity = '0.1';
        maskLayer.appendChild(rect);
      });

      const arrowGroup = root.querySelector('#arrow');
      if (arrowGroup && arrowGroup.parentNode) {
        arrowGroup.parentNode.insertBefore(maskLayer, arrowGroup);
      } else {
        root.appendChild(maskLayer);
      }
    }
  }, [svgMarkup, effectiveHighlight, derived, showArrows]);

  const resolveChannelClickForGate = (
    g: number
  ): {
    item: ChartElementClick;
    highlightGates: number[];
    highlightCenters: CenterId[];
    color?: string;
    gateColors?: Record<number, string>;
    centerColors?: Partial<Record<CenterId, string>>;
  } | null => {
    const randColor = pickRandomGlowColor();
    if (activeSpecialCircuit) {
      const sp = getSpecialCircuitHighlight(activeSpecialCircuit);
      if (sp.gates.includes(g)) {
        return {
          item: {
            category: 'Circuit',
            value: sp.notionTitle,
            displayValue: sp.notionTitle,
          },
          highlightGates: sp.gates,
          highlightCenters: sp.centers,
          color: randColor,
        };
      }
    }
    const drawerItems = buildChannelDrawerItems(g);
    if (channelCardMode === 'circuit' && drawerItems[0]) {
      const grp = drawerItems[0];
      return {
        item: { category: grp.category, value: grp.value, displayValue: grp.displayValue },
        highlightGates: grp.highlightGates,
        highlightCenters: grp.highlightCenters,
        color: randColor,
      };
    }
    if (channelCardMode === 'subcircuit' && drawerItems[1]) {
      const sub = drawerItems[1];
      return {
        item: { category: sub.category, value: sub.value, displayValue: sub.displayValue },
        highlightGates: sub.highlightGates,
        highlightCenters: sub.highlightCenters,
        color: randColor,
      };
    }
    const targetCh =
      derived.activeChannels.find((ch) => ch.gates[0] === g || ch.gates[1] === g) ||
      CHANNELS.find((ch) => ch.gates[0] === g || ch.gates[1] === g);
    if (targetCh) {
      const chCode = `${targetCh.gates[0]}-${targetCh.gates[1]}`;
      // 整合四閘門（10 / 20 / 34 / 57）在「通道」模式一次連出 3 條通道：每次自色池隨機洗牌三色描邊（含相連中心）
      if (INTEGRATION_GATE_CENTER[g]) {
        const [c0, c1, c2] = shuffleGlowColors(3);
        const others = [10, 20, 34, 57].filter((n) => n !== g);
        const gateColors: Record<number, string> = {
          [g]: c0,
          [others[0]]: c0,
          [others[1]]: c1,
          [others[2]]: c2,
        };
        const centerColors: Partial<Record<CenterId, string>> = {
          [INTEGRATION_GATE_CENTER[g]]: c0,
          [INTEGRATION_GATE_CENTER[others[0]]]: c0,
          [INTEGRATION_GATE_CENTER[others[1]]]: c1,
          [INTEGRATION_GATE_CENTER[others[2]]]: c2,
        };
        return {
          item: {
            category: 'Channel',
            value: chCode,
            displayValue: `Channel ${chCode}`,
            siblingChannels: INTEGRATION_BY_GATE[g],
          },
          highlightGates: [10, 20, 34, 57],
          highlightCenters: ['g', 'throat', 'sacral', 'spleen'],
          color: c0,
          gateColors,
          centerColors,
        };
      }
      return {
        item: {
          category: 'Channel',
          value: chCode,
          displayValue: `Channel ${chCode}`,
          siblingChannels: INTEGRATION_BY_GATE[g],
        },
        highlightGates: [...targetCh.gates],
        highlightCenters: [...targetCh.centers],
        color: randColor,
      };
    }
    return null;
  };

  const findArrowsForGate = (gateNum: number): Array<'tl' | 'bl' | 'tr' | 'br'> => {
    if (!arrowSourceGates) return [];
    return (['tl', 'bl', 'tr', 'br'] as const).filter((pos) =>
      arrowSourceGates[pos]?.includes(gateNum)
    );
  };

  const resolveHoverTarget = (
    target: EventTarget | null,
    stopEl: HTMLElement
  ): { key: string; hl: BodyGraphHighlight } | null => {
    let node = target as Element | null;
    while (node && node !== stopEl) {
      const id = node.id || '';
      // 0. 四箭頭或 CTB 數值：墊入 0.1 透明圓角矩形遮罩並連動其來源星體閘門（太陽／地球或南北交點）
      const arrowMatch = id.match(/^(?:arrow|text)-(tl|bl|tr|br)-/);
      if (arrowMatch) {
        const pos = arrowMatch[1] as 'tl' | 'bl' | 'tr' | 'br';
        const srcGates = Array.from(new Set(arrowSourceGates?.[pos] || []));
        const srcCenters = Array.from(
          new Set(srcGates.map((gn) => GATE_BY_NUMBER[gn]?.centerId).filter((c): c is CenterId => Boolean(c)))
        );
        return {
          key: `arrow:${pos}`,
          hl: {
            gates: srcGates,
            centers: srcCenters,
            color: pickRandomGlowColor(),
            arrowPositions: [pos],
            linkedGates: srcGates,
          },
        };
      }
      // 1. 閘門圓圈／數字：強調該單一閘門（若屬太陽／地球／南北交閘門則同步亮起對應箭頭底罩）
      const gateCircleMatch = id.match(/^gate-(?:circle|text|label)-(\d+)/);
      if (gateCircleMatch) {
        const g = Number(gateCircleMatch[1]);
        const cid = GATE_BY_NUMBER[g]?.centerId;
        const matchedArrows = findArrowsForGate(g);
        return {
          key: `gate:${g}`,
          hl: {
            gates: [g],
            centers: cid ? [cid] : [],
            color: pickRandomGlowColor(),
            highlightGateCircles: [g],
            arrowPositions: matchedArrows.length > 0 ? matchedArrows : undefined,
            linkedGates: [g],
          },
        };
      }
      // 2. 通道管線：依選中模式（通道／電路／迴路）強調範圍（若該閘門屬太陽／地球／南北交則同步亮起對應箭頭底罩）
      const gatePathMatch = id.match(/^gate-(\d+)-(?:design|personality)$/);
      if (gatePathMatch) {
        const g = Number(gatePathMatch[1]);
        const resolved = resolveChannelClickForGate(g);
        if (!resolved) return null;
        const matchedArrows = findArrowsForGate(g);
        return {
          key: `ch:${g}:${channelCardMode}`,
          hl: {
            gates: resolved.highlightGates,
            centers: resolved.highlightCenters,
            color: resolved.color,
            gateColors: resolved.gateColors,
            centerColors: resolved.centerColors,
            arrowPositions: matchedArrows.length > 0 ? matchedArrows : undefined,
            linkedGates: resolved.highlightGates,
          },
        };
      }
      // 3. 九大能量中心：依 centerHoverMode 決定只描中心本身或連帶閘門管子；曼陀羅與星體列皆連動該中心全部閘門
      if (SVG_ID_TO_CENTER_ID[id]) {
        const cid = SVG_ID_TO_CENTER_ID[id];
        const allCenterGates = Object.values(GATE_BY_NUMBER)
          .filter((g) => g.centerId === cid)
          .map((g) => g.gate);
        return {
          key: `center:${cid}:${centerHoverMode}`,
          hl: {
            gates: centerHoverMode === 'centerWithGates' ? allCenterGates : [],
            centers: [cid],
            color: pickRandomGlowColor(),
            linkedGates: allCenterGates,
          },
        };
      }
      node = node.parentElement;
    }
    return null;
  };

  const applyInternalHighlight = (hl: BodyGraphHighlight | null) => {
    if (!hl) {
      setHoverHighlight({ gates: [], centers: [] });
      onHighlightChange?.(null);
      return;
    }
    setHoverHighlight(hl);
    onHighlightChange?.(hl);
  };

  const handleSvgMouseOver = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!onElementClick) return;
    const hit = resolveHoverTarget(e.target, e.currentTarget);
    if (!hit) {
      lastHoverKeyRef.current = null;
      if (
        hoverHighlight.gates.length > 0 ||
        hoverHighlight.centers.length > 0 ||
        (hoverHighlight.arrowPositions && hoverHighlight.arrowPositions.length > 0)
      ) {
        applyInternalHighlight(null);
      }
      return;
    }
    if (lastHoverKeyRef.current === hit.key) return;
    lastHoverKeyRef.current = hit.key;
    applyInternalHighlight(hit.hl);
  };

  const handleSvgMouseLeave = () => {
    lastHoverKeyRef.current = null;
    if (
      hoverHighlight.gates.length > 0 ||
      hoverHighlight.centers.length > 0 ||
      (hoverHighlight.arrowPositions && hoverHighlight.arrowPositions.length > 0)
    ) {
      applyInternalHighlight(null);
    }
  };

  const handleSvgPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!onElementClick) return;
    const hit = resolveHoverTarget(e.target, e.currentTarget);
    if (!hit) return;
    longPressPreviewedRef.current = false;
    if (longPressTimerRef.current !== null) window.clearTimeout(longPressTimerRef.current);
    // 長按 260ms：僅開啟實心粗描邊強調特效預覽範圍，不展開資訊卡
    longPressTimerRef.current = window.setTimeout(() => {
      longPressPreviewedRef.current = true;
      longPressTimerRef.current = null;
      applyInternalHighlight(hit.hl);
    }, 260);
  };

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    if (longPressPreviewedRef.current) {
      applyInternalHighlight(null);
    }
  };

  const handleSvgClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!onElementClick) return;
    if (longPressPreviewedRef.current) {
      longPressPreviewedRef.current = false;
      return;
    }
    let node = e.target as Element | null;
    while (node && node !== e.currentTarget) {
      const id = node.id || '';
      // 1. 點擊四箭頭或數值
      const arrowMatch = id.match(/^(?:arrow|text)-(tl|bl|tr|br)-/);
      if (arrowMatch) {
        const pos = arrowMatch[1] as 'tl' | 'bl' | 'tr' | 'br';
        const v = derived.variables.find((item) => item.position === pos);
        if (v) {
          const text = `${v.label} ${v.isLeft ? 'L' : 'R'} ${v.color}.${v.tone}.${v.base}`;
          onElementClick({ category: 'Variables', value: text, displayValue: text });
          return;
        }
      }
      // 2. 點擊閘門圓圈／數字 → 開啟 Gate 資訊卡
      const gateCircleMatch = id.match(/^gate-(?:circle|text|label)-(\d+)/);
      if (gateCircleMatch) {
        const g = Number(gateCircleMatch[1]);
        onElementClick({ category: 'Gate', value: `Gate ${g}`, displayValue: `Gate ${g}（${g} 號閘門）` });
        return;
      }
      // 3. 點擊通道線（#gate-N-design / #gate-N-personality）：依選中模式（通道／電路／迴路）開啟對應卡片
      const gatePathMatch = id.match(/^gate-(\d+)-(?:design|personality)$/);
      if (gatePathMatch) {
        const g = Number(gatePathMatch[1]);
        const resolved = resolveChannelClickForGate(g);
        if (resolved) {
          onElementClick(resolved.item);
        } else {
          onElementClick({ category: 'Gate', value: `Gate ${g}`, displayValue: `Gate ${g}（${g} 號閘門）` });
        }
        return;
      }
      // 4. 點擊九大中心
      if (SVG_ID_TO_CENTER_ID[id]) {
        const cid = SVG_ID_TO_CENTER_ID[id];
        const label = CENTER_DISPLAY_NAMES[cid];
        onElementClick({ category: 'Center', value: label, displayValue: label });
        return;
      }
      node = node.parentElement;
    }
  };

  return (
    <div
      ref={containerRef}
      className={`wb-bodygraph-2d ${onElementClick ? 'wb-bodygraph-2d--interactive' : ''} ${className}`}
      onClick={handleSvgClick}
      onMouseOver={handleSvgMouseOver}
      onMouseLeave={handleSvgMouseLeave}
      onPointerDown={handleSvgPointerDown}
      onPointerUp={clearLongPress}
      onPointerCancel={clearLongPress}
      dangerouslySetInnerHTML={{ __html: svgMarkup }}
    />
  );
}
