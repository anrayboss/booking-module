import { computeEphemeris30Direct, Ephemeris30Result, findTimeWhenDirect } from './ephemerisCore';
import { SolvableBodyKey } from './jplEphemeris';

export type ReturnCycleKind =
  | 'solar'
  | 'lunar'
  | 'saturn1'
  | 'saturn2'
  | 'saturn3'
  | 'uranus'
  | 'chiron';

export interface ReturnCycleMeta {
  id: ReturnCycleKind;
  label: string;
  shortLabel: string;
  body: SolvableBodyKey;
  offsetDeg: number;
}

export const RETURN_CYCLE_LIST: ReadonlyArray<ReturnCycleMeta> = [
  { id: 'solar', label: '太陽回歸', shortLabel: '太陽回歸', body: 'Sun', offsetDeg: 0 },
  { id: 'lunar', label: '月亮回歸', shortLabel: '月亮回歸', body: 'Moon', offsetDeg: 0 },
  { id: 'saturn1', label: '第一次土星回歸', shortLabel: '首次土歸', body: 'Saturn', offsetDeg: 0 },
  { id: 'uranus', label: '天王星對分', shortLabel: '天王對分', body: 'Uranus', offsetDeg: 180 },
  { id: 'chiron', label: '凱龍回歸', shortLabel: '凱龍回歸', body: 'Chiron', offsetDeg: 0 },
  { id: 'saturn2', label: '第二次土星回歸', shortLabel: '二次土歸', body: 'Saturn', offsetDeg: 0 },
  { id: 'saturn3', label: '第三次土星回歸', shortLabel: '三次土歸', body: 'Saturn', offsetDeg: 0 },
];

export interface ReturnCycleSolution {
  kind: ReturnCycleKind;
  hitsUtc: Date[];
  selectedIndex: number;
  returnEphem: Ephemeris30Result | null;
  outOfRange?: boolean;
}

function normDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

/**
 * 求解指定回歸盤的精確通過時間（逆行時可能出現 3 次通過，全部回傳供切換）
 * 並以指定索引計算該次通過的完整 30 星體星曆。
 */
export async function computeReturnCycle(
  natalEphem: Ephemeris30Result,
  birthUtc: Date,
  kind: ReturnCycleKind,
  solarYear: number,
  lat: number,
  lng: number,
  selectedIndex = 0,
  lunarAnchorMonth?: { year: number; month: number }
): Promise<ReturnCycleSolution> {
  const meta = RETURN_CYCLE_LIST.find((m) => m.id === kind) || RETURN_CYCLE_LIST[0];
  const birthYear = birthUtc.getUTCFullYear();
  const birthMonth = birthUtc.getUTCMonth();
  const birthDay = birthUtc.getUTCDate();

  const natalLon = natalEphem.personality[meta.body]?.longitudeDeg ?? natalEphem.personality.Sun.longitudeDeg;
  const targetLon = normDeg(natalLon + meta.offsetDeg);

  let startUtc: Date;
  let endUtc: Date;
  let stepDays = 5;

  if (kind === 'solar') {
    const approx = new Date(Date.UTC(solarYear, birthMonth, birthDay, 12, 0, 0));
    const DAY_MS = 86400 * 1000;
    startUtc = new Date(approx.getTime() - 5 * DAY_MS);
    endUtc = new Date(approx.getTime() + 5 * DAY_MS);
    stepDays = 0.5;
  } else if (kind === 'lunar') {
    // 月亮恆星週期約 27.32 天：以選定年月（預設本月）1 號起往後掃描 30 天，保證精準命中當月首次月亮回歸
    const now = new Date();
    const ly = lunarAnchorMonth?.year ?? now.getFullYear();
    const lm = lunarAnchorMonth?.month ?? now.getMonth() + 1;
    startUtc = new Date(Date.UTC(ly, lm - 1, 1, 0, 0, 0));
    endUtc = new Date(startUtc.getTime() + 30 * 86400 * 1000);
    stepDays = 0.25;
  } else if (kind === 'saturn1') {
    startUtc = new Date(Date.UTC(birthYear + 27, 0, 1));
    endUtc = new Date(Date.UTC(birthYear + 32, 0, 1));
    stepDays = 5;
  } else if (kind === 'saturn2') {
    startUtc = new Date(Date.UTC(birthYear + 56, 0, 1));
    endUtc = new Date(Date.UTC(birthYear + 62, 0, 1));
    stepDays = 5;
  } else if (kind === 'saturn3') {
    startUtc = new Date(Date.UTC(birthYear + 85, 0, 1));
    endUtc = new Date(Date.UTC(birthYear + 92, 0, 1));
    stepDays = 5;
  } else if (kind === 'uranus') {
    startUtc = new Date(Date.UTC(birthYear + 36, 0, 1));
    endUtc = new Date(Date.UTC(birthYear + 46, 0, 1));
    stepDays = 10;
  } else {
    // chiron (~50 歲，範圍約 47–54 歲)
    startUtc = new Date(Date.UTC(birthYear + 47, 0, 1));
    endUtc = new Date(Date.UTC(birthYear + 54, 0, 1));
    stepDays = 5;
  }

  // DE442s 星曆支援範圍 1900–2100
  const minUtc = new Date(Date.UTC(1900, 6, 1));
  const maxUtc = new Date(Date.UTC(2099, 11, 1));
  if (endUtc < minUtc || startUtc > maxUtc) {
    return { kind, hitsUtc: [], selectedIndex: 0, returnEphem: null, outOfRange: true };
  }
  const clampedStart = startUtc < minUtc ? minUtc : startUtc;
  const clampedEnd = endUtc > maxUtc ? maxUtc : endUtc;

  const hitsUtc = await findTimeWhenDirect(meta.body, targetLon, clampedStart, clampedEnd, {
    stepDays,
    toleranceDeg: 1e-5,
  });

  if (hitsUtc.length === 0) {
    return { kind, hitsUtc: [], selectedIndex: 0, returnEphem: null };
  }

  const safeIdx = Math.max(0, Math.min(hitsUtc.length - 1, selectedIndex));
  const returnEphem = await computeEphemeris30Direct(hitsUtc[safeIdx], lat, lng);

  return {
    kind,
    hitsUtc,
    selectedIndex: safeIdx,
    returnEphem,
  };
}

export function formatUtcInTz(utcDate: Date, ianaTz: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: ianaTz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(utcDate);
    const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
    const hh = get('hour') === '24' ? '00' : get('hour');
    return `${get('year')}-${get('month')}-${get('day')} ${hh}:${get('minute')}`;
  } catch {
    return utcDate.toISOString().replace('T', ' ').slice(0, 16);
  }
}
