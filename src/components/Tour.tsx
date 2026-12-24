import { useEffect, useLayoutEffect, useState, type CSSProperties } from 'react';
import { motion } from 'motion/react';
import * as anim from '../motion';

export interface TourStep {
  target: string;
  title: string;
  body: string;
}

interface Props {
  steps: TourStep[];
  darkMode: boolean;
  onClose: () => void;
}

const findVisible = (target: string) =>
  [...document.querySelectorAll<HTMLElement>(`[data-tour="${target}"]`)].find(
    el => el.getClientRects().length > 0,
  ) ?? null;

export default function Tour({ steps, darkMode, onClose }: Props) {
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const step = steps[index];

  useLayoutEffect(() => {
    let el: HTMLElement | null = null;
    const measure = () => setRect(el ? el.getBoundingClientRect() : null);
    const timers = [
      window.setTimeout(() => {
        el = findVisible(step.target);
        el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        measure();
      }, 0),
      window.setTimeout(measure, 350),
    ];
    window.addEventListener('resize', measure);
    return () => {
      timers.forEach(clearTimeout);
      window.removeEventListener('resize', measure);
    };
  }, [step]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') setIndex(i => Math.min(i + 1, steps.length - 1));
      if (e.key === 'ArrowLeft') setIndex(i => Math.max(i - 1, 0));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [steps.length, onClose]);

  const pad = 6;
  const last = index === steps.length - 1;
  const below = rect ? rect.bottom + 200 < window.innerHeight : true;
  const cardStyle: CSSProperties = rect
    ? {
        left: Math.min(
          Math.max(12, rect.left),
          window.innerWidth - 12 - Math.min(340, window.innerWidth - 24),
        ),
        ...(below
          ? { top: rect.bottom + pad + 10 }
          : { bottom: window.innerHeight - rect.top + pad + 10 }),
      }
    : { left: '50%', top: '50%', transform: 'translate(-50%, -50%)' };

  return (
    <div className="fixed inset-0 z-[200]" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      {rect ? (
        (() => {
          const l = rect.left - pad;
          const t = rect.top - pad;
          const w = rect.width + pad * 2;
          const h = rect.height + pad * 2;
          const shade = `absolute ${darkMode ? 'bg-black/55' : 'bg-black/35'}`;
          return (
            <>
              <div className={shade} style={{ left: 0, right: 0, top: 0, height: Math.max(0, t) }} />
              <div className={shade} style={{ left: 0, right: 0, top: t + h, bottom: 0 }} />
              <div className={shade} style={{ left: 0, width: Math.max(0, l), top: t, height: h }} />
              <div className={shade} style={{ left: l + w, right: 0, top: t, height: h }} />
              <div
                className="absolute rounded-xl outline-2 outline-sage-500 pointer-events-none transition-all duration-200"
                style={{ left: l, top: t, width: w, height: h, outlineStyle: 'solid' }}
              />
            </>
          );
        })()
      ) : (
        <div className="absolute inset-0 scrim" />
      )}
      <motion.div {...anim.modal}
        className="absolute w-[min(340px,calc(100vw-24px))] rounded-2xl glass-modal p-4 space-y-3 text-natural-900"
        style={cardStyle}
      >
        <div>
          <p className="text-[11px] font-bold text-natural-400">
            {index + 1} / {steps.length}
          </p>
          <h3 id="tour-title" className="text-base font-bold mt-0.5">{step.title}</h3>
          <p className="text-sm leading-relaxed mt-1 text-natural-600">{step.body}</p>
        </div>
        <div className="flex items-center gap-2 text-xs font-bold">
          <button
            type="button"
            onClick={onClose}
            className="mr-auto text-natural-400 hover:text-natural-700 cursor-pointer"
          >
            結束
          </button>
          {index > 0 && (
            <button
              type="button"
              onClick={() => setIndex(index - 1)}
              className="px-3 h-9 rounded-xl border border-natural-200 text-natural-700 cursor-pointer"
            >
              上一步
            </button>
          )}
          <button
            type="button"
            autoFocus
            onClick={() => (last ? onClose() : setIndex(index + 1))}
            className="px-4 h-9 rounded-xl btn-main cursor-pointer"
          >
            {last ? '完成' : '下一步'}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
