import React from 'react';
import { motion } from 'motion/react';
import { AlertTriangle, Check, Loader2, RotateCcw, Undo2, X } from 'lucide-react';

interface ImportToastProps {
  key?: string;   // AnimatePresence 需要；專案沒裝 @types/react，得自己宣告
  summary: string;
  note?: string;
  sync?: { total: number; done: number; running: boolean; failedNames: string[] };
  onUndo?: () => void;
  onRetry: () => void;
  onClose: () => void;
}

/** 匯入結果卡片：浮在畫面底部，不推擠清單。背景同步進度、失敗重試與撤銷都集中在這裡。 */
export default function ImportToast({ summary, note, sync, onUndo, onRetry, onClose }: ImportToastProps) {
  const running = !!sync?.running;
  const failed = running ? [] : sync?.failedNames ?? [];
  return (
    <motion.div
      role="status"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 16 }}
      transition={{ duration: 0.18, ease: 'easeOut' }}
      className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] sm:bottom-6 z-40 mx-auto max-w-md modal-surface rounded-2xl border border-natural-200/80 overflow-hidden"
    >
      <div className="flex items-center gap-3 pl-4 pr-2 py-2.5">
        {running ? <Loader2 className="w-4 h-4 shrink-0 text-sage-600 animate-spin" />
          : failed.length > 0 ? <AlertTriangle className="w-4 h-4 shrink-0 text-terracotta-500" />
          : <Check className="w-4 h-4 shrink-0 text-sage-600" />}
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold text-natural-900 leading-snug break-keep">{summary}</p>
          {sync && (
            <p className="text-xs text-natural-500 leading-snug mt-0.5 tabular-nums">
              {running ? `詳情同步中 ${sync.done}/${sync.total}，可繼續操作`
                : failed.length > 0 ? `${failed.length} 位詳情未取得：${failed.join('、')}`
                : `已同步 ${sync.total} 位詳情`}
            </p>
          )}
          {note && <p className="text-xs text-clay-700 leading-snug mt-0.5">{note}</p>}
        </div>
        <div className="flex items-center shrink-0">
          {failed.length > 0 && (
            <button onClick={onRetry} className="flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-bold text-sage-700 hover:bg-sage-50 transition-colors">
              <RotateCcw className="w-3.5 h-3.5" />重試
            </button>
          )}
          {onUndo && (
            <button
              onClick={onUndo}
              title="還原新增、換床與出院；已更新的詳情不還原"
              className="flex items-center gap-1 px-2.5 py-2 rounded-lg text-xs font-bold text-terracotta-600 hover:bg-terracotta-50 transition-colors"
            >
              <Undo2 className="w-3.5 h-3.5" />撤銷
            </button>
          )}
          <button onClick={onClose} aria-label="關閉" className="p-2 rounded-lg text-natural-400 hover:text-natural-700 hover:bg-natural-100 transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
      {running && (
        <div className="h-1 bg-natural-100">
          <div className="h-full bg-sage-500 transition-[width] duration-300" style={{ width: `${(sync!.done / Math.max(sync!.total, 1)) * 100}%` }} />
        </div>
      )}
    </motion.div>
  );
}
