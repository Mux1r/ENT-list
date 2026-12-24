import { useLayoutEffect, useRef, useState } from 'react';

const R = 12; // 分頁和面板的圓角
const C = 10; // 分頁兩側往外翻的弧

/** 資料夾式分頁和下方面板的外形。整個外形是一條路徑，只填一次色、描一次邊，所以半透明也不會有接縫。
 *  陰影另外畫，並且把外形裡面挖空，半透明的底才不會被陰影染暗。
 *  放在 .folder 容器裡，容器同時包住分頁列和面板；作用中的分頁加上 data-folder-tab。
 *  bleed：面板左右貼齊容器，不畫側邊。Pheluna 和 Vitas 用同一份。 */
export default function FolderShape({ active, bleed = false }: { active: string; bleed?: boolean }) {
  const ref = useRef<SVGSVGElement>(null);
  const [d, setD] = useState('');

  useLayoutEffect(() => {
    const box = ref.current?.parentElement;
    if (!box) return;
    const draw = () => {
      const tab = box.querySelector<HTMLElement>('[data-folder-tab]');
      if (!tab || !box.offsetWidth) return;
      const edge = bleed ? -1 : 0.5;
      const right = box.offsetWidth - edge;
      const bottom = box.offsetHeight - edge;
      const top = tab.offsetTop + 0.5;
      const y = tab.offsetTop + tab.offsetHeight + 0.5; // 面板上緣
      const l = Math.max(tab.offsetLeft + 0.5, edge);
      const r = Math.min(tab.offsetLeft + tab.offsetWidth - 0.5, right);
      const b = bleed ? 0 : parseFloat(getComputedStyle(box).borderBottomLeftRadius) || 0;
      const p = bleed ? 0 : R; // 面板上方兩個角
      // 分頁貼齊面板邊緣時，側邊直接往上連成一條直線
      const left = l - C < edge + p ? `V${top + R}` : `V${y + p}q0,${-p} ${p},${-p}H${l - C}q${C},0 ${C},${-C}V${top + R}`;
      const rightSide = r + C > right - p ? '' : `V${y - C}q0,${C} ${C},${C}H${right - p}q${p},0 ${p},${p}`;
      setD(`M${edge},${bottom - b}${left}q0,${-R} ${R},${-R}H${r - R}q${R},0 ${R},${R}${rightSide}V${bottom - b}q0,${b} ${-b},${b}H${edge + b}q${-b},0 ${-b},${-b}Z`);
    };
    draw();
    const watch = new ResizeObserver(draw);
    watch.observe(box);
    return () => watch.disconnect();
  }, [active, bleed]);

  return (
    <>
      <div className="folder-shadow" aria-hidden="true" style={{ clipPath: `path(evenodd, "M-40,-40H9999V9999H-40Z${d}")` }}>
        <svg><path d={d} /></svg>
      </div>
      <svg ref={ref} className="folder-shape" aria-hidden="true"><path d={d} /></svg>
    </>
  );
}
