import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { motion } from 'motion/react';
import * as anim from '../motion';

export interface TourStep {
  target: string; // 畫面元素上的 data-tour 值
  click?: string; // 進這一步前先按這個（CSS 選擇器），例如切換分頁
  title: string;
  body: string;
}

interface Props {
  steps: TourStep[];
  className?: string; // 文字顏色
  onClose: () => void;
}

// 同一個 data-tour 可能有電腦版、手機版兩份，挑畫面上看得到的那個
const visible = (selector: string) =>
  [...document.querySelectorAll<HTMLElement>(selector)].find(el => el.getClientRects().length > 0);

/** 引導教學：目標用聚光燈框起來，旁邊放說明卡；找不到目標時說明卡置中。
 *  Rixvia、Pheluna、Vitas 用同一份，改了要三邊一起改。聚光燈的樣式在 motion.css，會滑到下一個目標。 */
export default function Tour({ steps, className = '', onClose }: Props) {
  const [index, setIndex] = useState(0);
  const [shown, setShown] = useState<{ index: number; rect?: DOMRect }>({ index: 0 }); // 量好位置才換過去
  const cardRef = useRef<HTMLDivElement>(null);
  anim.useTurn(cardRef, shown.index);

  useLayoutEffect(() => {
    const { target, click } = steps[index];
    const find = () => visible(`[data-tour="${target}"]`);
    const measure = () => setShown({ index, rect: find()?.getBoundingClientRect() });
    const show = () => {
      find()?.scrollIntoView({ block: 'center' });
      measure();
    };
    let timer = 0;
    if (click) {
      visible(click)?.click();
      timer = window.setTimeout(show, 300); // 等分頁換完
    } else show();
    window.addEventListener('resize', measure);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', measure);
    };
  }, [index]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') setIndex(i => Math.min(i + 1, steps.length - 1));
      if (e.key === 'ArrowLeft') setIndex(i => Math.max(i - 1, 0));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [steps.length, onClose]);

  const { rect } = shown;
  const step = steps[shown.index];
  const last = shown.index === steps.length - 1;
  const pad = 6;
  const spot = rect
    ? { '--l': `${rect.left - pad}px`, '--t': `${rect.top - pad}px`, '--r': `${rect.right + pad}px`, '--b': `${rect.bottom + pad}px` }
    : { '--l': '-20px', '--t': '-20px', '--r': '-20px', '--b': '-20px' };
  // 說明卡放在目標下方；下方空間不夠就放上方
  const place: CSSProperties = rect
    ? {
        left: Math.min(Math.max(12, rect.left), window.innerWidth - 12 - Math.min(340, window.innerWidth - 24)),
        ...(rect.bottom + 200 < window.innerHeight ? { top: rect.bottom + 16 } : { bottom: window.innerHeight - rect.top + 16 }),
      }
    : { inset: 0, margin: 'auto', height: 'fit-content' };

  return (
    <div className={`fixed inset-0 z-[200] ${className}`} role="dialog" aria-modal="true" aria-labelledby="tour-title">
      <motion.div {...anim.scrim} className="spot" style={spot as CSSProperties}><i /></motion.div>
      <motion.div {...anim.modal} ref={cardRef} style={place} className="absolute w-[min(340px,calc(100vw-24px))] glass-modal rounded-2xl p-4 space-y-3">
        <div>
          <p className="text-[11px] font-bold opacity-60">{shown.index + 1} / {steps.length}</p>
          <h3 id="tour-title" className="text-base font-bold mt-0.5">{step.title}</h3>
          <p className="text-sm leading-relaxed mt-1 opacity-80">{step.body}</p>
        </div>
        {/* 字級寫在外層：有的 app 對 button 設了 font-size: inherit */}
        <div className="flex items-center gap-2 text-xs font-bold">
          <button type="button" onClick={onClose} className="mr-auto opacity-60">結束</button>
          {shown.index > 0 && (
            <button type="button" onClick={() => setIndex(shown.index - 1)} className="px-3 h-9 rounded-xl border border-[var(--glass-line)]">上一步</button>
          )}
          <button type="button" autoFocus onClick={() => (last ? onClose() : setIndex(shown.index + 1))} className="px-4 h-9 rounded-xl btn-main">
            {last ? '完成' : '下一步'}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
