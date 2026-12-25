import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, Cloud, CloudOff, FileUp, Loader2, Search, Trash2, X, ZoomIn, ZoomOut } from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { GuidePage, N_CHOICES, pickPages, search, sectionOf, T_CHOICES, toc } from '../guideline';
import { Guide, importGuide, loadGuide, removeGuide, syncGuide } from '../services/guidelineStore';
import { AnimatePresence, motion } from 'motion/react';
import * as anim from '../motion';

const pageName = (p: GuidePage) => (p.code ? `${p.code}${p.part ? ` (${p.part})` : ''}` : `第 ${p.page} 頁`);
/** 列表上代碼旁的說明：分期優先，再來是用途；都沒有就留白 */
const pageNote = (p: GuidePage) => [p.stages.join('；'), p.tags.join('、') || p.title].filter(Boolean).join(' · ');

export default function GuidelineView({ uid, onClose }: { uid: string | null; onClose: () => void }) {
  const [guide, setGuide] = useState<Guide | null>(null);
  const [status, setStatus] = useState<'loading' | 'empty' | 'ready'>('loading');
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [t, setT] = useState<string | null>(null);
  const [n, setN] = useState<string | null>(null);
  const [sync, setSync] = useState<'off' | 'busy' | 'done' | 'failed'>(uid ? 'busy' : 'off');
  const [trail, setTrail] = useState<number[]>([]); // 看過的頁；最後一個是目前頁
  const fileRef = useRef<HTMLInputElement>(null);

  const onProgress = (done: number, total: number) => setProgress(`建立目錄 ${done} / ${total} 頁`);

  const runSync = async () => {
    if (!uid) return;
    setSync('busy');
    try {
      const newer = await syncGuide(uid, () => {});
      if (newer) { setTrail([]); setGuide(newer); }
      setSync('done');
    } catch (e) {
      console.error('指引同步失敗', e);
      setSync('failed');
    }
  };

  useEffect(() => {
    let alive = true;
    loadGuide(uid, onProgress)
      .then(g => {
        if (!alive) return;
        setGuide(g);
        setStatus(g ? 'ready' : 'empty');
        if (g) void runSync();
      })
      .catch(e => {
        if (!alive) return;
        console.error('指引讀取失敗', e);
        setError('讀不到先前存的 PDF，可能是網路或權限問題；也可以重新選擇檔案');
        setStatus('empty');
      });
    return () => { alive = false; };
  }, [uid]);
  useEffect(() => () => { void guide?.doc.destroy(); }, [guide]);

  const page = trail[trail.length - 1];
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (page) setTrail([]);
      else onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [page, onClose]);

  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setProgress('開啟 PDF…');
    setStatus('loading');
    try {
      setGuide(await importGuide(uid, file, file.name, onProgress));
      setStatus('ready');
      void runSync();
    } catch (err) {
      setError(err instanceof Error ? err.message : '這個檔案打不開');
      setStatus(guide ? 'ready' : 'empty');
    }
  };

  const remove = async () => {
    if (!window.confirm(uid ? '移除這台裝置和雲端的 PDF？其他裝置已下載的不會跟著刪。' : '從這台裝置移除 PDF？')) return;
    try {
      await removeGuide(uid);
    } catch {
      setError('移除失敗，請確認網路後再試');
      return;
    }
    setError('');
    setGuide(null);
    setQuery('');
    setStatus('empty');
  };

  const sections = useMemo(() => (guide ? toc(guide.index.pages) : []), [guide]);
  const hits = useMemo(() => (guide ? search(guide.index.pages, query) : []), [guide, query]);
  const groups = [...new Set(sections.map(s => s.group))];
  const open = (n: number) => setTrail([n]);

  return (
    <motion.div {...anim.page} role="dialog" aria-modal="true" aria-labelledby="guide-title" className="fixed inset-0 z-50 flex flex-col bg-natural-50 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <div className="shrink-0 border-b border-natural-200/70">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center gap-2">
          <button onClick={onClose} aria-label="返回" className="p-2 -ml-2 rounded-full text-natural-500 hover:bg-natural-100"><ArrowLeft className="w-[18px] h-[18px]" /></button>
          <div className="min-w-0 flex-1">
            <h2 id="guide-title" className="text-base font-extrabold leading-tight text-natural-900">臨床指引</h2>
            <p className="text-[11px] text-natural-500 truncate">NCCN 頭頸部{guide?.index.version && ` · ${guide.index.version} 版`}</p>
          </div>
          {status === 'ready' && (
            <>
              {sync === 'failed' && <button onClick={runSync} className="flex items-center gap-1 px-3 h-8 rounded-full bg-clay-100 text-clay-700 text-xs font-bold shrink-0"><CloudOff className="w-3.5 h-3.5" />未同步，重試</button>}
              {sync === 'busy' && <Loader2 aria-label="同步中" className="w-4 h-4 text-natural-400 animate-spin" />}
              {sync === 'done' && <Cloud aria-label="已同步到你的帳號" className="w-4 h-4 text-sage-500" />}
              <button onClick={() => fileRef.current?.click()} aria-label="更換 PDF" title="更換 PDF" className="p-2 rounded-full text-natural-500 hover:bg-natural-100"><FileUp className="w-4 h-4" /></button>
              <button onClick={remove} aria-label="移除 PDF" title="移除 PDF" className="p-2 rounded-full text-natural-500 hover:bg-natural-100"><Trash2 className="w-4 h-4" /></button>
            </>
          )}
          <input ref={fileRef} type="file" accept="application/pdf,.pdf" onChange={pick} className="hidden" />
        </div>
      </div>

      {status === 'loading' && (
        <div role="status" className="flex-1 flex flex-col items-center justify-center gap-3 text-sm text-natural-500">
          <Loader2 className="w-6 h-6 text-sage-500 animate-spin" />
          {progress || '開啟中…'}
        </div>
      )}

      {status === 'empty' && (
        <div className="flex-1 overflow-y-auto flex items-center justify-center p-6">
          <div className="max-w-sm text-center">
            <img src={`${import.meta.env.BASE_URL}${localStorage.getItem('ent_list_icon_style') === 'mascot' ? 'splash' : 'splash-pro'}.webp`} alt="" className="w-24 h-24 rounded-full mx-auto mb-5" />
            <h3 className="text-base font-extrabold text-natural-900">選擇 NCCN 頭頸部 PDF</h3>
            <p className="mt-2 text-xs leading-relaxed text-natural-500">第一次會自動建立目錄，之後打開就能用。{uid ? 'PDF 會存到你的私人資料庫，只有你的帳號能讀；其他裝置登入後會自動下載。' : '本機測試模式只存在這台裝置。'}</p>
            {error && <p role="alert" className="shake mt-3 text-xs text-terracotta-600">{error}</p>}
            <button onClick={() => fileRef.current?.click()} className="mt-5 inline-flex items-center gap-2 px-5 h-11 rounded-full bg-sage-600 text-white text-sm font-bold hover:bg-sage-700">
              <FileUp className="w-4 h-4" />選擇 PDF
            </button>
          </div>
        </div>
      )}

      {status === 'ready' && guide && (
        <div className="flex-1 overflow-y-auto">
          <div className="max-w-2xl mx-auto px-4 py-4 space-y-5">
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-natural-400" />
              <input
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="搜尋部位、代碼或英文關鍵字"
                aria-label="搜尋指引"
                className="w-full h-11 pl-10 pr-10 rounded-2xl border text-base sm:text-sm text-natural-900 placeholder:text-natural-400 outline-none focus:border-sage-400"
              />
              {query && <button onClick={() => setQuery('')} aria-label="清除搜尋" className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-natural-400"><X className="w-4 h-4" /></button>}
            </div>
            {error && <p role="alert" className="shake text-xs text-terracotta-600">{error}</p>}

            {query.trim() ? (
              <div className="menu-card divide-y divide-natural-200/70 overflow-hidden">
                {!hits.length && <p className="px-4 py-6 text-center text-sm text-natural-500">找不到「{query.trim()}」。內文是英文，可以改用英文搜尋。</p>}
                {hits.map(h => (
                  <button key={h.page.page} onClick={() => open(h.page.page)} className="w-full px-4 py-3 text-left hover:bg-natural-100/60">
                    <span className="flex items-baseline gap-2">
                      <b className="text-sm text-sage-700">{pageName(h.page)}</b>
                      <span className="text-xs text-natural-700">{sectionOf(h.page.code)?.label}</span>
                      <span className="ml-auto text-[11px] text-natural-500 tabular-nums">p.{h.page.page}</span>
                    </span>
                    {(h.snippet || pageNote(h.page)) && <span className="mt-1 block text-[11px] leading-relaxed text-natural-500 line-clamp-2">{h.snippet ? <Mark text={h.snippet} term={h.term} /> : pageNote(h.page)}</span>}
                  </button>
                ))}
              </div>
            ) : groups.map(g => (
              <section key={g}>
                <h3 className="px-1 mb-2 text-xs font-bold text-natural-500">{g}</h3>
                <div className="menu-card divide-y divide-natural-200/70 overflow-hidden">
                  {sections.filter(s => s.group === g).map(s => {
                    const single = s.pages.length === 1;
                    const expanded = openKey === s.key;
                    const staged = s.key !== 'ADV' && s.pages.some(p => p.stages.length);
                    const { match, other } = pickPages(s.pages, staged ? t : null, staged ? n : null);
                    // T4b 多半寫在「極晚期」章節，本部位沒有就直接帶過去
                    const advanced = match.length || !staged ? [] : pickPages(sections.find(x => x.key === 'ADV')?.pages ?? [], t, n).match;
                    return (
                      <div key={s.key}>
                        <button
                          onClick={() => (single ? open(s.pages[0].page) : (setOpenKey(expanded ? null : s.key), setT(null), setN(null)))}
                          aria-expanded={single ? undefined : expanded}
                          className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-natural-100/60"
                        >
                          <span className="text-sm font-bold text-natural-900">{s.label}</span>
                          <span className="text-[11px] text-natural-500">{s.key}</span>
                          <span className="ml-auto text-[11px] text-natural-500 tabular-nums">{s.pages.length} 頁</span>
                          {single ? <ChevronRight className="w-4 h-4 text-natural-400" /> : <ChevronDown className="w-4 h-4 text-natural-400" />}
                        </button>
                        <AnimatePresence initial={false}>
                        {expanded && (
                          <motion.div {...anim.fold}><div className="px-3 pb-3 space-y-3">
                            {staged && (
                              <div className="space-y-1.5">
                                <Chips label="T 分期" choices={T_CHOICES} value={t} onChange={setT} />
                                <Chips label="N 分期" choices={N_CHOICES} value={n} onChange={setN} />
                              </div>
                            )}
                            {!match.length && <p className="px-1 text-xs text-natural-500">{advanced.length ? '這個分期請看「極晚期、復發、轉移」：' : '沒有頁面標示這個分期，請看下面的頁或原文。'}</p>}
                            <PageGrid pages={advanced} open={open} />
                            <PageGrid pages={match} open={open} />
                            {other.length > 0 && <p className="px-1 text-[11px] text-natural-500">沒標分期，也可能適用</p>}
                            <PageGrid pages={other} open={open} />
                          </div></motion.div>
                        )}
                        </AnimatePresence>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
            <p className="px-1 text-[11px] leading-relaxed text-natural-500">目錄由你的 PDF 自動產生，治療決策請以原文和最新版為準。</p>
          </div>
        </div>
      )}

      {guide && page && (
        <PageViewer
          doc={guide.doc}
          info={guide.index.pages[page - 1]}
          back={trail.length > 1 ? guide.index.pages[trail[trail.length - 2] - 1] : null}
          onBack={() => setTrail(t => t.slice(0, -1))}
          onTurn={n => setTrail(t => [...t.slice(0, -1), n])}
          onFollow={n => setTrail(t => [...t, n])}
          onClose={() => setTrail([])}
        />
      )}
    </motion.div>
  );
}

function Chips({ label, choices, value, onChange }: { label: string; choices: string[]; value: string | null; onChange: (v: string | null) => void }) {
  return (
    <div role="group" aria-label={label} className="flex gap-1.5">
      {choices.map(c => (
        <button
          key={c}
          onClick={() => onChange(value === c ? null : c)}
          aria-pressed={value === c}
          className={`flex-1 h-10 rounded-xl border text-xs font-bold ${value === c ? 'bg-sage-600 border-sage-600 text-white' : 'border-natural-200 text-natural-600 hover:bg-natural-100'}`}
        >
          {c}
        </button>
      ))}
    </div>
  );
}

function PageGrid({ pages, open }: { pages: GuidePage[]; open: (n: number) => void }) {
  if (!pages.length) return null;
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
      {pages.map(p => (
        <button key={p.page} onClick={() => open(p.page)} className="px-3 py-2.5 rounded-xl bg-natural-100/60 hover:bg-sage-100 text-left">
          <span className="flex items-baseline gap-2">
            <b className="text-sm text-sage-700">{pageName(p)}</b>
            <span className="ml-auto text-[11px] text-natural-500 tabular-nums">p.{p.page}</span>
          </span>
          {pageNote(p) && <span className="mt-0.5 block text-[11px] leading-relaxed text-natural-600">{pageNote(p)}</span>}
        </button>
      ))}
    </div>
  );
}

function Mark({ text, term }: { text: string; term: string }) {
  const i = text.toLowerCase().indexOf(term);
  if (!term || i < 0) return <>{text}</>;
  return <>{text.slice(0, i)}<mark className="bg-clay-200 text-natural-900 rounded-sm">{text.slice(i, i + term.length)}</mark>{text.slice(i + term.length)}</>;
}

interface PageLink { left: number; top: number; width: number; height: number; page: number }

function PageViewer({ doc, info, back, onBack, onTurn, onFollow, onClose }: {
  doc: PDFDocumentProxy; info: GuidePage; back: GuidePage | null;
  onBack: () => void; onTurn: (n: number) => void; onFollow: (n: number) => void; onClose: () => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [zoom, setZoom] = useState(1);
  const [boxWidth, setBoxWidth] = useState(0);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [links, setLinks] = useState<PageLink[]>([]);
  const [failed, setFailed] = useState(false);
  const n = info.page;

  useEffect(() => {
    const el = boxRef.current!;
    const ro = new ResizeObserver(() => setBoxWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => { boxRef.current?.scrollTo(0, 0); }, [n]);

  useEffect(() => {
    if (!boxWidth) return;
    let alive = true;
    let task: { cancel: () => void } | null = null;
    setFailed(false);
    setLinks([]);
    (async () => {
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const view = page.getViewport({ scale: (boxWidth / base.width) * zoom });
      // 手機瀏覽器的畫布有面積上限，放大時降低倍率，才不會變成空白
      const dpr = Math.min(window.devicePixelRatio || 1, Math.sqrt(12_000_000 / (view.width * view.height)));
      const canvas = canvasRef.current;
      if (!alive || !canvas) return;
      canvas.width = Math.floor(view.width * dpr);
      canvas.height = Math.floor(view.height * dpr);
      setSize({ width: view.width, height: view.height });
      const render = page.render({ canvasContext: canvas.getContext('2d')!, viewport: view, transform: [dpr, 0, 0, dpr, 0, 0] });
      task = render;
      await render.promise;
      const found: PageLink[] = [];
      for (const a of await page.getAnnotations()) {
        if (a.subtype !== 'Link' || !a.dest) continue;
        const dest = typeof a.dest === 'string' ? await doc.getDestination(a.dest) : a.dest;
        if (!dest?.[0]) continue;
        const to = typeof dest[0] === 'number' ? dest[0] + 1 : (await doc.getPageIndex(dest[0])) + 1;
        const [x1, y1, x2, y2] = view.convertToViewportRectangle(a.rect);
        found.push({ left: Math.min(x1, x2), top: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1), page: to });
      }
      if (alive) setLinks(found);
    })().catch(e => { if (alive && e?.name !== 'RenderingCancelledException') setFailed(true); });
    return () => { alive = false; task?.cancel(); };
  }, [doc, n, zoom, boxWidth]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' && n > 1) onTurn(n - 1);
      if (e.key === 'ArrowRight' && n < doc.numPages) onTurn(n + 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [n, doc, onTurn]);

  const btn = 'p-2.5 rounded-full text-natural-600 hover:bg-natural-100 disabled:opacity-30';
  return (
    <motion.div {...anim.page} role="dialog" aria-modal="true" aria-label={`${pageName(info)} 流程圖`} className="fixed inset-0 z-[60] flex flex-col bg-natural-50 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <div className="shrink-0 border-b border-natural-200/70 px-2 py-2 flex items-center gap-1">
        <button onClick={onClose} aria-label="回目錄" className={btn}><X className="w-[18px] h-[18px]" /></button>
        <div className="min-w-0 flex-1 px-1">
          <p className="text-sm font-bold leading-tight text-natural-900 truncate">{pageName(info)}</p>
          <p className="text-[11px] text-natural-500 truncate">{sectionOf(info.code)?.label ?? 'NCCN 頭頸部'}</p>
        </div>
        {back && (
          <button onClick={onBack} className="flex items-center gap-1 px-3 h-9 rounded-full bg-sage-100 text-sage-700 text-xs font-bold shrink-0">
            <ArrowLeft className="w-3.5 h-3.5" />{pageName(back)}
          </button>
        )}
      </div>
      <div ref={boxRef} className="flex-1 overflow-auto bg-natural-100">
        {failed && <p role="alert" className="p-8 text-center text-sm text-terracotta-600">這一頁顯示失敗，請換頁再回來試試。</p>}
        <div className="relative mx-auto bg-white" style={{ width: size.width || undefined, height: size.height || undefined }}>
          <canvas ref={canvasRef} className="block w-full h-full" />
          {links.map((l, i) => (
            <button
              key={i}
              onClick={() => onFollow(l.page)}
              aria-label={`前往第 ${l.page} 頁`}
              className="absolute rounded-sm hover:bg-sage-500/20 focus-visible:outline-2 outline-sage-500"
              style={{ left: l.left, top: l.top, width: l.width, height: l.height }}
            />
          ))}
        </div>
      </div>
      <div className="shrink-0 border-t border-natural-200/70 px-2 py-1.5 flex items-center justify-between">
        <button onClick={() => onTurn(n - 1)} disabled={n <= 1} aria-label="上一頁" className={btn}><ChevronLeft className="w-5 h-5" /></button>
        <div className="flex items-center gap-1">
          <button onClick={() => setZoom(z => Math.max(1, z - 0.5))} disabled={zoom <= 1} aria-label="縮小" className={btn}><ZoomOut className="w-[18px] h-[18px]" /></button>
          <button onClick={() => setZoom(1)} className="w-14 text-center text-xs font-bold tabular-nums text-natural-600" title="回到符合寬度">{Math.round(zoom * 100)}%</button>
          <button onClick={() => setZoom(z => Math.min(4, z + 0.5))} disabled={zoom >= 4} aria-label="放大" className={btn}><ZoomIn className="w-[18px] h-[18px]" /></button>
          <span className="px-2 text-[11px] tabular-nums text-natural-500">{n} / {doc.numPages}</span>
        </div>
        <button onClick={() => onTurn(n + 1)} disabled={n >= doc.numPages} aria-label="下一頁" className={btn}><ChevronRight className="w-5 h-5" /></button>
      </div>
    </motion.div>
  );
}
