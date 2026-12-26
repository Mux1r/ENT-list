import { useLayoutEffect, useRef, type RefObject } from 'react';
import { flushSync } from 'react-dom';

// 進出場和換畫面的動畫，按鈕反饋在 motion.css。Rixvia、Pheluna、Vitas 用同一份，Synaphis 是同樣數值的 CSS，改了要四邊一起改。
// 不閃的三個原則：
//   1. 位移寫成 transform 字串，瀏覽器會交給 GPU，頁面在忙也不會頓
//   2. 換內容時新的直接換上再滑到位，新舊不疊在一起，中間也沒有空白
//   3. 淡入淡出的元素裡面不放毛玻璃，不然模糊要等動畫結束才跳出來
// 用法：import * as anim，<motion.div {...anim.modal}>，外面包 <AnimatePresence> 才有關閉的動畫。
const ease = [0.32, 0.72, 0, 1] as const;
/** 系統開了「減少動態效果」 */
export const still = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** 從 start 滑到定點，同時淡入；fades = false 只滑不淡 */
const enter = (start: string, duration: number, fades = true) => {
  const moves = !!start && !still();
  const at = (opacity: number, transform: string) => ({ ...((fades || !moves) && { opacity }), ...(moves && { transform }) });
  return {
    initial: at(0, start),
    animate: {
      ...at(1, start.replace(/-?\d+/, '0')),
      transition: { duration, ease, opacity: { duration: duration * 0.7, ease: 'easeOut' as const } },
      transitionEnd: moves ? { transform: 'none' } : {},
    },
    exit: { ...at(0, start), transition: { duration: duration * 0.65, ease: 'easeOut' as const } },
  };
};

export const modal = enter('translateY(16px)', 0.34); // 彈窗、AI 建議
export const scrim = enter('', 0.34); // 彈窗後面的遮罩
export const menu = enter('translateY(-6px)', 0.24); // 下拉選單
export const rise = enter('translateY(12px)', 0.28); // 從下方浮出：提示、清單項目
export const sheet = enter('translateY(100%)', 0.45, false); // 蓋滿畫面的一頁：設定、詳情，從底部整頁滑上來
export const drawer = enter('translateX(100%)', 0.4, false); // 從右邊滑進來的一欄

/** 展開收合：高度從 0 長到內容的高度 */
export const fold = {
  initial: { height: 0, opacity: 0 },
  animate: { height: 'auto', opacity: 1, transition: { duration: 0.26, ease } },
  exit: { height: 0, opacity: 0, transition: { duration: 0.2, ease } },
  style: { overflow: 'hidden' },
};

/** 分頁、日期、內外頁換內容：新的直接換上，從旁邊滑一小段到位。不留舊的也不淡入，才不會有殘影或空白。
 *  order 變大是往後，從右邊進來；變小是往前，從左邊。ref 是一直都在的外框；外框裡有每頁都一樣的東西（日期列、篩選列）時，
 *  用 part 指定只滑哪些，一樣的才不會跟著跳。Synaphis 的 turn 是同一段 */
export function useTurn(ref: RefObject<HTMLElement | null>, order: number | string, part?: string) {
  const last = useRef(order);
  useLayoutEffect(() => {
    if (order !== last.current && !still()) {
      const from = `translateX(${order > last.current ? 4 : -4}px)`;
      (part ? ref.current?.querySelectorAll(part) : [ref.current])?.forEach(el => el?.animate({ transform: [from, 'none'] }, { duration: 220, easing: `cubic-bezier(${ease})` }));
    }
    last.current = order;
  }, [order]);
}

let revealing: Promise<unknown> | undefined, latest = 0;
/** 換主題：按下就從切換鈕往外展開成新的顏色，樣式在 motion.css。from 是按下的那半邊。
 *  展開時不可以有別的動畫，Android 會在還在動的按鈕上畫出方格，所以滑塊直接到位。只在設定頁用：Safari 拍舊畫面時會漏掉毛玻璃，設定頁剛好沒有 */
export async function swapTheme(update: () => void, from: HTMLElement) {
  const me = ++latest;
  await revealing;
  if (me !== latest) return; // 連按：等這次展開完，只換成最後按的
  if (still() || !document.startViewTransition) return update();
  const root = document.documentElement, { left, top, width, height } = from.getBoundingClientRect();
  // 拍下的畫面連手機網址列一起算，座標和頁面不同：在按鈕中心放一個看不見的點一起拍，再問它在照片裡的哪裡
  const dot = document.body.appendChild(document.createElement('i'));
  dot.style.cssText = `position: fixed; left: ${left + width / 2}px; top: ${top + height / 2}px; width: 1px; height: 1px; view-transition-name: dot`;
  const { finished, ready, updateCallbackDone } = document.startViewTransition(() => flushSync(update));
  revealing = finished.finally(() => dot.remove());
  ready.then(() => {
    const photo = getComputedStyle(root, '::view-transition-group(root)');
    const { e: x, f: y } = new DOMMatrix(getComputedStyle(root, '::view-transition-group(dot)').transform);
    root.style.setProperty('--at', `${x}px ${y}px`);
    root.style.setProperty('--r', `${Math.hypot(Math.max(x, parseFloat(photo.width) - x), Math.max(y, parseFloat(photo.height) - y))}px`); // 到最遠的角落
  }, () => {}); // 切到別的 app 時瀏覽器會略過動畫，直接換色
  await updateCallbackDone;
}

/** 換圖示：新標誌直接換上，輕輕放大到位。新舊不疊著淡，才不會看到兩個標誌 */
export function swapIcon(update: () => void) {
  flushSync(update);
  if (!still()) document.querySelectorAll('.brand-mark:not(.seg *)').forEach(el => el.animate({ scale: [0.8, 1] }, { duration: 260, easing: `cubic-bezier(${ease})` }));
}

/** 手機網址列和狀態列跟著頁面底色 */
export function tintBrowser() {
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--page').trim());
}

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
