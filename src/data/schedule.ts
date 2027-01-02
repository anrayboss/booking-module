import { EventDate, TeacherId, TimeSlot } from '../types/booking';

/**
 * 嚴格對齊「270102-03 北流身心靈文化祭」兩日排程表：
 * - Victor：1/2 共 18 組 + 1/3 共 23 組 = 41 組
 * - Mendy ：1/2 共 18 組 + 1/3 共 23 組 = 41 組
 * - 總計 82 組，每組 15 分鐘
 */
const RAW_START_TIMES: Record<TeacherId, Record<EventDate, string[]>> = {
  victor: {
    '2027-01-02': [
      '12:00',
      '13:00', '13:30',
      '14:00', '14:20', '14:40',
      '15:30',
      '16:00', '16:20', '16:40',
      '17:00',
      '18:00', '18:20', '18:40',
      '19:00', '19:20', '19:40',
      '20:00',
    ],
    '2027-01-03': [
      '10:00', '10:30',
      '11:00', '11:30',
      '12:00',
      '13:00', '13:20', '13:40',
      '14:00', '14:20', '14:40',
      '15:30',
      '16:00', '16:20', '16:40',
      '17:00',
      '18:00', '18:20', '18:40',
      '19:00', '19:20', '19:40',
      '20:00',
    ],
  },
  mendy: {
    '2027-01-02': [
      '12:00', '12:30',
      '13:30',
      '14:00', '14:20', '14:40',
      '15:00',
      '16:00', '16:20', '16:40',
      '17:00', '17:20', '17:40',
      '18:30',
      '19:00', '19:20', '19:40',
      '20:00',
    ],
    '2027-01-03': [
      '10:00', '10:30',
      '11:00', '11:30',
      '12:00', '12:20', '12:40',
      '13:30',
      '14:00', '14:20', '14:40',
      '15:00',
      '16:00', '16:20', '16:40',
      '17:00', '17:20', '17:40',
      '18:30',
      '19:00', '19:20', '19:40',
      '20:00',
    ],
  },
};

function addMinutes(hhmm: string, deltaMin: number): string {
  const [h, m] = hhmm.split(':').map(Number);
  const total = h * 60 + m + deltaMin;
  const nh = Math.floor(total / 60);
  const nm = total % 60;
  return `${String(nh).padStart(2, '0')}:${String(nm).padStart(2, '0')}`;
}

function buildAllSlots(): TimeSlot[] {
  const out: TimeSlot[] = [];
  (['victor', 'mendy'] as TeacherId[]).forEach((teacherId) => {
    (['2027-01-02', '2027-01-03'] as EventDate[]).forEach((date) => {
      const times = RAW_START_TIMES[teacherId][date];
      const daySlots: TimeSlot[] = times.map((startLabel) => {
        const endLabel = addMinutes(startLabel, 15);
        const hhmm = startLabel.replace(':', '');
        return {
          id: `${teacherId}_${date}_${hhmm}`,
          teacherId,
          date,
          startIso: `${date}T${startLabel}:00+08:00`,
          endIso: `${date}T${endLabel}:00+08:00`,
          startLabel,
          endLabel,
          hour: Number(startLabel.split(':')[0]),
          nextSlotId: null,
        };
      });

      // 只有相鄰間隔 <= 30 分鐘（非排休跨時段）才視為可順延加時鎖定的下一格
      for (let i = 0; i < daySlots.length - 1; i++) {
        const cur = daySlots[i];
        const next = daySlots[i + 1];
        const gapMin = (Date.parse(next.startIso) - Date.parse(cur.startIso)) / 60000;
        if (gapMin <= 30) {
          cur.nextSlotId = next.id;
        }
      }

      // 測試專用隱藏時段 20:20–20:35（僅 ?test=1 可見，不列入正式檔期也不做為 20:00 的 nextSlotId）
      daySlots.push({
        id: `${teacherId}_${date}_2020`,
        teacherId,
        date,
        startIso: `${date}T20:20:00+08:00`,
        endIso: `${date}T20:35:00+08:00`,
        startLabel: '20:20',
        endLabel: '20:35',
        hour: 20,
        nextSlotId: null,
        isTestOnly: true,
      });

      out.push(...daySlots);
    });
  });
  return out;
}

export const DEFAULT_SLOT_DURATION_MIN = 15;
const CUSTOM_SLOTS_STORAGE_KEY = 'hd_booking_custom_slots_v1';

export const ALL_SLOTS: TimeSlot[] = buildAllSlots();
export const SLOT_BY_ID: Record<string, TimeSlot> = Object.fromEntries(
  ALL_SLOTS.map((s) => [s.id, s])
);

/** 依自訂開始時間（HH:mm）建立預設 15 分鐘的時段物件 */
export function buildCustomSlot(
  teacherId: TeacherId,
  date: EventDate,
  startLabel: string
): TimeSlot | null {
  const m = startLabel.trim().match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (hour * 60 + minute + DEFAULT_SLOT_DURATION_MIN > 23 * 60 + 59) {
    return null;
  }
  const normalizedStart = `${m[1]}:${m[2]}`;
  const hhmm = `${m[1]}${m[2]}`;
  const id = `${teacherId}_${date}_${hhmm}`;
  if (SLOT_BY_ID[id]) return SLOT_BY_ID[id];

  const endLabel = addMinutes(normalizedStart, DEFAULT_SLOT_DURATION_MIN);
  return {
    id,
    teacherId,
    date,
    startIso: `${date}T${normalizedStart}:00+08:00`,
    endIso: `${date}T${endLabel}:00+08:00`,
    startLabel: normalizedStart,
    endLabel,
    hour,
    nextSlotId: null,
  };
}

/** 依 slotId 取得固定時段或解析自訂時段（格式：`${teacherId}_${date}_${HHmm}`） */
export function resolveSlot(slotId: string): TimeSlot | null {
  if (SLOT_BY_ID[slotId]) return SLOT_BY_ID[slotId];
  const m = slotId.match(/^(victor|mendy)_(\d{4}-\d{2}-\d{2})_(\d{2})(\d{2})$/);
  if (!m) return null;
  return buildCustomSlot(m[1] as TeacherId, m[2] as EventDate, `${m[3]}:${m[4]}`);
}

export function loadCustomSlotIds(): string[] {
  try {
    const raw = localStorage.getItem(CUSTOM_SLOTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is string => typeof id === 'string' && Boolean(resolveSlot(id)));
  } catch {
    return [];
  }
}

export function saveCustomSlotId(slotId: string): string[] {
  const existing = loadCustomSlotIds();
  if (existing.includes(slotId)) return existing;
  const next = [...existing, slotId];
  try {
    localStorage.setItem(CUSTOM_SLOTS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function getSlotsFor(
  teacherId: TeacherId,
  date: EventDate,
  includeTestOnly = false,
  customSlotIds: string[] = []
): TimeSlot[] {
  const base = ALL_SLOTS.filter(
    (s) => s.teacherId === teacherId && s.date === date && (includeTestOnly || !s.isTestOnly)
  );
  if (customSlotIds.length === 0) return base;

  const byId = new Map<string, TimeSlot>(base.map((s) => [s.id, s]));
  for (const id of customSlotIds) {
    if (byId.has(id)) continue;
    const custom = resolveSlot(id);
    if (custom && custom.teacherId === teacherId && custom.date === date) {
      byId.set(custom.id, custom);
    }
  }
  return Array.from(byId.values()).sort((a, b) => a.startIso.localeCompare(b.startIso));
}
