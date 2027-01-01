import { useMemo, useState } from 'react';
import {
  AttendanceStatus,
  BookingRecord,
  EVENT_DATES,
  EventDate,
  SERVICE_CATALOG,
  TEACHERS,
} from '../types/booking';
import { setAttendance, updateBooking } from '../services/bookingStore';

type HelperFilter = 'recent2h' | 'all';

export function HelperDashboardView({
  bookings,
  nowMs,
  onChanged,
  onLogout,
}: {
  bookings: BookingRecord[];
  nowMs: number;
  onChanged: () => Promise<void>;
  onLogout: () => void;
}) {
  const [filter, setFilter] = useState<HelperFilter>('recent2h');
  const [dateFilter, setDateFilter] = useState<EventDate>('2027-01-02');
  const [errMsg, setErrMsg] = useState('');

  const filteredBookings = useMemo(() => {
    const active = bookings
      .filter((b) => b.status !== 'cancelled')
      .sort((a, b) => a.startIso.localeCompare(b.startIso));

    if (filter === 'all') {
      return active.filter((b) => b.date === dateFilter);
    }
    // 即時：顯示系統時間起算 2 小時內的預約（含正在進行中的時段）
    const twoHoursMs = 2 * 60 * 60 * 1000;
    return active.filter((b) => {
      const startMs = Date.parse(b.startIso);
      const endMs = Date.parse(b.endIso);
      return endMs > nowMs && startMs <= nowMs + twoHoursMs;
    });
  }, [bookings, filter, dateFilter, nowMs]);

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
      setErrMsg(err instanceof Error ? err.message : '更新付現狀態失敗');
    }
  };

  const handleVoucher = async (b: BookingRecord, checked: boolean) => {
    setErrMsg('');
    try {
      await updateBooking(b.id, { voucherDiscount: checked ? 100 : 0 });
      await onChanged();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : '更新實體折抵券狀態失敗');
    }
  };

  return (
    <section className="stack-gap">
      <div className="card card--compact">
        <div className="row-between">
          <strong>工讀報到現場頁</strong>
          <button type="button" className="btn btn--ghost btn--sm" onClick={onLogout}>
            登出
          </button>
        </div>
        <div className="seg-row" style={{ marginTop: 10 }}>
          <button
            type="button"
            className={`seg-btn ${filter === 'recent2h' ? 'seg-btn--active' : ''}`}
            onClick={() => setFilter('recent2h')}
          >
            即時（2H 內）
          </button>
          <button
            type="button"
            className={`seg-btn ${filter === 'all' ? 'seg-btn--active' : ''}`}
            onClick={() => setFilter('all')}
          >
            全日
          </button>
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

      {errMsg && <div className="alert-error">{errMsg}</div>}

      {filteredBookings.length === 0 ? (
        <div className="card empty-box">此區間內目前無預約。</div>
      ) : (
        filteredBookings.map((b) => {
          const isPastSlot = nowMs >= Date.parse(b.endIso);
          return (
            <article key={b.id} className="card">
              <div className="row-between">
                <span className="slot-pill">
                  {b.date} {b.startLabel}–{b.endLabel}
                </span>
                <span className="badge">{TEACHERS[b.teacherId].name} 老師</span>
              </div>

              <div className="card-head-name">
                <strong>{b.nickname}</strong>
                <a className="phone-link" href={`tel:${b.phone}`}>
                  {b.phone}
                </a>
              </div>

              {b.isProxy && b.proxyInfo && (
                <div className="proxy-tag">
                  代報名者：{b.proxyInfo.name}（{b.proxyInfo.phone}）須現場報到
                </div>
              )}

              {/* 工讀生：顯示預約服務、付款狀態（隨付現 checkbox 連動：待付款／已付款）與收銀／折抵券勾選 */}
              <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
                <span>{SERVICE_CATALOG[b.serviceType].label}</span>
                <span className={`badge ${b.onlinePaid || b.cashPaid ? 'badge--ok' : 'badge--warn'}`}>
                  {b.paymentMethod === 'online'
                    ? '已線上付款'
                    : b.cashPaid
                      ? '已付款'
                      : '待付款'}
                </span>
              </div>

              <div className="pay-panel">
                {b.paymentMethod === 'cash' && (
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
              </div>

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
              {isPastSlot && <small className="muted">已超過時段，無法報到</small>}
            </article>
          );
        })
      )}
    </section>
  );
}
