import {
  AttendanceStatus,
  BirthInfo,
  BookingRecord,
  EventDate,
  PaymentMethod,
  ProxyInfo,
  SERVICE_CATALOG,
  ServiceType,
  TeacherId,
} from '../types/booking';
import { SLOT_BY_ID } from '../data/schedule';
import { IS_SUPABASE_CONFIGURED, supabase } from './supabaseClient';

const LOCAL_STORAGE_KEY = 'hd_booking_module_records_v1';
/** 線上付款未完成之鎖位逾時時間：5 分鐘後自動釋出時段 */
export const PENDING_PAYMENT_TIMEOUT_MS = 5 * 60 * 1000;

export function isExpiredPendingPayment(b: BookingRecord, nowMs = Date.now()): boolean {
  if (b.status !== 'pending_payment') return false;
  const createdMs = Date.parse(b.createdAt);
  return Number.isFinite(createdMs) && nowMs - createdMs >= PENDING_PAYMENT_TIMEOUT_MS;
}

export interface CreateBookingInput {
  slotId: string;
  nickname: string;
  email: string;
  phone: string;
  serviceType: ServiceType;
  birthInfo: BirthInfo;
  question: string;
  isProxy: boolean;
  proxyInfo: ProxyInfo | null;
  paymentMethod: PaymentMethod;
}

function loadLocalBookings(): BookingRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return seedInitialDemoBookings();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as BookingRecord[]) : [];
  } catch {
    return [];
  }
}

function saveLocalBookings(list: BookingRecord[]): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

/** 首次本機啟動放入 2 筆範例預約方便測試老師／工讀卡片與改約、加時流程 */
function seedInitialDemoBookings(): BookingRecord[] {
  const s1 = SLOT_BY_ID['victor_2027-01-02_1400'];
  const s2 = SLOT_BY_ID['victor_2027-01-02_1420'];
  const nowIso = new Date().toISOString();
  const demo: BookingRecord[] = [];
  if (s1) {
    demo.push({
      id: 'demo-b1',
      slotId: s1.id,
      teacherId: s1.teacherId,
      date: s1.date,
      startIso: s1.startIso,
      endIso: s1.endIso,
      startLabel: s1.startLabel,
      endLabel: s1.endLabel,
      nickname: '小芸（範例）',
      email: 'yun@example.com',
      phone: '0912-345-678',
      serviceType: 'reading',
      basePrice: 700,
      overtimeAdded: false,
      overtimeFee: 500,
      overtimeLockedSlotId: null,
      voucherDiscount: 0,
      birthInfo: { birthDate: '1993-09-05', birthTime: '17:52', birthCity: '台北' },
      birthEditCount: 0,
      question: '想了解目前轉職方向與能量運作方式',
      isProxy: false,
      proxyInfo: null,
      status: 'confirmed',
      paymentMethod: 'online',
      onlinePaid: true,
      cashPaid: false,
      refundPending: false,
      attendance: 'pending',
      rescheduledFromSlotId: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  }
  if (s2) {
    demo.push({
      id: 'demo-b2',
      slotId: s2.id,
      teacherId: s2.teacherId,
      date: s2.date,
      startIso: s2.startIso,
      endIso: s2.endIso,
      startLabel: s2.startLabel,
      endLabel: s2.endLabel,
      nickname: '阿哲（範例）',
      email: 'jay@example.com',
      phone: '0988-222-333',
      serviceType: 'reading',
      basePrice: 700,
      overtimeAdded: false,
      overtimeFee: 500,
      overtimeLockedSlotId: null,
      voucherDiscount: 0,
      birthInfo: { birthDate: '1996-04-12', birthTime: '09:30', birthCity: '台中' },
      birthEditCount: 0,
      question: '伴侶相處與決策方式',
      isProxy: true,
      proxyInfo: { name: '小美（代報）', email: 'mei@example.com', phone: '0977-111-222' },
      status: 'confirmed',
      paymentMethod: 'cash',
      onlinePaid: false,
      cashPaid: false,
      refundPending: false,
      attendance: 'pending',
      rescheduledFromSlotId: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  }
  saveLocalBookings(demo);
  return demo;
}

/** 取得目前所有已被佔用的時段 ID（排除 cancelled 與超過 5 分鐘未付完之 pending_payment） */
export function getOccupiedSlotIds(
  bookings: BookingRecord[],
  excludeBookingId?: string,
  nowMs = Date.now()
): Set<string> {
  const occupied = new Set<string>();
  for (const b of bookings) {
    if (b.id === excludeBookingId) continue;
    if (b.status === 'cancelled') continue;
    if (isExpiredPendingPayment(b, nowMs)) continue;
    occupied.add(b.slotId);
    if (b.overtimeAdded && b.overtimeLockedSlotId) {
      occupied.add(b.overtimeLockedSlotId);
    }
  }
  return occupied;
}

/** 清理已超過 5 分鐘未完成付款的 pending_payment 訂單，馬上釋出 Postgres UNIQUE 鎖 */
export async function releaseExpiredPendingBookings(): Promise<void> {
  const cutoffIso = new Date(Date.now() - PENDING_PAYMENT_TIMEOUT_MS).toISOString();
  if (IS_SUPABASE_CONFIGURED && supabase) {
    await supabase
      .from('bookings')
      .update({ status: 'cancelled', updated_at: new Date().toISOString() })
      .eq('status', 'pending_payment')
      .lt('created_at', cutoffIso);
    return;
  }
  const all = loadLocalBookings();
  let changed = false;
  const nowMs = Date.now();
  const next = all.map((b) => {
    if (isExpiredPendingPayment(b, nowMs)) {
      changed = true;
      return { ...b, status: 'cancelled' as const, updatedAt: new Date().toISOString() };
    }
    return b;
  });
  if (changed) saveLocalBookings(next);
}

export async function fetchAllBookings(): Promise<BookingRecord[]> {
  await releaseExpiredPendingBookings();
  if (IS_SUPABASE_CONFIGURED && supabase) {
    const { data, error } = await supabase
      .from('bookings')
      .select('*')
      .order('start_iso', { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []).map(rowToBooking);
  }
  return loadLocalBookings().sort((a, b) => a.startIso.localeCompare(b.startIso));
}

/** 送出顧客回饋表單（同步寫回 Supabase 與 Notion 心得回饋欄） */
export async function submitBookingFeedback(
  bookingId: string,
  rating: number,
  feedback: string
): Promise<void> {
  const cleanText = feedback.trim();
  if (!cleanText) throw new Error('請填寫您的心得回饋');
  if (IS_SUPABASE_CONFIGURED && supabase) {
    const { data, error } = await supabase.functions.invoke('submit-feedback', {
      body: { bookingId, rating, feedback: cleanText },
    });
    if (error || data?.error) {
      throw new Error(error?.message || data?.error || '送出回饋失敗，請稍後再試');
    }
    return;
  }
  // 本機模擬模式：存進 localStorage
  const key = `hd_booking_feedback_${bookingId}`;
  localStorage.setItem(key, JSON.stringify({ rating, feedback: cleanText, submittedAt: new Date().toISOString() }));
}

/** 背景單向同步指定預約至共用 Notion DB（不阻塞前端操作） */
export function triggerNotionSync(bookingId: string): void {
  if (!IS_SUPABASE_CONFIGURED || !supabase) return;
  void supabase.functions.invoke('sync-notion', { body: { bookingId } }).catch(() => {
    // 靜默容錯，不影響現場操作
  });
}

/** 呼叫 Supabase payuni-checkout Edge Function 並以 POST 表單導向 PayUni UPP 收銀台 */
export async function redirectToPayUniCheckout(bookingId: string): Promise<void> {
  if (!IS_SUPABASE_CONFIGURED || !supabase) {
    throw new Error('尚未設定 Supabase 連線');
  }
  const { data, error } = await supabase.functions.invoke('payuni-checkout', {
    body: { bookingId },
  });
  if (error || !data?.endpoint || !data?.fields) {
    throw new Error(error?.message || data?.error || '無法建立 PayUni 付款訂單，請確認已部署 payuni-checkout 函式');
  }
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = String(data.endpoint);
  Object.entries(data.fields as Record<string, string>).forEach(([k, v]) => {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = k;
    input.value = String(v);
    form.appendChild(input);
  });
  document.body.appendChild(form);
  form.submit();
}

export async function createBooking(input: CreateBookingInput): Promise<BookingRecord> {
  const slot = SLOT_BY_ID[input.slotId];
  if (!slot) throw new Error('找不到指定的預約時段');

  const existing = await fetchAllBookings();
  const occupied = getOccupiedSlotIds(existing);
  if (occupied.has(slot.id)) {
    throw new Error('此時段剛剛已被預約，請重新選擇其他空檔');
  }

  const nowIso = new Date().toISOString();
  const catalog = SERVICE_CATALOG[input.serviceType];
  const record: BookingRecord = {
    id: crypto.randomUUID ? crypto.randomUUID() : `bk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    slotId: slot.id,
    teacherId: slot.teacherId,
    date: slot.date,
    startIso: slot.startIso,
    endIso: slot.endIso,
    startLabel: slot.startLabel,
    endLabel: slot.endLabel,
    nickname: input.nickname.trim(),
    email: input.email.trim().toLowerCase(),
    phone: input.phone.trim(),
    serviceType: input.serviceType,
    basePrice: catalog.price,
    overtimeAdded: false,
    overtimeFee: 500,
    overtimeLockedSlotId: null,
    voucherDiscount: 0,
    birthInfo: {
      birthDate: input.birthInfo.birthDate,
      birthTime: input.birthInfo.birthTime,
      birthCity: input.birthInfo.birthCity.trim(),
    },
    birthEditCount: 0,
    question: input.question.trim(),
    isProxy: input.isProxy,
    proxyInfo: input.isProxy ? input.proxyInfo : null,
    // 線上付款先建立 pending_payment 鎖位；付現直接 confirmed
    status: input.paymentMethod === 'online' ? 'pending_payment' : 'confirmed',
    paymentMethod: input.paymentMethod,
    onlinePaid: false,
    cashPaid: false,
    refundPending: false,
    attendance: 'pending',
    rescheduledFromSlotId: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  if (IS_SUPABASE_CONFIGURED && supabase) {
    const { data, error } = await supabase
      .from('bookings')
      .insert(bookingToRow(record))
      .select()
      .single();
    if (error) {
      if (error.code === '23505') {
        throw new Error('此時段剛剛已被其他人搶先預約，請改選其他空檔');
      }
      throw new Error(error.message);
    }
    const saved = rowToBooking(data);
    if (saved.status === 'confirmed') {
      triggerNotionSync(saved.id);
    }
    return saved;
  }

  const next = [...existing, record].sort((a, b) => a.startIso.localeCompare(b.startIso));
  saveLocalBookings(next);
  return record;
}

/** PayUni 付款結果回寫（付款成功 → confirmed；棄單／失敗 → 馬上釋出時段，改為 cancelled） */
export async function resolveOnlinePayment(
  bookingId: string,
  outcome: 'success' | 'failed' | 'abandoned'
): Promise<BookingRecord> {
  const patch: Partial<BookingRecord> =
    outcome === 'success'
      ? { status: 'confirmed', onlinePaid: true, updatedAt: new Date().toISOString() }
      : { status: 'cancelled', onlinePaid: false, updatedAt: new Date().toISOString() };
  return updateBooking(bookingId, patch);
}

/** 付款失敗後引導改選「現場付現」並重新鎖定原時段（若尚未被搶走） */
export async function switchFailedBookingToCash(bookingId: string): Promise<BookingRecord> {
  const all = await fetchAllBookings();
  const target = all.find((b) => b.id === bookingId);
  if (!target) throw new Error('找不到該筆預約');
  const occupied = getOccupiedSlotIds(all, bookingId);
  if (occupied.has(target.slotId)) {
    throw new Error('原時段已被他人預約，請返回重新挑選其他時段');
  }
  return updateBooking(bookingId, {
    status: 'confirmed',
    paymentMethod: 'cash',
    onlinePaid: false,
    updatedAt: new Date().toISOString(),
  });
}

export async function updateBooking(
  bookingId: string,
  patch: Partial<BookingRecord>
): Promise<BookingRecord> {
  const nowIso = new Date().toISOString();
  const mergedPatch = { ...patch, updatedAt: nowIso };

  if (IS_SUPABASE_CONFIGURED && supabase) {
    const { data, error } = await supabase
      .from('bookings')
      .update(partialBookingToRow(mergedPatch))
      .eq('id', bookingId)
      .select()
      .single();
    if (error) throw new Error(error.message);
    const saved = rowToBooking(data);
    triggerNotionSync(saved.id);
    return saved;
  }

  const all = loadLocalBookings();
  const idx = all.findIndex((b) => b.id === bookingId);
  if (idx < 0) throw new Error('找不到該筆預約資料');
  const updated: BookingRecord = { ...all[idx], ...mergedPatch };
  all[idx] = updated;
  saveLocalBookings(all);
  return updated;
}

/** 老師／工讀更新報到狀態（可互切；若已線上付款且標記缺席，標記 refundPending 市集後退款） */
export async function setAttendance(
  booking: BookingRecord,
  attendance: AttendanceStatus
): Promise<BookingRecord> {
  const refundPending = booking.onlinePaid && attendance === 'absent';
  return updateBooking(booking.id, { attendance, refundPending });
}

/** 老師勾選／取消「現場加時 15min (+NT$500 現金)」，同步鎖定或釋放下一格時段 */
export async function toggleOvertime(booking: BookingRecord, enable: boolean): Promise<BookingRecord> {
  if (!enable) {
    return updateBooking(booking.id, { overtimeAdded: false, overtimeLockedSlotId: null });
  }
  const slot = SLOT_BY_ID[booking.slotId];
  if (!slot?.nextSlotId) {
    throw new Error('此為排休前或當日最後一組，後方無可鎖定的連續時段');
  }
  const all = await fetchAllBookings();
  const occupied = getOccupiedSlotIds(all, booking.id);
  if (occupied.has(slot.nextSlotId)) {
    throw new Error('下個時段已有客人預約，無法加時');
  }
  return updateBooking(booking.id, {
    overtimeAdded: true,
    overtimeFee: 500,
    overtimeLockedSlotId: slot.nextSlotId,
  });
}

/** 超過時段後的「改約」功能：移轉至同一或另一位老師的任一空餘時段 */
export async function rescheduleBooking(booking: BookingRecord, newSlotId: string): Promise<BookingRecord> {
  const newSlot = SLOT_BY_ID[newSlotId];
  if (!newSlot) throw new Error('目標時段不存在');
  const all = await fetchAllBookings();
  const occupied = getOccupiedSlotIds(all, booking.id);
  if (occupied.has(newSlotId)) {
    throw new Error('目標時段已被預約，請選擇其他空檔');
  }
  return updateBooking(booking.id, {
    rescheduledFromSlotId: booking.slotId,
    slotId: newSlot.id,
    teacherId: newSlot.teacherId,
    date: newSlot.date,
    startIso: newSlot.startIso,
    endIso: newSlot.endIso,
    startLabel: newSlot.startLabel,
    endLabel: newSlot.endLabel,
    attendance: 'pending',
    overtimeAdded: false,
    overtimeLockedSlotId: null,
  });
}

/** 客人修改自己的聯絡方式與（限一次的）出生資料 */
export async function updateCustomerSelfInfo(
  booking: BookingRecord,
  payload: { nickname: string; phone: string; birthInfo: BirthInfo }
): Promise<BookingRecord> {
  const birthChanged =
    payload.birthInfo.birthDate !== booking.birthInfo.birthDate ||
    payload.birthInfo.birthTime !== booking.birthInfo.birthTime ||
    payload.birthInfo.birthCity.trim() !== booking.birthInfo.birthCity.trim();

  if (birthChanged && booking.birthEditCount >= 1) {
    throw new Error('出生資訊僅限修改一次，無法再次變更');
  }

  return updateBooking(booking.id, {
    nickname: payload.nickname.trim(),
    phone: payload.phone.trim(),
    birthInfo: birthChanged
      ? {
          birthDate: payload.birthInfo.birthDate,
          birthTime: payload.birthInfo.birthTime,
          birthCity: payload.birthInfo.birthCity.trim(),
        }
      : booking.birthInfo,
    birthEditCount: birthChanged ? booking.birthEditCount + 1 : booking.birthEditCount,
  });
}

export function resetLocalDemoBookings(): BookingRecord[] {
  localStorage.removeItem(LOCAL_STORAGE_KEY);
  return seedInitialDemoBookings();
}

// --- Supabase snake_case <-> camelCase 轉換 ---
function bookingToRow(b: BookingRecord): Record<string, unknown> {
  return {
    id: b.id,
    slot_id: b.slotId,
    teacher_id: b.teacherId,
    event_date: b.date,
    start_iso: b.startIso,
    end_iso: b.endIso,
    start_label: b.startLabel,
    end_label: b.endLabel,
    nickname: b.nickname,
    email: b.email,
    phone: b.phone,
    service_type: b.serviceType,
    base_price: b.basePrice,
    overtime_added: b.overtimeAdded,
    overtime_fee: b.overtimeFee,
    overtime_locked_slot_id: b.overtimeLockedSlotId,
    voucher_discount: b.voucherDiscount,
    birth_date: b.birthInfo.birthDate,
    birth_time: b.birthInfo.birthTime,
    birth_city: b.birthInfo.birthCity,
    birth_edit_count: b.birthEditCount,
    question: b.question,
    is_proxy: b.isProxy,
    proxy_name: b.proxyInfo?.name ?? null,
    proxy_email: b.proxyInfo?.email ?? null,
    proxy_phone: b.proxyInfo?.phone ?? null,
    status: b.status,
    payment_method: b.paymentMethod,
    online_paid: b.onlinePaid,
    cash_paid: b.cashPaid,
    refund_pending: b.refundPending,
    attendance: b.attendance,
    rescheduled_from_slot_id: b.rescheduledFromSlotId,
    created_at: b.createdAt,
    updated_at: b.updatedAt,
  };
}

function partialBookingToRow(p: Partial<BookingRecord>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (p.slotId !== undefined) out.slot_id = p.slotId;
  if (p.teacherId !== undefined) out.teacher_id = p.teacherId;
  if (p.date !== undefined) out.event_date = p.date;
  if (p.startIso !== undefined) out.start_iso = p.startIso;
  if (p.endIso !== undefined) out.end_iso = p.endIso;
  if (p.startLabel !== undefined) out.start_label = p.startLabel;
  if (p.endLabel !== undefined) out.end_label = p.endLabel;
  if (p.nickname !== undefined) out.nickname = p.nickname;
  if (p.email !== undefined) out.email = p.email;
  if (p.phone !== undefined) out.phone = p.phone;
  if (p.overtimeAdded !== undefined) out.overtime_added = p.overtimeAdded;
  if (p.overtimeFee !== undefined) out.overtime_fee = p.overtimeFee;
  if (p.overtimeLockedSlotId !== undefined) out.overtime_locked_slot_id = p.overtimeLockedSlotId;
  if (p.voucherDiscount !== undefined) out.voucher_discount = p.voucherDiscount;
  if (p.birthInfo !== undefined) {
    out.birth_date = p.birthInfo.birthDate;
    out.birth_time = p.birthInfo.birthTime;
    out.birth_city = p.birthInfo.birthCity;
  }
  if (p.birthEditCount !== undefined) out.birth_edit_count = p.birthEditCount;
  if (p.status !== undefined) out.status = p.status;
  if (p.paymentMethod !== undefined) out.payment_method = p.paymentMethod;
  if (p.onlinePaid !== undefined) out.online_paid = p.onlinePaid;
  if (p.cashPaid !== undefined) out.cash_paid = p.cashPaid;
  if (p.refundPending !== undefined) out.refund_pending = p.refundPending;
  if (p.attendance !== undefined) out.attendance = p.attendance;
  if (p.rescheduledFromSlotId !== undefined) out.rescheduled_from_slot_id = p.rescheduledFromSlotId;
  if (p.updatedAt !== undefined) out.updated_at = p.updatedAt;
  return out;
}

function rowToBooking(row: Record<string, unknown>): BookingRecord {
  return {
    id: String(row.id),
    slotId: String(row.slot_id),
    teacherId: row.teacher_id as TeacherId,
    date: row.event_date as EventDate,
    startIso: String(row.start_iso),
    endIso: String(row.end_iso),
    startLabel: String(row.start_label),
    endLabel: String(row.end_label),
    nickname: String(row.nickname ?? ''),
    email: String(row.email ?? ''),
    phone: String(row.phone ?? ''),
    serviceType: (row.service_type as ServiceType) ?? 'reading',
    basePrice: Number(row.base_price ?? 700),
    overtimeAdded: Boolean(row.overtime_added),
    overtimeFee: Number(row.overtime_fee ?? 500),
    overtimeLockedSlotId: row.overtime_locked_slot_id ? String(row.overtime_locked_slot_id) : null,
    voucherDiscount: Number(row.voucher_discount ?? 0),
    birthInfo: {
      birthDate: String(row.birth_date ?? ''),
      birthTime: String(row.birth_time ?? ''),
      birthCity: String(row.birth_city ?? ''),
    },
    birthEditCount: Number(row.birth_edit_count ?? 0),
    question: String(row.question ?? ''),
    isProxy: Boolean(row.is_proxy),
    proxyInfo: row.is_proxy
      ? {
          name: String(row.proxy_name ?? ''),
          email: String(row.proxy_email ?? ''),
          phone: String(row.proxy_phone ?? ''),
        }
      : null,
    status: (row.status as BookingRecord['status']) ?? 'confirmed',
    paymentMethod: (row.payment_method as PaymentMethod) ?? 'cash',
    onlinePaid: Boolean(row.online_paid),
    cashPaid: Boolean(row.cash_paid),
    refundPending: Boolean(row.refund_pending),
    attendance: (row.attendance as AttendanceStatus) ?? 'pending',
    rescheduledFromSlotId: row.rescheduled_from_slot_id ? String(row.rescheduled_from_slot_id) : null,
    createdAt: String(row.created_at ?? ''),
    updatedAt: String(row.updated_at ?? ''),
  };
}
