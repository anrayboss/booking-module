import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { CelestialBodyKey } from '../engine/hdCalculator';
import { FixingStatus, fixingLabel } from '../data/planetKeywords';
import { PlanetGlyphIcon } from './PlanetGlyph';
import { UndoableTextarea } from './UndoableTextarea';

export interface GatePlanetContextItem {
  side: 'design' | 'personality';
  body: CelestialBodyKey;
  zhName: string;
  keyword: string;
  gate: number;
  line: number;
  fixing: FixingStatus;
}

export interface RelationRef {
  id: string;
  title: string;
  targetCategory?: string;
  badge?: string;
  tone?: 'design' | 'personality';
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
  siblingChannels?: string[];
  gatePlanets?: GatePlanetContextItem[];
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
  bookingId: string;
  target: KnowledgePopoverTarget;
  data: KnowledgeCardData | null;
  loading: boolean;
  error: string;
  canGoBack?: boolean;
  onGoBack?: () => void;
  onClose: () => void;
  onSaveContent: (newContent: string) => Promise<void>;
  onSaveProperty: (propKey: string, propType: string, newValue: string) => Promise<void>;
  onSaveJournal: (journalText: string) => Promise<void>;
  onNavigateRelation: (targetCategory: string, title: string) => void;
  onSwitchSiblingChannel?: (channelCode: string) => void;
}

const INTEGRATION_BY_GATE: Record<number, string[]> = {
  10: ['10-20', '10-34', '10-57'],
  20: ['10-20', '20-34', '20-57'],
  34: ['10-34', '20-34', '34-57'],
  57: ['10-57', '20-57', '34-57'],
};

const INTEGRATION_CHANNELS = ['10-20', '10-34', '10-57', '20-34', '20-57', '34-57'] as const;

function detectIntegrationChannelCode(value: string, title: string): string | null {
  const combined = `${value} ${title}`;
  for (const code of INTEGRATION_CHANNELS) {
    const [a, b] = code.split('-');
    const re = new RegExp(`(^|[^0-9])(${a}-${b}|${b}-${a})([^0-9]|$)`);
    if (re.test(combined)) return code;
  }
  return null;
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
  bookingId,
  target,
  data,
  loading,
  error,
  canGoBack = false,
  onGoBack,
  onClose,
  onSaveContent,
  onSaveProperty,
  onSaveJournal,
  onNavigateRelation,
  onSwitchSiblingChannel,
}: KnowledgeCardPopoverProps) {
  const [draft, setDraft] = useState('');
  const [showEditor, setShowEditor] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [collapsedProps, setCollapsedProps] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState('');

  // 每張卡片底部的「我的實驗/體驗」覺察日記（自動暫存本機，可一鍵寫入 Notion Page Body 下方）
  const journalKey = `hd_exp_journal_${bookingId}_${target.category}_${target.value}`;
  const [journalText, setJournalText] = useState('');
  const [journalSaved, setJournalSaved] = useState(false);
  const [savingJournal, setSavingJournal] = useState(false);
  const [journalMsg, setJournalMsg] = useState('');

  // 行內屬性編輯狀態
  const [editingPropKey, setEditingPropKey] = useState<string | null>(null);
  const [editingPropVal, setEditingPropVal] = useState('');
  const [savingPropKey, setSavingPropKey] = useState<string | null>(null);
  const [propErr, setPropErr] = useState('');

  // 拖曳排序狀態（支援屬性列 <dt> 拖曳與閘門 9 大資料夾拖曳，自動持久化至 localStorage）
  const [orderVersion, setOrderVersion] = useState(0);
  const [draggingProp, setDraggingProp] = useState<{ group: string; key: string } | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  const [draggingGroup, setDraggingGroup] = useState<string | null>(null);
  const [dragOverGroup, setDragOverGroup] = useState<string | null>(null);

  // 只鎖定 <html> 滾動（不可同時鎖 <body>，避免 sticky .top-bar 飛出畫面）
  // 同時在行動裝置若曾雙指放大，開啟知識卡時強制把 viewport 縮放歸零回 1.0（卡片內禁止放大），關閉時即刻還原可縮放
  useEffect(() => {
    const html = document.documentElement;
    const prevOverflow = html.style.overflow;
    const prevPaddingRight = html.style.paddingRight;
    const scrollbarW = window.innerWidth - html.clientWidth;

    html.style.overflow = 'hidden';
    if (scrollbarW > 0) {
      html.style.paddingRight = `${scrollbarW}px`;
    }

    const viewportMeta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    const prevViewport = viewportMeta?.getAttribute('content') ?? 'width=device-width, initial-scale=1.0';
    if (viewportMeta) {
      viewportMeta.setAttribute(
        'content',
        'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no'
      );
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      html.style.overflow = prevOverflow;
      html.style.paddingRight = prevPaddingRight;
      if (viewportMeta) {
        viewportMeta.setAttribute('content', prevViewport);
      }
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  useEffect(() => {
    setDraft('');
    setShowEditor(false);
    setOpenGroups({});
    setSaveMsg('');
    setEditingPropKey(null);
    setEditingPropVal('');
    setPropErr('');
    setJournalSaved(false);
    setJournalMsg('');
    try {
      setJournalText(localStorage.getItem(journalKey) || '');
    } catch {
      setJournalText('');
    }
  }, [target.category, target.value, journalKey]);

  const handleJournalChange = (val: string) => {
    setJournalText(val);
    setJournalSaved(true);
    setJournalMsg('');
    try {
      localStorage.setItem(journalKey, val);
    } catch {
      // 忽略瀏覽器儲存空間例外
    }
  };

  const handleSubmitJournal = async () => {
    const trimmed = journalText.trim();
    if (!trimmed) {
      setJournalMsg('請先輸入要寫入 Notion 的實驗／體驗內容');
      return;
    }
    setSavingJournal(true);
    setJournalMsg('');
    try {
      await onSaveJournal(trimmed);
      setJournalMsg('✔ 已寫入 Notion 頁面下方');
    } catch (err) {
      setJournalMsg(`✘ ${err instanceof Error ? err.message : '寫入 Notion 失敗'}`);
    } finally {
      setSavingJournal(false);
    }
  };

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

  // 依分組整理並套用使用者自訂拖曳順序（含閘門資料夾順序）
  const groupedSections = useMemo(() => {
    void orderVersion;
    const map = new Map<string, CardPropertyItem[]>();
    for (const p of allProps) {
      const list = map.get(p.group) || [];
      list.push(p);
      map.set(p.group, list);
    }
    const sections = Array.from(map.entries()).map(([groupName, items]) => {
      const orderKey = `hd_prop_order_${target.category}_${groupName}`;
      return {
        groupName,
        items: applyCustomOrder(items, loadSavedOrder(orderKey)),
      };
    });
    if (isGroupedLayout) {
      const grpOrder = loadSavedOrder('hd_gate_group_order');
      if (grpOrder.length > 0) {
        const idxMap = new Map(grpOrder.map((g, i) => [g, i]));
        sections.sort((a, b) => {
          const ia = idxMap.has(a.groupName) ? idxMap.get(a.groupName)! : 9999;
          const ib = idxMap.has(b.groupName) ? idxMap.get(b.groupName)! : 9999;
          return ia - ib;
        });
      }
    }
    return sections;
  }, [allProps, target.category, isGroupedLayout, orderVersion]);

  // 非閘門卡片：全部屬性直接展開呈現（不收合「更多屬性」），且全清單可自由拖曳排序
  const flatProps = useMemo(() => {
    void orderVersion;
    if (isGroupedLayout) return [];
    const orderKey = `hd_prop_order_${target.category}_all`;
    return applyCustomOrder(allProps, loadSavedOrder(orderKey));
  }, [allProps, target.category, isGroupedLayout, orderVersion]);

  const hasProps = allProps.length > 0;
  const shouldShowTextarea = !loading && (!hasContent || showEditor);

  const headingTitle = (() => {
    if (data?.title && data.title.trim()) return data.title.trim();
    return target.displayValue || target.value;
  })();

  const gateNumForDreamArc = useMemo(() => {
    if (target.category !== 'Gate') return null;
    const m = (target.value || headingTitle).match(/(\d+)/);
    return m ? Number(m[1]) : null;
  }, [target.category, target.value, headingTitle]);

  const cardSourceCredits = useMemo(() => {
    if (target.category === 'Gate') {
      return [
        {
          label: 'Source: Unlock Your Design (unlockyourdesign.com/64-doors/)',
          url: 'https://www.unlockyourdesign.com/64-doors/',
        },
        {
          label: 'Source: Gene Keys Living Library (genekeys.com/living-library/)',
          url: 'https://genekeys.com/living-library/',
        },
        {
          label: 'Source: Gene Keys Codon Rings (genekeys.com/resource/codon-rings/)',
          url: 'https://genekeys.com/resource/codon-rings/',
        },
      ];
    }
    if (target.category === 'Incarnation Cross') {
      return [
        {
          label: 'Source: Love Your Human Design (loveyourhumandesign.com/incarnation-crosses/)',
          url: 'https://loveyourhumandesign.com/incarnation-crosses/',
        },
      ];
    }
    if (target.category === 'Variables' && /P[LR]{2}\s*D[LR]{2}/i.test(target.value)) {
      return [
        {
          label: 'Source: HD Study Notes (medium.com/hd-studynotes/subpage/hd16arrows)',
          url: 'https://medium.com/hd-studynotes/subpage/hd16arrows',
        },
      ];
    }
    if (target.category === 'AminoAcid') {
      return [
        {
          label: 'Source: Gene Keys Codon Rings (genekeys.com/resource/codon-rings/)',
          url: 'https://genekeys.com/resource/codon-rings/',
        },
      ];
    }
    return [];
  }, [target.category, target.value]);

  const activeIntegrationCode =
    target.category === 'Channel'
      ? detectIntegrationChannelCode(target.value, headingTitle)
      : null;
  const siblingIntegrationCodes = useMemo(() => {
    if (!activeIntegrationCode) return [];
    // 若由特定閘門（10/20/34/57）點進來，只顯示該閘門出去的其餘 2 條；否則依該通道第一個閘門取 3 條
    const pool =
      target.siblingChannels && target.siblingChannels.length > 0
        ? target.siblingChannels
        : INTEGRATION_BY_GATE[Number(activeIntegrationCode.split('-')[0])] || [];
    return pool.filter((c) => c !== activeIntegrationCode);
  }, [activeIntegrationCode, target.siblingChannels]);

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

  const handleGroupDrop = (targetGroup: string) => {
    if (!draggingGroup || draggingGroup === targetGroup) {
      setDraggingGroup(null);
      setDragOverGroup(null);
      return;
    }
    const names = groupedSections.map((s) => s.groupName);
    const fromIdx = names.indexOf(draggingGroup);
    const toIdx = names.indexOf(targetGroup);
    if (fromIdx === -1 || toIdx === -1) return;
    names.splice(fromIdx, 1);
    names.splice(toIdx, 0, draggingGroup);
    saveOrder('hd_gate_group_order', names);
    setOrderVersion((v) => v + 1);
    setDraggingGroup(null);
    setDragOverGroup(null);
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

    const isCollapsible =
      target.category === 'Gate' &&
      (/^(Shadow|Gift|Shiddi|Siddhi|陰影|天賦|悉地)$/i.test(p.key.trim()) ||
        p.group === '爻辭' ||
        /^[1-6一二三四五六]爻/.test(p.key.trim()));
    const isCollapsed = isCollapsible && Boolean(collapsedProps[p.key]);

    return (
      <div
        key={p.key}
        className={`wb-card-props__row ${p.stacked ? 'wb-card-props__row--stacked' : ''} ${
          isCollapsed ? 'wb-card-props__row--collapsed' : ''
        } ${isDragOver ? 'wb-card-props__row--dragover' : ''}`}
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
          className={`wb-card-props__dt ${isCollapsible ? 'wb-card-props__dt--collapsible' : ''}`}
          title={isCollapsible ? '單點摺疊／展開內容；按住拖曳可調整順序' : '按住拖曳可調整屬性順序'}
          onClick={
            isCollapsible
              ? () => setCollapsedProps((prev) => ({ ...prev, [p.key]: !prev[p.key] }))
              : undefined
          }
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
          <span>{p.key}</span>
          {isCollapsible && (
            <span className="wb-card-props__caret" aria-hidden="true">
              {isCollapsed ? '▸' : '▾'}
            </span>
          )}
        </dt>

        {!isCollapsed && (
        <dd>
          {p.propType === 'relation' ? (
            p.relations && p.relations.length > 0 ? (
              <div className="wb-rel-chips">
                {p.relations.map((rel) =>
                  rel.targetCategory ? (
                    <button
                      key={rel.id}
                      type="button"
                      className={`wb-rel-chip wb-rel-chip--link ${
                        rel.tone ? `wb-rel-chip--${rel.tone}` : ''
                      }`}
                      onClick={() => onNavigateRelation(rel.targetCategory!, rel.title)}
                      title={`點擊跳轉檢視「${rel.title}」`}
                    >
                      {rel.badge && <span className="wb-rel-chip__badge">{rel.badge}</span>}
                      <span>{rel.title}</span>
                    </button>
                  ) : (
                    <span key={rel.id} className="wb-rel-chip">
                      {rel.badge && <span className="wb-rel-chip__badge">{rel.badge}</span>}
                      <span>{rel.title}</span>
                    </span>
                  )
                )}
              </div>
            ) : p.value ? (
              <span className="wb-prop-empty">{p.value}</span>
            ) : (
              <span className="wb-prop-empty">（尚未關聯）</span>
            )
          ) : isEditing ? (
            <div className="wb-prop-inline-edit">
              {p.stacked || p.value.length > 36 ? (
                <UndoableTextarea
                  rows={3}
                  resetKey={`${target.category}::${target.value}::${p.key}`}
                  className="wb-prop-inline-input"
                  value={editingPropVal}
                  onValueChange={setEditingPropVal}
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
        )}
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

        {/* 標題：襯線體＋獨立一行（整合通道卡片於標題同行顯示其餘整合通道切換頁籤） */}
        <div className="wb-spotlight-title-row">
          <h4 className="wb-spotlight-title">{headingTitle}</h4>
          {siblingIntegrationCodes.length > 0 && onSwitchSiblingChannel && (
            <div className="wb-channel-tabs" role="tablist" aria-label="切換其他整合通道">
              {siblingIntegrationCodes.map((code) => (
                <button
                  key={code}
                  type="button"
                  role="tab"
                  className="wb-channel-tab"
                  onClick={() => onSwitchSiblingChannel(code)}
                  title={`切換至整合通道 ${code}`}
                >
                  {`{ ${code} }`}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 清晰實心分隔線 */}
        <hr className="wb-spotlight-divider" />

        {/* 內文區：黑體（定義閘門星體關鍵字＋上升下降 → 屬性分組＋摺疊 → 正文） */}
        <div className="wb-spotlight-body">
          {target.category === 'Gate' && target.gatePlanets && target.gatePlanets.length > 0 && (
            <div className="wb-gate-planets-box">
              {target.gatePlanets.map((gp, idx) => (
                <div
                  key={`${gp.side}-${gp.body}-${gp.line}-${idx}`}
                  className={`wb-gate-planet-item wb-gate-planet-item--${gp.side}`}
                >
                  <div className="wb-gate-planet-head">
                    <button
                      type="button"
                      className="wb-gate-planet-link"
                      onClick={() =>
                        onNavigateRelation(
                          'Planet',
                          `${gp.side === 'design' ? 'Design' : 'Personality'}::${gp.body}`
                        )
                      }
                      title={`點擊檢視${gp.side === 'design' ? '無意識' : '意識'}星體「${gp.zhName}」資訊卡`}
                    >
                      <span className="wb-gate-planet-glyph">
                        <PlanetGlyphIcon body={gp.body} size={13} strokeWidth={1.45} />
                      </span>
                      <span className="wb-gate-planet-side">
                        {gp.side === 'design' ? '無意識' : '意識'}
                      </span>
                      <strong>
                        {gp.zhName} {gp.gate}.{gp.line}
                      </strong>
                    </button>
                    {gp.fixing && (
                      <span className={`wb-fixing-badge wb-fixing-badge--${gp.fixing}`}>
                        {fixingLabel(gp.fixing)}
                      </span>
                    )}
                  </div>
                  <div className="wb-gate-planet-kw">{gp.keyword}</div>
                </div>
              ))}
            </div>
          )}

          {hasProps && (
            <div className="wb-card-props">
              {isGroupedLayout ? (
                <div className="wb-card-props__groups">
                  {groupedSections.map(({ groupName, items }) => {
                    const isOpen = Boolean(openGroups[groupName]);
                    const isGrpDragOver = dragOverGroup === groupName && draggingGroup !== null;
                    return (
                      <div
                        key={groupName}
                        className={`wb-card-props__group ${
                          isGrpDragOver ? 'wb-card-props__group--dragover' : ''
                        }`}
                        onDragOver={(e) => {
                          if (draggingGroup) {
                            e.preventDefault();
                            setDragOverGroup(groupName);
                          }
                        }}
                        onDragLeave={() => {
                          if (dragOverGroup === groupName) setDragOverGroup(null);
                        }}
                        onDrop={(e) => {
                          if (draggingGroup) {
                            e.preventDefault();
                            handleGroupDrop(groupName);
                          }
                        }}
                      >
                        <button
                          type="button"
                          draggable
                          className="wb-card-props__group-head"
                          title="點擊展開／收合，按住拖曳可排序資料夾"
                          onDragStart={(e) => {
                            setDraggingGroup(groupName);
                            e.dataTransfer.effectAllowed = 'move';
                            e.dataTransfer.setData('text/plain', groupName);
                          }}
                          onDragEnd={() => {
                            setDraggingGroup(null);
                            setDragOverGroup(null);
                          }}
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
                          <div className="wb-card-props__group-body">
                            <dl className="wb-card-props__list wb-card-props__list--group">
                              {items.map((p) => renderPropRow(p, groupName, items))}
                            </dl>
                            {groupName === 'Dream Arc' && gateNumForDreamArc && (
                              <div className="wb-dream-arc-box">
                                <a
                                  className="wb-dream-arc-credit"
                                  href={`https://genekeys.com/gene-key-${gateNumForDreamArc}/`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  Source: Gene Keys (genekeys.com/gene-key-{gateNumForDreamArc}/)
                                </a>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <dl className="wb-card-props__list">
                  {flatProps.map((p) => renderPropRow(p, 'all', flatProps))}
                </dl>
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
              {data!.content
                .replace(/\\n/g, '\n')
                .split(/\n{2,}/)
                .map((para, idx) => (
                  <p key={idx}>{para}</p>
                ))}
            </div>
          )}

          {cardSourceCredits.length > 0 && (
            <div className="wb-card-source-credit">
              {cardSourceCredits.map((src) => (
                <a key={src.url} href={src.url} target="_blank" rel="noopener noreferrer">
                  {src.label}
                </a>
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
              <UndoableTextarea
                rows={4}
                resetKey={`draft::${target.category}::${target.value}`}
                className="wb-spotlight-textarea"
                placeholder={`輸入「${target.value}」的解說或中文翻譯，將直接寫入 Notion 對應頁面…`}
                value={draft}
                onValueChange={setDraft}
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

          {/* 每張卡片最底部：覺察日記輸入框「我的實驗/體驗」（支援寫入 Notion Page Body 下方） */}
          <div className="wb-card-journal">
            <label className="wb-card-journal__label">
              <span>我的實驗/體驗</span>
              {journalSaved && <small className="wb-card-journal__hint">已暫存本機</small>}
            </label>
            <UndoableTextarea
              rows={3}
              resetKey={journalKey}
              className="wb-spotlight-textarea wb-card-journal__input"
              placeholder="記下你在生活中的觀察、實驗與體悟…"
              value={journalText}
              onValueChange={handleJournalChange}
            />
            <div className="wb-spotlight-editor-bar">
              <button
                type="button"
                className="wb-spotlight-btn-primary"
                disabled={savingJournal || !data?.pageId}
                onClick={handleSubmitJournal}
                title={data?.pageId ? '將此則實驗／體驗寫入該 Notion 頁面最下方' : '此卡片目前未對應 Notion 頁面'}
              >
                {savingJournal ? '寫入中…' : '寫入 Notion'}
              </button>
            </div>
            {journalMsg && (
              <p className={journalMsg.startsWith('✘') ? 'wb-spotlight-err' : 'wb-spotlight-ok'}>
                {journalMsg}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
