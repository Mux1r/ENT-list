import { useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';
import { homeIconLink, type IconStyle, type InstallPlatform } from '../homeIcon';
import { motion } from 'motion/react';
import * as anim from '../motion';

interface Props {
  platform: InstallPlatform;
  iconStyle: IconStyle;
  iconSrc: string;
  onClose: () => void;
  onLater: () => void;
}

// 圖示在安裝時就固定了，系統不允許網頁自己換，只能引導使用者重新安裝。
export default function HomeIconGuide({ platform, iconStyle, iconSrc, onClose, onLater }: Props) {
  const [copied, setCopied] = useState(false);
  const link = homeIconLink(window.location.href, iconStyle);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // 複製被擋時，連結就顯示在旁邊，可以長按自己選取
    }
  };

  const copyStep = (
    <>
      複製專用連結
      <span className="mt-1.5 flex items-center gap-2">
        <span className="flex-1 min-w-0 break-all select-all rounded-lg px-2.5 py-2 text-[11px] bg-natural-50 text-natural-700">{link}</span>
        <button type="button" onClick={copy} className="shrink-0 h-9 px-3 rounded-full flex items-center gap-1.5 btn-main">
          {copied ? <Check className="draw w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          <span className="text-xs font-bold" aria-live="polite">{copied ? '已複製' : '複製'}</span>
        </button>
      </span>
    </>
  );

  const steps: ReactNode[] =
    platform === 'ios'
      ? [copyStep, '用 Safari 打開連結，點「分享」→「加入主畫面」', '打開新的 Vitas 登入，確認沒問題再刪掉舊的']
      : [
          copyStep,
          platform === 'windows' ? '在「開始」選單對 Vitas 按右鍵，選「解除安裝」' : '長按主畫面上的 Vitas，選「解除安裝」',
          platform === 'windows' ? '用原本的瀏覽器打開連結，點網址列右邊的安裝圖示' : '用原本的瀏覽器打開連結，點「⋮」→「安裝應用程式」',
        ];

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center px-4 pt-[calc(env(safe-area-inset-top)+7vh)]" role="dialog" aria-modal="true" aria-labelledby="home-icon-title">
      <motion.div {...anim.scrim} className="absolute inset-0 scrim" onClick={onClose} />
      <motion.div {...anim.modal} className="glass-modal relative w-full max-w-md max-h-[86vh] overflow-y-auto rounded-3xl p-5 space-y-4 text-natural-900">
        <div className="flex items-center gap-3">
          <img src={iconSrc} alt="" className="w-14 h-14 rounded-[22%] shadow-sm shrink-0" />
          <div>
            <h3 id="home-icon-title" className="text-base font-bold">{platform === 'windows' ? '更換 App 圖示' : '更換主畫面圖示'}</h3>
            {platform === 'windows' && <p className="text-xs mt-0.5 text-natural-500">視窗上方有更新提示的話，按更新就好。</p>}
          </div>
        </div>
        <ol className="space-y-3 text-sm leading-relaxed">
          {steps.map((step, i) => (
            <li key={i} className="flex gap-3">
              <span className="w-6 h-6 shrink-0 rounded-full flex items-center justify-center text-xs font-bold bg-natural-50 text-natural-700">{i + 1}</span>
              <div className="flex-1 min-w-0">{step}</div>
            </li>
          ))}
        </ol>
        <p className="text-xs leading-relaxed text-natural-500">
          {platform === 'ios'
            ? '院內連線的科別、醫師和 AI 診斷整理不會帶過去。'
            : '解除安裝時不要勾選清除資料，才會保持登入。'}
        </p>
        <button type="button" onClick={onLater} className="w-full h-10 rounded-full border border-natural-200 text-natural-600 hover:bg-natural-100">
          <span className="text-xs font-bold">之後再說</span>
        </button>
      </motion.div>
    </div>
  );
}
