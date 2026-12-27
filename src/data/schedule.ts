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

export const ALL_SLOTS: TimeSlot[] = buildAllSlots();
export const SLOT_BY_ID: Record<string, TimeSlot> = Object.fromEntries(
  ALL_SLOTS.map((s) => [s.id, s])
);

export function getSlotsFor(
  teacherId: TeacherId,
  date: EventDate,
  includeTestOnly = false
): TimeSlot[] {
  return ALL_SLOTS.filter(
    (s) => s.teacherId === teacherId && s.date === date && (includeTestOnly || !s.isTestOnly)
  );
}
