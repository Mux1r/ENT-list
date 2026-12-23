import { useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';
import { homeIconLink, type IconStyle, type InstallPlatform } from '../homeIcon';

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
      先複製專用連結
      <span className="mt-1.5 flex items-center gap-2">
        <span className="flex-1 min-w-0 break-all select-all rounded-lg px-2.5 py-2 text-[11px] bg-natural-100 text-natural-700">{link}</span>
        <button type="button" onClick={copy} className="shrink-0 h-9 px-3 rounded-full flex items-center gap-1.5 text-white bg-sage-500 hover:bg-sage-600">
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          <span className="text-xs font-bold" aria-live="polite">{copied ? '已複製' : '複製'}</span>
        </button>
      </span>
    </>
  );

  const steps: Record<InstallPlatform, ReactNode[]> = {
    ios: [
      copyStep,
      '打開 Safari，貼上連結並前往',
      '點「分享」（找不到就先點「⋯」），選「加入主畫面」，再按「加入」',
      '打開新的 Vitas，重新登入',
      '確認沒問題後，再刪掉舊的圖示',
    ],
    android: [
      copyStep,
      '長按主畫面上的 Vitas，選「解除安裝」或「移除」',
      '打開原本安裝時用的瀏覽器（通常是 Chrome），貼上連結',
      '點右上角「⋮」，選「安裝應用程式」或「加到主畫面」',
    ],
    windows: [
      copyStep,
      '在「開始」選單找到 Vitas，按右鍵選「解除安裝」',
      '打開原本安裝時用的瀏覽器（Chrome 或 Edge），貼上連結',
      '點網址列右邊的安裝圖示',
      '如果之前有釘選在工作列，請重新釘選',
    ],
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center px-4 pt-[calc(env(safe-area-inset-top)+7vh)]" role="dialog" aria-modal="true" aria-labelledby="home-icon-title">
      <div className="absolute inset-0 bg-natural-900/30 backdrop-blur-xs" onClick={onClose} />
      <div className="modal-surface relative w-full max-w-md max-h-[86vh] overflow-y-auto rounded-2xl border border-natural-200/80 p-5 space-y-4 text-natural-900">
        <div className="flex items-center gap-3">
          <img src={iconSrc} alt="" className="w-14 h-14 rounded-[22%] shadow-sm shrink-0" />
          <div>
            <h3 id="home-icon-title" className="text-base font-bold">{platform === 'windows' ? '更換 App 圖示' : '更換主畫面圖示'}</h3>
            <p className="text-xs leading-relaxed mt-0.5 text-natural-500">
              {platform === 'windows'
                ? '如果視窗上方出現 App 更新提示，按更新就會換好；沒有出現，再照下面的步驟重新安裝。'
                : '主畫面的圖示要重新加入才會換成這一款。'}
            </p>
          </div>
        </div>
        <ol className="space-y-3 text-sm leading-relaxed">
          {steps[platform].map((step, i) => (
            <li key={i} className="flex gap-3">
              <span className="w-6 h-6 shrink-0 rounded-full flex items-center justify-center text-xs font-bold bg-natural-100 text-natural-700">{i + 1}</span>
              <div className="flex-1 min-w-0">{step}</div>
            </li>
          ))}
        </ol>
        <p className="text-xs leading-relaxed text-natural-500">
          {platform === 'ios'
            ? '病患資料在雲端，登入後就會回來。院內連線的科別、醫師和 AI 診斷整理只存在舊的 app 裡，不會帶過去。'
            : '如果移除時詢問是否一併清除資料，請不要勾選，登入狀態和設定才會保留。'}
        </p>
        <button type="button" onClick={onLater} className="w-full h-10 rounded-full border border-natural-200 text-natural-600 hover:bg-natural-100">
          <span className="text-xs font-bold">之後再說</span>
        </button>
      </div>
    </div>
  );
}
