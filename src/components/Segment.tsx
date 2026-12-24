import { startTransition, useOptimistic, type ReactNode } from 'react';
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

/** 設定裡的二選一切換鈕，樣式是 control-center.css 的 .seg。滑塊先動，整個 app 在背景更新，連按才不會卡。 */
export default function Segment<T extends string>({ label, options, value, onChange }: Props<T>) {
  const [shown, setShown] = useOptimistic(value);
  const choose = (next: T) => {
    if (next === shown) return;
    startTransition(() => {
      setShown(next);
      onChange(next);
    });
  };
  return (
    <div role="group" aria-label={label} className="seg">
      {options.map(o => (
        <button key={o.value} type="button" onClick={() => choose(o.value)} aria-label={o.label} aria-pressed={shown === o.value} style={toneStyle(o.tone)}>
          {o.content}
        </button>
      ))}
    </div>
  );
}
