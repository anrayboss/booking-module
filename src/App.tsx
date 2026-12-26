import { useCallback, useEffect, useState } from 'react';
import { BookingRecord, RoleView, TeacherId } from './types/booking';
import { fetchAllBookings, resetLocalDemoBookings } from './services/bookingStore';
import { IS_SUPABASE_CONFIGURED } from './services/supabaseClient';
import { BookingFormView } from './components/BookingFormView';
import { CustomerMyBookingsView } from './components/CustomerMyBookingsView';
import { TeacherDashboardView } from './components/TeacherDashboardView';
import { HelperDashboardView } from './components/HelperDashboardView';
import { FeedbackView } from './components/FeedbackView';

const PIN_VICTOR = (import.meta.env.VITE_STAFF_PIN_VICTOR || '1111').trim();
const PIN_MENDY = (import.meta.env.VITE_STAFF_PIN_MENDY || '2222').trim();
const PIN_HELPER = (import.meta.env.VITE_STAFF_PIN_HELPER || '3333').trim();

export function App() {
  const [view, setView] = useState<RoleView>('customer_book');
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [myBookingEmail, setMyBookingEmail] = useState('');
  const [feedbackBookingId, setFeedbackBookingId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const fbId = params.get('feedback');
    if (fbId) {
      window.history.replaceState({}, '', window.location.pathname);
      return fbId;
    }
    return null;
  });
  const [payuniCallback, setPayuniCallback] = useState<{
    type: 'return' | 'cancel';
    bookingId: string;
  } | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const retId = params.get('payuni_return');
    const cancelId = params.get('payuni_cancel');
    if (retId || cancelId) {
      window.history.replaceState({}, '', window.location.pathname);
      return retId
        ? { type: 'return', bookingId: retId }
        : { type: 'cancel', bookingId: cancelId! };
    }
    return null;
  });

  // 老師／工讀簡易 PIN 驗證狀態
  const [authedTeacher, setAuthedTeacher] = useState<TeacherId | null>(null);
  const [authedHelper, setAuthedHelper] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  // 系統時間（預設真實時間；未接正式 Supabase 時提供市集時間快轉模擬，方便測當前／整點／2H／改約）
  const [simulatedNowIso, setSimulatedNowIso] = useState<string>('');
  const [realNowMs, setRealNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setRealNowMs(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, []);

  const nowMs = simulatedNowIso ? Date.parse(simulatedNowIso) : realNowMs;

  const reload = useCallback(async () => {
    try {
      const list = await fetchAllBookings();
      setBookings(list);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const handleStaffLogin = (e: React.FormEvent, role: 'teacher' | 'helper') => {
    e.preventDefault();
    setPinError('');
    const p = pinInput.trim();
    if (role === 'teacher') {
      if (p === PIN_VICTOR) {
        setAuthedTeacher('victor');
        setPinInput('');
      } else if (p === PIN_MENDY) {
        setAuthedTeacher('mendy');
        setPinInput('');
      } else {
        setPinError('通行碼錯誤（本機測試預設：Victor=1111、Mendy=2222）');
      }
      return;
    }
    if (p === PIN_HELPER) {
      setAuthedHelper(true);
      setPinInput('');
    } else {
      setPinError('通行碼錯誤（本機測試預設：工讀=3333）');
    }
  };

  return (
    <div className="app-wrap">
      <header className="top-bar">
        <div>
          <div className="top-bar__title">北流身心靈文化祭｜服務預約</div>
          <div className="top-bar__sub">
            2027/1/2–1/3 · {IS_SUPABASE_CONFIGURED ? 'Supabase 正式連線' : '本機離線模擬模式'}
          </div>
        </div>
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => void reload()}>
          ↻
        </button>
      </header>

      {/* 本機測試時間快轉條（上線接入 Supabase 後自動隱藏） */}
      {!IS_SUPABASE_CONFIGURED && (
        <div className="sim-bar">
          <span>🧪 模擬系統時間：</span>
          <select
            value={simulatedNowIso}
            onChange={(e) => setSimulatedNowIso(e.target.value)}
          >
            <option value="">真實時間</option>
            <option value="2027-01-02T14:05:00+08:00">1/2 14:05（14:00 進行中）</option>
            <option value="2027-01-02T14:25:00+08:00">1/2 14:25（14:00 已逾時可改約）</option>
            <option value="2027-01-02T15:50:00+08:00">1/2 15:50（測工讀 2H 即時）</option>
            <option value="2027-01-03T10:10:00+08:00">1/3 10:10（第二天開攤）</option>
          </select>
          <button
            type="button"
            className="btn btn--ghost btn--xs"
            onClick={() => {
              setBookings(resetLocalDemoBookings());
            }}
          >
            重設範例
          </button>
        </div>
      )}

      <main className="main-content">
        {loading ? (
          <div className="card empty-box">載入排程中…</div>
        ) : feedbackBookingId ? (
          <FeedbackView
            bookingId={feedbackBookingId}
            booking={bookings.find((b) => b.id === feedbackBookingId) ?? null}
            onDone={() => setFeedbackBookingId(null)}
          />
        ) : view === 'customer_book' ? (
          <BookingFormView
            bookings={bookings}
            onChanged={reload}
            payuniCallback={payuniCallback}
            onClearPayuniCallback={() => setPayuniCallback(null)}
            onGoMyBookings={(em) => {
              if (em) setMyBookingEmail(em);
              setView('customer_my');
            }}
          />
        ) : view === 'customer_my' ? (
          <CustomerMyBookingsView
            bookings={bookings}
            initialEmail={myBookingEmail}
            onChanged={reload}
            onOpenFeedback={(id) => setFeedbackBookingId(id)}
          />
        ) : view === 'teacher' ? (
          authedTeacher ? (
            <TeacherDashboardView
              teacherId={authedTeacher}
              bookings={bookings}
              nowMs={nowMs}
              onChanged={reload}
              onLogout={() => setAuthedTeacher(null)}
            />
          ) : (
            <form className="card stack-gap" onSubmit={(e) => handleStaffLogin(e, 'teacher')}>
              <h2 className="section-title">老師現場頁登入</h2>
              <label className="field">
                <span>請輸入老師通行碼（PIN）</span>
                <input
                  type="password"
                  inputMode="numeric"
                  required
                  placeholder="Victor: 1111 / Mendy: 2222"
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                />
              </label>
              {pinError && <div className="alert-error">{pinError}</div>}
              <button type="submit" className="btn btn--primary">
                進入老師現場頁
              </button>
            </form>
          )
        ) : authedHelper ? (
          <HelperDashboardView
            bookings={bookings}
            nowMs={nowMs}
            onChanged={reload}
            onLogout={() => setAuthedHelper(false)}
          />
        ) : (
          <form className="card stack-gap" onSubmit={(e) => handleStaffLogin(e, 'helper')}>
            <h2 className="section-title">工讀報到頁登入</h2>
            <label className="field">
              <span>請輸入工讀通行碼（PIN）</span>
              <input
                type="password"
                inputMode="numeric"
                required
                placeholder="預設測試 PIN: 3333"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
              />
            </label>
            {pinError && <div className="alert-error">{pinError}</div>}
            <button type="submit" className="btn btn--primary">
              進入工讀現場頁
            </button>
          </form>
        )}
      </main>

      {/* 行動版底部導覽列 */}
      <nav className="bottom-nav" aria-label="身分與功能切換">
        {(
          [
            ['customer_book', '📅', '預約'],
            ['customer_my', '👤', '我的預約'],
            ['teacher', '🔮', '老師'],
            ['helper', '📋', '工讀'],
          ] as Array<[RoleView, string, string]>
        ).map(([k, icon, label]) => (
          <button
            key={k}
            type="button"
            className={`bottom-nav__btn ${view === k ? 'bottom-nav__btn--active' : ''}`}
            onClick={() => {
              setPinError('');
              setPinInput('');
              setView(k);
            }}
          >
            <span>{icon}</span>
            <small>{label}</small>
          </button>
        ))}
      </nav>
    </div>
  );
}
