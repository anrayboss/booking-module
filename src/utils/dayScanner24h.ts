import { computeEphemeris30Sync, Ephemeris30Result } from '../engine/ephemerisCore';
import {
  analyzeBodygraph,
  CelestialBodyKey,
  DerivedBodygraphProps,
  PLANET_ORDER_CORE,
} from '../engine/hdCalculator';

export type TimeSpanUnit = 'day' | 'week' | 'month' | 'quarter' | 'year';

export const TIME_SPAN_UNITS: ReadonlyArray<{
  id: TimeSpanUnit;
  label: string;
  days: number;
  maxCount: number;
}> = [
  { id: 'day', label: '日', days: 1, maxCount: 365 },
  { id: 'week', label: '週', days: 7, maxCount: 52 },
  { id: 'month', label: '月', days: 30, maxCount: 12 },
  { id: 'quarter', label: '季', days: 90, maxCount: 4 },
  { id: 'year', label: '年', days: 365, maxCount: 1 },
];

export function getSpanUnitMeta(unit: TimeSpanUnit) {
  return TIME_SPAN_UNITS.find((u) => u.id === unit) || TIME_SPAN_UNITS[0];
}

export function clampSpanCount(rawCount: number, unit: TimeSpanUnit): number {
  const meta = getSpanUnitMeta(unit);
  if (!Number.isFinite(rawCount) || rawCount < 1) return 1;
  return Math.max(1, Math.min(meta.maxCount, Math.round(rawCount)));
}

export function computeSpanTotalDays(count: number, unit: TimeSpanUnit): number {
  const meta = getSpanUnitMeta(unit);
  return Math.min(365, clampSpanCount(count, unit) * meta.days);
}

export interface GateTransitionItem {
  side: 'design' | 'personality';
  body: CelestialBodyKey;
  fromGate: number;
  toGate: number;
}

export interface Day24hTransition {
  /** 相對於視窗起點的精確切換分鐘數（0 .. totalMinutes - 1） */
  minute: number;
  timeLabel: string;
  changes: GateTransitionItem[];
  /** 是否引發 Type / Profile / Authority / Definition / Incarnation Cross 核心屬性變動 */
  isMajor: boolean;
  majorDiffs: string[];
}

export interface Day24hSegment {
  index: number;
  startMin: number;
  endMin: number;
  startTransition: Day24hTransition | null;
  endTransition: Day24hTransition | null;
}

export interface Day24hScanResult {
  totalMinutes: number;
  spanDays: number;
  transitions: Day24hTransition[];
  segments: Day24hSegment[];
}

export function formatMinutesToHHMM(min: number): string {
  const mod = ((Math.round(min) % 1440) + 1440) % 1440;
  const hh = Math.floor(mod / 60);
  const mm = mod % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function parseHHMMToMinutes(timeStr?: string): number {
  if (!timeStr) return 12 * 60;
  const m = timeStr.match(/(\d{1,2}):(\d{2})/);
  if (!m) return 12 * 60;
  const hh = Math.max(0, Math.min(23, Number(m[1])));
  const mm = Math.max(0, Math.min(59, Number(m[2])));
  return hh * 60 + mm;
}

/** 將視窗起點 UTC + 偏移分鐘數，格式化為目標時區的日期／時間字串 */
export function formatOffsetInTz(
  windowStartUtc: Date,
  offsetMinutes: number,
  ianaTz: string,
  mode: 'hhmm' | 'mmdd' | 'mmdd_hhmm' | 'full'
): string {
  const d = new Date(windowStartUtc.getTime() + Math.round(offsetMinutes) * 60000);
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: ianaTz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(d);
    const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
    const yyyy = get('year');
    const mm = get('month');
    const dd = get('day');
    const hh = get('hour') === '24' ? '00' : get('hour');
    const mi = get('minute');
    if (mode === 'hhmm') return `${hh}:${mi}`;
    if (mode === 'mmdd') return `${mm}/${dd}`;
    if (mode === 'mmdd_hhmm') return `${mm}/${dd} ${hh}:${mi}`;
    return `${yyyy}-${mm}-${dd} ${hh}:${mi}`;
  } catch {
    return formatMinutesToHHMM(offsetMinutes);
  }
}

function getTrackedBodies(
  toggles: { nodes: boolean; chiron: boolean; lilith: boolean },
  spanDays: number
): CelestialBodyKey[] {
  // 超過 14 天時排除月亮跨閘門切線（月亮 27 天繞一圈會切出數百條），但拖曳時仍即時計算月亮至 1 分鐘精度
  const list: CelestialBodyKey[] = PLANET_ORDER_CORE.filter((b) => {
    if (!toggles.nodes && (b === 'North Node' || b === 'South Node')) return false;
    if (spanDays > 14 && b === 'Moon') return false;
    if (spanDays > 90 && (b === 'Mercury' || b === 'Venus')) return false;
    return true;
  });
  if (toggles.chiron) list.push('Chiron');
  if (toggles.lilith) list.push('Lilith');
  return list;
}

function diffGateChanges(
  a: Ephemeris30Result,
  b: Ephemeris30Result,
  bodies: CelestialBodyKey[]
): GateTransitionItem[] {
  const out: GateTransitionItem[] = [];
  for (const side of ['personality', 'design'] as const) {
    for (const body of bodies) {
      const ga = a[side][body]?.gate;
      const gb = b[side][body]?.gate;
      if (ga && gb && ga !== gb) {
        out.push({ side, body, fromGate: ga, toGate: gb });
      }
    }
  }
  return out;
}

function diffMajorProps(a: DerivedBodygraphProps, b: DerivedBodygraphProps): string[] {
  const diffs: string[] = [];
  if (a.Type !== b.Type) diffs.push('Type');
  if (a.Profile !== b.Profile) diffs.push('Profile');
  if (a.Authority !== b.Authority) diffs.push('Authority');
  if (a.Definition !== b.Definition) diffs.push('Definition');
  if (a.CrossEnglish !== b.CrossEnglish) diffs.push('人生主題');
  return diffs;
}

/**
 * 掃描指定起點與時間寬度（1 日～1 年）內的所有星體跨閘門與核心屬性變動點（精確至 1 分鐘）。
 * 依約定不追蹤四大尖軸（ASC/DSC/MC/IC）作為分段切點。
 */
export function scanTimeWindowTransitions(
  windowStartUtc: Date,
  spanDays: number,
  ianaTz: string,
  lat: number,
  lng: number,
  toggles: { nodes: boolean; chiron: boolean; lilith: boolean }
): Day24hScanResult | null {
  const totalMinutes = Math.max(1440, Math.min(365 * 1440, spanDays * 1440));
  const trackedBodies = getTrackedBodies(toggles, spanDays);
  const startMs = windowStartUtc.getTime();
  const labelMode = spanDays === 1 ? 'hhmm' : 'mmdd_hhmm';

  const sampleAt = (offsetMin: number): { ephem: Ephemeris30Result; derived: DerivedBodygraphProps } | null => {
    const utc = new Date(startMs + offsetMin * 60000);
    const ephem = computeEphemeris30Sync(utc, lat, lng);
    if (!ephem) return null;
    const derived = analyzeBodygraph(ephem.design, ephem.personality, 1, {
      nodes: toggles.nodes,
      chiron: toggles.chiron,
      lilith: false,
      angles: false,
    });
    return { ephem, derived };
  };

  const first = sampleAt(0);
  if (!first) return null;

  // 動態調整粗掃描步長，確保 1 天～365 天都能在 50ms 內掃描完畢
  const coarseStep =
    spanDays <= 1 ? 10 : spanDays <= 7 ? 30 : spanDays <= 31 ? 120 : spanDays <= 120 ? 360 : 720;

  const sampleMins: number[] = [];
  for (let m = 0; m < totalMinutes; m += coarseStep) sampleMins.push(m);
  if (sampleMins[sampleMins.length - 1] !== totalMinutes - 1) sampleMins.push(totalMinutes - 1);

  const transitions: Day24hTransition[] = [];
  let prevMin = 0;
  let prevSnap = first;

  for (let i = 1; i < sampleMins.length; i++) {
    const curMin = sampleMins[i];
    const curSnap = sampleAt(curMin);
    if (!curSnap) continue;

    const gateChanges = diffGateChanges(prevSnap.ephem, curSnap.ephem, trackedBodies);
    const majorDiffs = diffMajorProps(prevSnap.derived, curSnap.derived);

    if (gateChanges.length > 0 || majorDiffs.length > 0) {
      let lo = prevMin;
      let hi = curMin;
      let loSnap = prevSnap;
      while (hi - lo > 1) {
        const mid = Math.floor((lo + hi) / 2);
        const midSnap = sampleAt(mid);
        if (!midSnap) break;
        const midGate = diffGateChanges(loSnap.ephem, midSnap.ephem, trackedBodies);
        const midMajor = diffMajorProps(loSnap.derived, midSnap.derived);
        if (midGate.length > 0 || midMajor.length > 0) {
          hi = mid;
        } else {
          lo = mid;
          loSnap = midSnap;
        }
      }
      const exactSnap = sampleAt(hi) || curSnap;
      const exactChanges = diffGateChanges(loSnap.ephem, exactSnap.ephem, trackedBodies);
      const exactMajor = diffMajorProps(loSnap.derived, exactSnap.derived);

      const prevTr = transitions[transitions.length - 1];
      if (prevTr && prevTr.minute === hi) {
        prevTr.changes.push(...exactChanges);
        prevTr.isMajor = prevTr.isMajor || exactMajor.length > 0;
        prevTr.majorDiffs = Array.from(new Set([...prevTr.majorDiffs, ...exactMajor]));
      } else {
        transitions.push({
          minute: hi,
          timeLabel: formatOffsetInTz(windowStartUtc, hi, ianaTz, labelMode),
          changes: exactChanges,
          isMajor: exactMajor.length > 0,
          majorDiffs: exactMajor,
        });
      }
    }

    prevMin = curMin;
    prevSnap = curSnap;
  }

  const segments: Day24hSegment[] = [];
  let cursor = 0;
  for (let i = 0; i < transitions.length; i++) {
    const tr = transitions[i];
    segments.push({
      index: segments.length,
      startMin: cursor,
      endMin: tr.minute,
      startTransition: i > 0 ? transitions[i - 1] : null,
      endTransition: tr,
    });
    cursor = tr.minute;
  }
  segments.push({
    index: segments.length,
    startMin: cursor,
    endMin: totalMinutes,
    startTransition: transitions.length > 0 ? transitions[transitions.length - 1] : null,
    endTransition: null,
  });

  return { totalMinutes, spanDays, transitions, segments };
}
