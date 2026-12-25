import { useEffect, useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import * as anim from '../motion';

const DISMISS_KEY = 'vitas_install_banner_dismissed_at';
const DISMISS_DAYS = 3;

export function detectInstallOs(): 'ios' | 'android' | 'desktop' {
  const ua = navigator.userAgent;
  if (/iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
    return 'ios';
  }
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

export function isAppStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as any).standalone === true
  );
}

function isDismissedRecently(): boolean {
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    if (!Number.isFinite(ts)) return false;
    return Date.now() - ts < DISMISS_DAYS * 86400 * 1000;
  } catch {
    return false;
  }
}

function dismissInstallBanner(): void {
  try {
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
  } catch {
    // ignore storage errors
  }
}

interface BannerProps {
  appName: string;
  isStandalone: boolean;
  hasDeferredPrompt: boolean;
  onInstall: () => void;
}

export default function InstallPrompt({
  appName,
  isStandalone,
  hasDeferredPrompt,
  onInstall,
}: BannerProps) {
  const [visible, setVisible] = useState(false);
  const os = detectInstallOs();

  useEffect(() => {
    let inIframe = false;
    try { inIframe = window.self !== window.top; } catch { inIframe = true; }
    if (isStandalone || inIframe || isDismissedRecently()) {
      setVisible(false);
      return;
    }
    if (os === 'ios' || os === 'android' || hasDeferredPrompt) {
      const t = window.setTimeout(() => setVisible(true), os === 'android' && !hasDeferredPrompt ? 4000 : 800); // Android 先等安裝視窗準備好，等不到才教手動步驟
      return () => window.clearTimeout(t);
    }
  }, [isStandalone, os, hasDeferredPrompt]);

  const subtitle =
    os === 'ios'
      ? '點「分享」，再點「加入主畫面」'
      : '安裝到主畫面，像 App 一樣全螢幕使用';

  return (
    <AnimatePresence>
      {visible && (
        <motion.div {...anim.rise}
          role="region"
          aria-label="安裝提醒"
          className="fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] md:left-auto md:right-4 md:w-[360px] z-[90] glass-modal rounded-2xl p-3.5 flex items-center gap-3 text-natural-900"
        >
          <div className="w-9 h-9 rounded-xl bg-sage-100 text-sage-700 flex items-center justify-center shrink-0">
            {os === 'ios' ? <Share className="w-4 h-4" /> : <Smartphone className="w-4 h-4" />}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-bold leading-tight">安裝 {appName}</p>
            <p className="text-[11px] mt-0.5 leading-snug text-natural-500">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              onInstall();
              if (hasDeferredPrompt) {
                dismissInstallBanner();
                setVisible(false);
              }
            }}
            className="shrink-0 h-8 px-3 rounded-full btn-main text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {hasDeferredPrompt ? '安裝' : '步驟'}
          </button>
          <button
            type="button"
            aria-label="關閉安裝提醒"
            onClick={() => {
              dismissInstallBanner();
              setVisible(false);
            }}
            className="p-1 rounded-full shrink-0 text-natural-400 hover:text-natural-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

interface GuideProps {
  appName: string;
  onClose: () => void;
}

export function InstallGuideModal({ appName, onClose }: GuideProps) {
  const os = detectInstallOs();

  const steps =
    os === 'ios'
      ? [
          '用 Safari 開啟此網頁，點「分享」（方框加向上箭頭）；沒看到的話先點「⋯」。',
          '往下滑動選單，點擊「加入主畫面」。',
          '點右上角「新增」，即可從主畫面全螢幕開啟 ' + appName + '。',
        ]
      : os === 'android'
      ? [
          '用 Chrome 開啟此網頁，點擊右上角「⋮」選單。',
          '選擇「安裝應用程式」或「加到主畫面」。',
          '確認安裝後，即可從主畫面全螢幕開啟 ' + appName + '。',
        ]
      : [
          '使用 Chrome 或 Edge 開啟此網頁，點擊網址列右側的「安裝」圖示。',
          '或在瀏覽器右上角選單選擇「安裝 ' + appName + '」。',
        ];

  return (
    <div
      className="fixed inset-0 z-[180] flex items-start justify-center px-4 pt-[calc(env(safe-area-inset-top)+9vh)]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-guide-title"
    >
      <motion.div {...anim.scrim} className="absolute inset-0 scrim" onClick={onClose} />
      <motion.div {...anim.modal} className="relative w-full max-w-md rounded-3xl glass-modal p-5 space-y-4 text-natural-900">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sage-100 text-sage-700 flex items-center justify-center shrink-0">
              <Smartphone className="w-4 h-4" />
            </div>
            <div>
              <h3 id="install-guide-title" className="text-base font-bold leading-tight">
                安裝 {appName}
              </h3>
              <p className="text-[11px] mt-0.5 text-natural-500">
                {os === 'ios' ? 'iOS（Safari）' : os === 'android' ? 'Android（Chrome）' : '電腦瀏覽器'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉"
            className="p-1.5 -mr-1 rounded-full text-natural-500 hover:text-natural-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <ol className="space-y-3 text-sm leading-relaxed">
          {steps.map((step, i) => (
            <li key={i} className="flex gap-3">
              <span className="w-6 h-6 shrink-0 rounded-full text-xs font-bold flex items-center justify-center bg-natural-50 text-natural-700">
                {i + 1}
              </span>
              <span className="flex-1 min-w-0">{step}</span>
            </li>
          ))}
        </ol>

        <button
          type="button"
          onClick={onClose}
          className="w-full h-10 rounded-full btn-main text-xs font-bold cursor-pointer"
        >
          知道了
        </button>
      </motion.div>
    </div>
  );
}
