import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from 'react';

interface Props extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'color'> {
  kind: 'big' | 'pill' | 'round' | 'slim';
  icon: ReactNode;
  color: string;
  label: string;
  sub?: ReactNode;
}

/** 設定頁的控制中心按鈕，四種形狀的用途寫在 index.css 的 .tile。 */
export default function ControlTile({ kind, icon, color, label, sub, className = '', ...rest }: Props) {
  return (
    <button type="button" {...rest} className={`tile tile-${kind} ${className}`} style={{ '--c': color } as CSSProperties}>
      <span className="tile-ico">{icon}</span>
      <span className="tile-text">
        <b aria-live="polite">{label}</b>
        {sub && <small>{sub}</small>}
      </span>
    </button>
  );
}
