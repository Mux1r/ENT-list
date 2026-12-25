import { useState } from 'react';
import { Check, Loader2, Send, X } from 'lucide-react';
import { motion } from 'motion/react';
import * as anim from '../motion';

// 和 Rixvia（HMSS）共用同一個收件處：只能新增、不能讀。這把是公開金鑰，Rixvia 網站上本來就看得到
const FEEDBACK_URL = 'https://ukxeqmrfgahvyfalwqgi.supabase.co/rest/v1/feedback';
const PUBLIC_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVreGVxbXJmZ2FodnlmYWx3cWdpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODIzODczMDMsImV4cCI6MjA5Nzk2MzMwM30.oMjnDsfKGRC7iVUiCgGVb96dBSd0r1bgEM6_ppIo9cQ';
const MAX_LEN = 2000;

interface Props {
  email?: string;
  onClose: () => void;
}

// 刻意不收截圖：這裡的畫面大多有病人資料
export default function Feedback({ email, onClose }: Props) {
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState('');

  const submit = async () => {
    const text = message.trim();
    if (!text) return setError('請先寫一下發生了什麼事');
    setStatus('sending');
    setError('');
    try {
      const res = await fetch(FEEDBACK_URL, {
        method: 'POST',
        headers: { apikey: PUBLIC_KEY, Authorization: `Bearer ${PUBLIC_KEY}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify({ message: text, email: email || null, app_version: `Vitas ${__APP_VERSION__}`, user_agent: navigator.userAgent.slice(0, 300) }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setStatus('sent');
      setTimeout(onClose, 1200);
    } catch {
      setStatus('idle');
      setError('送出失敗，請確認網路後再試，內容先留著');
    }
  };

  return (
    <div
      className="fixed inset-0 z-[180] flex items-start justify-center px-4 pt-[calc(env(safe-area-inset-top)+8vh)]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="feedback-title"
      onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}
    >
      <motion.div {...anim.scrim} className="absolute inset-0 scrim" onClick={onClose} />
      <motion.div {...anim.modal} className="relative w-full max-w-md rounded-3xl glass-modal text-natural-900 p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 id="feedback-title" className="text-base font-bold">意見回報</h3>
          <button type="button" onClick={onClose} aria-label="關閉" className="p-1.5 -mr-1.5 rounded-full text-natural-500 hover:text-natural-900">
            <X className="w-4 h-4" />
          </button>
        </div>
        <textarea
          value={message}
          onChange={e => { setMessage(e.target.value); setError(''); }}
          maxLength={MAX_LEN}
          rows={6}
          autoFocus
          aria-label="發生了什麼事？"
          placeholder="發生了什麼事？"
          className="w-full rounded-xl border p-3 text-sm leading-relaxed resize-none outline-none focus:ring-2 focus:ring-sage-500/40"
        />
        {error && <p role="alert" className="shake text-xs text-terracotta-600">{error}</p>}
        <div className="flex items-center justify-between gap-3">
          <p className="text-[11px] text-natural-500">請不要寫病人姓名或病歷號。{email && `會附上 ${email}。`}</p>
          <button
            type="button"
            onClick={submit}
            disabled={status !== 'idle'}
            className="shrink-0 h-10 px-4 rounded-full btn-main text-sm font-bold flex items-center gap-1.5 disabled:opacity-80"
          >
            {status === 'sent' ? <Check className="draw w-4 h-4" /> : status === 'sending' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            <span aria-live="polite">{status === 'sent' ? '已送出，謝謝' : status === 'sending' ? '送出中…' : '送出'}</span>
          </button>
        </div>
      </motion.div>
    </div>
  );
}
