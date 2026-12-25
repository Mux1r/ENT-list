import { useLayoutEffect, useRef } from 'react';
import { cubicBezier, mix } from 'motion/react';
import { still } from '../motion';

const R = 12; // 分頁和面板的圓角
const C = 10; // 分頁兩側往外翻的弧
const ease = cubicBezier(0.25, 0.1, 0.25, 1); // 和 CSS 的 ease 相同

/** 作用中的分頁左、右兩邊的位置 */
interface Spot { l: number; r: number }

/** 資料夾式分頁和下方面板的外形，換分頁時整個外形滑到新的分頁。整個外形是一條路徑，只填一次色、描一次邊，所以半透明也不會有接縫。
 *  框線和 top bar 一樣細，上緣多一個像素：同一條路徑往下錯開一像素再畫一次，一起描邊，直的地方重疊、橫的地方變粗。
 *  陰影是面板和分頁各一塊，和外框在同一格一起動；外形裡面挖空，半透明的底才不會被陰影染暗。
 *  放在 .folder 容器裡，容器同時包住分頁列和面板；作用中的分頁加上 data-folder-tab。
 *  bleed：面板左右貼齊容器，不畫側邊。Pheluna 和 Vitas 用同一份。 */
export default function FolderShape({ active, bleed = false }: { active: string; bleed?: boolean }) {
  const shape = useRef<SVGSVGElement>(null);
  const shadow = useRef<HTMLDivElement>(null);
  const at = useRef<Spot | null>(null); // 目前畫在哪裡

  useLayoutEffect(() => {
    const svg = shape.current, soft = shadow.current, box = svg?.parentElement;
    if (!svg || !soft || !box) return;
    const [panelShadow, tabShadow] = soft.querySelectorAll('i');
    const from = at.current; // 從眼前的位置出發
    let t = from && !still() ? 0 : 1; // 滑了多少，1 是到了
    let paint = () => {}, last = 0, next = 0;

    const measure = () => {
      const tab = box.querySelector<HTMLElement>('[data-folder-tab]');
      if (!tab || !box.offsetWidth) return;
      const dpr = window.devicePixelRatio, px = 1 / dpr;
      const line = Math.max(1, Math.floor(dpr / 2)) * px; // 瀏覽器畫 0.5px 框線的實際粗細
      const h = line / 2;
      const edge = bleed ? -line : h;
      const width = box.offsetWidth, height = box.offsetHeight, right = width - edge;
      const top = tab.offsetTop + h, y = top + tab.offsetHeight; // 分頁和面板的上緣
      const b = bleed ? 0 : parseFloat(getComputedStyle(box).borderBottomLeftRadius) || 0;
      const p = bleed ? 0 : R; // 面板上方兩個角
      const outline = ({ l, r }: Spot, dy = 0) => {
        const bottom = height - edge + dy, up = top + dy, mid = y + dy;
        // 分頁和面板之間的弧：離面板邊緣越近越小，貼齊時就是一條直線
        const a = Math.min(1, (l - edge) / (p + C)), z = Math.min(1, (right - r) / (p + C));
        const left = a && `V${mid + p * a}q0,${-p * a} ${p * a},${-p * a}H${l - C * a}q${C * a},0 ${C * a},${-C * a}`;
        const rightSide = z && `V${mid - C * z}q0,${C * z} ${C * z},${C * z}H${right - p * z}q${p * z},0 ${p * z},${p * z}`;
        return `M${edge},${bottom - b}${left || ''}V${up + R}q0,${-R} ${R},${-R}H${r - R}q${R},0 ${R},${R}${rightSide || ''}V${bottom - b}q0,${b} ${-b},${b}H${edge + b}q${-b},0 ${-b},${-b}Z`;
      };
      const l = tab.offsetLeft + h, r = tab.offsetLeft + tab.offsetWidth - h;
      const to = { l: l - edge < p + C ? edge : l, r: right - r < p + C ? right : r };
      const start = from ?? to;
      svg.setAttribute('stroke-width', `${line}`);
      panelShadow.style.inset = `${y}px 0 0`;
      paint = () => {
        const spot = at.current = { l: mix(start.l, to.l, ease(t)), r: mix(start.r, to.r, ease(t)) };
        const d = outline(spot);
        svg.firstElementChild!.setAttribute('d', dpr < 2 ? d : d + outline(spot, px));
        soft.style.clipPath = `path(evenodd, "M-40,-40H9999V9999H-40Z${d}")`;
        tabShadow.style.inset = `${top}px ${width - spot.r}px ${height - y}px ${spot.l}px`;
      };
      paint();
    };
    const step = (now: number) => {
      t = Math.min(1, t + Math.min(now - (last || now - 16), 40) / 300); // 一格最多算 40 毫秒：頁面在忙時是晚一點到，不會跳過去
      last = now;
      paint();
      if (t < 1) next = requestAnimationFrame(step);
    };
    measure();
    if (t < 1) next = requestAnimationFrame(step);
    const watch = new ResizeObserver(measure); // 面板高度變了只重量，不重新起步
    watch.observe(box);
    return () => { watch.disconnect(); cancelAnimationFrame(next); };
  }, [active, bleed]);

  return (
    <>
      <div ref={shadow} className="folder-shadow" aria-hidden="true"><i /><i /></div>
      <svg ref={shape} className="folder-shape" aria-hidden="true"><path /></svg>
    </>
  );
}
