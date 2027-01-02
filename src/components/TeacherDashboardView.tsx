import { useMemo, useState } from 'react';
import {
  AttendanceStatus,
  BookingRecord,
  calcCollectedRevenue,
  EVENT_DATES,
  EventDate,
  SERVICE_CATALOG,
  TeacherId,
  TEACHERS,
} from '../types/booking';
import { ALL_SLOTS, loadCustomSlotIds, resolveSlot, SLOT_BY_ID } from '../data/schedule';
import {
  getOccupiedSlotIds,
  rescheduleBooking,
  setAttendance,
  toggleOvertime,
  updateBooking,
} from '../services/bookingStore';
import { TeacherChartWorkbench } from './TeacherChartWorkbench';

type TeacherFilter = 'current' | 'hour' | 'all';

export function TeacherDashboardView({
  teacherId,
  bookings,
  nowMs,
  onChanged,
  onLogout,
}: {
  teacherId: TeacherId;
  bookings: BookingRecord[];
  nowMs: number;
  onChanged: () => Promise<void>;
  onLogout: () => void;
}) {
  const [filter, setFilter] = useState<TeacherFilter>('all');
  const [dateFilter, setDateFilter] = useState<EventDate>('2027-01-02');
  const [expandedChartId, setExpandedChartId] = useState<string | null>(null);
  const [cardCollapseOverrides, setCardCollapseOverrides] = useState<Record<string, boolean>>({});
  const [rescheduleTarget, setRescheduleTarget] = useState<BookingRecord | null>(null);
  const [newSlotId, setNewSlotId] = useState('');
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  const occupiedIds = useMemo(() => getOccupiedSlotIds(bookings), [bookings]);

  const myBookings = useMemo(() => {
    return bookings
      .filter((b) => b.teacherId === teacherId && b.status !== 'cancelled')
      .sort((a, b) => a.startIso.localeCompare(b.startIso));
  }, [bookings, teacherId]);

  const totalRevenue = useMemo(
    () => myBookings.reduce((sum, b) => sum + calcCollectedRevenue(b), 0),
    [myBookings]
  );

  const filteredBookings = useMemo(() => {
    const nowDate = new Date(nowMs);
    const nowHour = nowDate.getHours();
    const nowYmd = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, '0')}-${String(
      nowDate.getDate()
    ).padStart(2, '0')}`;

    return myBookings.filter((b) => {
      if (filter === 'all') {
        return b.date === dateFilter;
      }
      // 跑圖工作檯開啟中的客人卡片，即使預約時段結束仍保留顯示，避免中斷解讀
      if (expandedChartId === b.id) {
        return true;
      }
      const startMs = Date.parse(b.startIso);
      const endMs = Date.parse(b.endIso);
      if (filter === 'current') {
        // 當前：系統時間正在進行中的預約時段
        return nowMs >= startMs && nowMs < endMs;
      }
      // 整點：當前系統時間所在的這個小時（例如 14:00–14:59）
      const slotHour = Number(b.startLabel.split(':')[0]);
      return b.date === nowYmd && slotHour === nowHour;
    });
  }, [myBookings, filter, dateFilter, nowMs, expandedChartId]);

  const handleAttendance = async (b: BookingRecord, status: AttendanceStatus) => {
    setErrMsg('');
    try {
      await setAttendance(b, b.attendance === status ? 'pending' : status);
      await onChanged();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : '更新報到失敗');
    }
  };

  const handleCashPaid = async (b: BookingRecord, checked: boolean) => {
    setErrMsg('');
    try {
      await updateBooking(b.id, { cashPaid: checked });
      await onChanged();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : '更新收款失敗');
    }
  };

  const handleVoucher = async (b: BookingRecord, checked: boolean) => {
    setErrMsg('');
    try {
      await updateBooking(b.id, { voucherDiscount: checked ? 100 : 0 });
      await onChanged();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : '更新折抵券失敗');
    }
  };

  const handleOvertime = async (b: BookingRecord, enable: boolean) => {
    setErrMsg('');
    try {
      await toggleOvertime(b, enable);
      await onChanged();
      setMsg(enable ? '已加時 15min (+NT$500 現金) 並鎖定下一格時段' : '已取消加時並釋放下一格');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : '加時失敗');
    }
  };

  const handleConfirmReschedule = async () => {
    if (!rescheduleTarget || !newSlotId) return;
    setErrMsg('');
    try {
      await rescheduleBooking(rescheduleTarget, newSlotId);
      await onChanged();
      setRescheduleTarget(null);
      setNewSlotId('');
      setMsg('改約完成！已更新至新時段');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : '改約失敗');
    }
  };

  const freeSlotsForReschedule = useMemo(() => {
    if (!rescheduleTarget) return [];
    const occ = getOccupiedSlotIds(bookings, rescheduleTarget.id);
    const byId = new Map(
      ALL_SLOTS.filter((s) => s.teacherId === teacherId).map((s) => [s.id, s])
    );
    for (const id of loadCustomSlotIds()) {
      if (byId.has(id)) continue;
      const custom = resolveSlot(id);
      if (custom && custom.teacherId === teacherId) {
        byId.set(custom.id, custom);
      }
    }
    return Array.from(byId.values())
      .filter((s) => !occ.has(s.id) && Date.parse(s.startIso) > nowMs)
      .sort((a, b) => a.startIso.localeCompare(b.startIso));
  }, [bookings, rescheduleTarget, teacherId, nowMs]);

  const toggleCardCollapse = (bookingId: string, currentlyCollapsed: boolean) => {
    const nextCollapsed = !currentlyCollapsed;
    setCardCollapseOverrides((prev) => ({ ...prev, [bookingId]: nextCollapsed }));
    if (nextCollapsed && expandedChartId === bookingId) {
      setExpandedChartId(null);
    }
  };

  return (
    <section className="stack-gap">
      {/* 老師頁首：實收加總 ＋ 篩選切換（當前／整點／全日） */}
      <div className="card card--compact">
        <div className="row-between">
          <div>
            <strong>{TEACHERS[teacherId].name} 老師現場頁</strong>
            <div className="revenue-pill">已實收加總：NT${totalRevenue.toLocaleString()}</div>
          </div>
          <button type="button" className="btn btn--ghost btn--sm" onClick={onLogout}>
            登出
          </button>
        </div>

        <div className="seg-row" style={{ marginTop: 10 }}>
          {(
            [
              ['current', '當前'],
              ['hour', '整點'],
              ['all', '全日'],
            ] as Array<[TeacherFilter, string]>
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              className={`seg-btn ${filter === k ? 'seg-btn--active' : ''}`}
              onClick={() => setFilter(k)}
            >
              {label}
            </button>
          ))}
        </div>

        {filter === 'all' && (
          <div className="seg-row" style={{ marginTop: 8 }}>
            {EVENT_DATES.map((d) => (
              <button
                key={d.date}
                type="button"
                className={`seg-btn seg-btn--sm ${dateFilter === d.date ? 'seg-btn--active' : ''}`}
                onClick={() => setDateFilter(d.date)}
              >
                {d.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {msg && <div className="badge badge--ok">{msg}</div>}
      {errMsg && <div className="alert-error">{errMsg}</div>}

      {/* 改約彈窗 */}
      {rescheduleTarget && (
        <div className="card card--highlight">
          <h3 className="section-title">改約：{rescheduleTarget.nickname}</h3>
          <p className="muted">
            原時段：{rescheduleTarget.date} {rescheduleTarget.startLabel}（選擇新的空餘時段）
          </p>
          <select
            className="select-input"
            value={newSlotId}
            onChange={(e) => setNewSlotId(e.target.value)}
          >
            <option value="">-- 請選擇空檔時段 --</option>
            {freeSlotsForReschedule.map((s) => (
              <option key={s.id} value={s.id}>
                {s.date} {s.startLabel}–{s.endLabel}
              </option>
            ))}
          </select>
          <div className="seg-row" style={{ marginTop: 10 }}>
            <button
              type="button"
              className="btn btn--primary"
              disabled={!newSlotId}
              onClick={handleConfirmReschedule}
            >
              確認改約
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => {
                setRescheduleTarget(null);
                setNewSlotId('');
              }}
            >
              取消
            </button>
          </div>
        </div>
      )}

      {/* 客戶檔案卡片列表 */}
      {filteredBookings.length === 0 ? (
        <div className="card empty-box">此篩選條件下目前沒有預約。</div>
      ) : (
        filteredBookings.map((b) => {
          const endMs = Date.parse(b.endIso);
          const isPastSlot = nowMs >= endMs;
          const isChartOpen = expandedChartId === b.id;
          // 已經過去的卡片預設折疊；但若跑圖工作檯開啟中，時段結束時保持展開不中斷
          const isCollapsed = isChartOpen ? false : (cardCollapseOverrides[b.id] ?? isPastSlot);
          const slot = SLOT_BY_ID[b.slotId];
          const canOvertime =
            SERVICE_CATALOG[b.serviceType].allowOvertime &&
            Boolean(slot?.nextSlotId) &&
            (b.overtimeAdded || !occupiedIds.has(slot!.nextSlotId!));

          return (
            <article
              key={b.id}
              className={`card teacher-card ${isCollapsed ? 'teacher-card--collapsed' : ''} ${
                isPastSlot ? 'teacher-card--past' : ''
              }`}
            >
              <button
                type="button"
                className="teacher-card-head"
                aria-expanded={!isCollapsed}
                onClick={() => toggleCardCollapse(b.id, isCollapsed)}
              >
                <div className="row-between" style={{ width: '100%' }}>
                  <span className="slot-pill">
                    {b.date} {b.startLabel}–{b.endLabel}
                    {b.overtimeAdded ? ' (+15m)' : ''}
                  </span>
                  <span className="teacher-card-head__right">
                    <span className="badge">
                      {SERVICE_CATALOG[b.serviceType].label} · NT${calcCollectedRevenue(b)}
                    </span>
                    <span className="accordion-head__arrow" aria-hidden="true">
                      {isCollapsed ? '▸' : '▾'}
                    </span>
                  </span>
                </div>

                <div className="teacher-card-head__name-row">
                  <strong>{b.nickname}</strong>
                  {isCollapsed && (
                    <span className="teacher-card-head__summary">
                      {b.attendance === 'present'
                        ? '✔ 出席'
                        : b.attendance === 'absent'
                          ? '✘ 缺席'
                          : isPastSlot
                            ? '已結束'
                            : '未報到'}
                    </span>
                  )}
                </div>
              </button>

              {!isCollapsed && (
                <div className="teacher-card-body">
                  <div className="teacher-card-phone-row">
                    <a className="phone-link" href={`tel:${b.phone}`}>
                      {b.phone}
                    </a>
                  </div>

                  {b.isProxy && b.proxyInfo && (
                    <div className="proxy-tag">
                      代報名者：{b.proxyInfo.name}（{b.proxyInfo.phone}）須現場報到
                    </div>
                  )}

                  {/* 出席 / 缺席二選一（超過時段即無法報到；全日檢視提供改約按鈕） */}
                  <div className="seg-row" style={{ marginTop: 8 }}>
                    <button
                      type="button"
                      disabled={isPastSlot}
                      className={`seg-btn ${b.attendance === 'present' ? 'seg-btn--ok' : ''}`}
                      onClick={() => handleAttendance(b, 'present')}
                    >
                      ✔ 出席
                    </button>
                    <button
                      type="button"
                      disabled={isPastSlot}
                      className={`seg-btn ${b.attendance === 'absent' ? 'seg-btn--danger' : ''}`}
                      onClick={() => handleAttendance(b, 'absent')}
                    >
                      ✘ 缺席
                    </button>
                  </div>
                  {isPastSlot && (
                    <div className="row-between" style={{ marginTop: 6 }}>
                      <small className="muted">已超過預約時段，無法報到</small>
                      {filter === 'all' && (
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          onClick={() => {
                            setRescheduleTarget(b);
                            setNewSlotId('');
                          }}
                        >
                          改約
                        </button>
                      )}
                    </div>
                  )}
                  {b.refundPending && (
                    <div className="alert-warn">已線上付款但缺席，已標記為「市集後退款」</div>
                  )}

                  {/* 出生資料與付款方式 */}
                  <div className="info-box">
                    <div>
                      <small className="muted">付款方式</small>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span>
                          {b.paymentMethod === 'online'
                            ? `線上付款（NT$${b.basePrice}）`
                            : `付現（NT$${b.basePrice}）`}
                        </span>
                        <span className={`badge ${b.onlinePaid || b.cashPaid ? 'badge--ok' : 'badge--warn'}`}>
                          {b.paymentMethod === 'online'
                            ? '已線上付款'
                            : b.cashPaid
                              ? '已付款'
                              : '待付款'}
                        </span>
                      </div>
                    </div>
                    <div style={{ marginTop: 6 }}>
                      <small className="muted">出生資料</small>
                      <div>
                        {b.birthInfo.birthDate || '未填'} {b.birthInfo.birthTime || ''} ·{' '}
                        {b.birthInfo.birthCity || '—'}
                      </div>
                    </div>
                    {b.question && (
                      <div style={{ marginTop: 6 }}>
                        <small className="muted">想問的問題</small>
                        <div>{b.question}</div>
                      </div>
                    )}
                  </div>

                  {/* 付款方式（老師專屬：付現帶 checkbox + 實體折抵券 -100 + 一鍵跑圖 + 現場加時 +500 現金） */}
                  <div className="pay-panel">
                    {b.paymentMethod === 'online' ? (
                      <div className="badge badge--ok">已線上付款（NT${b.basePrice}）</div>
                    ) : (
                      <label className="checkbox-row">
                        <input
                          type="checkbox"
                          checked={b.cashPaid}
                          onChange={(e) => handleCashPaid(b, e.target.checked)}
                        />
                        <span>付現（現場收到 NT${b.basePrice} 後打勾）</span>
                      </label>
                    )}

                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={b.voucherDiscount > 0}
                        onChange={(e) => handleVoucher(b, e.target.checked)}
                      />
                      <span>實體折抵券（收券，並現場退一百塊給線上付款者）</span>
                    </label>

                    {/* 一鍵跑圖（置中；點擊後於按鈕正下方直接往下展開內嵌 2D 工作臺） */}
                    {b.birthInfo.birthDate && (
                      <div
                        className="teacher-chart-trigger"
                        style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginTop: 6, width: '100%' }}
                      >
                        <button
                          type="button"
                          className={`btn btn--sm ${isChartOpen ? 'btn--primary' : 'btn--ghost'}`}
                          onClick={() => {
                            setExpandedChartId((prev) => {
                              const next = prev === b.id ? null : b.id;
                              if (next === b.id) {
                                setCardCollapseOverrides((cur) => ({ ...cur, [b.id]: false }));
                              }
                              return next;
                            });
                          }}
                        >
                          {isChartOpen ? '收合跑圖工作臺' : '一鍵跑圖'}
                        </button>
                        {isChartOpen && <TeacherChartWorkbench booking={b} allBookings={bookings} />}
                      </div>
                    )}

                    {canOvertime && (
                      <label className="checkbox-row">
                        <input
                          type="checkbox"
                          checked={b.overtimeAdded}
                          onChange={(e) => handleOvertime(b, e.target.checked)}
                        />
                        <span>現場加時 15min（+NT$500 現金，自動鎖定下一格空檔）</span>
                      </label>
                    )}
                  </div>
                </div>
              )}
            </article>
          );
        })
      )}
    </section>
  );
}
