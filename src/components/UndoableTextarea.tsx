import React, { useEffect, useRef, useState } from 'react';

export interface UndoableTextareaProps
  extends Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'> {
  value: string;
  onValueChange: (next: string) => void;
  /** 切換卡片或客戶時傳入不同 key，自動重置復原紀錄避免跨筆誤還原 */
  resetKey?: string;
  /** 是否顯示右上角微型復原／重做按鈕（手機無實體鍵盤時必備，預設 true） */
  showToolbar?: boolean;
}

/**
 * 支援鍵盤 Ctrl/Cmd+Z、Ctrl+Y / Cmd+Shift+Z 與行動端按鈕的 Undo / Redo Textarea
 */
export function UndoableTextarea({
  value,
  onValueChange,
  resetKey,
  showToolbar = true,
  className = '',
  onKeyDown,
  ...rest
}: UndoableTextareaProps) {
  const historyRef = useRef<string[]>([value]);
  const indexRef = useRef<number>(0);
  const lastPushAtRef = useRef<number>(0);
  const [, setTick] = useState(0);

  // 切換卡片／對象時重置歷史堆疊
  useEffect(() => {
    historyRef.current = [value];
    indexRef.current = 0;
    lastPushAtRef.current = 0;
    setTick((t) => t + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);

  // 外部程式（例如清空草稿、存檔後重設）修改 value 時同步到目前堆疊頂端
  useEffect(() => {
    if (historyRef.current[indexRef.current] !== value) {
      historyRef.current = [value];
      indexRef.current = 0;
      lastPushAtRef.current = 0;
      setTick((t) => t + 1);
    }
  }, [value]);

  const canUndo = indexRef.current > 0;
  const canRedo = indexRef.current < historyRef.current.length - 1;

  const commitChange = (next: string) => {
    const now = Date.now();
    const cur = historyRef.current[indexRef.current] ?? '';
    if (next === cur) return;

    const delta = Math.abs(next.length - cur.length);
    const shouldMerge =
      indexRef.current > 0 &&
      indexRef.current === historyRef.current.length - 1 &&
      now - lastPushAtRef.current < 450 &&
      delta <= 2 &&
      !next.endsWith('\n');

    if (shouldMerge) {
      historyRef.current[indexRef.current] = next;
    } else {
      const nextStack = historyRef.current.slice(0, indexRef.current + 1);
      nextStack.push(next);
      if (nextStack.length > 100) nextStack.shift();
      historyRef.current = nextStack;
      indexRef.current = nextStack.length - 1;
    }
    lastPushAtRef.current = now;
    setTick((t) => t + 1);
    onValueChange(next);
  };

  const handleUndo = () => {
    if (indexRef.current <= 0) return;
    indexRef.current -= 1;
    lastPushAtRef.current = 0;
    const prev = historyRef.current[indexRef.current];
    setTick((t) => t + 1);
    onValueChange(prev);
  };

  const handleRedo = () => {
    if (indexRef.current >= historyRef.current.length - 1) return;
    indexRef.current += 1;
    lastPushAtRef.current = 0;
    const next = historyRef.current[indexRef.current];
    setTick((t) => t + 1);
    onValueChange(next);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const isMod = e.ctrlKey || e.metaKey;
    if (isMod && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) {
        if (canUndo) {
          e.preventDefault();
          handleUndo();
          return;
        }
      } else if (k === 'y' || (k === 'z' && e.shiftKey)) {
        if (canRedo) {
          e.preventDefault();
          handleRedo();
          return;
        }
      }
    }
    onKeyDown?.(e);
  };

  return (
    <div className="wb-undo-wrap">
      {showToolbar && (
        <div className="wb-undo-bar" aria-label="文字編輯復原與重做">
          <button
            type="button"
            className="wb-undo-btn"
            onClick={handleUndo}
            disabled={!canUndo}
            title="復原（Ctrl+Z）"
            aria-label="復原"
          >
            ↶ 復原
          </button>
          <button
            type="button"
            className="wb-undo-btn"
            onClick={handleRedo}
            disabled={!canRedo}
            title="重做（Ctrl+Y）"
            aria-label="重做"
          >
            ↷ 重做
          </button>
        </div>
      )}
      <textarea
        {...rest}
        className={className}
        value={value}
        onChange={(e) => commitChange(e.target.value)}
        onKeyDown={handleKeyDown}
      />
    </div>
  );
}
