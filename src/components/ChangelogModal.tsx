import { ChevronRight, CircleQuestionMark, X } from 'lucide-react';
import { CHANGELOG } from '../changelog';
import { motion } from 'motion/react';
import * as anim from '../motion';

interface Props {
  onClose: () => void;
  onStartTour?: () => void;
}

export default function ChangelogModal({ onClose, onStartTour }: Props) {
  return (
    <div
      className="fixed inset-0 z-[180] flex items-start justify-center px-4 pt-[calc(env(safe-area-inset-top)+7vh)]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="changelog-title"
    >
      <motion.div {...anim.scrim} className="absolute inset-0 scrim" onClick={onClose} />
      <motion.div {...anim.modal} className="relative w-full max-w-md max-h-[80vh] flex flex-col rounded-3xl glass-modal text-natural-900">
        <div className="flex items-center justify-between px-5 pt-5 pb-3">
          <h3 id="changelog-title" className="text-base font-bold">更新紀錄</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉"
            className="p-1.5 -mr-1.5 rounded-full text-natural-500 hover:text-natural-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <ol className="flex-1 overflow-y-auto px-5 pb-4 space-y-5">
          {CHANGELOG.map(({ version, date, items }) => (
            <li key={version}>
              <p className="flex items-baseline gap-2">
                <span className="text-sm font-bold text-main-700">v{version}</span>
                <span className="text-xs text-natural-400">{date.replaceAll('-', '/')}</span>
              </p>
              <ul className="mt-1.5 space-y-1.5 pl-4 list-disc text-sm leading-relaxed text-natural-700">
                {items.map(t => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
        {onStartTour && (
          <div className="p-4 border-t border-natural-200/70">
            <button
              type="button"
              onClick={onStartTour}
              className="w-full flex items-center gap-2 h-11 px-4 rounded-2xl btn-main cursor-pointer"
            >
              <CircleQuestionMark className="w-4 h-4 shrink-0" />
              <span className="text-sm font-bold flex-1 text-left">使用教學</span>
              <ChevronRight className="w-4 h-4 shrink-0" />
            </button>
          </div>
        )}
      </motion.div>
    </div>
  );
}
