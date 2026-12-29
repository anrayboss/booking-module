import { useRef, useState } from 'react';
import {
  Day24hScanResult,
  Day24hTransition,
  formatMinutesToHHMM,
} from '../utils/dayScanner24h';
import { PlanetGlyphIcon } from './PlanetGlyph';

const LARGE_STEP_PRESETS = [120, 180, 240, 300, 360] as const;

export function normalizeStepMinutes(raw: number): number {
  if (!Number.isFinite(raw) || raw < 1) return 1;
  const rounded = Math.round(raw);
  if (rounded <= 60) return rounded;
  // 超過 60 分鐘自動吸附至最接近的固定大刻度（120 / 180 / 240 / 300 / 360）
  let best: number = LARGE_STEP_PRESETS[0];
  let bestDiff = Math.abs(rounded - best);
  for (const preset of LARGE_STEP_PRESETS) {
    const diff = Math.abs(rounded - preset);
    if (diff < bestDiff) {
      best = preset;
      bestDiff = diff;
    }
  }
  return best;
}

function TransitionBadge({
  tr,
  align,
  onJump,
}: {
  tr: Day24hTransition;
  align: 'left' | 'right';
  onJump: (targetMin: number) => void;
}) {
  const jumpMin = align === 'left' ? Math.max(0, tr.minute - 1) : Math.min(1439, tr.minute);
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
  minutes,
  initialMinutes,
  stepMinutes,
  scan,
  onChangeMinutes,
  onChangeStep,
  onReset,
  labelDragProps,
}: {
  minutes: number;
  initialMinutes: number;
  stepMinutes: number;
  scan: Day24hScanResult | null;
  onChangeMinutes: (min: number) => void;
  onChangeStep: (step: number) => void;
  onReset: () => void;
  labelDragProps?: React.HTMLAttributes<HTMLSpanElement>;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [stepDraft, setStepDraft] = useState(String(stepMinutes));

  const isCalibrated = minutes !== initialMinutes;
  const pct = (minutes / 1439) * 100;

  const activeSegment =
    scan?.segments.find((seg) => minutes >= seg.startMin && minutes < seg.endMin) ||
    scan?.segments[scan.segments.length - 1] ||
    null;

  const clientXToSnappedMinutes = (clientX: number): number => {
    const el = trackRef.current;
    if (!el) return minutes;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const rawMin = ratio * 1439;
    const snapped = Math.round(rawMin / stepMinutes) * stepMinutes;
    return Math.max(0, Math.min(1439, snapped));
  };

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    onChangeMinutes(clientXToSnappedMinutes(e.clientX));
  };

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    onChangeMinutes(clientXToSnappedMinutes(e.clientX));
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

  const commitStepDraft = () => {
    const parsed = Number(stepDraft);
    const next = normalizeStepMinutes(parsed);
    setStepDraft(String(next));
    onChangeStep(next);
  };

  return (
    <div className="wb-24h-wrap">
      {/* 左側對齊底下圖層標題：標題（可拖曳排序）＋ 分鐘刻度輸入框 */}
      <div className="wb-24h-left">
        <span
          className="wb-layer-group__label wb-layer-group__label--drag wb-24h-title"
          title="拖曳標題可調整圖層順序"
          {...labelDragProps}
        >
          24H 推演
        </span>
        <label className="wb-24h-step-box" title="設定滑桿移動刻度：1~60 分鐘自由輸入，60 以上固定 120/180/240/300/360 分鐘">
          <input
            type="number"
            min={1}
            max={360}
            list="wb-24h-step-presets"
            className="wb-24h-step-input"
            value={stepDraft}
            onChange={(e) => {
              setStepDraft(e.target.value);
              const v = Number(e.target.value);
              if (Number.isFinite(v) && v >= 1 && v <= 60) {
                onChangeStep(Math.round(v));
              }
            }}
            onBlur={commitStepDraft}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                commitStepDraft();
                e.currentTarget.blur();
              }
            }}
            aria-label="控制球移動刻度（分鐘）"
          />
          <span className="wb-24h-step-unit">m</span>
          <datalist id="wb-24h-step-presets">
            <option value="1" />
            <option value="5" />
            <option value="10" />
            <option value="15" />
            <option value="30" />
            <option value="60" />
            <option value="120" />
            <option value="180" />
            <option value="240" />
            <option value="300" />
            <option value="360" />
          </datalist>
        </label>
      </div>

      {/* 右側：時間狀態列 ＋ 24H 分段發光滑桿 ＋ 當前區塊星體跨閘門摘要 */}
      <div className="wb-24h-main">
        <div className="wb-24h-head">
          <span className="wb-24h-clock">{formatMinutesToHHMM(minutes)}</span>
          <span className={`wb-24h-status ${isCalibrated ? 'wb-24h-status--cal' : ''}`}>
            {isCalibrated ? '時間校準' : '初始輸入'}
          </span>
          {isCalibrated && (
            <button
              type="button"
              className="wb-24h-reset"
              onClick={onReset}
              title={`還原至初始輸入時間 ${formatMinutesToHHMM(initialMinutes)}`}
            >
              ↺ 還原
            </button>
          )}
          <span className="wb-24h-legend" title="淺奶油細線＝星體跨閘門；暖橘粗線＝核心屬性（Type/Profile/Authority/Definition/人生主題）變動">
            <i className="wb-24h-dot wb-24h-dot--gate" />閘門
            <i className="wb-24h-dot wb-24h-dot--major" />核心
          </span>
        </div>

        {/* 24H 控制條本體（0 ~ 24，星體跨閘門切分區塊，所在區塊發光填滿） */}
        <div
          ref={trackRef}
          className="wb-24h-track"
          onPointerDown={handleTrackPointerDown}
          onPointerMove={handleTrackPointerMove}
          onPointerUp={handleTrackPointerUp}
          onPointerCancel={handleTrackPointerUp}
          role="slider"
          aria-label="24 小時出生時間推演滑桿"
          aria-valuemin={0}
          aria-valuemax={1439}
          aria-valuenow={minutes}
          aria-valuetext={formatMinutesToHHMM(minutes)}
        >
          {/* 區塊底條與當前所在區塊發光填滿 */}
          {(scan?.segments || [{ index: 0, startMin: 0, endMin: 1440, startTransition: null, endTransition: null }]).map(
            (seg) => {
              const leftPct = (seg.startMin / 1440) * 100;
              const widthPct = ((seg.endMin - seg.startMin) / 1440) * 100;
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

          {/* 切換點垂直分隔線 */}
          {scan?.transitions.map((tr) => (
            <div
              key={`tr-${tr.minute}`}
              className={`wb-24h-tick ${tr.isMajor ? 'wb-24h-tick--major' : ''}`}
              style={{ left: `${(tr.minute / 1440) * 100}%` }}
              title={`${tr.timeLabel} ${tr.changes.map((c) => `${c.body} ${c.fromGate}→${c.toGate}`).join('、')}`}
            />
          ))}

          {/* 控制球（Thumb） */}
          <div className={`wb-24h-thumb ${dragging ? 'wb-24h-thumb--drag' : ''}`} style={{ left: `${pct}%` }}>
            {dragging && <span className="wb-24h-thumb-tip">{formatMinutesToHHMM(minutes)}</span>}
          </div>
        </div>

        <div className="wb-24h-axis">
          <span>0</span>
          <span>6</span>
          <span>12</span>
          <span>18</span>
          <span>24</span>
        </div>

        {/* 當前區塊星體跨閘門摘要（點擊可快速跳至前後切換點） */}
        {activeSegment && (
          <div className="wb-24h-summary">
            {activeSegment.startTransition ? (
              <TransitionBadge tr={activeSegment.startTransition} align="left" onJump={onChangeMinutes} />
            ) : (
              <span className="wb-24h-edge">00:00</span>
            )}
            <span className="wb-24h-range">
              {formatMinutesToHHMM(activeSegment.startMin)}–
              {activeSegment.endMin >= 1440 ? '24:00' : formatMinutesToHHMM(activeSegment.endMin)}
            </span>
            {activeSegment.endTransition ? (
              <TransitionBadge tr={activeSegment.endTransition} align="right" onJump={onChangeMinutes} />
            ) : (
              <span className="wb-24h-edge">24:00</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
