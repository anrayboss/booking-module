import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookingRecord,
  EVENT_DATES,
  EventDate,
  getServiceDescription,
  PaymentMethod,
  SERVICE_CATALOG,
  ServiceType,
  TeacherId,
  TEACHERS,
} from '../types/booking';
import {
  buildCustomSlot,
  DEFAULT_SLOT_DURATION_MIN,
  getSlotsFor,
  loadCustomSlotIds,
  resolveSlot,
  saveCustomSlotId,
} from '../data/schedule';
import {
  createBooking,
  getOccupiedSlotIds,
  hasOverlappingBooking,
  redirectToPayUniCheckout,
  resolveOnlinePayment,
  switchFailedBookingToCash,
} from '../services/bookingStore';
import { IS_SUPABASE_CONFIGURED } from '../services/supabaseClient';
import { containsProfanity, PROFANITY_BLOCK_MESSAGE } from '../utils/profanityFilter';
import { ShareInviteCard } from './ShareInviteCard';

type FormStep = 1 | 2 | 3 | 4 | 5;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function isValidEmail(raw: string): boolean {
  return EMAIL_REGEX.test(raw.trim());
}

function isValidPhone(raw: string): boolean {
  const cleaned = raw.trim().replace(/[\s\-()]/g, '');
  if (/^09\d{8}$/.test(cleaned)) return true;
  if (/^0[2-8]\d{7,8}$/.test(cleaned)) return true;
  if (/^\+\d{8,15}$/.test(cleaned) || /^886\d{8,10}$/.test(cleaned)) return true;
  return false;
}

export function BookingFormView({
  bookings,
  nowMs,
  onChanged,
  onGoMyBookings,
  payuniCallback,
  onClearPayuniCallback,
}: {
  bookings: BookingRecord[];
  nowMs: number;
  onChanged: () => Promise<void>;
  onGoMyBookings: (email?: string) => void;
  payuniCallback?: { type: 'return' | 'cancel'; bookingId: string } | null;
  onClearPayuniCallback?: () => void;
}) {
  const [activeStep, setActiveStep] = useState<FormStep | null>(1);
  const [attemptedSubmit, setAttemptedSubmit] = useState(false);
  const stepRefs = useRef<Partial<Record<FormStep, HTMLElement | null>>>({});
  const summaryRef = useRef<HTMLElement | null>(null);

  const scrollSummaryIntoView = () => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const el = summaryRef.current;
        if (!el) return;
        const topBarEl = document.querySelector<HTMLElement>('.top-bar');
        const offset = (topBarEl ? topBarEl.getBoundingClientRect().height : 82) + 10;
        const targetTop = el.getBoundingClientRect().top + window.scrollY - offset;
        window.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
      });
    });
  };

  const scrollStepIntoView = (step: FormStep) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const el = stepRefs.current[step];
        if (!el) return;
        // 動態量測實際 .top-bar 渲染高度（支援手機直屏標題折行成兩行／三行），保留 10px 呼吸間距
        const topBarEl = document.querySelector<HTMLElement>('.top-bar');
        const offset = (topBarEl ? topBarEl.getBoundingClientRect().height : 82) + 10;
        const targetTop = el.getBoundingClientRect().top + window.scrollY - offset;
        window.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
      });
    });
  };

  const goToStep = (step: FormStep) => {
    setActiveStep(step);
    scrollStepIntoView(step);
  };

  // 五步驟全部預設空白，不預選任何選項
  const [teacherId, setTeacherId] = useState<TeacherId | ''>('');
  const [date, setDate] = useState<EventDate | ''>('');
  const [selectedSlotId, setSelectedSlotId] = useState<string>('');
  const [customSlotIds, setCustomSlotIds] = useState<string[]>(() => loadCustomSlotIds());
  const [customTimeInput, setCustomTimeInput] = useState('');
  const [customTimeError, setCustomTimeError] = useState('');
  const [serviceType, setServiceType] = useState<ServiceType | ''>('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | ''>('');

  const [nickname, setNickname] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [birthTime, setBirthTime] = useState('');
  const [birthCity, setBirthCity] = useState('');
  const [question, setQuestion] = useState('');

  const [isProxy, setIsProxy] = useState(false);
  const [proxyName, setProxyName] = useState('');
  const [proxyEmail, setProxyEmail] = useState('');
  const [proxyPhone, setProxyPhone] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // 付款模擬／失敗引導狀態
  const [pendingBooking, setPendingBooking] = useState<BookingRecord | null>(null);
  const [paymentFailedBooking, setPaymentFailedBooking] = useState<BookingRecord | null>(null);
  const [confirmedBooking, setConfirmedBooking] = useState<BookingRecord | null>(null);

  // 處理從 PayUni 收銀台導回（?payuni_return= 或 ?payuni_cancel=）
  useEffect(() => {
    if (!payuniCallback) return;
    const matched = bookings.find((b) => b.id === payuniCallback.bookingId);
    if (!matched) return;

    if (payuniCallback.type === 'cancel') {
      void resolveOnlinePayment(matched.id, 'abandoned').then(async (updated) => {
        await onChanged();
        setPaymentFailedBooking(updated);
        onClearPayuniCallback?.();
      });
    } else {
      if (matched.status === 'confirmed' || matched.onlinePaid) {
        setConfirmedBooking(matched);
      } else {
        setConfirmedBooking({ ...matched, status: 'confirmed', onlinePaid: true });
      }
      onClearPayuniCallback?.();
    }
  }, [payuniCallback, bookings, onChanged, onClearPayuniCallback]);

  const isTestMode = useMemo(
    () => new URLSearchParams(window.location.search).get('test') === '1',
    []
  );
  const occupiedIds = useMemo(() => getOccupiedSlotIds(bookings), [bookings]);
  const availableSlots = useMemo(() => {
    if (!teacherId || !date) return [];
    return getSlotsFor(teacherId, date, isTestMode, customSlotIds).filter(
      (s) =>
        !occupiedIds.has(s.id) &&
        !hasOverlappingBooking(bookings, s, undefined, nowMs) &&
        Date.parse(s.startIso) > nowMs
    );
  }, [teacherId, date, isTestMode, customSlotIds, occupiedIds, bookings, nowMs]);

  const selectedSlot = selectedSlotId ? resolveSlot(selectedSlotId) : null;
  const customTimePreview = useMemo(() => {
    if (!teacherId || !date || !customTimeInput) return null;
    return buildCustomSlot(teacherId, date, customTimeInput);
  }, [teacherId, date, customTimeInput]);

  const handleSaveCustomSlot = () => {
    setCustomTimeError('');
    if (!teacherId || !date) {
      setCustomTimeError('請先選擇老師與日期');
      return;
    }
    if (!customTimeInput.trim()) {
      setCustomTimeError('請輸入開始時間（例如 17:15）');
      return;
    }
    const slot = buildCustomSlot(teacherId, date, customTimeInput);
    if (!slot) {
      setCustomTimeError('時間格式不正確或超過當日可預約範圍（最晚 23:44）');
      return;
    }
    if (Date.parse(slot.startIso) <= nowMs) {
      setCustomTimeError('此時段已超過目前時間，請輸入未來的時間');
      return;
    }
    if (occupiedIds.has(slot.id) || hasOverlappingBooking(bookings, slot, undefined, nowMs)) {
      setCustomTimeError('此時段已被預約或與現有預約重疊，請改選其他時間');
      return;
    }
    const nextIds = saveCustomSlotId(slot.id);
    setCustomSlotIds(nextIds);
    setSelectedSlotId(slot.id);
    setCustomTimeInput('');
    goToStep(3);
  };

  // 若已選時段在填表期間已超過開始時間，自動清除選擇
  useEffect(() => {
    if (!selectedSlot) return;
    if (Date.parse(selectedSlot.startIso) <= nowMs) {
      setSelectedSlotId('');
    }
  }, [selectedSlot, nowMs]);
  const dateLabel = date ? EVENT_DATES.find((d) => d.date === date)?.label ?? date : '';
  const selectedService = serviceType ? SERVICE_CATALOG[serviceType] : null;
  const requiresBirthInfo =
    serviceType === 'reading' || serviceType === 'annual_transit' || serviceType === 'composite';

  const toggleStep = (step: FormStep) => {
    setActiveStep((prev) => {
      const next = prev === step ? null : step;
      if (next !== null) scrollStepIntoView(next);
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAttemptedSubmit(true);
    setErrorMsg('');

    if (!teacherId || !date) {
      setErrorMsg('請先在「1. 選擇老師與日期」選擇老師與日期');
      goToStep(1);
      return;
    }
    if (!selectedSlotId) {
      setErrorMsg('請先完成「2. 選擇可預約時段」');
      goToStep(2);
      return;
    }
    if (selectedSlot && Date.parse(selectedSlot.startIso) <= Date.now()) {
      setSelectedSlotId('');
      setErrorMsg('此時段已超過預約時間，請重新選擇其他時段');
      goToStep(2);
      return;
    }
    if (!serviceType) {
      setErrorMsg('請先在「3. 選擇服務項目」選擇服務');
      goToStep(3);
      return;
    }
    if (!nickname.trim() || !email.trim() || !phone.trim()) {
      setErrorMsg('請在「4. 個人與出生資料」完整填寫稱呼、Email 與聯絡電話');
      goToStep(4);
      return;
    }
    if (!isValidEmail(email)) {
      setErrorMsg('請在「4. 個人與出生資料」填寫正確格式的 Email（例如 you@example.com）');
      goToStep(4);
      return;
    }
    if (!isValidPhone(phone)) {
      setErrorMsg('請在「4. 個人與出生資料」填寫正確格式的聯絡電話（如 09xx-xxx-xxx 或含國碼）');
      goToStep(4);
      return;
    }
    if (requiresBirthInfo && (!birthDate || !birthTime || !birthCity.trim())) {
      setErrorMsg(`${selectedService?.label || '人類圖服務'}請在「4. 個人與出生資料」完整填寫出生日期、時間與城市`);
      goToStep(4);
      return;
    }
    if (containsProfanity(question)) {
      setErrorMsg(PROFANITY_BLOCK_MESSAGE);
      goToStep(4);
      return;
    }
    if (!paymentMethod) {
      setErrorMsg('請先在「5. 付款方式與代報名」選擇付款方式');
      goToStep(5);
      return;
    }
    if (isProxy && (!proxyName.trim() || !proxyEmail.trim() || !proxyPhone.trim())) {
      setErrorMsg('代報名請在「5. 付款方式與代報名」完整填寫代報名者聯絡方式');
      goToStep(5);
      return;
    }
    if (isProxy && !isValidEmail(proxyEmail)) {
      setErrorMsg('代報名者 Email 格式不正確，請重新確認');
      goToStep(5);
      return;
    }
    if (isProxy && !isValidPhone(proxyPhone)) {
      setErrorMsg('代報名者聯絡電話格式不正確，請填寫正確手機或電話號碼');
      goToStep(5);
      return;
    }

    setSubmitting(true);
    try {
      const created = await createBooking({
        slotId: selectedSlotId,
        nickname,
        email,
        phone,
        serviceType,
        birthInfo: { birthDate, birthTime, birthCity },
        question,
        isProxy,
        proxyInfo: isProxy
          ? { name: proxyName.trim(), email: proxyEmail.trim().toLowerCase(), phone: proxyPhone.trim() }
          : null,
        paymentMethod,
      });
      await onChanged();
      setSelectedSlotId('');

      // 0 元測試商品免跳 PayUni（PayUni 不接受 0 元訂單），直接完成線上付款並觸發 Notion 同步
      if (paymentMethod === 'online' && created.basePrice <= 0) {
        const paidZero = await resolveOnlinePayment(created.id, 'success');
        await onChanged();
        setConfirmedBooking(paidZero);
      } else if (paymentMethod === 'online') {
        setPendingBooking(created);
      } else {
        setConfirmedBooking(created);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '預約失敗，請稍後再試');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePaymentOutcome = async (outcome: 'success' | 'failed' | 'abandoned') => {
    if (!pendingBooking) return;
    setSubmitting(true);
    setErrorMsg('');
    try {
      const updated = await resolveOnlinePayment(pendingBooking.id, outcome);
      await onChanged();
      setPendingBooking(null);
      if (outcome === 'success') {
        setConfirmedBooking(updated);
      } else {
        setPaymentFailedBooking(updated);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '處理付款狀態失敗');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetryCash = async () => {
    if (!paymentFailedBooking) return;
    setSubmitting(true);
    setErrorMsg('');
    try {
      const switched = await switchFailedBookingToCash(paymentFailedBooking.id);
      await onChanged();
      setPaymentFailedBooking(null);
      setConfirmedBooking(switched);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '改約付現失敗');
    } finally {
      setSubmitting(false);
    }
  };

  // 1. PayUni 線上付款頁
  if (pendingBooking) {
    return (
      <section className="card">
        <div className="badge badge--warn">PayUni 線上付款{IS_SUPABASE_CONFIGURED ? '' : '（本機模擬）'}</div>
        <h2 className="section-title">前往 PayUni 完成付款</h2>
        <p className="muted">
          老師：{TEACHERS[pendingBooking.teacherId].name}｜{pendingBooking.date} {pendingBooking.startLabel}–
          {pendingBooking.endLabel}
          <br />
          服務：{SERVICE_CATALOG[pendingBooking.serviceType].label}｜應付金額：
          <strong>NT${pendingBooking.basePrice}</strong>
        </p>
        <p className="notice">
          若中途取消或超過 <strong>5 分鐘</strong>未完成付款，系統將<strong>自動釋出此時段</strong>。預約完成不予更改時段；現場持實體折抵券將退還 NT$100 現金。
        </p>
        {errorMsg && <div className="alert-error">{errorMsg}</div>}
        <div className="stack-gap">
          {IS_SUPABASE_CONFIGURED ? (
            <>
              <button
                type="button"
                className="btn btn--primary"
                disabled={submitting}
                onClick={async () => {
                  setSubmitting(true);
                  setErrorMsg('');
                  try {
                    await redirectToPayUniCheckout(pendingBooking.id);
                  } catch (err) {
                    setErrorMsg(err instanceof Error ? err.message : '無法開啟 PayUni 收銀台');
                    setSubmitting(false);
                  }
                }}
              >
                前往 PayUni 收銀台完成付款（NT${pendingBooking.basePrice}）
              </button>
              <button
                type="button"
                className="btn btn--ghost"
                disabled={submitting}
                onClick={() => handlePaymentOutcome('abandoned')}
              >
                取消並馬上釋出時段（可改選現場付現）
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="btn btn--primary"
                disabled={submitting}
                onClick={() => handlePaymentOutcome('success')}
              >
                ✔ 模擬 PayUni 付款成功
              </button>
              <button
                type="button"
                className="btn btn--danger"
                disabled={submitting}
                onClick={() => handlePaymentOutcome('failed')}
              >
                ✘ 模擬付款失敗（馬上釋出時段）
              </button>
              <button
                type="button"
                className="btn btn--ghost"
                disabled={submitting}
                onClick={() => handlePaymentOutcome('abandoned')}
              >
                取消跳出（馬上釋出時段）
              </button>
            </>
          )}
        </div>
      </section>
    );
  }

  // 2. 付款失敗／棄單引導頁
  if (paymentFailedBooking) {
    return (
      <section className="card">
        <div className="badge badge--danger">未完成付款 · 時段已即時釋出</div>
        <h2 className="section-title">付款未完成，別擔心！</h2>
        <p className="muted">
          您的資料仍已保留，原時段（{paymentFailedBooking.date} {paymentFailedBooking.startLabel}）已馬上釋出。您可以直接改選「現場付現」立刻鎖回原時段（若尚未被訂走），或返回重新挑選時段。
        </p>
        {errorMsg && <div className="alert-error">{errorMsg}</div>}
        <div className="stack-gap">
          <button
            type="button"
            className="btn btn--primary"
            disabled={submitting}
            onClick={handleRetryCash}
          >
            改為「現場付現」並重新鎖定原時段
          </button>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => {
              setPaymentFailedBooking(null);
              setErrorMsg('');
            }}
          >
            返回重選時段／重新線上付款
          </button>
        </div>
      </section>
    );
  }

  // 3. 預約成功頁
  if (confirmedBooking) {
    return (
      <section className="card">
        <div className="badge badge--ok badge--center">預約成功</div>
        <h2 className="section-title">已為您保留時段</h2>
        <ul className="confirm-summary__list" style={{ margin: '14px 0 18px' }}>
          <li>
            <span>預約老師</span>
            <strong>{TEACHERS[confirmedBooking.teacherId].name}</strong>
          </li>
          <li>
            <span>預約時段</span>
            <strong>
              {confirmedBooking.date} {confirmedBooking.startLabel}–{confirmedBooking.endLabel}
            </strong>
          </li>
          <li>
            <span>預約服務</span>
            <strong>
              {SERVICE_CATALOG[confirmedBooking.serviceType].label}（NT${confirmedBooking.basePrice} /{' '}
              {SERVICE_CATALOG[confirmedBooking.serviceType].durationMin}min）
            </strong>
          </li>
          <li>
            <span>付款方式</span>
            <strong>
              {confirmedBooking.paymentMethod === 'online'
                ? confirmedBooking.basePrice <= 0
                  ? '0 元測試已完成（免扣款）'
                  : '已線上付款（PayUni）'
                : '現場付現（請直接付款給預約老師）'}
            </strong>
          </li>
        </ul>
        <p className="notice">
          預約前 <strong>60 分鐘、30 分鐘</strong>將寄送 Email 通知提醒
          <br />
          ※ 預約完成不予更改時段；若已線上付款但缺席／取消，一律於市集結束後統一退款。
        </p>
        <div className="stack-gap">
          <ShareInviteCard />
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => onGoMyBookings(confirmedBooking.email)}
          >
            查看我的預約
          </button>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => {
              setConfirmedBooking(null);
              setQuestion('');
              setActiveStep(1);
            }}
          >
            ＋ 再預約另一場
          </button>
        </div>
      </section>
    );
  }

  const submitLabel = submitting
    ? '處理中…'
    : !paymentMethod || !selectedService
      ? '無誤，送出預約'
      : paymentMethod === 'online'
        ? selectedService.price <= 0
          ? '無誤，送出 0 元流程測試'
          : `無誤，送出並前往 PayUni 付款（NT$${selectedService.price}）`
        : `無誤，確認預約（現場付現 NT$${selectedService.price}）`;

  return (
    <form className="stack-gap" onSubmit={handleSubmit} noValidate>
      {/* Step 1：選擇老師與日期（互斥展開） */}
      <section
        ref={(el) => {
          stepRefs.current[1] = el;
        }}
        className={`accordion-card ${activeStep === 1 ? 'accordion-card--open' : ''}`}
      >
        <button type="button" className="accordion-head" onClick={() => toggleStep(1)}>
          <span className="accordion-head__title">1. 選老師與日期</span>
          <span className="accordion-head__arrow" aria-hidden="true">{activeStep === 1 ? '▾' : '▸'}</span>
        </button>
        {activeStep === 1 && (
          <div className="accordion-body">
            <div className="seg-row">
              {(['victor', 'mendy'] as TeacherId[]).map((tid) => (
                <button
                  key={tid}
                  type="button"
                  className={`seg-btn ${teacherId === tid ? 'seg-btn--active' : ''}`}
                  onClick={() => {
                    setTeacherId(tid);
                    setSelectedSlotId('');
                    if (date) goToStep(2);
                  }}
                >
                  {TEACHERS[tid].name} 老師
                </button>
              ))}
            </div>
            <div className="seg-row" style={{ marginTop: 8 }}>
              {EVENT_DATES.map((d) => (
                <button
                  key={d.date}
                  type="button"
                  className={`seg-btn ${date === d.date ? 'seg-btn--active' : ''}`}
                  onClick={() => {
                    setDate(d.date);
                    setSelectedSlotId('');
                    if (teacherId) goToStep(2);
                  }}
                >
                  <div>{d.label}</div>
                  <small>{d.hours}</small>
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn btn--ghost btn--sm accordion-next"
              disabled={!teacherId || !date}
              onClick={() => goToStep(2)}
            >
              下一步：選擇時段 →
            </button>
          </div>
        )}
      </section>

      {/* Step 2：選擇可預約時段（互斥展開） */}
      <section
        ref={(el) => {
          stepRefs.current[2] = el;
        }}
        className={`accordion-card ${activeStep === 2 ? 'accordion-card--open' : ''}`}
      >
        <button type="button" className="accordion-head" onClick={() => toggleStep(2)}>
          <span className="accordion-head__title">
            2. 選時段{teacherId && date ? `（剩 ${availableSlots.length} 組）` : ''}
          </span>
          <span className="accordion-head__arrow" aria-hidden="true">{activeStep === 2 ? '▾' : '▸'}</span>
        </button>
        {activeStep === 2 && (
          <div className="accordion-body">
            {!teacherId || !date ? (
              <div className="empty-box">請先在「1. 選老師與日期」挑選老師與日期。</div>
            ) : (
              <>
                {availableSlots.length === 0 ? (
                  <div className="empty-box">
                    此日期表定已無可預約時段，可在下方自訂時間，或換其他日期／老師。
                  </div>
                ) : (
                  <div className="slot-grid">
                    {availableSlots.map((slot) => (
                      <button
                        key={slot.id}
                        type="button"
                        className={`slot-btn ${selectedSlotId === slot.id ? 'slot-btn--active' : ''}`}
                        onClick={() => {
                          setSelectedSlotId(slot.id);
                          setCustomTimeError('');
                          goToStep(3);
                        }}
                      >
                        {slot.startLabel}
                      </button>
                    ))}
                  </div>
                )}

                <div className="custom-slot-box">
                  <div className="custom-slot-box__label">
                    自訂預約時間（預設 {DEFAULT_SLOT_DURATION_MIN} 分鐘）
                  </div>
                  <div className="custom-slot-row">
                    <input
                      id="bk-custom-slot-time"
                      type="time"
                      className="custom-slot-input"
                      aria-label="自訂預約開始時間"
                      value={customTimeInput}
                      onChange={(e) => {
                        setCustomTimeInput(e.target.value);
                        setCustomTimeError('');
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSaveCustomSlot();
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={handleSaveCustomSlot}
                    >
                      存檔並選取
                    </button>
                  </div>
                  {customTimePreview && !customTimeError && (
                    <div className="custom-slot-preview">
                      將建立時段：{customTimePreview.startLabel}–{customTimePreview.endLabel}（
                      {DEFAULT_SLOT_DURATION_MIN} 分鐘）
                    </div>
                  )}
                  {customTimeError && <div className="alert-error" style={{ marginTop: 6 }}>{customTimeError}</div>}
                </div>
              </>
            )}
          </div>
        )}
      </section>

      {/* Step 3：選擇服務項目（互斥展開） */}
      <section
        ref={(el) => {
          stepRefs.current[3] = el;
        }}
        className={`accordion-card ${activeStep === 3 ? 'accordion-card--open' : ''}`}
      >
        <button type="button" className="accordion-head" onClick={() => toggleStep(3)}>
          <span className="accordion-head__title">3. 選服務</span>
          <span className="accordion-head__arrow" aria-hidden="true">{activeStep === 3 ? '▾' : '▸'}</span>
        </button>
        {activeStep === 3 && (
          <div className="accordion-body stack-gap">
            {(
              (new URLSearchParams(window.location.search).get('test') === '1'
                ? ['reading', 'annual_transit', 'composite', 'test_zero']
                : ['reading', 'annual_transit', 'composite']) as ServiceType[]
            ).map((st) => {
              const item = SERVICE_CATALOG[st];
              return (
                <label
                  key={st}
                  className={`radio-card ${serviceType === st ? 'radio-card--active' : ''}`}
                >
                  <input
                    id={`service-${st}`}
                    type="radio"
                    name="serviceType"
                    checked={serviceType === st}
                    onChange={() => {
                      setServiceType(st);
                      goToStep(4);
                    }}
                  />
                  <div>
                    <div className="radio-card__title">
                      {item.label}{' '}
                      <span>
                        NT${item.price} / {item.durationMin}min
                      </span>
                    </div>
                    <div className="radio-card__sub">{getServiceDescription(st, teacherId)}</div>
                  </div>
                </label>
              );
            })}
            <button
              type="button"
              className="btn btn--ghost btn--sm accordion-next"
              disabled={!serviceType}
              onClick={() => goToStep(4)}
            >
              下一步：填寫個人與出生資料 →
            </button>
          </div>
        )}
      </section>

      {/* Step 4：填寫個人與出生資料（互斥展開） */}
      <section
        ref={(el) => {
          stepRefs.current[4] = el;
        }}
        className={`accordion-card ${activeStep === 4 ? 'accordion-card--open' : ''}`}
      >
        <button type="button" className="accordion-head" onClick={() => toggleStep(4)}>
          <span className="accordion-head__title">4. 關於我</span>
          <span className="accordion-head__arrow" aria-hidden="true">{activeStep === 4 ? '▾' : '▸'}</span>
        </button>
        {activeStep === 4 && (
          <div className="accordion-body">
            <div className="field-grid">
              <label className="field" htmlFor="bk-nickname">
                <span>稱呼 *</span>
                <input
                  id="bk-nickname"
                  name="nickname"
                  type="text"
                  required
                  placeholder="現場稱呼或暱稱"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                />
              </label>
              <label className="field" htmlFor="bk-email">
                <span>Email（接收提醒與修改連結）*</span>
                <input
                  id="bk-email"
                  name="email"
                  type="email"
                  required
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <label className="field" htmlFor="bk-phone">
                <span>聯絡電話（僅作為緊急聯絡用）*</span>
                <input
                  id="bk-phone"
                  name="phone"
                  type="tel"
                  required
                  placeholder="09xx-xxx-xxx"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </label>
            </div>

            <div className="field-grid field-grid--3" style={{ marginTop: 10 }}>
              <label className="field" htmlFor="bk-birth-date">
                <span>西元出生日期{requiresBirthInfo ? ' *' : ''}</span>
                <input
                  id="bk-birth-date"
                  name="birthDate"
                  type="date"
                  required={requiresBirthInfo}
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                />
              </label>
              <label className="field" htmlFor="bk-birth-time">
                <span>出生時間{requiresBirthInfo ? ' *' : ''}</span>
                <input
                  id="bk-birth-time"
                  name="birthTime"
                  type="time"
                  required={requiresBirthInfo}
                  value={birthTime}
                  onChange={(e) => setBirthTime(e.target.value)}
                />
              </label>
              <label className="field" htmlFor="bk-birth-city">
                <span>出生城市{requiresBirthInfo ? ' *' : ''}</span>
                <input
                  id="bk-birth-city"
                  name="birthCity"
                  type="text"
                  required={requiresBirthInfo}
                  placeholder="例如：台北"
                  value={birthCity}
                  onChange={(e) => setBirthCity(e.target.value)}
                />
              </label>
            </div>

            <label className="field" htmlFor="bk-question" style={{ marginTop: 10 }}>
              <span>想問的問題</span>
              <textarea
                id="bk-question"
                name="question"
                rows={3}
                placeholder="我今天想聊聊.../想瞭解.../想先和老師說..."
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
              />
            </label>

            <button
              type="button"
              className="btn btn--ghost btn--sm accordion-next"
              onClick={() => goToStep(5)}
            >
              下一步：選擇付款方式 →
            </button>
          </div>
        )}
      </section>

      {/* Step 5：付款方式與代報名（互斥展開） */}
      <section
        ref={(el) => {
          stepRefs.current[5] = el;
        }}
        className={`accordion-card ${activeStep === 5 ? 'accordion-card--open' : ''}`}
      >
        <button type="button" className="accordion-head" onClick={() => toggleStep(5)}>
          <span className="accordion-head__title">5. 付款方式與代報名</span>
          <span className="accordion-head__arrow" aria-hidden="true">{activeStep === 5 ? '▾' : '▸'}</span>
        </button>
        {activeStep === 5 && (
          <div className="accordion-body">
            <div className="seg-row">
              <button
                type="button"
                className={`seg-btn ${paymentMethod === 'online' ? 'seg-btn--active' : ''}`}
                onClick={() => {
                  setPaymentMethod('online');
                  if (!isProxy) {
                    setActiveStep(null);
                    scrollSummaryIntoView();
                  }
                }}
              >
                線上付款（推薦・PayUni）
              </button>
              <button
                type="button"
                className={`seg-btn ${paymentMethod === 'cash' ? 'seg-btn--active' : ''}`}
                onClick={() => {
                  setPaymentMethod('cash');
                  if (!isProxy) {
                    setActiveStep(null);
                    scrollSummaryIntoView();
                  }
                }}
              >
                現場付現
              </button>
            </div>
            <p className="hint-text">
              鼓勵優先線上付款保留席次（逾 5 分鐘未付完自動釋出）；現場持實體折抵券將退還 NT$100 現金。預約完成不予更改時段。
            </p>

            <div className="proxy-box">
              <label className="checkbox-row" htmlFor="bk-is-proxy">
                <input
                  id="bk-is-proxy"
                  name="isProxy"
                  type="checkbox"
                  checked={isProxy}
                  onChange={(e) => setIsProxy(e.target.checked)}
                />
                <span>代報名嗎？打勾填寫代報名者聯絡方式（代報名者亦須現場報到）</span>
              </label>

              {isProxy && (
                <div className="field-grid" style={{ marginTop: 10 }}>
                  <label className="field" htmlFor="bk-proxy-name">
                    <span>代報名者稱呼 *</span>
                    <input
                      id="bk-proxy-name"
                      name="proxyName"
                      type="text"
                      required
                      placeholder="代報名者姓名／暱稱"
                      value={proxyName}
                      onChange={(e) => setProxyName(e.target.value)}
                    />
                  </label>
                  <label className="field" htmlFor="bk-proxy-email">
                    <span>代報名者 Email *</span>
                    <input
                      id="bk-proxy-email"
                      name="proxyEmail"
                      type="email"
                      required
                      placeholder="proxy@example.com"
                      value={proxyEmail}
                      onChange={(e) => setProxyEmail(e.target.value)}
                    />
                  </label>
                  <label className="field" htmlFor="bk-proxy-phone">
                    <span>代報名者聯絡電話 *</span>
                    <input
                      id="bk-proxy-phone"
                      name="proxyPhone"
                      type="tel"
                      required
                      placeholder="09xx-xxx-xxx"
                      value={proxyPhone}
                      onChange={(e) => setProxyPhone(e.target.value)}
                    />
                  </label>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* 送出前五點選擇文字確認摘要 */}
      <section ref={summaryRef} className="card confirm-summary-card">
        <div className="confirm-summary__title">請核對您的預約內容</div>
        <ul className="confirm-summary__list">
          <li>
            <span>1. 老師與日期</span>
            {teacherId && date ? (
              <strong>
                {TEACHERS[teacherId].name} 老師 · {dateLabel}
              </strong>
            ) : attemptedSubmit ? (
              <strong className="text-warn">尚未選擇</strong>
            ) : null}
          </li>
          <li>
            <span>2. 預約時段</span>
            {selectedSlot ? (
              <strong>
                {selectedSlot.startLabel}–{selectedSlot.endLabel}
              </strong>
            ) : attemptedSubmit ? (
              <strong className="text-warn">尚未選擇</strong>
            ) : null}
          </li>
          <li>
            <span>3. 服務項目</span>
            {selectedService ? (
              <strong>
                {selectedService.label}（NT${selectedService.price} / {selectedService.durationMin}min）
              </strong>
            ) : attemptedSubmit ? (
              <strong className="text-warn">尚未選擇</strong>
            ) : null}
          </li>
          <li>
            <span>4. 個人資訊</span>
            {nickname.trim() ? (
              <strong>
                {nickname.trim()}
                {phone.trim() && (
                  <>
                    <br />
                    {phone.trim()}
                  </>
                )}
                {birthDate && (
                  <>
                    <br />
                    {`${birthDate} ${birthTime || ''} ${birthCity}`.trim()}
                  </>
                )}
              </strong>
            ) : attemptedSubmit ? (
              <strong className="text-warn">尚未填寫</strong>
            ) : null}
          </li>
          <li>
            <span>5. 付款方式</span>
            {paymentMethod ? (
              <strong>
                {paymentMethod === 'online' ? '線上付款（PayUni）' : '現場付現'}
                {isProxy ? ` · 代報名（${proxyName.trim() || '未填'}）` : ''}
              </strong>
            ) : attemptedSubmit ? (
              <strong className="text-warn">尚未選擇</strong>
            ) : null}
          </li>
        </ul>

        {errorMsg && <div className="alert-error">{errorMsg}</div>}

        <button type="submit" className="btn btn--primary btn--lg" disabled={submitting}>
          {submitLabel}
        </button>
      </section>
    </form>
  );
}
