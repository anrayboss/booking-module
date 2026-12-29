import { useEffect, useRef, useState } from 'react';
import { CenterId, CHANNELS, GATE_BY_NUMBER } from '../data/mandalaData';
import { DerivedBodygraphProps } from '../engine/hdCalculator';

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
    | 'GKSphere';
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

export function BodyGraph2DChart({
  derived,
  showArrows = true,
  showArrowValues = true,
  className = '',
  svgRef,
  onElementClick,
}: {
  derived: DerivedBodygraphProps;
  showArrows?: boolean;
  showArrowValues?: boolean;
  className?: string;
  svgRef?: React.MutableRefObject<SVGSVGElement | null>;
  onElementClick?: (item: ChartElementClick) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [svgMarkup, setSvgMarkup] = useState<string>(cachedSvgMarkup || '');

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

    const rootStyles = window.getComputedStyle(document.documentElement);
    const designColor = '#ffa946'; // 設計側與定義中心同用無意識色 #ffa946
    const personalityColor = '#1e293b'; // 個性側深墨色
    const undefCenterColor = '#fffaf5';
    const circleDefColor = rootStyles.getPropertyValue('--wb-gate-circle-defined').trim() || '#f9e0be';
    const circleUndefColor = rootStyles.getPropertyValue('--wb-gate-circle-undefined').trim() || '#f2ba79';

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

    // 2. 著色已定義中心（同無意識色 #ff8800）
    const definedSet = new Set(derived.definedCenters);
    derived.definedCenters.forEach((centerId) => {
      const el = root.querySelector<SVGElement>(`#${CENTER_ID_TO_SVG_ID[centerId]}`);
      if (el) el.style.fill = designColor;
    });

    // 3. 著色啟動閘門與圓圈
    Object.entries(derived.gateStatus).forEach(([gateStr, st]) => {
      const gateNum = Number(gateStr);
      const elD = root.querySelector<SVGElement>(`#gate-${gateNum}-design`);
      const elP = root.querySelector<SVGElement>(`#gate-${gateNum}-personality`);
      const elCircle = root.querySelector<SVGElement>(`#gate-circle-${gateNum}`);

      let dColor = COVERING_GATES.has(gateNum) ? '#fffaf5' : 'transparent';
      let pColor = dColor;
      let showCircle = false;

      if (st.d && st.p) {
        dColor = designColor;
        pColor = personalityColor;
        showCircle = true;
      } else if (st.d) {
        dColor = pColor = designColor;
        showCircle = true;
      } else if (st.p) {
        dColor = pColor = personalityColor;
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
      const arrowLeft = root.querySelector<SVGElement>(`#arrow-${v.position}-left`);
      const arrowRight = root.querySelector<SVGElement>(`#arrow-${v.position}-right`);
      const textColor = root.querySelector<SVGElement>(`#text-${v.position}-color`);
      const textTone = root.querySelector<SVGElement>(`#text-${v.position}-tone`);
      const textBase = root.querySelector<SVGElement>(`#text-${v.position}-base`);
      const arrowFill = v.side === 'design' ? designColor : personalityColor;
      const [ox, oy] = ARROW_ORIGIN[v.position];
      const shiftY = ARROW_SHIFT_Y_MAP[v.position];
      const arrowTransform = `translate(${ox}, ${oy + shiftY}) scale(${ARROW_SCALE}) translate(${-ox}, ${-oy})`;

      if (arrowLeft) {
        arrowLeft.setAttribute('transform', arrowTransform);
        arrowLeft.style.display = v.isLeft ? 'block' : 'none';
        arrowLeft.style.visibility = 'visible';
        arrowLeft.style.opacity = '1';
        arrowLeft.querySelectorAll('path').forEach((p) => {
          p.style.fill = arrowFill;
        });
      }
      if (arrowRight) {
        arrowRight.setAttribute('transform', arrowTransform);
        arrowRight.style.display = v.isLeft ? 'none' : 'block';
        arrowRight.style.visibility = 'visible';
        arrowRight.style.opacity = '1';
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
        textColor.style.opacity = showArrowValues ? '1' : '0';
        textColor.style.visibility = showArrowValues ? 'visible' : 'hidden';
      }
    });
  }, [svgMarkup, derived, showArrows, showArrowValues, svgRef]);

  const handleSvgClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!onElementClick) return;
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
      // 3. 點擊通道線（#gate-N-design / #gate-N-personality）：一律開啟對應 Channel 卡片
      // 若為整合通道閘門（10/20/34/57），只帶出從該閘門出去的 3 條整合通道供頁籤切換
      const gatePathMatch = id.match(/^gate-(\d+)-(?:design|personality)$/);
      if (gatePathMatch) {
        const g = Number(gatePathMatch[1]);
        const targetCh =
          derived.activeChannels.find((ch) => ch.gates[0] === g || ch.gates[1] === g) ||
          CHANNELS.find((ch) => ch.gates[0] === g || ch.gates[1] === g);
        if (targetCh) {
          const chCode = `${targetCh.gates[0]}-${targetCh.gates[1]}`;
          onElementClick({
            category: 'Channel',
            value: chCode,
            displayValue: `Channel ${chCode}`,
            siblingChannels: INTEGRATION_BY_GATE[g],
          });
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
      dangerouslySetInnerHTML={{ __html: svgMarkup }}
    />
  );
}
