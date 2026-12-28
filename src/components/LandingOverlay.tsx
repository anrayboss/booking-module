import { useMemo, useRef, useState } from 'react';
import bodyGraphOutlineRaw from '../assets/bodygraph-outline.svg?raw';

const EXIT_TRANSITION_MS = 820;

/**
 * 純向量 SVG 十二星座天文符號路徑（-6..+6 座標系，徹底取代系統 Emoji）
 * 順序對齊 Rave Mandala：水瓶 → 雙魚 → 牡羊 → 金牛 → 雙子 → 巨蟹 → 獅子 → 處女 → 天秤 → 天蠍 → 射手 → 摩羯
 */
const ZODIAC_VECTOR_PATHS: readonly string[] = [
  'M-5,-2 L-3,-4 L-1,-2 L1,-4 L3,-2 L5,-4 M-5,2 L-3,0 L-1,2 L1,0 L3,2 L5,0',
  'M-4,-5 C-1,-2 -1,2 -4,5 M4,-5 C1,-2 1,2 4,5 M-5,0 L5,0',
  'M-5,-2 C-5,-5.5 -1,-5.5 0,-1 C1,-5.5 5,-5.5 5,-2 M0,-1 L0,5',
  'M-4,-5 C-3,-2 3,-2 4,-5 M0,-2 A3.4,3.4 0 1,0 0,4.8 A3.4,3.4 0 1,0 0,-2',
  'M-5,-5 Q0,-3 5,-5 M-5,5 Q0,3 5,5 M-2.2,-4 L-2.2,4 M2.2,-4 L2.2,4',
  'M-3.5,-2.5 A1.8,1.8 0 1,0 -3.5,-2.49 M-3.5,-4.3 C1,-4.3 4,-2.5 5,0 M3.5,2.5 A1.8,1.8 0 1,0 3.5,2.49 M3.5,4.3 C-1,4.3 -4,2.5 -5,0',
  'M-3.2,2.2 A2,2 0 1,0 -3.2,2.19 M-1.5,1 C-1.5,-4 3.5,-5 3.5,-1 C3.5,2 1.5,4.5 3.8,4.8',
  'M-5,-4 L-5,3 M-5,-2 C-5,-4.5 -2,-4.5 -2,-2 L-2,3 M-2,-2 C-2,-4.5 1,-4.5 1,-2 L1,3 C1,4.8 3.5,4.5 4.8,2 M1,-1 C4,-3.5 5.2,-1 2.2,4.5',
  'M-5,3.5 L5,3.5 M-5,1 L-2.2,1 A2.6,2.6 0 1,1 2.2,1 L5,1',
  'M-5,-4 L-5,3 M-5,-2 C-5,-4.5 -2,-4.5 -2,-2 L-2,3 M-2,-2 C-2,-4.5 1,-4.5 1,-2 L1,2.5 C1,4.5 3.2,4.5 4.5,3 M3,2 L4.8,3 L3.6,4.8',
  'M-4.5,4.5 L4.5,-4.5 M0.5,-4.5 L4.5,-4.5 L4.5,-0.5 M-2.8,-0.2 L0.2,2.8',
  'M-5,-4 L-2.5,3 L0.5,-2.5 C2,-4.5 4.5,-3 3.5,0 C2.5,2.5 0.5,4 3.8,4.5 C5.2,4.5 5.2,1.5 3,2',
];

/** 擷取 bodygraph-outline.svg 內部元素（單線 36 通道含整合通道＋九中心純線稿） */
const BODYGRAPH_INNER_SVG = bodyGraphOutlineRaw
  .replace(/^[\s\S]*?<svg[^>]*>/i, '')
  .replace(/<\/svg>\s*$/i, '');

/** 原版 body-graph.svg 單支向右箭頭路徑（原始幾何中心為 158.024, 39.604） */
const ARROW_RIGHT_PATH_D =
  'M164.744,39.62c-0.471,0.183-0.9,0.38-1.29,0.589s-0.744,0.443-1.063,0.705 c-0.317,0.261-0.607,0.554-0.865,0.878c-0.26,0.324-0.496,0.693-0.71,1.105c-0.105,0.199-0.238,0.329-0.4,0.388 c-0.163,0.061-0.319,0.09-0.471,0.09c-0.127,0-0.246-0.024-0.363-0.074c-0.119-0.05-0.225-0.117-0.318-0.201 c-0.095-0.083-0.171-0.181-0.229-0.294c-0.057-0.112-0.085-0.23-0.085-0.356c0-0.163,0.03-0.306,0.091-0.431 c0.061-0.127,0.152-0.257,0.277-0.392c0.396-0.398,0.922-0.742,1.576-1.031c0.654-0.29,1.472-0.55,2.454-0.78h-1.41 c-1.256,0-2.368,0.043-3.34,0.129c-0.973,0.086-1.84,0.182-2.6,0.286c-0.762,0.105-1.431,0.201-2.008,0.287 c-0.579,0.086-1.097,0.129-1.557,0.129c-0.355,0-0.632-0.093-0.833-0.279c-0.196-0.185-0.296-0.44-0.296-0.764 c0-0.325,0.1-0.58,0.296-0.764c0.201-0.186,0.478-0.279,0.833-0.279c0.46,0,0.978,0.043,1.557,0.129 c0.577,0.086,1.246,0.183,2.008,0.29c0.76,0.108,1.627,0.205,2.6,0.291c0.972,0.086,2.084,0.129,3.34,0.129h1.41 c-0.982-0.236-1.8-0.497-2.454-0.784s-1.18-0.632-1.576-1.035c-0.125-0.136-0.217-0.266-0.277-0.388s-0.091-0.266-0.091-0.427 c0-0.131,0.028-0.252,0.085-0.365c0.059-0.112,0.135-0.21,0.229-0.294c0.094-0.083,0.199-0.149,0.318-0.2 c0.117-0.05,0.236-0.074,0.363-0.074c0.151,0,0.308,0.031,0.471,0.093c0.162,0.063,0.295,0.191,0.4,0.385 c0.214,0.413,0.45,0.781,0.71,1.105c0.258,0.324,0.548,0.616,0.865,0.879c0.318,0.26,0.673,0.496,1.063,0.705 c0.39,0.209,0.819,0.406,1.29,0.588V39.62z';

/**
 * 終極曼陀羅純線稿封面 SVG：
 * Layer 1：單線 36 通道（含整合通道）＋九中心純透空線稿＋對齊 43/57/22 閘門中線之放大 2x 隨機四箭頭彩蛋
 * Layer 2：12 星座純向量環
 * Layer 3：1:1 方格比例純切 64 份閘門環（無數字、無爻線環）
 * Layer 4：最外層無外圓包覆之 192 顆 DNA 鹼基放射光點
 */
function MandalaBreathLogoSvg() {
  // 彩蛋：每次進入 Landing 隨機決定四支箭頭各自朝左或朝右（16 種變數組合）
  // 水平中線對齊 gate-43 (y = 90.5)，左右對稱於人體圖中軸 (cx = 100.1) 並對齊 57 / 22 閘門，隨人體圖同步縮放 0.45
  const randomArrows = useMemo(() => {
    const pick = () => (Math.random() < 0.5 ? 'left' : 'right');
    return [
      { id: 'tl', x: 15.6, y: 75.5, dir: pick() },
      { id: 'bl', x: 15.6, y: 105.5, dir: pick() },
      { id: 'tr', x: 184.6, y: 75.5, dir: pick() },
      { id: 'br', x: 184.6, y: 105.5, dir: pick() },
    ];
  }, []);

  const { zodiacDividers, zodiacSymbols, gateDividers, baseDots } = useMemo(() => {
    const cx = 220;
    const cy = 220;
    const toPt = (r: number, rad: number) => ({
      x: cx + Math.cos(rad) * r,
      y: cy + Math.sin(rad) * r,
    });

    // Layer 2：12 星座環 (r: 98 -> 118)
    const zDivs = Array.from({ length: 12 }, (_, i) => {
      const rad = -Math.PI / 2 - (i / 12) * Math.PI * 2;
      return { p1: toPt(98, rad), p2: toPt(118, rad) };
    });
    const zSyms = ZODIAC_VECTOR_PATHS.map((d, i) => {
      const rad = -Math.PI / 2 - ((i + 1.5) / 12) * Math.PI * 2;
      const pt = toPt(108, rad);
      const deg = (rad * 180) / Math.PI + 90;
      return { d, x: pt.x, y: pt.y, deg };
    });

    // Layer 3：純切 64 份閘門環 (r: 121 -> 133.5，環厚 12.5 ≈ 單格弧寬 12.49，呈 1:1 方格比例)
    const gDivs = Array.from({ length: 64 }, (_, i) => {
      const rad = -Math.PI / 2 - ((i - 58) / 64) * Math.PI * 2;
      return { p1: toPt(121, rad), p2: toPt(133.5, rad) };
    });

    // Layer 4：最外層無外圓包覆的 64 × 3 = 192 顆 DNA 鹼基放射光點
    const dots: Array<{ x: number; y: number; r: number }> = [];
    const baseRings = [142.5, 151, 159.5];
    for (let i = 0; i < 64; i++) {
      const rad = -Math.PI / 2 - ((i - 57.5) / 64) * Math.PI * 2;
      baseRings.forEach((ringR, idx) => {
        const pt = toPt(ringR, rad);
        dots.push({ x: pt.x, y: pt.y, r: idx === 0 ? 1.3 : idx === 1 ? 1.1 : 0.9 });
      });
    }

    return {
      zodiacDividers: zDivs,
      zodiacSymbols: zSyms,
      gateDividers: gDivs,
      baseDots: dots,
    };
  }, []);

  return (
    <svg
      className="landing-logo-svg"
      viewBox="46 46 348 348"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="終極人類設計曼陀羅線稿"
    >
      {/* Layer 1：單線 36 通道（含整合通道）＋九中心純透空線稿（縮小 10% 至 0.45、中心精準對齊圓心 220,220） */}
      <g
        className="mandala-wave mandala-wave--1 landing-bodygraph-layer"
        transform="translate(174.96, 142.04) scale(0.45)"
        dangerouslySetInnerHTML={{ __html: BODYGRAPH_INNER_SVG }}
      />

      {/* Layer 2：放大 2x 填滿隨機四箭頭彩蛋（獨立接力發光） */}
      <g
        id="landing-random-arrows"
        className="mandala-wave mandala-wave--2 landing-bodygraph-layer"
        transform="translate(174.96, 142.04) scale(0.45)"
      >
        {randomArrows.map((a) => (
          <g
            key={a.id}
            transform={`translate(${a.x}, ${a.y}) scale(${a.dir === 'right' ? 2 : -2}, 2) translate(-158.024, -39.604)`}
          >
            <path d={ARROW_RIGHT_PATH_D} className="landing-arrow-path" />
          </g>
        ))}
      </g>

      {/* Layer 3：12 星座純向量環 */}
      <g
        className="mandala-wave mandala-wave--3"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="220" cy="220" r="98" strokeWidth="1.05" />
        <circle cx="220" cy="220" r="118" strokeWidth="0.95" />
        {zodiacDividers.map((d, idx) => (
          <line key={idx} x1={d.p1.x} y1={d.p1.y} x2={d.p2.x} y2={d.p2.y} strokeWidth="0.7" />
        ))}
        {zodiacSymbols.map((z, idx) => (
          <g key={idx} transform={`translate(${z.x}, ${z.y}) rotate(${z.deg}) scale(0.88)`}>
            <path d={z.d} strokeWidth="1.05" fill="none" />
          </g>
        ))}
      </g>

      {/* Layer 4：1:1 方格比例純切 64 份閘門環（無數字、無爻線） */}
      <g className="mandala-wave mandala-wave--4" stroke="currentColor">
        <circle cx="220" cy="220" r="121" strokeWidth="0.85" />
        <circle cx="220" cy="220" r="133.5" strokeWidth="0.95" />
        {gateDividers.map((d, idx) => (
          <line key={idx} x1={d.p1.x} y1={d.p1.y} x2={d.p2.x} y2={d.p2.y} strokeWidth="0.52" />
        ))}
      </g>

      {/* Layer 5：最外層無外圓包覆之 192 顆 DNA 鹼基放射光點 */}
      <g className="mandala-wave mandala-wave--5" fill="currentColor">
        {baseDots.map((d, idx) => (
          <circle key={idx} cx={d.x} cy={d.y} r={d.r} />
        ))}
      </g>
    </svg>
  );
}

export function LandingOverlay({ onFinish }: { onFinish: () => void }) {
  const [leaving, setLeaving] = useState(false);
  const [brandTransform, setBrandTransform] = useState<string>('');
  const [quoteTransform, setQuoteTransform] = useState<string>('');
  const brandRef = useRef<HTMLHeadingElement | null>(null);
  const quoteRef = useRef<HTMLParagraphElement | null>(null);

  const triggerExit = () => {
    if (leaving) return;

    // 計算品牌名稱與金句飛向頁首大標／小標位置的精準 FLIP 位移
    const targetTitle = document.querySelector('.top-bar__title');
    const targetSub = document.querySelector('.top-bar__sub');

    if (brandRef.current && targetTitle) {
      const from = brandRef.current.getBoundingClientRect();
      const to = targetTitle.getBoundingClientRect();
      const dx = to.left + to.width / 2 - (from.left + from.width / 2);
      const dy = to.top + to.height / 2 - (from.top + from.height / 2);
      const scale = Math.max(0.58, Math.min(0.82, to.height / Math.max(from.height, 1)));
      setBrandTransform(`translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${scale.toFixed(3)}) skewX(-6deg)`);
    } else {
      setBrandTransform('translateY(-36vh) scale(0.72) skewX(-6deg)');
    }

    if (quoteRef.current && targetSub) {
      const from = quoteRef.current.getBoundingClientRect();
      const to = targetSub.getBoundingClientRect();
      const dx = to.left + to.width / 2 - (from.left + from.width / 2);
      const dy = to.top + to.height / 2 - (from.top + from.height / 2);
      const scale = Math.max(0.72, Math.min(0.92, to.height / Math.max(from.height, 1)));
      setQuoteTransform(`translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${scale.toFixed(3)})`);
    } else {
      setQuoteTransform('translateY(-38vh) scale(0.82)');
    }

    setLeaving(true);
    window.setTimeout(() => {
      onFinish();
    }, EXIT_TRANSITION_MS);
  };

  return (
    <div className={`landing-overlay ${leaving ? 'landing-overlay--leaving' : ''}`}>
      <div className="landing-bg" aria-hidden="true" />
      <div className="landing-inner">
        <div className="landing-logo-wrap landing-exit-up">
          <MandalaBreathLogoSvg />
        </div>

        <h1
          ref={brandRef}
          className="landing-brand"
          style={leaving && brandTransform ? { transform: brandTransform } : undefined}
        >
          Victor &amp; Mendy 的<br />
          人類圖天命相談室
        </h1>

        <p
          ref={quoteRef}
          className="landing-quote"
          style={leaving && quoteTransform ? { transform: quoteTransform } : undefined}
        >
          「陪伴你活出自己的完整」
        </p>

        <div className="landing-event-meta landing-exit-up">亞洲身心靈文化祭 · A5-3 · 2027/1/2–1/3</div>

        {/* 底部圓角矩形微光 Enter 按鈕，由客人自行決定何時進入預約表單 */}
        <button
          type="button"
          className="landing-enter-btn landing-exit-up"
          onClick={triggerExit}
          aria-label="進入預約表單"
        >
          <span className="landing-enter-btn__label">ENTER</span>
        </button>
      </div>
    </div>
  );
}
