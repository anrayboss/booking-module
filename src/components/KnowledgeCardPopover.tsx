import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface KnowledgeCardData {
  found: boolean;
  needsConnection?: boolean;
  errorHint?: string;
  title: string;
  tagline: string;
  content: string;
  pageId: string;
  toggleBlockId: string;
}

export interface KnowledgePopoverTarget {
  category: string;
  value: string;
  displayValue: string;
  rect: {
    top: number;
    left: number;
    width: number;
    height: number;
    bottom: number;
    right: number;
  };
  headerBottom: number;
}

interface KnowledgeCardPopoverProps {
  target: KnowledgePopoverTarget;
  data: KnowledgeCardData | null;
  loading: boolean;
  error: string;
  onClose: () => void;
  onSaveContent: (newContent: string) => Promise<void>;
}

export function KnowledgeCardPopover({
  target,
  data,
  loading,
  error,
  onClose,
  onSaveContent,
}: KnowledgeCardPopoverProps) {
  const [draft, setDraft] = useState('');
  const [showEditor, setShowEditor] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState('');
  const bubbleRef = useRef<HTMLDivElement | null>(null);

  // 開啟泡泡時停用頁面滾動，並監聽 Esc 關閉
  useEffect(() => {
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  // 切換目標時重置編輯狀態
  useEffect(() => {
    setDraft('');
    setShowEditor(false);
    setSaveMsg('');
  }, [target.category, target.value]);

  const viewportH = typeof window !== 'undefined' ? window.innerHeight : 800;
  const viewportW = typeof window !== 'undefined' ? window.innerWidth : 400;
  const gap = 14;
  const safeBottomPad = 18;
  const safeTopPad = target.headerBottom + 14;

  const spaceBelow = viewportH - target.rect.bottom - gap - safeBottomPad;
  const spaceAbove = target.rect.top - safeTopPad - gap;
  const placement: 'bottom' | 'top' = spaceBelow >= 230 || spaceBelow >= spaceAbove ? 'bottom' : 'top';
  const maxHeight = Math.max(170, Math.min(420, placement === 'bottom' ? spaceBelow : spaceAbove));

  const bubbleLeft = Math.max(14, Math.min(target.rect.left, viewportW - target.rect.width - 14));
  const bubbleWidth = Math.min(target.rect.width, viewportW - 28);

  // 對話泡泡尖角對準右側值的位置（約泡泡右側 24% 處）
  const tailRight = Math.max(24, Math.min(bubbleWidth - 32, Math.round(bubbleWidth * 0.22)));

  const hasContent = Boolean(data?.content && data.content.trim().length > 0);
  const shouldShowTextarea = !loading && (!hasContent || showEditor);

  const headingTitle = (() => {
    if (data?.title && data.title.trim()) return data.title.trim();
    return `${target.category} · ${target.value}`;
  })();

  const handleSubmitSave = async () => {
    const trimmed = draft.trim();
    if (!trimmed) {
      setSaveMsg('請先輸入要寫回 Notion 的說明內容');
      return;
    }
    setSaving(true);
    setSaveMsg('');
    try {
      await onSaveContent(trimmed);
      setDraft('');
      setShowEditor(false);
      setSaveMsg('✔ 已寫回 Notion 人類設計資料庫');
    } catch (err) {
      setSaveMsg(`✘ ${err instanceof Error ? err.message : '寫回失敗'}`);
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div className="wb-spotlight-root" role="dialog" aria-modal="true" aria-label={headingTitle}>
      {/* 全畫面霧化遮罩（從頁首 .top-bar 下緣開始，頁首保持完全清晰） */}
      <div
        className="wb-spotlight-backdrop"
        style={{ top: `${target.headerBottom}px` }}
        onClick={onClose}
        onWheel={(e) => e.preventDefault()}
        onTouchMove={(e) => e.preventDefault()}
      />

      {/* 被點擊的標題＋值聚光層（精準覆蓋原位，保持銳利不霧化且不被泡泡遮擋） */}
      <div
        className="wb-spotlight-anchor"
        style={{
          top: `${target.rect.top - 6}px`,
          left: `${target.rect.left - 10}px`,
          width: `${target.rect.width + 20}px`,
          minHeight: `${target.rect.height + 12}px`,
        }}
        onClick={onClose}
      >
        <span className="wb-spotlight-anchor__label">{target.category}</span>
        <strong className="wb-spotlight-anchor__val">{target.displayValue}</strong>
      </div>

      {/* 白底圓角對話泡泡（依空間向上或向下展開） */}
      <div
        ref={bubbleRef}
        className={`wb-spotlight-bubble wb-spotlight-bubble--${placement}`}
        style={{
          left: `${bubbleLeft}px`,
          width: `${bubbleWidth}px`,
          maxHeight: `${maxHeight}px`,
          ...(placement === 'bottom'
            ? { top: `${target.rect.bottom + gap}px` }
            : { bottom: `${viewportH - target.rect.top + gap}px` }),
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <span
          className={`wb-spotlight-tail wb-spotlight-tail--${placement}`}
          style={{ right: `${tailRight}px` }}
          aria-hidden="true"
        />

        <button
          type="button"
          className="wb-spotlight-close"
          onClick={onClose}
          aria-label="關閉資訊卡"
        >
          ×
        </button>

        {/* 標題：襯線體＋獨立一行 */}
        <h4 className="wb-spotlight-title">{headingTitle}</h4>

        {/* 實心分隔線 */}
        <hr className="wb-spotlight-divider" />

        {/* 內文區：黑體（可於泡泡內獨立滾動） */}
        <div className="wb-spotlight-body">
          {loading && <p className="wb-spotlight-muted">正在從 Notion 讀取解說…</p>}

          {!loading && error && <p className="wb-spotlight-err">{error}</p>}

          {!loading && data?.errorHint && (
            <p className="wb-spotlight-hint">{data.errorHint}</p>
          )}

          {!loading && hasContent && (
            <div className="wb-spotlight-prose">
              {data!.content.split(/\n{2,}/).map((para, idx) => (
                <p key={idx}>{para}</p>
              ))}
            </div>
          )}

          {!loading && !hasContent && !error && !data?.errorHint && (
            <p className="wb-spotlight-muted">
              Notion 目前尚未建立此項目的解說內文，可直接於下方輸入並寫回資料庫：
            </p>
          )}

          {!loading && hasContent && !showEditor && (
            <div className="wb-spotlight-actions-row">
              <button
                type="button"
                className="wb-spotlight-link-btn"
                onClick={() => setShowEditor(true)}
              >
                補充內文並寫回 Notion
              </button>
            </div>
          )}

          {shouldShowTextarea && (
            <div className="wb-spotlight-editor">
              <textarea
                rows={4}
                className="wb-spotlight-textarea"
                placeholder={`輸入「${target.value}」的解說內容，將直接寫入 Notion 對應頁面…`}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
              <div className="wb-spotlight-editor-bar">
                {hasContent && (
                  <button
                    type="button"
                    className="wb-spotlight-btn-ghost"
                    disabled={saving}
                    onClick={() => {
                      setShowEditor(false);
                      setSaveMsg('');
                    }}
                  >
                    取消
                  </button>
                )}
                <button
                  type="button"
                  className="wb-spotlight-btn-primary"
                  disabled={saving}
                  onClick={handleSubmitSave}
                >
                  {saving ? '寫回中…' : '寫回 Notion'}
                </button>
              </div>
            </div>
          )}

          {saveMsg && (
            <p
              className={
                saveMsg.startsWith('✘') ? 'wb-spotlight-err' : 'wb-spotlight-ok'
              }
            >
              {saveMsg}
            </p>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
