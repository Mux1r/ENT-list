import { useLayoutEffect, useRef } from 'react';
import { animate } from 'motion/react';
import { ease, still } from '../motion';

const R = 12; // 分頁和面板的圓角
const C = 10; // 分頁兩側往外翻的弧

/** 作用中的分頁左、右兩邊的位置 */
interface Spot { l: number; r: number }

/** 資料夾式分頁和下方面板的外形，換分頁時整個外形滑到新的分頁。整個外形是一條路徑，只填一次色、描一次邊，所以半透明也不會有接縫。
 *  框線和 top bar 一樣細，上緣多一個像素：同一條路徑往下錯開一像素再畫一次，一起描邊，直的地方重疊、橫的地方變粗。
 *  陰影另外畫，並且把外形裡面挖空，半透明的底才不會被陰影染暗。
 *  放在 .folder 容器裡，容器同時包住分頁列和面板；作用中的分頁加上 data-folder-tab。
 *  bleed：面板左右貼齊容器，不畫側邊。Pheluna 和 Vitas 用同一份。 */
export default function FolderShape({ active, bleed = false }: { active: string; bleed?: boolean }) {
  const shape = useRef<SVGSVGElement>(null);
  const shadow = useRef<HTMLDivElement>(null);
  const at = useRef<Spot | null>(null); // 目前畫在哪裡

  useLayoutEffect(() => {
    const svg = shape.current, soft = shadow.current, box = svg?.parentElement;
    if (!svg || !soft || !box) return;
    let run: ReturnType<typeof animate> | undefined;

    const draw = (slide: boolean) => {
      const tab = box.querySelector<HTMLElement>('[data-folder-tab]');
      if (!tab || !box.offsetWidth) return;
      const px = 1 / window.devicePixelRatio;
      const line = Math.max(1, Math.floor(window.devicePixelRatio / 2)) * px; // 瀏覽器畫 0.5px 框線的實際粗細
      const h = line / 2;
      const edge = bleed ? -line : h;
      const right = box.offsetWidth - edge;
      const b = bleed ? 0 : parseFloat(getComputedStyle(box).borderBottomLeftRadius) || 0;
      const p = bleed ? 0 : R; // 面板上方兩個角
      const outline = ({ l, r }: Spot, dy = 0) => {
        const bottom = box.offsetHeight - edge + dy;
        const top = tab.offsetTop + h + dy;
        const y = tab.offsetTop + tab.offsetHeight + h + dy; // 面板上緣
        // 分頁和面板之間的弧：離面板邊緣越近越小，貼齊時就是一條直線
        const a = Math.min(1, (l - edge) / (p + C)), z = Math.min(1, (right - r) / (p + C));
        const left = a && `V${y + p * a}q0,${-p * a} ${p * a},${-p * a}H${l - C * a}q${C * a},0 ${C * a},${-C * a}`;
        const rightSide = z && `V${y - C * z}q0,${C * z} ${C * z},${C * z}H${right - p * z}q${p * z},0 ${p * z},${p * z}`;
        return `M${edge},${bottom - b}${left || ''}V${top + R}q0,${-R} ${R},${-R}H${r - R}q${R},0 ${R},${R}${rightSide || ''}V${bottom - b}q0,${b} ${-b},${b}H${edge + b}q${-b},0 ${-b},${-b}Z`;
      };
      const l = tab.offsetLeft + h, r = tab.offsetLeft + tab.offsetWidth - h;
      const to = { l: l - edge < p + C ? edge : l, r: right - r < p + C ? right : r };
      const from = at.current ?? to;
      const paint = (t: number) => {
        const spot = { l: from.l + (to.l - from.l) * t, r: from.r + (to.r - from.r) * t };
        at.current = spot;
        svg.firstElementChild!.setAttribute('d', outline(spot) + (window.devicePixelRatio < 2 ? '' : outline(spot, px)));
      };
      run?.stop();
      run = slide && !still() && (from.l !== to.l || from.r !== to.r)
        ? animate(0, 1, { duration: 0.24, ease, onUpdate: paint, onComplete: () => { run = undefined; } })
        : undefined;
      paint(run ? 0 : 1);
      svg.setAttribute('stroke-width', `${line}`);
      // 陰影很淡又要模糊，直接畫在新位置，不跟著滑
      soft.style.clipPath = `path(evenodd, "M-40,-40H9999V9999H-40Z${outline(to)}")`;
      soft.querySelector('path')!.setAttribute('d', outline(to));
    };
    draw(true);
    const watch = new ResizeObserver(() => draw(!!run));
    watch.observe(box);
    return () => { watch.disconnect(); run?.stop(); };
  }, [active, bleed]);

  return (
    <>
      <div ref={shadow} className="folder-shadow" aria-hidden="true"><svg><path /></svg></div>
      <svg ref={shape} className="folder-shape" aria-hidden="true"><path /></svg>
    </>
  );
}
