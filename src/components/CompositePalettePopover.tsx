import { useEffect, useState } from 'react';

export const COMP_PALETTE_STORAGE_KEY = 'hd_teacher_comp_palette_v1';

export const COMP_PALETTE_ITEMS: ReadonlyArray<{
  cssVar: string;
  label: string;
  fallback: string;
}> = [
  { cssVar: '--wb-comp-a-color', label: '合盤人物 A 主色', fallback: '#0d9488' },
  { cssVar: '--wb-comp-b-color', label: '合盤人物 B 主色', fallback: '#7c3aed' },
  { cssVar: '--wb-comp-center-color', label: '合盤已定義中心色', fallback: '#ffa946' },
  { cssVar: '--wb-comp-gate-circle-undefined', label: '合盤空白中心閘門圈', fallback: '#f2ba79' },
  { cssVar: '--wb-comp-gate-circle-defined', label: '合盤填色中心閘門圈', fallback: '#f9e0be' },
];

function loadSavedPalette(): Record<string, string> {
  try {
    const raw = localStorage.getItem(COMP_PALETTE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function applyCompositePaletteToRoot(palette: Record<string, string>) {
  const root = document.documentElement;
  for (const item of COMP_PALETTE_ITEMS) {
    const val = palette[item.cssVar];
    if (val && /^#[0-9a-fA-F]{6}$/.test(val)) {
      root.style.setProperty(item.cssVar, val);
    } else {
      root.style.removeProperty(item.cssVar);
    }
  }
}

/** 老師登入後可於前端即時微調 A+B 合盤 5 項配色，並自動存於裝置本機 localStorage */
export function CompositePaletteControl() {
  const [open, setOpen] = useState(false);
  const [palette, setPalette] = useState<Record<string, string>>(() => loadSavedPalette());

  useEffect(() => {
    applyCompositePaletteToRoot(palette);
  }, [palette]);

  const updateColor = (cssVar: string, val: string) => {
    setPalette((prev) => {
      const next = { ...prev, [cssVar]: val };
      try {
        localStorage.setItem(COMP_PALETTE_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // 忽略本機儲存限制
      }
      return next;
    });
  };

  const resetDefaults = () => {
    setPalette({});
    try {
      localStorage.removeItem(COMP_PALETTE_STORAGE_KEY);
    } catch {
      // 忽略本機儲存限制
    }
  };

  return (
    <div className="wb-comp-palette-wrap">
      <button
        type="button"
        className={`wb-layer-chip ${open ? 'wb-layer-chip--active' : ''}`}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        title="調整 A+B 合盤配色（僅存於本裝置）"
      >
        合盤配色
      </button>

      {open && (
        <div className="wb-comp-palette-card" role="region" aria-label="合盤配色設定">
          <div className="wb-comp-palette-head">
            <span>合盤配色（存於本裝置）</span>
            <div className="wb-comp-palette-head-actions">
              <button type="button" className="wb-layer-chip" onClick={resetDefaults}>
                還原預設
              </button>
              <button
                type="button"
                className="wb-layer-chip"
                onClick={() => setOpen(false)}
                aria-label="關閉合盤配色"
              >
                收合
              </button>
            </div>
          </div>

          <div className="wb-comp-palette-grid">
            {COMP_PALETTE_ITEMS.map((item) => {
              const curVal = palette[item.cssVar] || item.fallback;
              const hexVal = /^#[0-9a-fA-F]{6}$/.test(curVal) ? curVal : item.fallback;
              return (
                <label key={item.cssVar} className="wb-comp-palette-row">
                  <span className="wb-comp-palette-label">{item.label}</span>
                  <input
                    type="color"
                    className="wb-comp-palette-picker"
                    value={hexVal}
                    onChange={(e) => updateColor(item.cssVar, e.target.value)}
                  />
                  <input
                    type="text"
                    className="wb-comp-palette-hex"
                    value={curVal}
                    onChange={(e) => updateColor(item.cssVar, e.target.value.trim())}
                    maxLength={7}
                  />
                </label>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
