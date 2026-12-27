import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

export function ShareInviteCard() {
  const [open, setOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copied, setCopied] = useState(false);

  const shareUrl = `${window.location.origin}/`;
  const shareText = `我剛預約了「Victor & Mendy 的人類圖天命相談室」（亞洲身心靈文化祭 A5-3，2027/1/2–1/3），也推薦你一起來約一場！\n${shareUrl}`;
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  useEffect(() => {
    if (!open || qrDataUrl) return;
    let active = true;
    QRCode.toDataURL(shareUrl, {
      width: 480,
      margin: 2,
      color: {
        dark: '#7c2d12',
        light: '#fffaf5',
      },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        // 忽略生成例外
      });
    return () => {
      active = false;
    };
  }, [open, qrDataUrl, shareUrl]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // 備援複製
      const ta = document.createElement('textarea');
      ta.value = shareText;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

  const handleNativeShare = async () => {
    try {
      await navigator.share({
        title: 'Victor & Mendy 的人類圖天命相談室',
        text: '我剛預約了亞洲身心靈文化祭 A5-3 的人類圖解讀／耳朵出租，也邀請你一起來預約！',
        url: shareUrl,
      });
    } catch {
      // 使用者取消分享不報錯
    }
  };

  return (
    <div className="share-invite-wrap">
      <button
        type="button"
        className="btn btn--ghost"
        style={{ width: '100%' }}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? '▲ 收合分享邀請' : '🎁 分享給朋友一起來預約（連結 / QR Code）'}
      </button>

      {open && (
        <div className="share-invite-panel">
          <div className="share-invite-title">邀請朋友一起來逛攤預約 ✨</div>
          <p className="muted" style={{ margin: 0, textAlign: 'center' }}>
            直接出示 QR Code 給身旁朋友掃碼，或一鍵複製邀請連結傳到 LINE / IG！
          </p>

          {qrDataUrl && (
            <div className="share-qr-box">
              <img src={qrDataUrl} alt="預約頁邀請 QR Code" className="share-qr-img" />
            </div>
          )}

          <div className="share-url-chip" title={shareUrl}>
            {shareUrl}
          </div>

          <div className="share-actions">
            <button type="button" className="btn btn--primary btn--sm" onClick={handleCopy}>
              {copied ? '✅ 已複製邀請連結！' : '📋 複製邀請文案與連結'}
            </button>
            {canNativeShare && (
              <button type="button" className="btn btn--ghost btn--sm" onClick={handleNativeShare}>
                📤 系統直接分享
              </button>
            )}
            {qrDataUrl && (
              <a
                href={qrDataUrl}
                download="victor-mendy-hd-booking-qr.png"
                className="btn btn--ghost btn--sm"
                style={{ textDecoration: 'none', textAlign: 'center' }}
              >
                ⬇️ 下載 QR Code 圖片
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
