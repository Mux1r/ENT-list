import { useLayoutEffect, useRef, type RefObject } from 'react';
import { flushSync } from 'react-dom';

// 進出場和換畫面的動畫，按鈕反饋在 motion.css。Rixvia、Pheluna、Vitas 用同一份，Synaphis 是同樣數值的 CSS，改了要四邊一起改。
// 不閃的三個原則：
//   1. 位移寫成 transform 字串，瀏覽器會交給 GPU，頁面在忙也不會頓
//   2. 換內容時舊的疊著淡出、新的同時進來，中間沒有空白的一刻
//   3. 淡入淡出的元素裡面不放毛玻璃，不然模糊要等動畫結束才跳出來
// 用法：import * as anim，<motion.div {...anim.modal}>，外面包 <AnimatePresence> 才有關閉的動畫。
export const ease = [0.32, 0.72, 0, 1] as const;
/** 系統開了「減少動態效果」 */
export const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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
export const drawer = (side: 'left' | 'right') => enter(`translateX(${side === 'left' ? -100 : 100}%)`, 0.4, false);

/** 展開收合：高度從 0 長到內容的高度 */
export const fold = {
  initial: { height: 0, opacity: 0 },
  animate: { height: 'auto', opacity: 1, transition: { duration: 0.26, ease } },
  exit: { height: 0, opacity: 0, transition: { duration: 0.2, ease } },
  style: { overflow: 'hidden' },
};

/** 原地換內容。改變前呼叫，先留一份舊畫面；改變後執行回傳的函式，舊的停在原地淡出、新的同時滑入。
 *  dir：1 往後，從右邊進來；-1 往前，從左邊。Synaphis 的 turn 是同一段 */
function turn(el: HTMLElement, dir: number) {
  if (still()) return () => {};
  const old = el.offsetParent && (el.cloneNode(true) as HTMLElement); // 原本是藏起來的就沒有舊畫面
  const { left, top, width, height } = el.getBoundingClientRect();
  const { opacity } = getComputedStyle(el); // 連按時從眼前的樣子接著淡
  const inside = (box: HTMLElement) => [box, ...box.querySelectorAll('*')];
  const was = inside(el).map(e => [e.scrollTop, (e as HTMLSelectElement).selectedIndex]); // 複製不會帶到捲動位置和選單選了什麼
  const slide = (x: number) => `translateX(${dir * x}px)`;
  return () => {
    if (old) {
      old.inert = true;
      old.classList.add('leaving');
      Object.assign(old.style, { position: 'fixed', inset: '0 auto auto 0', width: `${width}px`, height: `${height}px`, margin: '0' });
      el.after(old);
      const at = old.getBoundingClientRect(); // 外層有毛玻璃時 fixed 不是從畫面左上角算，量一次再補
      Object.assign(old.style, { left: `${left - at.left}px`, top: `${top - at.top}px` });
      inside(old).forEach((e, i) => {
        if (was[i][0]) e.scrollTop = was[i][0];
        if (was[i][1] > 0) (e as HTMLSelectElement).selectedIndex = was[i][1];
      });
      old.animate({ opacity: [opacity, '0'], transform: ['none', slide(-16)] }, { duration: 140, fill: 'forwards' }).onfinish = () => old.remove();
    }
    // 放最後：el 自己的變淡要先結算，不然會在這段動畫底下跑完，結束時閃一下
    el.animate({ opacity: [0, 1], transform: [slide(16), 'none'] }, { duration: 260, easing: `cubic-bezier(${ease})` });
  };
}

/** 分頁、日期、內外頁：order 變大往後，變小往前。ref 是一直都在的外框 */
export function useTurn(ref: RefObject<HTMLElement | null>, order: number | string) {
  const last = useRef(order);
  // render 的時候畫面還是舊的，正好留一份
  const show = order !== last.current && ref.current ? turn(ref.current, order > last.current ? 1 : -1) : undefined;
  useLayoutEffect(() => {
    last.current = order;
    show?.();
  }, [order]);
}

let swapping: Promise<unknown> | undefined, latest = 0;
/** 換主題、換圖示，樣式在 motion.css。有給 from（按下的切換鈕）就從那裡往外展開，沒給就新舊疊著淡過去。
 *  只在設定頁用：Safari 拍舊畫面時會漏掉毛玻璃，設定頁剛好沒有 */
export async function swap(update: () => void, from?: Element) {
  const me = ++latest;
  await swapping; // 連按：這一次先播完再換成最後按的，中途硬切會閃
  if (me !== latest) return;
  if (still() || !document.startViewTransition) return update();
  const { classList, style } = document.documentElement;
  classList.toggle('reveal', !!from);
  if (from) {
    const { left, top, width, height } = from.getBoundingClientRect(), x = left + width / 2, y = top + height / 2;
    style.setProperty('--at', `${x}px ${y}px`);
    style.setProperty('--r', `${Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))}px`); // 到最遠的角落
  }
  const { finished, updateCallbackDone } = document.startViewTransition(() => flushSync(update));
  swapping = finished;
  await updateCallbackDone;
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
