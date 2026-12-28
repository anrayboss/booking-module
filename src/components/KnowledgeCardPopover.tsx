import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';

export interface RelationRef {
  id: string;
  title: string;
  targetCategory?: string;
}

export interface CardPropertyItem {
  key: string;
  propType: string;
  value: string;
  group: string;
  editable: boolean;
  stacked?: boolean;
  relations?: RelationRef[];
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
  canGoBack?: boolean;
  onGoBack?: () => void;
  onClose: () => void;
  onSaveContent: (newContent: string) => Promise<void>;
  onSaveProperty: (propKey: string, propType: string, newValue: string) => Promise<void>;
  onNavigateRelation: (targetCategory: string, title: string) => void;
}

function loadSavedOrder(storageKey: string): string[] {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function saveOrder(storageKey: string, keys: string[]) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(keys));
  } catch {
    // 忽略儲存空間例外
  }
}

function applyCustomOrder(items: CardPropertyItem[], order: string[]): CardPropertyItem[] {
  if (order.length === 0) return items;
  const idxMap = new Map(order.map((k, i) => [k, i]));
  return [...items].sort((a, b) => {
    const ia = idxMap.has(a.key) ? idxMap.get(a.key)! : 9999;
    const ib = idxMap.has(b.key) ? idxMap.get(b.key)! : 9999;
    return ia - ib;
  });
}

export function KnowledgeCardPopover({
  target,
  data,
  loading,
  error,
  canGoBack = false,
  onGoBack,
  onClose,
  onSaveContent,
  onSaveProperty,
  onNavigateRelation,
}: KnowledgeCardPopoverProps) {
  const [draft, setDraft] = useState('');
  const [showEditor, setShowEditor] = useState(false);
  const [showMoreProps, setShowMoreProps] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState('');

  // 行內屬性編輯狀態
  const [editingPropKey, setEditingPropKey] = useState<string | null>(null);
  const [editingPropVal, setEditingPropVal] = useState('');
  const [savingPropKey, setSavingPropKey] = useState<string | null>(null);
  const [propErr, setPropErr] = useState('');

  // 拖曳排序狀態（按住屬性標題 <dt> 拖曳，排序依分類＋分組持久化）
  const [orderVersion, setOrderVersion] = useState(0);
  const [draggingProp, setDraggingProp] = useState<{ group: string; key: string } | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);

  // 只鎖定 <html> 滾動（不可同時鎖 <body>，避免 sticky .top-bar 飛出畫面）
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
    setOpenGroups({});
    setSaveMsg('');
    setEditingPropKey(null);
    setEditingPropVal('');
    setPropErr('');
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
  const maxHeight = Math.max(160, placement === 'bottom' ? spaceBelow : spaceAbove);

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
  const isGroupedLayout = target.category === 'Gate';

  // 依分組整理並套用使用者自訂拖曳順序
  const groupedSections = useMemo(() => {
    void orderVersion;
    const map = new Map<string, CardPropertyItem[]>();
    for (const p of allProps) {
      const list = map.get(p.group) || [];
      list.push(p);
      map.set(p.group, list);
    }
    return Array.from(map.entries()).map(([groupName, items]) => {
      const orderKey = `hd_prop_order_${target.category}_${groupName}`;
      return {
        groupName,
        items: applyCustomOrder(items, loadSavedOrder(orderKey)),
      };
    });
  }, [allProps, target.category, orderVersion]);

  const primarySection = groupedSections.find((s) => s.groupName === 'primary')?.items || [];
  const moreSection = groupedSections.find((s) => s.groupName === 'more')?.items || [];
  const hasProps = allProps.length > 0;
  const shouldShowTextarea = !loading && (!hasContent || showEditor);

  const headingTitle = (() => {
    if (data?.title && data.title.trim()) return data.title.trim();
    return target.displayValue || target.value;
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

  const handlePropCommit = async (prop: CardPropertyItem) => {
    setSavingPropKey(prop.key);
    setPropErr('');
    try {
      await onSaveProperty(prop.key, prop.propType, editingPropVal);
      setEditingPropKey(null);
      setEditingPropVal('');
    } catch (err) {
      setPropErr(err instanceof Error ? err.message : '屬性回存失敗');
    } finally {
      setSavingPropKey(null);
    }
  };

  const handlePropDrop = (groupName: string, targetKey: string, currentItems: CardPropertyItem[]) => {
    if (!draggingProp || draggingProp.group !== groupName || draggingProp.key === targetKey) {
      setDraggingProp(null);
      setDragOverKey(null);
      return;
    }
    const keys = currentItems.map((i) => i.key);
    const fromIdx = keys.indexOf(draggingProp.key);
    const toIdx = keys.indexOf(targetKey);
    if (fromIdx === -1 || toIdx === -1) return;
    keys.splice(fromIdx, 1);
    keys.splice(toIdx, 0, draggingProp.key);
    saveOrder(`hd_prop_order_${target.category}_${groupName}`, keys);
    setOrderVersion((v) => v + 1);
    setDraggingProp(null);
    setDragOverKey(null);
  };

  const renderPropRow = (p: CardPropertyItem, groupName: string, currentItems: CardPropertyItem[]) => {
    const isEditing = editingPropKey === p.key;
    const isDragOver = dragOverKey === p.key && draggingProp?.group === groupName;
    const canEdit = p.editable && Boolean(data?.pageId);

    return (
      <div
        key={p.key}
        className={`wb-card-props__row ${p.stacked ? 'wb-card-props__row--stacked' : ''} ${
          isDragOver ? 'wb-card-props__row--dragover' : ''
        }`}
        onDragOver={(e) => {
          if (draggingProp?.group === groupName) {
            e.preventDefault();
            setDragOverKey(p.key);
          }
        }}
        onDragLeave={() => {
          if (dragOverKey === p.key) setDragOverKey(null);
        }}
        onDrop={(e) => {
          e.preventDefault();
          handlePropDrop(groupName, p.key, currentItems);
        }}
      >
        <dt
          draggable
          className="wb-card-props__dt"
          title="按住拖曳可調整屬性順序"
          onDragStart={(e) => {
            setDraggingProp({ group: groupName, key: p.key });
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', p.key);
          }}
          onDragEnd={() => {
            setDraggingProp(null);
            setDragOverKey(null);
          }}
        >
          {p.key}
        </dt>

        <dd>
          {p.propType === 'relation' ? (
            p.relations && p.relations.length > 0 ? (
              <div className="wb-rel-chips">
                {p.relations.map((rel) =>
                  rel.targetCategory ? (
                    <button
                      key={rel.id}
                      type="button"
                      className="wb-rel-chip wb-rel-chip--link"
                      onClick={() => onNavigateRelation(rel.targetCategory!, rel.title)}
                      title={`點擊跳轉檢視「${rel.title}」`}
                    >
                      {rel.title}
                    </button>
                  ) : (
                    <span key={rel.id} className="wb-rel-chip">
                      {rel.title}
                    </span>
                  )
                )}
              </div>
            ) : (
              <span className="wb-prop-empty">（尚未關聯）</span>
            )
          ) : isEditing ? (
            <div className="wb-prop-inline-edit">
              {p.stacked || p.value.length > 36 ? (
                <textarea
                  rows={3}
                  className="wb-prop-inline-input"
                  value={editingPropVal}
                  onChange={(e) => setEditingPropVal(e.target.value)}
                  placeholder={`輸入「${p.key}」內容…`}
                  autoFocus
                />
              ) : (
                <input
                  type="text"
                  className="wb-prop-inline-input"
                  value={editingPropVal}
                  onChange={(e) => setEditingPropVal(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handlePropCommit(p);
                    } else if (e.key === 'Escape') {
                      setEditingPropKey(null);
                    }
                  }}
                  placeholder={`輸入「${p.key}」內容…`}
                  autoFocus
                />
              )}
              <div className="wb-prop-inline-actions">
                <button
                  type="button"
                  className="wb-prop-mini-btn wb-prop-mini-btn--ghost"
                  disabled={savingPropKey === p.key}
                  onClick={() => {
                    setEditingPropKey(null);
                    setPropErr('');
                  }}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="wb-prop-mini-btn wb-prop-mini-btn--primary"
                  disabled={savingPropKey === p.key}
                  onClick={() => handlePropCommit(p)}
                >
                  {savingPropKey === p.key ? '存檔中…' : '回存'}
                </button>
              </div>
            </div>
          ) : p.value ? (
            canEdit ? (
              <button
                type="button"
                className="wb-prop-val-btn"
                onClick={() => {
                  setEditingPropKey(p.key);
                  setEditingPropVal(p.value);
                  setPropErr('');
                }}
                title="點擊編輯並回存 Notion"
              >
                {p.value}
              </button>
            ) : (
              <span>{p.value}</span>
            )
          ) : canEdit ? (
            <button
              type="button"
              className="wb-prop-empty-btn"
              onClick={() => {
                setEditingPropKey(p.key);
                setEditingPropVal('');
                setPropErr('');
              }}
            >
              點擊輸入並回存 Notion…
            </button>
          ) : (
            <span className="wb-prop-empty">（空）</span>
          )}
        </dd>
      </div>
    );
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

      {/* 無框聚光層：僅屬性列模式原位浮起目標標題與值 */}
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

      {/* 護眼暖羊皮紙底色圓角資訊卡 */}
      <div
        className={`wb-spotlight-bubble ${
          isFullscreen ? 'wb-spotlight-bubble--fullscreen' : `wb-spotlight-bubble--${placement}`
        }`}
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

        {canGoBack && onGoBack && (
          <button type="button" className="wb-spotlight-back" onClick={onGoBack}>
            ← 返回上一張
          </button>
        )}

        {/* 標題：襯線體＋獨立一行 */}
        <h4 className="wb-spotlight-title">{headingTitle}</h4>

        {/* 清晰實心分隔線 */}
        <hr className="wb-spotlight-divider" />

        {/* 內文區：黑體（屬性分組＋摺疊置於分隔線與內文之間） */}
        <div className="wb-spotlight-body">
          {hasProps && (
            <div className="wb-card-props">
              {isGroupedLayout ? (
                <div className="wb-card-props__groups">
                  {groupedSections.map(({ groupName, items }) => {
                    const isOpen = Boolean(openGroups[groupName]);
                    return (
                      <div key={groupName} className="wb-card-props__group">
                        <button
                          type="button"
                          className="wb-card-props__group-head"
                          onClick={() =>
                            setOpenGroups((prev) => ({ ...prev, [groupName]: !prev[groupName] }))
                          }
                          aria-expanded={isOpen}
                        >
                          <span>{groupName}</span>
                          <span className="wb-card-props__group-arrow">
                            {isOpen ? '▾' : '▸'}
                          </span>
                        </button>
                        {isOpen && (
                          <dl className="wb-card-props__list wb-card-props__list--group">
                            {items.map((p) => renderPropRow(p, groupName, items))}
                          </dl>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <>
                  {primarySection.length > 0 && (
                    <dl className="wb-card-props__list">
                      {primarySection.map((p) => renderPropRow(p, 'primary', primarySection))}
                    </dl>
                  )}

                  {moreSection.length > 0 && (
                    <div className="wb-card-props__more">
                      <button
                        type="button"
                        className="wb-card-props__toggle"
                        onClick={() => setShowMoreProps((v) => !v)}
                        aria-expanded={showMoreProps}
                      >
                        <span>{showMoreProps ? '▾' : '▸'}</span>
                        <span>
                          {showMoreProps
                            ? '收合更多屬性'
                            : `展開更多屬性（${moreSection.length}）`}
                        </span>
                      </button>
                      {showMoreProps && (
                        <dl className="wb-card-props__list wb-card-props__list--more">
                          {moreSection.map((p) => renderPropRow(p, 'more', moreSection))}
                        </dl>
                      )}
                    </div>
                  )}
                </>
              )}

              {propErr && <p className="wb-spotlight-err">{propErr}</p>}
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
