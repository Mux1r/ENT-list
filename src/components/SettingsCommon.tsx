import type { ReactNode } from 'react';
import { CircleQuestionMark, History, MailQuestionMark, Moon, RotateCw, Share2, Smartphone, Sun } from 'lucide-react';
import BrandMark from './BrandMark';
import ControlTile from './ControlTile';
import Segment from './Segment';
import { swapIcon, swapTheme } from '../motion';

interface Props {
  dark: boolean;
  onDark: (dark: boolean) => void;
  mascot: boolean;
  onMascot: (mascot: boolean) => void;
  copied?: boolean;
  onShare: () => void;
  /** 已經是主畫面 app：安裝改成更換圖示 */
  installed: boolean;
  onInstall: () => void;
  onTour?: () => void;
  onChangelog: () => void;
  onFeedback: () => void;
  children?: ReactNode;
}

/** 設定頁下半段：外觀、動作、紀錄與回報。Rixvia、Pheluna、Vitas 用同一份，改了要三邊一起改。 */
export default function SettingsCommon({ dark, onDark, mascot, onMascot, copied, onShare, installed, onInstall, onTour, onChangelog, onFeedback, children }: Props) {
  return (
    <>
      <div className="tiles-common">
        <ControlTile kind="round" tone="blue" icon={<Share2 />} label={copied ? '已複製' : '分享網址'} onClick={onShare} />
        <ControlTile kind="round" tone="green" icon={<Smartphone />} label={installed ? '更換圖示' : '安裝 App'} onClick={onInstall} />
        <div className="look">
          <span>主題</span>
          <Segment
            label="主題"
            value={dark ? 'dark' : 'light'}
            onChange={(mode, seg) => swapTheme(() => onDark(mode === 'dark'), seg)}
            options={[
              { value: 'light', label: '淺色', content: <Sun />, tone: 'gold' },
              { value: 'dark', label: '深色', content: <Moon />, tone: 'indigo' },
            ]}
          />
        </div>
        <ControlTile kind="round" tone="cyan" icon={<RotateCw />} label="重新整理" onClick={e => { e.currentTarget.ariaBusy = 'true'; window.location.reload(); }} />
        {onTour && <ControlTile kind="round" tone="orange" icon={<CircleQuestionMark />} label="使用教學" onClick={onTour} />}
        <div className="look">
          <span>圖示</span>
          <Segment
            label="圖示"
            value={mascot ? 'mascot' : 'pro'}
            onChange={style => swapIcon(() => onMascot(style === 'mascot'))}
            options={[
              { value: 'pro', label: '原始', content: <BrandMark mascot={false} />, tone: 'primary' },
              { value: 'mascot', label: '醫療姬', content: <BrandMark mascot />, tone: 'primary' },
            ]}
          />
        </div>
      </div>

      <div className="tiles">
        <ControlTile kind="slim" tone="violet" icon={<History />} label="更新紀錄" aria-haspopup="dialog" onClick={onChangelog} />
        <ControlTile kind="slim" tone="rose" icon={<MailQuestionMark />} label="意見回報" aria-haspopup="dialog" onClick={onFeedback} />
      </div>
      {children}
    </>
  );
}
