import { resolveLocalDateTimeToUtc } from '../data/cityTimezones';
import { computeEphemeris30Sync, Ephemeris30Result } from '../engine/ephemerisCore';
import {
  analyzeBodygraph,
  CelestialBodyKey,
  DerivedBodygraphProps,
  PLANET_ORDER_CORE,
} from '../engine/hdCalculator';

export interface GateTransitionItem {
  side: 'design' | 'personality';
  body: CelestialBodyKey;
  fromGate: number;
  toGate: number;
}

export interface Day24hTransition {
  /** 精確切換分鐘數（0..1439） */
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
  transitions: Day24hTransition[];
  segments: Day24hSegment[];
}

export function formatMinutesToHHMM(min: number): string {
  const clamped = Math.max(0, Math.min(1439, Math.round(min)));
  const hh = Math.floor(clamped / 60);
  const mm = clamped % 60;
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

function getTrackedBodies(toggles: { nodes: boolean; chiron: boolean; lilith: boolean }): CelestialBodyKey[] {
  const list: CelestialBodyKey[] = PLANET_ORDER_CORE.filter(
    (b) => toggles.nodes || (b !== 'North Node' && b !== 'South Node')
  );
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
 * 掃描指定出生日期 00:00–23:59（當地時區）所有核心星體跨閘門與核心屬性變動時間點（精確至 1 分鐘）。
 * 依約定不追蹤四大尖軸（ASC/DSC/MC/IC）作為分段切點，避免 24 小時切碎成上百段。
 */
export function scanDay24hTransitions(
  birthDate: string,
  ianaTz: string,
  lat: number,
  lng: number,
  toggles: { nodes: boolean; chiron: boolean; lilith: boolean }
): Day24hScanResult | null {
  const trackedBodies = getTrackedBodies(toggles);
  const sampleAt = (min: number): { ephem: Ephemeris30Result; derived: DerivedBodygraphProps } | null => {
    const utc = resolveLocalDateTimeToUtc(birthDate, formatMinutesToHHMM(min), ianaTz).utcDate;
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

  const STEP = 10;
  const sampleMins: number[] = [];
  for (let m = 0; m < 1440; m += STEP) sampleMins.push(m);
  if (sampleMins[sampleMins.length - 1] !== 1439) sampleMins.push(1439);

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
      // 二分搜尋收斂至精確分鐘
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

      // 若同一分鐘已有切換點則合併，避免重複分隔線
      const prevTr = transitions[transitions.length - 1];
      if (prevTr && prevTr.minute === hi) {
        prevTr.changes.push(...exactChanges);
        prevTr.isMajor = prevTr.isMajor || exactMajor.length > 0;
        prevTr.majorDiffs = Array.from(new Set([...prevTr.majorDiffs, ...exactMajor]));
      } else {
        transitions.push({
          minute: hi,
          timeLabel: formatMinutesToHHMM(hi),
          changes: exactChanges,
          isMajor: exactMajor.length > 0,
          majorDiffs: exactMajor,
        });
      }
    }

    prevMin = curMin;
    prevSnap = curSnap;
  }

  // 依切換點切出連續區塊 [0..1440]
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
    endMin: 1440,
    startTransition: transitions.length > 0 ? transitions[transitions.length - 1] : null,
    endTransition: null,
  });

  return { transitions, segments };
}
