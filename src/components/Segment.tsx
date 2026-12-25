import { useOptimistic, useTransition, type ReactNode } from 'react';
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
  onChange: (value: T, seg: HTMLElement) => void | Promise<unknown>;
}

/** 設定裡的二選一切換鈕，樣式是 control-center.css 的 .seg。滑塊先動，等整個 app 換好，連按才不會卡。 */
export default function Segment<T extends string>({ label, options, value, onChange }: Props<T>) {
  const [shown, setShown] = useOptimistic(value);
  const [pending, start] = useTransition();
  const choose = (next: T, seg: HTMLElement) => {
    if (next === shown && !pending) return; // 還在換的時候一律照最後按的
    start(async () => {
      setShown(next);
      await onChange(next, seg);
    });
  };
  return (
    <div role="group" aria-label={label} className="seg">
      {options.map(o => (
        <button key={o.value} type="button" onClick={e => choose(o.value, e.currentTarget)} aria-label={o.label} aria-pressed={shown === o.value} style={toneStyle(o.tone)}>
          {o.content}
        </button>
      ))}
    </div>
  );
}
