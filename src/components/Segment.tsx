import type { ReactNode } from 'react';
import { toneStyle, type Tone } from './ControlTile';

interface Option<T extends string> {
  value: T;
  label: string;
  content: ReactNode;
  tone: Tone;
}

interface Props<T extends string> {
  label: string;
  options: [Option<T>, Option<T>];
  value: T;
  onChange: (value: T) => void;
}

/** 設定裡的二選一切換鈕，樣式是 control-center.css 的 .seg。 */
export default function Segment<T extends string>({ label, options, value, onChange }: Props<T>) {
  return (
    <div role="group" aria-label={label} className="seg">
      {options.map(o => (
        <button key={o.value} type="button" onClick={() => onChange(o.value)} aria-label={o.label} aria-pressed={value === o.value} style={toneStyle(o.tone)}>
          {o.content}
        </button>
      ))}
    </div>
  );
}
