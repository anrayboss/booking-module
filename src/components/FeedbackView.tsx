import { useState } from 'react';
import { BookingRecord, SERVICE_CATALOG, TEACHERS } from '../types/booking';
import { submitBookingFeedback } from '../services/bookingStore';
import { containsProfanity, PROFANITY_BLOCK_MESSAGE } from '../utils/profanityFilter';

export function FeedbackView({
  bookingId,
  booking,
  onDone,
}: {
  bookingId: string;
  booking: BookingRecord | null;
  onDone: () => void;
}) {
  const [rating, setRating] = useState(5);
  const [feedback, setFeedback] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errMsg, setErrMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg('');
    if (!feedback.trim()) {
      setErrMsg('請寫下幾句您的體驗或感受再送出');
      return;
    }
    if (containsProfanity(feedback)) {
      setErrMsg(PROFANITY_BLOCK_MESSAGE);
      return;
    }
    setSubmitting(true);
    try {
      await submitBookingFeedback(bookingId, rating, feedback);
      setSubmitted(true);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : '送出回饋失敗，請稍後再試');
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <section className="card">
        <div className="badge badge--ok">已收到您的回饋</div>
        <h2 className="section-title">謝謝你的分享 ✨</h2>
        <p className="muted">
          你的心得已同步記錄完成，祝福你在接下來的每一天都活出屬於自己的能量節奏！
        </p>
        <button type="button" className="btn btn--primary btn--lg" onClick={onDone}>
          返回預約首頁
        </button>
      </section>
    );
  }

  return (
    <form className="card stack-gap" onSubmit={handleSubmit}>
      <div className="badge">1 分鐘體驗回饋</div>
      <h2 className="section-title">聊聊剛剛的體驗感受吧</h2>

      {booking ? (
        <div className="summary-box">
          <div>
            <span>體驗者</span>
            <strong>{booking.nickname}</strong>
          </div>
          <div>
            <span>服務與老師</span>
            <strong>
              {TEACHERS[booking.teacherId].name} 老師 · {SERVICE_CATALOG[booking.serviceType].label}
            </strong>
          </div>
          <div>
            <span>預約時段</span>
            <strong>
              {booking.date} {booking.startLabel}–{booking.endLabel}
            </strong>
          </div>
        </div>
      ) : (
        <p className="muted">預約編號：{bookingId}</p>
      )}

      <div className="field">
        <span>整體滿意度（{rating} / 5 顆星）</span>
        <div className="star-row" role="radiogroup" aria-label="星等評分">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              className={`star-btn ${n <= rating ? 'star-btn--active' : ''}`}
              onClick={() => setRating(n)}
              aria-label={`${n} 顆星`}
            >
              ★
            </button>
          ))}
        </div>
      </div>

      <label className="field" htmlFor="fb-text">
        <span>這次最讓你有共鳴、或想跟老師說的話 *</span>
        <textarea
          id="fb-text"
          name="feedback"
          rows={5}
          required
          placeholder="例如：原本卡住的地方突然懂了、最喜歡哪一段解讀、或是有什麼建議給我們…"
          value={feedback}
          onChange={(e) => setFeedback(e.target.value)}
        />
      </label>

      {errMsg && <div className="alert-error">{errMsg}</div>}

      <button type="submit" className="btn btn--primary btn--lg" disabled={submitting}>
        {submitting ? '送出中…' : '💌 送出心得回饋'}
      </button>
      <button type="button" className="btn btn--ghost" onClick={onDone}>
        稍後再填，返回首頁
      </button>
    </form>
  );
}
