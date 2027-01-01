export type TeacherId = 'victor' | 'mendy';
export type EventDate = '2027-01-02' | '2027-01-03';
export type ServiceType = 'reading' | 'annual_transit' | 'composite' | 'ear_rental' | 'test_zero';
export type PaymentMethod = 'online' | 'cash';
export type AttendanceStatus = 'pending' | 'present' | 'absent';
export type BookingStatus = 'pending_payment' | 'confirmed' | 'cancelled';
export type RoleView = 'customer_book' | 'customer_my' | 'teacher' | 'helper';

export interface TimeSlot {
  /** 唯一識別碼：`${teacherId}_${date}_${HHmm}` */
  id: string;
  teacherId: TeacherId;
  date: EventDate;
  /** 當地時間 ISO（+08:00），例如 2027-01-02T14:20:00+08:00 */
  startIso: string;
  endIso: string;
  startLabel: string;
  endLabel: string;
  hour: number;
  /** 該小時內的同日下一個連續時段 id（供現場加時 15min 鎖位使用） */
  nextSlotId: string | null;
  /** 僅於測試網址 (?test=1) 顯示的隱藏測試時段（例如 20:20），不佔據正式預約檔期 */
  isTestOnly?: boolean;
}

export interface BirthInfo {
  birthDate: string; // YYYY-MM-DD
  birthTime: string; // HH:mm
  birthCity: string;
}

export interface ProxyInfo {
  name: string;
  email: string;
  phone: string;
}

export interface BookingRecord {
  id: string;
  slotId: string;
  teacherId: TeacherId;
  date: EventDate;
  startIso: string;
  endIso: string;
  startLabel: string;
  endLabel: string;

  /** 客戶基本資料 */
  nickname: string;
  email: string;
  phone: string;

  /** 服務與定價（NTD） */
  serviceType: ServiceType;
  basePrice: number;
  overtimeAdded: boolean; // 現場加時 15min（+NT$500 現金，僅限下格無人預約）
  overtimeFee: number;
  overtimeLockedSlotId: string | null;
  voucherDiscount: number; // 實體折抵券現場退 100 元現金（0 或 100）

  /** 出生資料（預約完成後僅限返回修改 1 次） */
  birthInfo: BirthInfo;
  birthEditCount: number;
  question: string;

  /** 代報名（打勾展開；代報名者須現場報到） */
  isProxy: boolean;
  proxyInfo: ProxyInfo | null;

  /** 狀態機與付款／報到 */
  status: BookingStatus;
  paymentMethod: PaymentMethod;
  onlinePaid: boolean;
  cashPaid: boolean; // 僅老師可勾選／取消，工讀生不顯示 checkbox
  refundPending: boolean; // 已線上付款但棄單／缺席／取消，一律等市集後退款
  attendance: AttendanceStatus;

  /** 改約紀錄與時間戳 */
  rescheduledFromSlotId: string | null;
  createdAt: string;
  updatedAt: string;
}

export const SERVICE_CATALOG: Record<
  ServiceType,
  { label: string; price: number; durationMin: number; subtitle: string; allowOvertime: boolean }
> = {
  reading: {
    label: '人類圖解讀',
    price: 600,
    durationMin: 15,
    subtitle: '請先選擇老師以查看對應的解讀風格介紹',
    allowOvertime: false,
  },
  annual_transit: {
    label: '流年',
    price: 600,
    durationMin: 15,
    subtitle: '透過太陽回歸與當年流年能量，看見未來一年的舞台主題、機會與關鍵功課',
    allowOvertime: false,
  },
  composite: {
    label: '合盤',
    price: 800,
    durationMin: 15,
    subtitle: '解析兩人之間的火花、友誼、主導與妥協互動模式（可在下方備註填入對象出生資料）',
    allowOvertime: false,
  },
  ear_rental: {
    label: '耳朵出租',
    price: 400,
    durationMin: 15,
    subtitle: '純粹地傾聽與陪伴、與你同在',
    allowOvertime: false,
  },
  test_zero: {
    label: '流程測試（測試用）',
    price: 0,
    durationMin: 15,
    subtitle: '0 元測試預約流程與 Supabase / Notion 自動化資料流（正式開張前移除）',
    allowOvertime: false,
  },
};

/** 依所選老師與服務項目動態回傳對應說明文字 */
export function getServiceDescription(serviceType: ServiceType, teacherId: TeacherId | ''): string {
  if (serviceType === 'reading') {
    if (teacherId === 'mendy') {
      return 'Mendy 擅長以人類圖帶你溫柔地看見自己、進行深度的自我覺察對話';
    }
    if (teacherId === 'victor') {
      return 'Victor 專攻人類圖與基因天命的綜合應用，帶你認識並善用自己的特質與天賦';
    }
    return SERVICE_CATALOG.reading.subtitle;
  }
  return SERVICE_CATALOG[serviceType].subtitle;
}

export const TEACHERS: Record<TeacherId, { id: TeacherId; name: string; color: string }> = {
  victor: { id: 'victor', name: 'Victor', color: '#10b981' },
  mendy: { id: 'mendy', name: 'Mendy', color: '#df68ecff' },
};

export const EVENT_DATES: Array<{ date: EventDate; label: string; hours: string }> = [
  { date: '2027-01-02', label: '1/2（六）', hours: '12:00–20:30' },
  { date: '2027-01-03', label: '1/3（日）', hours: '10:00–20:30' },
];

/** 計算該筆預約的實收金額（僅計算已線上付款或老師已勾選付現之有效單） */
export function calcCollectedRevenue(b: BookingRecord): number {
  if (b.status === 'cancelled' || b.refundPending) return 0;
  const baseCollected =
    (b.paymentMethod === 'online' && b.onlinePaid) ||
    (b.paymentMethod === 'cash' && b.cashPaid)
      ? b.basePrice
      : 0;
  const overtimeCollected = b.overtimeAdded ? b.overtimeFee : 0;
  const voucher = baseCollected > 0 ? b.voucherDiscount : 0;
  return Math.max(0, baseCollected + overtimeCollected - voucher);
}
