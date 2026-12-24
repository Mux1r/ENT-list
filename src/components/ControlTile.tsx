import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from 'react';

export type Tone = 'primary' | 'rose' | 'orange' | 'gold' | 'lime' | 'green' | 'teal' | 'cyan' | 'blue' | 'indigo' | 'violet' | 'pink';

/** 顏色定義在 control-center.css 的 --tone-* */
export const toneStyle = (tone: Tone) => ({ '--c': `var(--tone-${tone})` }) as CSSProperties;

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  kind: 'big' | 'pill' | 'round' | 'slim';
  tone: Tone;
  icon: ReactNode;
  label: string;
  sub?: ReactNode;
};

/** 設定頁的控制中心按鈕，四種形狀的用途寫在 control-center.css。 */
export default function ControlTile({ kind, tone, icon, label, sub, className = '', ...rest }: Props) {
  return (
    <button type="button" {...rest} className={`tile tile-${kind} ${className}`} style={toneStyle(tone)}>
      <span className="tile-ico">{icon}</span>
      <span className="tile-text">
        <b aria-live="polite">{label}</b>
        {sub && <small>{sub}</small>}
      </span>
    </button>
  );
}
