import { useEffect, useRef, useState } from 'react';
import {
  clampSpanCount,
  Day24hScanResult,
  Day24hTransition,
  formatOffsetInTz,
  getSpanUnitMeta,
  TIME_SPAN_UNITS,
  TimeSpanUnit,
} from '../utils/dayScanner24h';
import { PlanetGlyphIcon } from './PlanetGlyph';

function TransitionBadge({
  tr,
  align,
  maxMin,
  onJump,
}: {
  tr: Day24hTransition;
  align: 'left' | 'right';
  maxMin: number;
  onJump: (targetMin: number) => void;
}) {
  const jumpMin = align === 'left' ? Math.max(0, tr.minute - 1) : Math.min(maxMin, tr.minute);
  return (
    <button
      type="button"
      className={`wb-24h-tr-pill ${tr.isMajor ? 'wb-24h-tr-pill--major' : ''}`}
      onClick={() => onJump(jumpMin)}
      title={
        tr.isMajor
          ? `${tr.timeLabel} 核心屬性變動（${tr.majorDiffs.join('、')}）— 點擊跳轉`
          : `${tr.timeLabel} 星體跨閘門 — 點擊跳轉`
      }
    >
      <span className="wb-24h-tr-time">{tr.timeLabel}</span>
      {tr.changes.slice(0, 2).map((ch, idx) => (
        <span
          key={`${ch.side}-${ch.body}-${idx}`}
          className={`wb-24h-tr-change wb-24h-tr-change--${ch.side}`}
        >
          <PlanetGlyphIcon body={ch.body} size={11} strokeWidth={1.5} />
          <span>
            {ch.fromGate}→{ch.toGate}
          </span>
        </span>
      ))}
      {tr.isMajor && <span className="wb-24h-tr-major-dot" title={tr.majorDiffs.join('、')} />}
    </button>
  );
}

export function DayScrubber24h({
  windowStartUtc,
  ianaTz,
  offsetMinutes,
  initialMinutes,
  spanCount,
  spanUnit,
  spanDays,
  scan,
  onChangeOffsetMinutes,
  onChangeSpan,
  onReset,
}: {
  windowStartUtc: Date;
  ianaTz: string;
  offsetMinutes: number;
  initialMinutes: number;
  spanCount: number;
  spanUnit: TimeSpanUnit;
  spanDays: number;
  scan: Day24hScanResult | null;
  onChangeOffsetMinutes: (min: number) => void;
  onChangeSpan: (count: number, unit: TimeSpanUnit) => void;
  onReset: () => void;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const wheelBoxRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [countDraft, setCountDraft] = useState(String(spanCount));
  const [unitPickerOpen, setUnitPickerOpen] = useState(false);

  useEffect(() => {
    setCountDraft(String(spanCount));
  }, [spanCount]);

  useEffect(() => {
    if (!unitPickerOpen) return;
    const onDown = (e: PointerEvent) => {
      if (wheelBoxRef.current && !wheelBoxRef.current.contains(e.target as Node)) {
        setUnitPickerOpen(false);
      }
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [unitPickerOpen]);

  const totalMinutes = spanDays * 1440;
  const maxMin = totalMinutes - 1;
  const is24hMode = spanDays === 1;
  const unitMeta = getSpanUnitMeta(spanUnit);

  const isCalibrated = offsetMinutes !== initialMinutes;
  const pct = (offsetMinutes / Math.max(1, maxMin)) * 100;

  const activeSegment =
    is24hMode && scan
      ? scan.segments.find((seg) => offsetMinutes >= seg.startMin && offsetMinutes < seg.endMin) ||
        scan.segments[scan.segments.length - 1] ||
        null
      : null;

  // 控制球鎖定 1 分鐘刻度
  const clientXToMinute = (clientX: number): number => {
    const el = trackRef.current;
    if (!el) return offsetMinutes;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    return Math.max(0, Math.min(maxMin, Math.round(ratio * maxMin)));
  };

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    onChangeOffsetMinutes(clientXToMinute(e.clientX));
  };

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    onChangeOffsetMinutes(clientXToMinute(e.clientX));
  };

  const handleTrackPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragging) {
      setDragging(false);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // 忽略釋放例外
      }
    }
  };

  const commitCountDraft = () => {
    const next = clampSpanCount(Number(countDraft), spanUnit);
    setCountDraft(String(next));
    onChangeSpan(next, spanUnit);
  };

  const stepCountBy = (delta: number) => {
    const next = clampSpanCount(spanCount + delta, spanUnit);
    setCountDraft(String(next));
    onChangeSpan(next, spanUnit);
  };

  const currentClockText = formatOffsetInTz(
    windowStartUtc,
    offsetMinutes,
    ianaTz,
    spanDays === 1 ? 'hhmm' : 'full'
  );

  const axisLabels =
    spanDays === 1
      ? ['0', '6', '12', '18', '24']
      : [0, 0.25, 0.5, 0.75, 1].map((r) =>
          formatOffsetInTz(windowStartUtc, Math.round(r * maxMin), ianaTz, 'mmdd')
        );

  return (
    <div className="wb-24h-wrap">
      {/* 左側自訂時間寬度控制：上下箭頭（最左）→ 數字輸入框 → 單位按鈕（點擊跳出拉霸選擇 日/週/月/季/年） */}
      <div className="wb-24h-span-ctrl" ref={wheelBoxRef}>
        <div className="wb-24h-spinners">
          <button
            type="button"
            className="wb-24h-spin-btn"
            onClick={() => stepCountBy(1)}
            disabled={spanCount >= unitMeta.maxCount}
            aria-label="增加時間寬度"
            title="增加"
          >
            ▲
          </button>
          <button
            type="button"
            className="wb-24h-spin-btn"
            onClick={() => stepCountBy(-1)}
            disabled={spanCount <= 1}
            aria-label="減少時間寬度"
            title="減少"
          >
            ▼
          </button>
        </div>
        <input
          type="text"
          inputMode="numeric"
          className="wb-24h-span-input"
          value={countDraft}
          onChange={(e) => {
            const digits = e.target.value.replace(/[^\d]/g, '').slice(0, 3);
            setCountDraft(digits);
          }}
          onBlur={commitCountDraft}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp') {
              e.preventDefault();
              stepCountBy(1);
            } else if (e.key === 'ArrowDown') {
              e.preventDefault();
              stepCountBy(-1);
            } else if (e.key === 'Enter') {
              commitCountDraft();
              e.currentTarget.blur();
            }
          }}
          aria-label="時間寬度數值"
          title={`輸入時間寬度（最長 1 年，目前單位上限 ${unitMeta.maxCount}${unitMeta.label}）`}
        />
        <button
          type="button"
          className={`wb-24h-unit-btn ${unitPickerOpen ? 'wb-24h-unit-btn--open' : ''}`}
          onClick={() => setUnitPickerOpen((v) => !v)}
          aria-expanded={unitPickerOpen}
          title="點擊開啟時間單位選擇拉霸（日／週／月／季／年）"
        >
          {unitMeta.label}
        </button>

        {unitPickerOpen && (
          <div className="wb-24h-wheel-popover" role="listbox" aria-label="時間單位選擇拉霸">
            <div className="wb-24h-wheel-highlight" aria-hidden="true" />
            {TIME_SPAN_UNITS.map((u) => {
              const selected = u.id === spanUnit;
              return (
                <button
                  key={u.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  className={`wb-24h-wheel-item ${selected ? 'wb-24h-wheel-item--active' : ''}`}
                  onClick={() => {
                    const nextCount = clampSpanCount(spanCount, u.id);
                    setCountDraft(String(nextCount));
                    onChangeSpan(nextCount, u.id);
                    setUnitPickerOpen(false);
                  }}
                >
                  {u.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 右側：時間狀態列 ＋ 1 分鐘精度分段發光滑桿 ＋ 當前區塊星體跨閘門摘要 */}
      <div className="wb-24h-main">
        <div className="wb-24h-head">
          <span className="wb-24h-clock">{currentClockText}</span>
          <span className={`wb-24h-status ${isCalibrated ? 'wb-24h-status--cal' : ''}`}>
            {isCalibrated ? '時間校準' : '初始輸入'}
          </span>
          {isCalibrated && (
            <button
              type="button"
              className="wb-24h-reset"
              onClick={onReset}
              title={`還原至初始輸入時間 ${formatOffsetInTz(windowStartUtc, initialMinutes, ianaTz, 'hhmm')}`}
            >
              ↺ 還原
            </button>
          )}
          {is24hMode && (
            <span className="wb-24h-legend" title="淺奶油細線＝星體跨閘門；暖橘粗線＝核心屬性變動（控制球固定 1 分鐘精度）">
              <i className="wb-24h-dot wb-24h-dot--gate" />閘門
              <i className="wb-24h-dot wb-24h-dot--major" />核心
            </span>
          )}
        </div>

        <div
          ref={trackRef}
          className="wb-24h-track"
          onPointerDown={handleTrackPointerDown}
          onPointerMove={handleTrackPointerMove}
          onPointerUp={handleTrackPointerUp}
          onPointerCancel={handleTrackPointerUp}
          role="slider"
          aria-label="時間旅行推演滑桿（1 分鐘精度）"
          aria-valuemin={0}
          aria-valuemax={maxMin}
          aria-valuenow={offsetMinutes}
          aria-valuetext={currentClockText}
        >
          {is24hMode ? (
            <>
              {(scan?.segments || [{ index: 0, startMin: 0, endMin: totalMinutes, startTransition: null, endTransition: null }]).map(
                (seg) => {
                  const leftPct = (seg.startMin / totalMinutes) * 100;
                  const widthPct = ((seg.endMin - seg.startMin) / totalMinutes) * 100;
                  const isActive = activeSegment ? activeSegment.index === seg.index : true;
                  return (
                    <div
                      key={`seg-${seg.index}`}
                      className={`wb-24h-seg ${isActive ? 'wb-24h-seg--active' : ''}`}
                      style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                    />
                  );
                }
              )}

              {scan?.transitions.map((tr) => (
                <div
                  key={`tr-${tr.minute}`}
                  className={`wb-24h-tick ${tr.isMajor ? 'wb-24h-tick--major' : ''}`}
                  style={{ left: `${(tr.minute / totalMinutes) * 100}%` }}
                  title={`${tr.timeLabel} ${tr.changes.map((c) => `${c.body} ${c.fromGate}→${c.toGate}`).join('、')}`}
                />
              ))}
            </>
          ) : (
            <div className="wb-24h-seg wb-24h-seg--active" style={{ left: '0%', width: `${pct}%` }} />
          )}

          <div className={`wb-24h-thumb ${dragging ? 'wb-24h-thumb--drag' : ''}`} style={{ left: `${pct}%` }}>
            {dragging && (
              <span className="wb-24h-thumb-tip">
                {formatOffsetInTz(windowStartUtc, offsetMinutes, ianaTz, spanDays === 1 ? 'hhmm' : 'mmdd_hhmm')}
              </span>
            )}
          </div>
        </div>

        <div className="wb-24h-axis">
          {axisLabels.map((lbl, idx) => (
            <span key={`${lbl}-${idx}`}>{lbl}</span>
          ))}
        </div>

        {is24hMode && activeSegment && (
          <div className="wb-24h-summary">
            {activeSegment.startTransition ? (
              <TransitionBadge tr={activeSegment.startTransition} align="left" maxMin={maxMin} onJump={onChangeOffsetMinutes} />
            ) : (
              <span className="wb-24h-edge">{axisLabels[0]}</span>
            )}
            <span className="wb-24h-range">
              {formatOffsetInTz(windowStartUtc, activeSegment.startMin, ianaTz, spanDays === 1 ? 'hhmm' : 'mmdd_hhmm')}
              –
              {activeSegment.endMin >= totalMinutes
                ? spanDays === 1
                  ? '24:00'
                  : formatOffsetInTz(windowStartUtc, maxMin, ianaTz, 'mmdd_hhmm')
                : formatOffsetInTz(windowStartUtc, activeSegment.endMin, ianaTz, spanDays === 1 ? 'hhmm' : 'mmdd_hhmm')}
            </span>
            {activeSegment.endTransition ? (
              <TransitionBadge tr={activeSegment.endTransition} align="right" maxMin={maxMin} onJump={onChangeOffsetMinutes} />
            ) : (
              <span className="wb-24h-edge">{spanDays === 1 ? '24:00' : axisLabels[axisLabels.length - 1]}</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
