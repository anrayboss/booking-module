import { useState } from 'react';
import { COMMON_IANA_TIMEZONES } from '../data/cityTimezones';
import { CompositeAnalysisResult, CompositeChannelKind } from '../engine/compositeEngine';
import {
  formatUtcInTz,
  RETURN_CYCLE_LIST,
  ReturnCycleKind,
  ReturnCycleSolution,
} from '../engine/returnCycles';
import { BookingRecord } from '../types/booking';
import { BodyGraphHighlight, ChartElementClick } from './BodyGraph2DChart';
import { pickRandomGlowColor } from '../utils/glowPalette';

export type WorkbenchChartMode = 'natal' | 'return' | 'composite';
export type OverlayViewSlice = 'natal' | 'overlay' | 'secondary';

export interface PartnerInputState {
  name: string;
  birthDate: string;
  birthTime: string;
  birthCity: string;
  ianaTz: string;
}

const KIND_ORDER: CompositeChannelKind[] = [
  'electromagnetic',
  'companionship',
  'dominance',
  'compromise',
];

const KIND_META: Record<CompositeChannelKind, { zh: string; en: string }> = {
  electromagnetic: { zh: '火花', en: 'Electromagnetic' },
  companionship: { zh: '友誼', en: 'Companionship' },
  dominance: { zh: '主導', en: 'Dominance' },
  compromise: { zh: '妥協', en: 'Compromise' },
};

export function PhaseBControlBar({
  chartMode,
  onChangeChartMode,
  overlaySlice,
  onChangeOverlaySlice,
  returnKind,
  onChangeReturnKind,
  solarYear,
  onChangeSolarYear,
  lunarMonth,
  onChangeLunarMonth,
  onOpenReturnCycleCard,
  returnSolution,
  returnLoading,
  ianaTz,
  partnerInput,
  onChangePartnerInput,
  onComputePartner,
  partnerLoading,
  partnerErr,
  partnerReady,
  otherBookings,
  onPickBookingAsPartner,
}: {
  chartMode: WorkbenchChartMode;
  onChangeChartMode: (m: WorkbenchChartMode) => void;
  overlaySlice: OverlayViewSlice;
  onChangeOverlaySlice: (s: OverlayViewSlice) => void;
  returnKind: ReturnCycleKind;
  onChangeReturnKind: (k: ReturnCycleKind) => void;
  solarYear: number;
  onChangeSolarYear: (y: number) => void;
  lunarMonth: { year: number; month: number };
  onChangeLunarMonth: (next: { year: number; month: number }) => void;
  onOpenReturnCycleCard: (label: string) => void;
  returnSolution: ReturnCycleSolution | null;
  returnLoading: boolean;
  onSelectReturnPass?: (idx: number) => void;
  ianaTz: string;
  partnerInput: PartnerInputState;
  onChangePartnerInput: (next: PartnerInputState) => void;
  onComputePartner: () => void;
  partnerLoading: boolean;
  partnerErr: string;
  partnerReady: boolean;
  otherBookings: BookingRecord[];
  onPickBookingAsPartner: (b: BookingRecord) => void;
}) {
  const [showPartnerForm, setShowPartnerForm] = useState(!partnerReady);

  return (
    <div className="wb-phaseb-bar">
      {/* 頂層三模式切換：本命 ／ 回歸盤 ／ 雙人合盤 */}
      <div className="seg-row wb-phaseb-mode-row">
        {(
          [
            { id: 'natal', label: '本命' },
            { id: 'return', label: '回歸盤' },
            { id: 'composite', label: '雙人合盤' },
          ] as const
        ).map((m) => (
          <button
            key={m.id}
            type="button"
            className={`seg-btn seg-btn--sm ${chartMode === m.id ? 'seg-btn--active' : ''}`}
            onClick={() => onChangeChartMode(m.id)}
          >
            {m.label}
          </button>
        ))}
      </div>

      {/* B-1：太陽回歸與三大回歸控制區 */}
      {chartMode === 'return' && (
        <div className="wb-phaseb-box">
          <div className="wb-layer-chips">
            {RETURN_CYCLE_LIST.map((rc) => (
              <button
                key={rc.id}
                type="button"
                className={`wb-layer-chip ${returnKind === rc.id ? 'wb-layer-chip--active' : ''}`}
                onClick={() => onChangeReturnKind(rc.id)}
                title={rc.label}
              >
                {rc.shortLabel}
              </button>
            ))}
          </div>

          <div className="wb-phaseb-subrow">
            {returnKind === 'solar' && (
              <label className="wb-phaseb-year-box">
                <span>年份</span>
                <button
                  type="button"
                  className="wb-24h-spin-btn wb-phaseb-yr-btn"
                  onClick={() => onChangeSolarYear(Math.max(1901, solarYear - 1))}
                  aria-label="前一年"
                >
                  ◀
                </button>
                <input
                  type="number"
                  min={1901}
                  max={2099}
                  className="wb-phaseb-yr-input"
                  value={solarYear}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v >= 1901 && v <= 2099) onChangeSolarYear(Math.round(v));
                  }}
                />
                <button
                  type="button"
                  className="wb-24h-spin-btn wb-phaseb-yr-btn"
                  onClick={() => onChangeSolarYear(Math.min(2099, solarYear + 1))}
                  aria-label="後一年"
                >
                  ▶
                </button>
              </label>
            )}

            {returnKind === 'lunar' && (
              <label className="wb-phaseb-year-box">
                <span>月份</span>
                <button
                  type="button"
                  className="wb-24h-spin-btn wb-phaseb-yr-btn"
                  onClick={() => {
                    const d = new Date(Date.UTC(lunarMonth.year, lunarMonth.month - 2, 1));
                    onChangeLunarMonth({ year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 });
                  }}
                  aria-label="上個月"
                >
                  ◀
                </button>
                <span className="wb-phaseb-yr-input" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minWidth: 74 }}>
                  {lunarMonth.year}-{String(lunarMonth.month).padStart(2, '0')}
                </span>
                <button
                  type="button"
                  className="wb-24h-spin-btn wb-phaseb-yr-btn"
                  onClick={() => {
                    const d = new Date(Date.UTC(lunarMonth.year, lunarMonth.month, 1));
                    onChangeLunarMonth({ year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 });
                  }}
                  aria-label="下個月"
                >
                  ▶
                </button>
              </label>
            )}

            <div className="wb-phaseb-slice-group">
              {(
                [
                  { id: 'natal', label: '本命' },
                  { id: 'overlay', label: '本命＋回歸合盤' },
                  { id: 'secondary', label: '回歸盤' },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`wb-layer-chip ${overlaySlice === s.id ? 'wb-layer-chip--active' : ''}`}
                  onClick={() => onChangeOverlaySlice(s.id)}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {!returnLoading && returnSolution?.outOfRange && (
            <div className="wb-phaseb-meta muted">此次回歸年份超出 DE442s 星曆範圍（1900–2100）</div>
          )}
          {returnSolution && returnSolution.hitsUtc.length > 0 && (() => {
            const activeMeta = RETURN_CYCLE_LIST.find((r) => r.id === returnKind) || RETURN_CYCLE_LIST[0];
            return (
              <div className="wb-phaseb-hits">
                <span className="wb-phaseb-meta">
                  精確通過（{ianaTz}）：<strong>{formatUtcInTz(returnSolution.hitsUtc[0], ianaTz)}</strong>
                </span>
                <button
                  type="button"
                  className="wb-layer-chip"
                  onClick={() => onOpenReturnCycleCard(activeMeta.label)}
                  title={`點擊開啟「${activeMeta.label}」Notion 知識卡`}
                >
                  {activeMeta.label}說明
                </button>
              </div>
            );
          })()}
        </div>
      )}

      {/* B-2：雙人合盤對象選擇與輸入區 */}
      {chartMode === 'composite' && (
        <div className="wb-phaseb-box">
          <div className="wb-phaseb-subrow">
            {returnKind === 'lunar' && (
              <label className="wb-phaseb-year-box">
                <span>月份</span>
                <button
                  type="button"
                  className="wb-24h-spin-btn wb-phaseb-yr-btn"
                  onClick={() => {
                    const d = new Date(Date.UTC(lunarMonth.year, lunarMonth.month - 2, 1));
                    onChangeLunarMonth({ year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 });
                  }}
                  aria-label="上個月"
                >
                  ◀
                </button>
                <span className="wb-phaseb-yr-input" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minWidth: 74 }}>
                  {lunarMonth.year}-{String(lunarMonth.month).padStart(2, '0')}
                </span>
                <button
                  type="button"
                  className="wb-24h-spin-btn wb-phaseb-yr-btn"
                  onClick={() => {
                    const d = new Date(Date.UTC(lunarMonth.year, lunarMonth.month, 1));
                    onChangeLunarMonth({ year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 });
                  }}
                  aria-label="下個月"
                >
                  ▶
                </button>
              </label>
            )}

            <div className="wb-phaseb-slice-group">
              {(
                [
                  { id: 'natal', label: '本命 (A)' },
                  { id: 'overlay', label: '雙人合盤 (A＋B)' },
                  { id: 'secondary', label: `${partnerInput.name || '對象'} (B)` },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`wb-layer-chip ${overlaySlice === s.id ? 'wb-layer-chip--active' : ''}`}
                  onClick={() => onChangeOverlaySlice(s.id)}
                  disabled={s.id !== 'natal' && !partnerReady}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="wb-layer-chip"
              onClick={() => setShowPartnerForm((v) => !v)}
            >
              {showPartnerForm ? '收合對象資料' : '更換對象'}
            </button>
          </div>

          {showPartnerForm && (
            <div className="wb-partner-form">
              {otherBookings.length > 0 && (
                <div className="wb-partner-quick">
                  <span className="wb-phaseb-meta">從預約清單帶入：</span>
                  <div className="wb-layer-chips">
                    {otherBookings.slice(0, 8).map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        className="wb-layer-chip"
                        onClick={() => {
                          onPickBookingAsPartner(b);
                          setShowPartnerForm(false);
                        }}
                      >
                        {b.nickname}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="field-grid field-grid--2">
                <label className="field">
                  <span>對象稱呼（選填）</span>
                  <input
                    type="text"
                    placeholder="例如：伴侶／合作夥伴"
                    value={partnerInput.name}
                    onChange={(e) => onChangePartnerInput({ ...partnerInput, name: e.target.value })}
                  />
                </label>
                <label className="field">
                  <span>出生時區</span>
                  <select
                    className="select-input"
                    value={partnerInput.ianaTz}
                    onChange={(e) => onChangePartnerInput({ ...partnerInput, ianaTz: e.target.value })}
                    aria-label="對象時區"
                  >
                    {COMMON_IANA_TIMEZONES.map((z) => (
                      <option key={z.tz} value={z.tz}>
                        {z.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="field-grid field-grid--2" style={{ marginTop: 8 }}>
                <label className="field">
                  <span>西元出生日期 *</span>
                  <input
                    type="date"
                    value={partnerInput.birthDate}
                    onChange={(e) => onChangePartnerInput({ ...partnerInput, birthDate: e.target.value })}
                  />
                </label>
                <label className="field">
                  <span>出生時間</span>
                  <input
                    type="time"
                    value={partnerInput.birthTime}
                    onChange={(e) => onChangePartnerInput({ ...partnerInput, birthTime: e.target.value })}
                  />
                </label>
              </div>

              <button
                type="button"
                className="btn btn--ghost wb-partner-submit"
                disabled={partnerLoading || !partnerInput.birthDate}
                onClick={() => {
                  onComputePartner();
                  setShowPartnerForm(false);
                }}
              >
                {partnerLoading ? '計算中…' : '計算雙人合盤'}
              </button>
              {partnerErr && <div className="alert-error">{partnerErr}</div>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** 合盤互動摘要卡（嚴格採用 Victor Notion「二十、合圖 Composite」之術語；支援點擊標題列折疊／展開） */
export function CompositeSummaryCard({
  analysis,
  labelA,
  labelB,
  hideRelationshipTheme = false,
  onHoverHighlight,
  onOpenChannelCard,
}: {
  analysis: CompositeAnalysisResult;
  labelA: string;
  labelB: string;
  hideRelationshipTheme?: boolean;
  onHoverHighlight: (hl: BodyGraphHighlight | null) => void;
  onOpenChannelCard: (item: ChartElementClick) => void;
}) {
  const [folded, setFolded] = useState(false);

  return (
    <div className={`wb-comp-card ${folded ? 'wb-comp-card--folded' : ''}`}>
      <button
        type="button"
        className="wb-comp-toggle-head"
        onClick={() => setFolded((v) => !v)}
        aria-expanded={!folded}
        title={folded ? '點擊展開合盤互動摘要' : '點擊收合合盤互動摘要'}
      >
        {hideRelationshipTheme ? (
          <div className="wb-comp-theme">
            <strong>通道互動（{analysis.channels.length}）</strong>
          </div>
        ) : (
          <div className="wb-comp-head">
            <div className="wb-comp-theme">
              <span className="wb-comp-ratio">{analysis.theme.ratio}</span>
              <strong>{analysis.theme.lifestyleTitle}</strong>
            </div>
            <div className="wb-comp-sublines">
              <small className="muted wb-comp-legend">
                <span className="wb-comp-dot wb-comp-dot--a" aria-hidden="true" />
                <span>{labelA}</span>
                <span>＋</span>
                <span className="wb-comp-dot wb-comp-dot--b" aria-hidden="true" />
                <span>{labelB}</span>
              </small>
              <small className="muted">
                {analysis.theme.marketTitle}（{analysis.theme.enTitle}）
              </small>
            </div>
          </div>
        )}
        <span className="wb-acc-caret" aria-hidden="true">
          {folded ? '▸' : '▾'}
        </span>
      </button>

      {!folded && (
        <div className="wb-comp-groups">
          {KIND_ORDER.map((kind) => {
            const list = analysis.channels.filter((c) => c.kind === kind);
            if (list.length === 0) return null;
            const meta = KIND_META[kind];
            return (
              <div key={kind} className="wb-comp-row">
                <span className="wb-comp-kind" title={meta.en}>
                  {meta.zh} ({list.length})
                </span>
                <div className="wb-layer-chips">
                  {list.map((ch) => (
                    <button
                      key={ch.code}
                      type="button"
                      className={`wb-layer-chip wb-comp-ch-chip wb-comp-ch-chip--${kind}`}
                      onMouseEnter={() =>
                        onHoverHighlight({
                          gates: [...ch.channel.gates],
                          centers: [...ch.channel.centers],
                          color: pickRandomGlowColor(),
                          linkedGates: [...ch.channel.gates],
                        })
                      }
                      onMouseLeave={() => onHoverHighlight(null)}
                      onClick={() =>
                        onOpenChannelCard({
                          category: 'Channel',
                          value: ch.code,
                          displayValue: `Channel ${ch.code}`,
                        })
                      }
                      title={ch.ownerNote ? `${ch.code} ${ch.ownerNote} — 點擊開啟通道卡` : `${ch.code} — 點擊開啟通道卡`}
                    >
                      <span>{ch.code}</span>
                      {ch.ownerNote && (
                        <>
                          {' '}
                          <small className="wb-comp-owner">{ch.ownerNote}</small>
                        </>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
