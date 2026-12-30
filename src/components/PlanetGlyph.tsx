import { CelestialBodyKey } from '../engine/hdCalculator';

/** 產生以 (cx, cy) 為精準圓心、半徑 r 的純對稱圓路徑 */
const circlePath = (cx: number, cy: number, r: number) =>
  `M${cx - r},${cy} a${r},${r} 0 1,0 ${r * 2},0 a${r},${r} 0 1,0 ${-r * 2},0`;

/**
 * 純向量統一筆畫粗細天文星體符號（-7..+7 座標系，幾何左右嚴格對稱）
 * 徹底解決太陽、地球、金星、火星與其他星體在跨裝置字體渲染時筆畫粗細不一的問題。
 */
export const PLANET_GLYPH_PATHS: Partial<Record<CelestialBodyKey, { d: string; dot?: [number, number] }>> = {
  Sun: {
    d: circlePath(0, 0, 5.2),
    dot: [0, 0],
  },
  Earth: {
    d: `${circlePath(0, 0, 5.2)} M-5.2,0 L5.2,0 M0,-5.2 L0,5.2`,
  },
  Moon: {
    d: 'M2.4,-5.0 A5.2,5.2 0 1,0 2.4,5.0 A3.8,4.2 0 1,1 2.4,-5.0 Z',
  },
  'North Node': {
    d: `${circlePath(-3.8, 3.4, 1.45)} ${circlePath(3.8, 3.4, 1.45)} M-2.9,2.1 C-4.7,-0.4 -3.5,-4.8 0,-4.8 C3.5,-4.8 4.7,-0.4 2.9,2.1`,
  },
  'South Node': {
    d: `${circlePath(-3.8, -3.4, 1.45)} ${circlePath(3.8, -3.4, 1.45)} M-2.9,-2.1 C-4.7,0.4 -3.5,4.8 0,4.8 C3.5,4.8 4.7,0.4 2.9,-2.1`,
  },
  Mercury: {
    d: `M-2.8,-5.7 C-1.8,-3.7 1.8,-3.7 2.8,-5.7 ${circlePath(0, -0.8, 2.75)} M0,1.95 L0,5.9 M-2.4,4.0 L2.4,4.0`,
  },
  Venus: {
    d: `${circlePath(0, -2.0, 3.25)} M0,1.25 L0,5.9 M-2.5,3.7 L2.5,3.7`,
  },
  Mars: {
    d: `${circlePath(-1.2, 1.5, 3.25)} M1.1,-0.8 L4.9,-4.6 M1.9,-4.6 L4.9,-4.6 L4.9,-1.6`,
  },
  Jupiter: {
    d: 'M-4.0,-3.2 C-3.2,-5.4 -0.4,-5.2 -0.4,-2.5 C-0.4,0.2 -3.3,1.6 -4.5,1.6 L4.5,1.6 M2.0,-5.0 L2.0,5.6',
  },
  Saturn: {
    d: 'M-4.0,-4.4 L0.8,-4.4 M-2.0,-5.8 L-2.0,4.4 M-2.0,-0.6 C0.5,-2.8 3.4,-1.4 2.4,1.8 C1.8,3.6 1.6,5.2 3.8,5.4',
  },
  Uranus: {
    d: `M-4.0,-5.4 L-4.0,0.8 M4.0,-5.4 L4.0,0.8 M-4.0,-2.3 L4.0,-2.3 M0,-5.4 L0,1.4 ${circlePath(0, 3.5, 2.1)}`,
  },
  Neptune: {
    d: 'M-4.3,-4.8 C-4.3,-1.0 -2.5,1.0 0,1.0 C2.5,1.0 4.3,-1.0 4.3,-4.8 M0,-5.4 L0,5.8 M-2.6,3.5 L2.6,3.5',
  },
  // 冥王星 P 結合 L 經典版（P_）
  Pluto: {
    d: 'M-3.1,-5.4 L-3.1,5.4 L3.7,5.4 M-3.1,-5.4 L0.5,-5.4 A2.6,2.6 0 0,1 0.5,-0.2 L-3.1,-0.2',
  },
  Chiron: {
    d: `${circlePath(0, 3.4, 2.3)} M-1.4,-5.6 L-1.4,1.3 M2.8,-5.2 L-1.4,-2.2 L2.8,0.4`,
  },
  Lilith: {
    d: 'M1.8,-5.2 A3.4,3.4 0 1,0 1.8,1.2 A2.5,2.7 0 1,1 1.8,-5.2 Z M0,1.2 L0,5.9 M-2.4,3.7 L2.4,3.7',
  },
};

/** 內聯 SVG 星體圖示（用於兩側星體閘門列表，保證所有星體筆畫粗細 100% 一致） */
export function PlanetGlyphIcon({
  body,
  size = 14,
  strokeWidth = 1.35,
}: {
  body: CelestialBodyKey;
  size?: number;
  strokeWidth?: number;
}) {
  const glyph = PLANET_GLYPH_PATHS[body];
  if (!glyph) return <span>{body}</span>;
  return (
    <svg
      width={size}
      height={size}
      viewBox="-7 -7 14 14"
      fill="none"
      style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }}
      aria-hidden="true"
    >
      <path
        d={glyph.d}
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {glyph.dot && <circle cx={glyph.dot[0]} cy={glyph.dot[1]} r={1.15} fill="currentColor" />}
    </svg>
  );
}
