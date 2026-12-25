import { useLayoutEffect, useRef, type RefObject } from 'react';

// 進出場動畫，按鈕反饋在 motion.css。Rixvia、Pheluna、Vitas 用同一份，Synaphis 是同樣數值的 CSS，改了要四邊一起改。
// 用法：import * as anim，<motion.div {...anim.modal}>，外面包 <AnimatePresence> 才有關閉的動畫。
export const ease = [0.22, 1, 0.36, 1] as const;
/** 系統開了「減少動態效果」 */
export const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const from = (start: { x?: number; y?: number; scale?: number }, duration: number) => ({
  initial: { opacity: 0, ...start },
  animate: { opacity: 1, x: 0, y: 0, scale: 1, transition: { duration, ease } },
  exit: { opacity: 0, ...start, transition: { duration: 0.14, ease: 'easeIn' as const } },
});
const slide = (axis: 'x' | 'y', start: string) => ({
  initial: { [axis]: start },
  animate: { [axis]: 0, transition: { duration: 0.28, ease } },
  exit: { [axis]: start, transition: { duration: 0.18, ease: 'easeIn' as const } },
});

export const page = from({ y: 24 }, 0.24); // 蓋滿畫面：設定、AI 建議
export const modal = from({ y: 12, scale: 0.97 }, 0.2); // 彈窗
export const scrim = from({}, 0.2); // 彈窗後面的遮罩
export const menu = from({ y: -6, scale: 0.98 }, 0.16); // 下拉選單
export const rise = from({ y: 12 }, 0.2); // 從下方浮出：提示、清單項目
export const next = from({ x: 16 }, 0.2); // 進到下一頁
export const back = from({ x: -16 }, 0.2); // 回上一頁
export const sheet = slide('y', '100%'); // 從底部滑上來的詳情
export const drawer = (side: 'left' | 'right') => slide('x', side === 'left' ? '-100%' : '100%');

/** 展開收合：高度從 0 長到內容的高度 */
export const fold = {
  initial: { height: 0, opacity: 0 },
  animate: { height: 'auto', opacity: 1, transition: { duration: 0.22, ease } },
  exit: { height: 0, opacity: 0, transition: { duration: 0.16, ease } },
  style: { overflow: 'hidden' },
};

/** 按下的反饋，main.tsx 啟動一次 */
export function pressFeedback() {
  // iPhone 的 Safari 要有 touchstart 監聽，:active 才會生效
  document.addEventListener('touchstart', () => {}, { passive: true });
  // 按下不論大小都縮約 5px：寬的縮一點點，小圖示縮多一點
  document.addEventListener('pointerdown', e => {
    const el = (e.target as Element).closest<HTMLElement>('button, a[href], summary, [role="button"], .tap');
    el?.style.setProperty('--press', String(Math.max(0.86, 1 - 5 / el.offsetWidth)));
  }, true);
}

/** 原地換頁（分頁、前後一天）：順序變大從右邊滑入，變小從左邊。within：只動裡面的某一塊 */
export function useTurn(ref: RefObject<HTMLElement | null>, order: number | string, within?: string) {
  const last = useRef(order);
  useLayoutEffect(() => {
    if (order === last.current) return;
    const x = order > last.current ? 16 : -16;
    last.current = order;
    if (still()) return;
    const box = ref.current;
    for (const el of box ? (within ? box.querySelectorAll(within) : [box]) : []) {
      el.animate([{ opacity: 0, translate: `${x}px` }, { opacity: 1, translate: '0px' }], { duration: 200, easing: `cubic-bezier(${ease})` });
    }
  }, [order]);
}
