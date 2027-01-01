import { useEffect, useMemo, useState } from 'react';
import { BookingRecord, SERVICE_CATALOG, TEACHERS } from '../types/booking';
import { updateCustomerSelfInfo } from '../services/bookingStore';
import { IS_SUPABASE_CONFIGURED, supabase } from '../services/supabaseClient';
import { ShareInviteCard } from './ShareInviteCard';

export function CustomerMyBookingsView({
  bookings,
  initialEmail = '',
  onChanged,
  onOpenFeedback,
}: {
  bookings: BookingRecord[];
  initialEmail?: string;
  onChanged: () => Promise<void>;
  onOpenFeedback?: (bookingId: string) => void;
}) {
  const [emailInput, setEmailInput] = useState(initialEmail);
  const [otpSent, setOtpSent] = useState(false);
  const [demoOtp, setDemoOtp] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null);
  const [devPreviewMode, setDevPreviewMode] = useState(false);
  const [authMsg, setAuthMsg] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editNickname, setEditNickname] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editBirthDate, setEditBirthDate] = useState('');
  const [editBirthTime, setEditBirthTime] = useState('');
  const [editBirthCity, setEditBirthCity] = useState('');
  const [saveMsg, setSaveMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // 掛載時接住 Supabase Email Magic Link / OTP 已登入之 Session，點信中連結跳回即自動登入
  useEffect(() => {
    if (!IS_SUPABASE_CONFIGURED || !supabase) return;
    let alive = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (alive && data.session?.user?.email) {
        setVerifiedEmail(data.session.user.email.toLowerCase());
      }
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (alive && session?.user?.email) {
        setVerifiedEmail(session.user.email.toLowerCase());
      }
    });
    return () => {
      alive = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const myBookings = useMemo(() => {
    if (!verifiedEmail) return [];
    const target = verifiedEmail.trim().toLowerCase();
    const matched = bookings
      .filter((b) => b.status !== 'cancelled' && (b.email === target || b.proxyInfo?.email === target))
      .sort((a, b) => a.startIso.localeCompare(b.startIso));

    // 本機 DEV 預覽模式：若查無真實單，自動提供一筆範本單方便使用 CSS 編輯器調色與進入回饋頁
    if (import.meta.env.DEV && devPreviewMode && matched.length === 0) {
      return [
        {
          id: 'dev-preview-booking',
          slotId: 'victor_2027-01-02_1400',
          teacherId: 'victor',
          date: '2027-01-02',
          startIso: '2027-01-02T14:00:00+08:00',
          endIso: '2027-01-02T14:15:00+08:00',
          startLabel: '14:00',
          endLabel: '14:15',
          nickname: 'DEV 視覺預覽範本',
          email: target,
          phone: '0912-345-678',
          serviceType: 'reading',
          basePrice: 600,
          overtimeAdded: false,
          overtimeFee: 0,
          overtimeLockedSlotId: null,
          voucherDiscount: 0,
          birthInfo: { birthDate: '1992-06-15', birthTime: '10:30', birthCity: '台北' },
          birthEditCount: 0,
          question: '這是一筆僅在本機 DEV 顯示的預覽預約，方便微調我的預約與回饋頁視覺！',
          isProxy: false,
          proxyInfo: null,
          status: 'confirmed',
          paymentMethod: 'online',
          onlinePaid: true,
          cashPaid: false,
          refundPending: false,
          attendance: 'pending',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        } as BookingRecord,
      ];
    }
    return matched;
  }, [bookings, verifiedEmail, devPreviewMode]);

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthMsg('');
    const target = emailInput.trim().toLowerCase();
    if (!target) return;

    if (IS_SUPABASE_CONFIGURED && supabase) {
      const redirectTo = `${window.location.origin}/?tab=my`;
      const { error } = await supabase.auth.signInWithOtp({
        email: target,
        options: { emailRedirectTo: redirectTo },
      });
      if (error) {
        setAuthMsg(`寄送失敗：${error.message}`);
        return;
      }
      setOtpSent(true);
      setAuthMsg('已寄出驗證信至您的信箱！可直接點擊信中 Magic Link 自動登入，或輸入 6 碼 OTP 驗證碼。');
      return;
    }

    // 本機模擬模式：立即產生 6 碼 OTP 方便測試
    const code = String(Math.floor(100000 + Math.random() * 900000));
    setDemoOtp(code);
    setOtpSent(true);
    setAuthMsg(`【本機模擬 OTP】您的 6 碼驗證碼為：${code}`);
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthMsg('');
    const target = emailInput.trim().toLowerCase();
    if (IS_SUPABASE_CONFIGURED && supabase) {
      const { error } = await supabase.auth.verifyOtp({
        email: target,
        token: otpInput.trim(),
        type: 'email',
      });
      if (error) {
        setAuthMsg(`驗證失敗：${error.message}`);
        return;
      }
      setVerifiedEmail(target);
      return;
    }

    if (otpInput.trim() === demoOtp) {
      setVerifiedEmail(target);
    } else {
      setAuthMsg('驗證碼不正確，請重新確認');
    }
  };

  const startEdit = (b: BookingRecord) => {
    setEditingId(b.id);
    setEditNickname(b.nickname);
    setEditPhone(b.phone);
    setEditBirthDate(b.birthInfo.birthDate);
    setEditBirthTime(b.birthInfo.birthTime);
    setEditBirthCity(b.birthInfo.birthCity);
    setSaveMsg('');
    setErrorMsg('');
  };

  const handleSaveEdit = async (b: BookingRecord) => {
    setErrorMsg('');
    setSaveMsg('');
    try {
      await updateCustomerSelfInfo(b, {
        nickname: editNickname,
        phone: editPhone,
        birthInfo: {
          birthDate: editBirthDate,
          birthTime: editBirthTime,
          birthCity: editBirthCity,
        },
      });
      await onChanged();
      setEditingId(null);
      setSaveMsg('已儲存變更');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '儲存失敗');
    }
  };

  if (!verifiedEmail) {
    return (
      <section className="card">
        <h2 className="section-title">查詢我的預約（Email OTP / Magic Link）</h2>
        <p className="muted">為保護個人出生資料，請使用預約時填寫的本人 Email 驗證身分。</p>
        <form className="stack-gap" onSubmit={otpSent ? handleVerifyOtp : handleSendOtp}>
          <label className="field" htmlFor="my-booking-email">
            <span>預約 Email</span>
            <input
              id="my-booking-email"
              name="email"
              type="email"
              required
              placeholder="請輸入預約時填寫的 Email"
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
            />
          </label>
          {otpSent && (
            <label className="field">
              <span>6 碼驗證碼</span>
              <input
                type="text"
                inputMode="numeric"
                required
                placeholder="輸入 6 位數字"
                value={otpInput}
                onChange={(e) => setOtpInput(e.target.value)}
              />
            </label>
          )}
          {authMsg && <div className="notice">{authMsg}</div>}
          <button type="submit" className="btn btn--primary">
            {otpSent ? '驗證並查看我的預約' : '寄送 Email 驗證碼'}
          </button>
          {import.meta.env.DEV && (
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => {
                setDevPreviewMode(true);
                setVerifiedEmail(emailInput.trim().toLowerCase() || 'dev-preview@local');
              }}
            >
              DEV：免驗證預覽我的預約與回饋頁
            </button>
          )}
        </form>
        <div style={{ marginTop: 14 }}>
          <ShareInviteCard />
        </div>
      </section>
    );
  }

  return (
    <section className="stack-gap">
      <div className="card card--compact">
        <div className="row-between" style={{ marginBottom: 6 }}>
          <small className="muted">已驗證帳號</small>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={() => {
              if (IS_SUPABASE_CONFIGURED && supabase) {
                void supabase.auth.signOut();
              }
              setVerifiedEmail(null);
              setOtpSent(false);
              setOtpInput('');
            }}
          >
            切換帳號
          </button>
        </div>
        <div style={{ wordBreak: 'break-all' }}>
          <strong>{verifiedEmail}</strong>
        </div>
      </div>

      {saveMsg && <div className="badge badge--ok">{saveMsg}</div>}
      {errorMsg && <div className="alert-error">{errorMsg}</div>}

      {myBookings.length === 0 ? (
        <div className="card empty-box">查無此 Email 的有效預約紀錄。</div>
      ) : (
        myBookings.map((b) => {
          const isEditing = editingId === b.id;
          const birthLocked = b.birthEditCount >= 1;
          return (
            <article key={b.id} className="card">
              <div className="row-between">
                <span className="slot-pill">
                  {b.date} {b.startLabel}–{b.endLabel}
                </span>
                <span className={`badge ${b.onlinePaid || b.cashPaid ? 'badge--ok' : 'badge--warn'}`}>
                  {b.paymentMethod === 'online'
                    ? b.onlinePaid
                      ? '已線上付款'
                      : '待線上付款'
                    : b.cashPaid
                      ? '已付現'
                      : '現場付現'}
                </span>
              </div>

              <div className="card-meta">
                <strong>{TEACHERS[b.teacherId].name} 老師</strong> · {SERVICE_CATALOG[b.serviceType].label}（NT$
                {b.basePrice}）
              </div>

              {!isEditing ? (
                <>
                  <div className="info-list">
                    <div>稱呼：{b.nickname}</div>
                    <div>電話：{b.phone}</div>
                    <div>
                      出生資料：{b.birthInfo.birthDate || '—'} {b.birthInfo.birthTime || ''} ·{' '}
                      {b.birthInfo.birthCity || '—'}
                    </div>
                    {b.question && <div>想問的問題：{b.question}</div>}
                  </div>
                  <div className="hint-text">
                    ※ 預約完成不予更改時段；出生資料{birthLocked ? '已使用完 1 次修改機會（已鎖定）' : '限修改 1 次'}。
                  </div>
                  <div className="seg-row" style={{ marginTop: 8 }}>
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => startEdit(b)}>
                      編輯聯絡方式{birthLocked ? '' : '／出生資料'}
                    </button>
                    {onOpenFeedback && (
                      <button
                        type="button"
                        className="btn btn--primary btn--sm"
                        onClick={() => onOpenFeedback(b.id)}
                      >
                        填寫回饋
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <div className="stack-gap" style={{ marginTop: 10 }}>
                  <label className="field">
                    <span>稱呼</span>
                    <input value={editNickname} onChange={(e) => setEditNickname(e.target.value)} />
                  </label>
                  <label className="field">
                    <span>聯絡電話</span>
                    <input value={editPhone} onChange={(e) => setEditPhone(e.target.value)} />
                  </label>
                  <div className="field-grid field-grid--3">
                    <label className="field">
                      <span>出生日期 {birthLocked && '(已鎖定)'}</span>
                      <input
                        type="date"
                        disabled={birthLocked}
                        value={editBirthDate}
                        onChange={(e) => setEditBirthDate(e.target.value)}
                      />
                    </label>
                    <label className="field">
                      <span>出生時間</span>
                      <input
                        type="time"
                        disabled={birthLocked}
                        value={editBirthTime}
                        onChange={(e) => setEditBirthTime(e.target.value)}
                      />
                    </label>
                    <label className="field">
                      <span>出生城市</span>
                      <input
                        disabled={birthLocked}
                        value={editBirthCity}
                        onChange={(e) => setEditBirthCity(e.target.value)}
                      />
                    </label>
                  </div>
                  <div className="seg-row">
                    <button type="button" className="btn btn--primary" onClick={() => handleSaveEdit(b)}>
                      儲存
                    </button>
                    <button type="button" className="btn btn--ghost" onClick={() => setEditingId(null)}>
                      取消
                    </button>
                  </div>
                </div>
              )}
            </article>
          );
        })
      )}

      <div className="card">
        <ShareInviteCard />
      </div>
    </section>
  );
}
