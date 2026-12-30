const FALLBACK_GLOW_COLORS = [
  'var(--wb-glow-inner, rgb(255, 0, 0))',
  'var(--wb-glow-blue, #0075ff)',
  'var(--wb-glow-green, #49d07b)',
];

/**
 * 自動掃描 CSS `:root` 內所有 `--wb-glow-*` 色碼變數（排除 `-outer`、`-center`、`-palette`），
 * 因此使用者只要在 styles.css 補上 `--wb-glow-purple: #9f00ff;` 等新色碼，就會自動納入隨機色池。
 */
export function getGlowColorPool(): string[] {
  if (typeof document === 'undefined') return [...FALLBACK_GLOW_COLORS];
  const found = new Set<string>();
  try {
    for (const sheet of Array.from(document.styleSheets)) {
      let rules: CSSRuleList;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      for (const rule of Array.from(rules)) {
        if (!(rule instanceof CSSStyleRule)) continue;
        if (!rule.selectorText || !rule.selectorText.includes(':root')) continue;
        for (let i = 0; i < rule.style.length; i++) {
          const prop = rule.style[i];
          if (/^--wb-glow-(?!outer$|center$|palette$)/.test(prop)) {
            const val = rule.style.getPropertyValue(prop).trim();
            if (val) found.add(`var(${prop}, ${val})`);
          }
        }
      }
    }
  } catch {
    // 忽略跨網域樣式表讀取限制
  }
  return found.size > 0 ? Array.from(found) : [...FALLBACK_GLOW_COLORS];
}

export function pickRandomGlowColor(): string {
  const pool = getGlowColorPool();
  return pool[Math.floor(Math.random() * pool.length)];
}

export function shuffleGlowColors(count: number): string[] {
  const pool = [...getGlowColorPool()];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    out.push(pool[i % pool.length]);
  }
  return out;
}
