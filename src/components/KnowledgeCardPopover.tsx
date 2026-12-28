import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

export interface CardPropertyItem {
  key: string;
  value: string;
  group: 'primary' | 'more';
}

export interface KnowledgeCardData {
  found: boolean;
  source?: 'notion' | 'dictionary';
  needsConnection?: boolean;
  errorHint?: string;
  title: string;
  tagline: string;
  properties?: CardPropertyItem[];
  content: string;
  pageId: string;
  toggleBlockId: string;
}

export interface KnowledgePopoverTarget {
  mode?: 'anchored' | 'fullscreen';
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
  valRect: {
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
  const [showMoreProps, setShowMoreProps] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState('');

  // 只鎖定 <html> 滾動（不可同時鎖 <body>，否則 <body> 會成為獨立 scroll container 導致 sticky .top-bar 飛出畫面）
  // 同時補償桌機捲軸寬度避免頁面微幅橫移
  useEffect(() => {
    const html = document.documentElement;
    const prevOverflow = html.style.overflow;
    const prevPaddingRight = html.style.paddingRight;
    const scrollbarW = window.innerWidth - html.clientWidth;

    html.style.overflow = 'hidden';
    if (scrollbarW > 0) {
      html.style.paddingRight = `${scrollbarW}px`;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      html.style.overflow = prevOverflow;
      html.style.paddingRight = prevPaddingRight;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  useEffect(() => {
    setDraft('');
    setShowEditor(false);
    setShowMoreProps(false);
    setSaveMsg('');
  }, [target.category, target.value]);

  const isFullscreen = target.mode === 'fullscreen';
  const viewportH = typeof window !== 'undefined' ? window.innerHeight : 800;
  const viewportW = typeof window !== 'undefined' ? window.innerWidth : 400;
  const gap = 10;
  const safeBottomPad = 12;
  const safeTopPad = target.headerBottom + 10;

  const spaceBelow = viewportH - target.rect.bottom - gap - safeBottomPad;
  const spaceAbove = target.rect.top - safeTopPad - gap;
  const placement: 'bottom' | 'top' = spaceBelow >= spaceAbove ? 'bottom' : 'top';
  // 用滿該側剩餘畫面高度，極大化閱讀空間、減少出現滾軸
  const maxHeight = Math.max(160, placement === 'bottom' ? spaceBelow : spaceAbove);

  // 卡片寬度盡量吃滿容器（左右僅留 12px 呼吸空間）
  const bubbleWidth = isFullscreen
    ? Math.min(500, viewportW - 24)
    : Math.min(Math.max(target.rect.width + 20, 320), Math.min(500, viewportW - 24));
  const bubbleLeft = isFullscreen
    ? Math.round((viewportW - bubbleWidth) / 2)
    : Math.max(12, Math.min(target.rect.left - 10, viewportW - bubbleWidth - 12));
  const bubbleTopY = target.rect.bottom + gap;
  const bubbleBottomY = target.rect.top - gap;

  const hasContent = Boolean(data?.content && data.content.trim().length > 0);
  const allProps = data?.properties || [];
  const primaryProps = allProps.filter((p) => p.group === 'primary');
  const moreProps = allProps.filter((p) => p.group === 'more');
  const hasProps = primaryProps.length > 0 || moreProps.length > 0;
  const shouldShowTextarea = !loading && (!hasContent || showEditor);

  const headingTitle = (() => {
    if (data?.title && data.title.trim()) return data.title.trim();
    return target.value;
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
      {/* 全畫面霧化遮罩（從頁首 .top-bar 下緣起算，頁首保持完全清晰固定） */}
      <div
        className="wb-spotlight-backdrop"
        style={{ top: `${target.headerBottom}px` }}
        onClick={onClose}
        onWheel={(e) => e.preventDefault()}
        onTouchMove={(e) => e.preventDefault()}
      />

      {/* 無框聚光層：僅屬性列模式原位浮起目標標題與值；圖表元素採滿版卡片不重複渲染 */}
      {!isFullscreen && (
        <div
          className="wb-spotlight-anchor"
          style={{
            top: `${target.rect.top}px`,
            left: `${target.rect.left}px`,
            width: `${target.rect.width}px`,
          }}
          onClick={onClose}
        >
          <span className="wb-spotlight-anchor__label">{target.category}</span>
          <strong className="wb-spotlight-anchor__val">{target.displayValue}</strong>
        </div>
      )}

      {/* 白底圓角資訊卡（屬性模式吃滿該側剩餘空間；圖表模式除頁首外滿版） */}
      <div
        className={`wb-spotlight-bubble ${isFullscreen ? 'wb-spotlight-bubble--fullscreen' : `wb-spotlight-bubble--${placement}`}`}
        style={
          isFullscreen
            ? {
                left: `${bubbleLeft}px`,
                width: `${bubbleWidth}px`,
                top: `${target.headerBottom + 10}px`,
                bottom: '12px',
              }
            : {
                left: `${bubbleLeft}px`,
                width: `${bubbleWidth}px`,
                maxHeight: `${maxHeight}px`,
                ...(placement === 'bottom'
                  ? { top: `${bubbleTopY}px` }
                  : { bottom: `${viewportH - bubbleBottomY}px` }),
              }
        }
        onClick={(e) => e.stopPropagation()}
      >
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

        {/* 清晰實心分隔線 */}
        <hr className="wb-spotlight-divider" />

        {/* 內文區：黑體（屬性表＋摺疊區置於分隔線與內文之間，超長時在卡片內滾動） */}
        <div className="wb-spotlight-body">
          {hasProps && (
            <div className="wb-card-props">
              {primaryProps.length > 0 && (
                <dl className="wb-card-props__list">
                  {primaryProps.map((p) => (
                    <div key={p.key} className="wb-card-props__row">
                      <dt>{p.key}</dt>
                      <dd>{p.value}</dd>
                    </div>
                  ))}
                </dl>
              )}

              {moreProps.length > 0 && (
                <div className="wb-card-props__more">
                  <button
                    type="button"
                    className="wb-card-props__toggle"
                    onClick={() => setShowMoreProps((v) => !v)}
                    aria-expanded={showMoreProps}
                  >
                    <span>{showMoreProps ? '▾' : '▸'}</span>
                    <span>
                      {showMoreProps ? '收合更多屬性' : `展開更多屬性（${moreProps.length}）`}
                    </span>
                  </button>
                  {showMoreProps && (
                    <dl className="wb-card-props__list wb-card-props__list--more">
                      {moreProps.map((p) => (
                        <div key={p.key} className="wb-card-props__row">
                          <dt>{p.key}</dt>
                          <dd>{p.value}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </div>
              )}

              <hr className="wb-card-props__sep" />
            </div>
          )}

          {loading && !hasContent && !hasProps && (
            <p className="wb-spotlight-muted">正在從 Notion 讀取解說…</p>
          )}

          {!loading && error && !hasContent && <p className="wb-spotlight-err">{error}</p>}

          {!loading && data?.errorHint && !hasContent && (
            <p className="wb-spotlight-hint">{data.errorHint}</p>
          )}

          {hasContent && (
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
                補充／翻譯並寫回 Notion
              </button>
            </div>
          )}

          {shouldShowTextarea && (
            <div className="wb-spotlight-editor">
              <textarea
                rows={4}
                className="wb-spotlight-textarea"
                placeholder={`輸入「${target.value}」的解說或中文翻譯，將直接寫入 Notion 對應頁面…`}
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
