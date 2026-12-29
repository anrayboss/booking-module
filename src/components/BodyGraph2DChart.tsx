import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CenterId, GATE_BY_NUMBER } from '../data/mandalaData';
import { buildChannelDrawerItems, DrawerMenuItem } from '../data/channelCircuits';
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

interface ChannelDrawerState {
  left: number;
  top: number;
  items: DrawerMenuItem[];
  activeIdx: number;
}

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
  const drawerRef = useRef<HTMLDivElement>(null);
  const [svgMarkup, setSvgMarkup] = useState<string>(cachedSvgMarkup || '');
  const [drawer, setDrawer] = useState<ChannelDrawerState | null>(null);

  // 追蹤按住上下滑動（Press & Scrub）手勢狀態
  const scrubbingRef = useRef(false);
  const scrubStartYRef = useRef(0);
  const scrubMovedRef = useRef(false);
  const suppressNextClickRef = useRef(false);
  const drawerStateRef = useRef<ChannelDrawerState | null>(null);
  drawerStateRef.current = drawer;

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

  const activeHighlightItem = drawer ? drawer.items[drawer.activeIdx] || null : null;

  // 繪製本命圖基礎著色 ＋ 抽屜選單即時高亮（無意識色 #ffa946 ＋ 金色發光邊框）
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !svgMarkup) return;
    const root = container.querySelector('svg');
    if (!root) return;
    if (svgRef) svgRef.current = root;

    const rootStyles = window.getComputedStyle(document.documentElement);
    const designColor = '#ffa946'; // 無意識色（定義中心與高亮共用）
    const personalityColor = '#1e293b'; // 個性側深墨色
    const undefCenterColor = '#fffaf5';
    const circleDefColor = rootStyles.getPropertyValue('--wb-gate-circle-defined').trim() || '#f9e0be';
    const circleUndefColor = rootStyles.getPropertyValue('--wb-gate-circle-undefined').trim() || '#f2ba79';
    const goldStroke = '#ffd27d';
    const goldFilter =
      'drop-shadow(0 0 2.5px rgba(255, 190, 120, 0.96)) drop-shadow(0 0 6px rgba(255, 148, 56, 0.78))';

    const hlGates = activeHighlightItem ? new Set(activeHighlightItem.highlightGates) : null;
    const hlCenters = activeHighlightItem ? new Set(activeHighlightItem.highlightCenters) : null;

    // 1. 重置九中心與 64 閘門（保持 opacity=1 不變透明，避免底層 SVG 線條外露）
    Object.values(CENTER_ID_TO_SVG_ID).forEach((svgId) => {
      const el = root.querySelector<SVGElement>(`#${svgId}`);
      if (!el) return;
      el.style.fill = undefCenterColor;
      el.style.stroke = '#3a1306';
      el.style.strokeWidth = '';
      el.style.filter = '';
      el.style.opacity = '1';
    });

    for (let i = 1; i <= 64; i++) {
      const elD = root.querySelector<SVGElement>(`#gate-${i}-design`);
      const elP = root.querySelector<SVGElement>(`#gate-${i}-personality`);
      const baseFill = COVERING_GATES.has(i) ? '#fffaf5' : 'transparent';
      if (elD) {
        elD.style.fill = baseFill;
        elD.style.stroke = '';
        elD.style.strokeWidth = '';
        elD.style.filter = '';
        elD.style.opacity = '1';
      }
      if (elP) {
        elP.style.fill = baseFill;
        elP.style.stroke = '';
        elP.style.strokeWidth = '';
        elP.style.filter = '';
        elP.style.opacity = '1';
      }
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

    // 3.5 套用抽屜選單即時高亮：選中知識點對應通道與經過中心一律填滿無意識色 #ffa946 ＋ 金色發光邊框
    // 通道由 design/personality 兩半拼接，若兩半各加淺金 stroke 會在中軸出現縫線，故改用同色微描邊封縫＋外圈金色 drop-shadow 發光
    const channelGoldFilter =
      'drop-shadow(0 0 1.8px rgba(255, 214, 132, 0.98)) drop-shadow(0 0 5px rgba(255, 152, 56, 0.88))';
    if (hlGates && hlCenters) {
      hlGates.forEach((gateNum) => {
        const elD = root.querySelector<SVGElement>(`#gate-${gateNum}-design`);
        const elP = root.querySelector<SVGElement>(`#gate-${gateNum}-personality`);
        if (elD) {
          elD.style.fill = designColor;
          elD.style.stroke = designColor;
          elD.style.strokeWidth = '0.4';
          elD.style.filter = channelGoldFilter;
          elD.style.opacity = '1';
        }
        if (elP) {
          elP.style.fill = designColor;
          elP.style.stroke = designColor;
          elP.style.strokeWidth = '0.4';
          elP.style.filter = channelGoldFilter;
          elP.style.opacity = '1';
        }
      });

      hlCenters.forEach((centerId) => {
        const el = root.querySelector<SVGElement>(`#${CENTER_ID_TO_SVG_ID[centerId]}`);
        if (el) {
          el.style.fill = designColor;
          el.style.stroke = goldStroke;
          el.style.strokeWidth = '1.65';
          el.style.filter = goldFilter;
          el.style.opacity = '1';
        }
      });
    }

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
  }, [svgMarkup, derived, showArrows, showArrowValues, svgRef, activeHighlightItem]);

  const commitDrawerItem = useCallback(
    (item: DrawerMenuItem) => {
      setDrawer(null);
      if (!onElementClick) return;
      onElementClick({
        category: item.category,
        value: item.value,
        displayValue: item.displayValue,
        siblingChannels: item.siblingChannels,
      });
    },
    [onElementClick]
  );

  // 全域監聽按住上下滑動（Press & Scrub）與 Esc 關閉
  useEffect(() => {
    if (!drawer) return;

    const onPointerMove = (e: PointerEvent) => {
      if (!scrubbingRef.current || !drawerStateRef.current) return;
      if (Math.abs(e.clientY - scrubStartYRef.current) > 6) {
        scrubMovedRef.current = true;
      }
      const dEl = drawerRef.current;
      const cur = drawerStateRef.current;
      if (!dEl || cur.items.length === 0) return;
      const rect = dEl.getBoundingClientRect();
      const ratio = (e.clientY - rect.top) / Math.max(1, rect.height);
      const nextIdx = Math.max(0, Math.min(cur.items.length - 1, Math.floor(ratio * cur.items.length)));
      if (nextIdx !== cur.activeIdx) {
        setDrawer((prev) => (prev ? { ...prev, activeIdx: nextIdx } : null));
      }
    };

    const onPointerUp = () => {
      if (!scrubbingRef.current) return;
      scrubbingRef.current = false;
      const cur = drawerStateRef.current;
      if (scrubMovedRef.current && cur) {
        const picked = cur.items[cur.activeIdx];
        if (picked) commitDrawerItem(picked);
      }
      scrubMovedRef.current = false;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawer(null);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [Boolean(drawer), commitDrawerItem]);

  // 點擊／按住通道「填色色塊」（#gate-N-design / #gate-N-personality）即彈出 5 層（整合）或 3 層（一般）奶油色抽屜
  const handleSvgPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!onElementClick) return;
    let node = e.target as Element | null;
    while (node && node !== e.currentTarget) {
      const id = node.id || '';
      const gatePathMatch = id.match(/^gate-(\d+)-(?:design|personality)$/);
      if (gatePathMatch) {
        const g = Number(gatePathMatch[1]);
        const items = buildChannelDrawerItems(g);
        if (items.length === 0) return;

        e.preventDefault();
        const drawerW = 136;
        const drawerH = items.length * 42 + 12;
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        // 盡量靠通道外側展開（左半邊放左、右半邊放右，若空間不夠自動翻轉到另一側）
        let left = e.clientX - drawerW - 22;
        if (left < 10) left = Math.min(vw - drawerW - 10, e.clientX + 22);
        const top = Math.max(72, Math.min(vh - drawerH - 14, e.clientY - drawerH / 2));

        // 預設先高亮該條通道（整合通道選第 3 層第一條，一般通道選第 3 層該條通道）
        const defaultIdx = Math.min(2, items.length - 1);
        scrubbingRef.current = true;
        scrubStartYRef.current = e.clientY;
        scrubMovedRef.current = false;
        suppressNextClickRef.current = true;
        setDrawer({ left, top, items, activeIdx: defaultIdx });
        return;
      }
      node = node.parentElement;
    }
  };

  const handleSvgClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!onElementClick) return;
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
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
      // 3. 通道色塊已由 onPointerDown 抽屜處理
      if (/^gate-(\d+)-(?:design|personality)$/.test(id)) {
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
    <>
      <div
        ref={containerRef}
        className={`wb-bodygraph-2d ${onElementClick ? 'wb-bodygraph-2d--interactive' : ''} ${className}`}
        onPointerDown={handleSvgPointerDown}
        onClick={handleSvgClick}
        dangerouslySetInnerHTML={{ __html: svgMarkup }}
      />

      {drawer &&
        createPortal(
          <div
            className="wb-channel-drawer-overlay"
            onClick={() => setDrawer(null)}
            onContextMenu={(e) => e.preventDefault()}
          >
            <div
              ref={drawerRef}
              className="wb-channel-drawer"
              style={{ left: `${drawer.left}px`, top: `${drawer.top}px` }}
              onClick={(e) => e.stopPropagation()}
            >
              {drawer.items.map((item, idx) => {
                const isActive = idx === drawer.activeIdx;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`wb-channel-drawer__item ${isActive ? 'wb-channel-drawer__item--active' : ''}`}
                    onPointerEnter={() =>
                      setDrawer((prev) => (prev ? { ...prev, activeIdx: idx } : null))
                    }
                    onClick={() => commitDrawerItem(item)}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
