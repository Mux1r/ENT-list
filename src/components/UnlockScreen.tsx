import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { usePresence } from 'motion/react';
import BrandMark from './BrandMark';
import { still } from '../motion';

// 登入和密碼畫面，樣式在 unlock.css。Rixvia、Pheluna、Vitas 用同一份，Synaphis 是同樣的 HTML，改了要四邊一起改。
// 外面包 <AnimatePresence>，離開時標誌會飛回頁首。

/** 整頁淡掉，標誌飛到頁首的位置。頁首沒有標誌，或正被設定頁蓋住，就只淡掉 */
async function leave(page: HTMLElement) {
  const hero = page.querySelector<HTMLElement>('.pin-hero .mark')!, a = hero.getBoundingClientRect();
  page.style.pointerEvents = 'none';
  page.querySelector<HTMLElement>('.pin-form')!.animate({ opacity: 0 }, { duration: 100, fill: 'forwards' });
  const fade = page.animate({ opacity: 0 }, { duration: 340, delay: 100, easing: 'ease-out', fill: 'forwards' }).finished; // 字先收掉，主畫面才露出來，兩邊不會疊在一起
  const home = [...document.querySelectorAll<HTMLElement>('.glass-bar .mark')].find(el => {
    const { left, top, width, height } = el.getBoundingClientRect();
    return width && el.parentElement!.contains(document.elementFromPoint(left + width / 2, top + height / 2));
  });
  if (still() || !home) return fade;
  const b = home.getBoundingClientRect(), fly = hero.cloneNode(true) as HTMLElement;
  fly.style.cssText = `position:fixed;z-index:201;left:${a.left}px;top:${a.top}px;width:${a.width}px;height:${a.height}px;transform-origin:0 0;pointer-events:none`;
  document.body.append(fly);
  hero.style.visibility = home.style.visibility = 'hidden';
  await fly.animate(
    { transform: ['none', `translate(${b.left - a.left}px, ${b.top - a.top}px) scale(${b.width / a.width})`], strokeWidth: ['1.1', '1.6'] },
    { duration: 520, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', fill: 'forwards' },
  ).finished;
  home.style.visibility = '';
  fly.remove();
}

export default function UnlockScreen({ mascot, title, note, wide, children }: { mascot: boolean; title: ReactNode; note?: string; wide?: boolean; children: ReactNode; key?: string }) {
  const page = useRef<HTMLDivElement>(null);
  const [present, remove] = usePresence();
  useLayoutEffect(() => { if (!present) leave(page.current!).finally(remove); }, [present]);
  return (
    <div
      ref={page}
      role="dialog"
      aria-modal="true"
      aria-labelledby="unlock-title"
      className="pin-overlay show page-wash"
      // iPhone 要碰過畫面才肯跳鍵盤，所以點哪裡都算點輸入框
      onClick={e => { if (!(e.target as Element).closest('button, label')) page.current!.querySelector<HTMLElement>('.pin-box input')?.focus(); }}
    >
      <div className={`pin-form ${wide ? 'wide' : ''}`}>
        <div className="pin-hero"><BrandMark mascot={mascot} /></div>
        <h2 id="unlock-title">{title}</h2>
        {note && <p>{note}</p>}
        <div className="pin-body">{children}</div>
      </div>
    </div>
  );
}

export function GoogleButton({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" className="pin-google" onClick={onClick} disabled={disabled}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
      </svg>
      {disabled ? '登入中…' : '使用 Google 帳號登入'}
    </button>
  );
}

/** PIN 輸入框。verify 失敗就丟錯，訊息直接顯示。
 *  probe：打開時先不帶 PIN 試一次，開著 Tailscale 的裝置會自己解鎖 */
export function PinForm({ verify, onDone, probe, kept, children }: {
  verify: (pin: string, keep: boolean) => Promise<unknown>;
  onDone: () => void;
  probe?: boolean;
  kept?: boolean;
  children?: ReactNode;
}) {
  const [state, setState] = useState<'idle' | 'busy' | 'ok'>('idle');
  const [error, setError] = useState('');
  const [keep, setKeep] = useState(!!kept);
  const input = useRef<HTMLInputElement>(null);
  const done = useRef(false); // 自動和手動可能同時成功，只算一次

  const open = async () => {
    if (done.current || !input.current) return;
    done.current = true;
    input.current.blur();
    setState('ok');
    if (!still()) await new Promise(r => setTimeout(r, 280)); // 鎖頭先打開，標誌再飛走
    onDone();
  };
  useEffect(() => {
    input.current!.focus();
    if (probe) verify('', true).then(open, () => {});
  }, []);

  const submit = async () => {
    const pin = input.current!.value.trim();
    if (!pin || state !== 'idle') return;
    setState('busy');
    setError('');
    try {
      await verify(pin, keep);
      await open();
    } catch (e: any) {
      if (done.current || !input.current) return;
      setState('idle');
      setError(e?.message || '連線失敗，請再試一次');
      input.current.value = '';
      input.current.focus();
      if (!still()) input.current.parentElement!.animate({ translate: ['0', '-6px', '6px', '-4px', '0'] }, 320);
    }
  };

  return (
    <form className="pin-body" noValidate onSubmit={e => { e.preventDefault(); submit(); }}>
      <div className={`pin-box ${state === 'ok' ? 'ok' : ''}`}>
        <input ref={input} type="password" inputMode="numeric" autoComplete="off" placeholder="輸入 PIN" aria-label="PIN 碼" aria-describedby="pin-error" />
        <button type="submit" className="btn-main" aria-label="解鎖" disabled={state !== 'idle'}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path className="shackle" d="M7 11V7a5 5 0 0 1 10 0v4" /><rect x="4" y="11" width="16" height="10" rx="2.5" /></svg>
        </button>
      </div>
      <label className="pin-keep">
        <input type="checkbox" checked={keep} onChange={e => setKeep(e.target.checked)} />
        <span>記住 PIN <small>公用電腦請勿勾選</small></span>
      </label>
      <div id="pin-error" className="pin-error" role="alert">{error}</div>
      {children}
    </form>
  );
}
