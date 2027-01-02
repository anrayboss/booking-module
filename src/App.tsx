import { useCallback, useEffect, useState } from 'react';
import { BookingRecord, RoleView, TeacherId } from './types/booking';
import { fetchAllBookings } from './services/bookingStore';
import { BookingFormView } from './components/BookingFormView';
import { CustomerMyBookingsView } from './components/CustomerMyBookingsView';
import { TeacherDashboardView } from './components/TeacherDashboardView';
import { HelperDashboardView } from './components/HelperDashboardView';
import { FeedbackView } from './components/FeedbackView';
import { LandingOverlay } from './components/LandingOverlay';

const LANDING_SEEN_KEY = 'hd_booking_landing_seen_v1';

const PIN_VICTOR = (import.meta.env.VITE_STAFF_PIN_VICTOR || '1111').trim();
const PIN_MENDY = (import.meta.env.VITE_STAFF_PIN_MENDY || '2222').trim();
const PIN_HELPER = (import.meta.env.VITE_STAFF_PIN_HELPER || '3333').trim();

export function App() {
  const [showLanding, setShowLanding] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    const hash = window.location.hash || '';
    // 網址加上 ?landing=1 可隨時強制重播 Landing 方便調校動畫與色碼
    if (params.get('landing') === '1') return true;
    // 付款返回、回饋頁、Magic Link 回訪或同次分頁已看過時直接進功能頁
    if (
      params.get('payuni_return') ||
      params.get('payuni_cancel') ||
      params.get('feedback') ||
      params.get('tab') === 'my' ||
      hash.includes('access_token=') ||
      hash.includes('type=magiclink')
    ) {
      return false;
    }
    try {
      return sessionStorage.getItem(LANDING_SEEN_KEY) !== '1';
    } catch {
      return true;
    }
  });

  const [view, setView] = useState<RoleView>(() => {
    const params = new URLSearchParams(window.location.search);
    const hash = window.location.hash || '';
    if (params.get('tab') === 'my' || hash.includes('access_token=') || hash.includes('type=magiclink')) {
      return 'customer_my';
    }
    return 'customer_book';
  });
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

  // 系統時間（每 15 秒更新）
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, []);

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
        setPinError('通行碼錯誤，請重新確認');
      }
      return;
    }
    if (p === PIN_HELPER) {
      setAuthedHelper(true);
      setPinInput('');
    } else {
      setPinError('通行碼錯誤，請重新確認');
    }
  };

  return (
    <div className={`app-wrap ${showLanding ? 'app-wrap--behind-landing' : 'app-wrap--entered'}`}>
      {showLanding && (
        <LandingOverlay
          onFinish={() => {
            try {
              sessionStorage.setItem(LANDING_SEEN_KEY, '1');
            } catch {
              // ignore
            }
            setShowLanding(false);
          }}
        />
      )}
      <header className="top-bar">
        <div className="top-bar__title">Victor &amp; Mendy 的人類圖天命相談室</div>
        <div className="top-bar__sub-row">
          <div className="top-bar__sub" aria-label="「陪伴你活出自己的完整」">
            {Array.from('「陪伴你活出自己的完整」').map((ch, idx) => (
              <span
                key={idx}
                className="quote-char"
                style={{ animationDelay: `${(idx * 0.11).toFixed(2)}s` }}
                aria-hidden="true"
              >
                {ch}
              </span>
            ))}
          </div>
          <button
            type="button"
            className="btn btn--ghost btn--xs top-bar__refresh"
            onClick={() => void reload()}
            title="重新整理最新預約清單"
            aria-label="重新整理最新預約清單"
          >
            ↻
          </button>
        </div>
      </header>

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
            nowMs={nowMs}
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
                  id="staff-teacher-pin"
                  name="teacherPin"
                  type="password"
                  inputMode="numeric"
                  required
                  placeholder="請輸入老師通行碼"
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
            <h2 className="section-title">工讀生報到</h2>
            <label className="field">
              <span>請輸入工讀生通行碼（PIN）</span>
              <input
                id="staff-helper-pin"
                name="helperPin"
                type="password"
                inputMode="numeric"
                required
                placeholder="請輸入工讀通行碼"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
              />
            </label>
            {pinError && <div className="alert-error">{pinError}</div>}
            <button type="submit" className="btn btn--primary">
              進入工讀生現場頁
            </button>
          </form>
        )}
      </main>

      {/* 行動版底部導覽列 */}
      <nav className="bottom-nav" aria-label="身分與功能切換">
        {(
          [
            ['customer_book', '預約'],
            ['customer_my', '我的預約'],
            ['teacher', '老師'],
            ['helper', '工讀'],
          ] as Array<[RoleView, string]>
        ).map(([k, label]) => (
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
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
