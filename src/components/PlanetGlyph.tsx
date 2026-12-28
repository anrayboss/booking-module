import { CelestialBodyKey } from '../engine/hdCalculator';

/**
 * 純向量統一筆畫粗細天文星體符號（-7..+7 座標系）
 * 徹底解決太陽、地球、金星、火星與其他星體在跨裝置字體渲染時筆畫粗細不一的問題。
 */
export const PLANET_GLYPH_PATHS: Partial<Record<CelestialBodyKey, { d: string; dot?: [number, number] }>> = {
  Sun: {
    d: 'M0,-5.4 A5.4,5.4 0 1,0 0,5.4 A5.4,5.4 0 1,0 0,-5.4',
    dot: [0, 0],
  },
  Earth: {
    d: 'M0,-5.4 A5.4,5.4 0 1,0 0,5.4 A5.4,5.4 0 1,0 0,-5.4 M-5.4,0 L5.4,0 M0,-5.4 L0,5.4',
  },
  Moon: {
    d: 'M2.8,-5.2 A5.4,5.4 0 1,0 2.8,5.2 A3.9,4.3 0 1,1 2.8,-5.2 Z',
  },
  'North Node': {
    d: 'M-3.8,3.6 A1.5,1.5 0 1,0 -3.8,3.59 M3.8,3.6 A1.5,1.5 0 1,0 3.8,3.59 M-2.9,2.4 C-4.8,0 -3.6,-4.8 0,-4.8 C3.6,-4.8 4.8,0 2.9,2.4',
  },
  'South Node': {
    d: 'M-3.8,-3.6 A1.5,1.5 0 1,0 -3.8,-3.59 M3.8,-3.6 A1.5,1.5 0 1,0 3.8,-3.59 M-2.9,-2.4 C-4.8,0 -3.6,4.8 0,4.8 C3.6,4.8 4.8,0 2.9,-2.4',
  },
  Mercury: {
    d: 'M-2.8,-5.6 C-1.8,-3.6 1.8,-3.6 2.8,-5.6 M0,-3.4 A2.9,2.9 0 1,0 0,2.4 A2.9,2.9 0 1,0 0,-3.4 M0,2.4 L0,6.2 M-2.4,4.4 L2.4,4.4',
  },
  Venus: {
    d: 'M0,-5.5 A3.4,3.4 0 1,0 0,1.3 A3.4,3.4 0 1,0 0,-5.5 M0,1.3 L0,6 M-2.6,3.8 L2.6,3.8',
  },
  Mars: {
    d: 'M-1.2,-1.8 A3.4,3.4 0 1,0 -1.2,5 A3.4,3.4 0 1,0 -1.2,-1.8 M1.2,-0.8 L5,-4.8 M1.8,-4.8 L5,-4.8 L5,-1.6',
  },
  Jupiter: {
    d: 'M-4,-3.2 C-3.2,-5.4 -0.4,-5.2 -0.4,-2.6 C-0.4,0.2 -3.4,1.6 -4.6,1.6 L4.6,1.6 M2,-5 L2,5.6',
  },
  Saturn: {
    d: 'M-4.2,-4.4 L0.8,-4.4 M-2.2,-5.8 L-2.2,4.4 M-2.2,-0.6 C0.4,-2.8 3.4,-1.4 2.4,1.8 C1.8,3.6 1.6,5.2 3.8,5.4',
  },
  Uranus: {
    d: 'M-4,-5.4 L-4,1.2 M4,-5.4 L4,1.2 M-4,-2.1 L4,-2.1 M0,-5.4 L0,1.6 M0,1.6 A2.1,2.1 0 1,0 0,5.8 A2.1,2.1 0 1,0 0,1.6',
  },
  Neptune: {
    d: 'M-4.4,-4.8 C-4.4,-1 -2.6,1 0,1 C2.6,1 4.4,-1 4.4,-4.8 M0,-5.4 L0,5.8 M-2.6,3.5 L2.6,3.5',
  },
  Pluto: {
    d: 'M0,-5.5 A1.8,1.8 0 1,0 0,-1.9 A1.8,1.8 0 1,0 0,-5.5 M-4.2,-2.4 C-4.2,0.8 -2.4,2.2 0,2.2 C2.4,2.2 4.2,0.8 4.2,-2.4 M0,2.2 L0,6 M-2.6,4.2 L2.6,4.2',
  },
  Chiron: {
    d: 'M0,1.2 A2.4,2.4 0 1,0 0,6 A2.4,2.4 0 1,0 0,1.2 M-1.4,-5.6 L-1.4,1.6 M2.8,-5.2 L-1.4,-2.2 L2.8,0.4',
  },
  Lilith: {
    d: 'M1.8,-5.4 A3.5,3.5 0 1,0 1.8,1.4 A2.6,2.8 0 1,1 1.8,-5.4 Z M0,1.4 L0,6 M-2.4,3.8 L2.4,3.8',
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
