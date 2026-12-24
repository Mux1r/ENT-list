import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from 'react';

interface Props extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'color'> {
  icon: ReactNode;
  color: string;
  label: string;
  sub?: ReactNode;
}

/** 設定頁的膠囊按鈕（樣式在 index.css 的 tile）；有 sub 的是 app 自己的功能，高一點。 */
export default function ControlTile({ icon, color, label, sub, ...rest }: Props) {
  return (
    <button type="button" {...rest} className={`tile ${sub ? 'tile-lg' : ''}`} style={{ '--c': color } as CSSProperties}>
      <span className="tile-ico">{icon}</span>
      <span className="min-w-0">
        <span className="block text-xs font-medium truncate" aria-live="polite">{label}</span>
        {sub && <span className="block text-[11px] opacity-60 truncate">{sub}</span>}
      </span>
    </button>
  );
}
