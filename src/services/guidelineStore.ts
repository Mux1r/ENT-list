import type { PDFDocumentProxy } from 'pdfjs-dist';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { GuideIndex, INDEX_REV, readPage, readVersion } from '../guideline';
import { cloudDownload, cloudMeta, cloudRemove, cloudUpload } from './guidelineCloud';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

// PDF 與索引存在這台裝置（IndexedDB），PDF 另外同步到本人的私人資料庫。索引由各裝置自己建立，不上傳。
const STORE = 'files';
// 依帳號分開，同一個瀏覽器換人登入也看不到別人的檔案
const key = (uid: string | null) => `head-neck:${uid ?? 'local'}`;
interface Saved { name: string; data: Blob; index: GuideIndex; stamp?: string } // stamp：對應的雲端版本，沒有＝還沒同步
export interface Guide { doc: PDFDocumentProxy; index: GuideIndex }
type Progress = (done: number, total: number) => void;

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('vitas_guidelines', 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => { open.result.close(); resolve(req.result); };
      tx.onerror = tx.onabort = () => { open.result.close(); reject(tx.error); };
    };
  });
}

const readSaved = (uid: string | null) => run<Saved | undefined>('readonly', s => s.get(key(uid)));
const save = (uid: string | null, v: Saved) => run('readwrite', s => s.put(v, key(uid)));

/** 雲端先刪，成功才刪本機；雲端失敗就整個不動，避免以為刪掉了其實還在 */
export async function removeGuide(uid: string | null) {
  if (uid) await cloudRemove(uid);
  await run('readwrite', s => s.delete(key(uid)));
}

const openPdf = async (data: Blob): Promise<PDFDocumentProxy> =>
  pdfjs.getDocument({ data: new Uint8Array(await data.arrayBuffer()), isEvalSupported: false }).promise;

async function buildIndex(doc: PDFDocumentProxy, onProgress: Progress): Promise<GuideIndex> {
  const pages: GuideIndex['pages'] = [];
  let version = '';
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const { width, height } = page.getViewport({ scale: 1 });
    const { items } = await page.getTextContent();
    const got = readPage(n, items.flatMap(i => ('str' in i ? [{ str: i.str, x: i.transform[4], y: i.transform[5] }] : [])), width, height);
    if (n === 1) version = readVersion(got.text);
    pages.push(got);
    page.cleanup();
    if (n % 10 === 0 || n === doc.numPages) onProgress(n, doc.numPages);
  }
  return { rev: INDEX_REV, version, pages };
}

export async function importGuide(uid: string | null, file: Blob, name: string, onProgress: Progress, stamp?: string): Promise<Guide> {
  const doc = await openPdf(file);
  const index = await buildIndex(doc, onProgress);
  if (index.pages.filter(p => p.code).length < 20) {
    void doc.destroy();
    throw new Error('這份 PDF 認不出 NCCN 頭頸部指引的頁碼，請確認選對檔案');
  }
  const data = new Blob([await file.arrayBuffer()], { type: 'application/pdf' });
  await save(uid, { name, data, index, stamp });
  void navigator.storage?.persist?.(); // 請瀏覽器別在空間不足時自動清掉
  return { doc, index };
}

export async function loadGuide(uid: string | null, onProgress: Progress): Promise<Guide | null> {
  const saved = await readSaved(uid);
  if (saved?.index.rev === INDEX_REV) return { doc: await openPdf(saved.data), index: saved.index };
  if (saved) return importGuide(uid, saved.data, saved.name, onProgress, saved.stamp);
  const meta = uid && await cloudMeta(uid);
  return meta ? importGuide(uid, await cloudDownload(uid, meta), meta.name, onProgress, meta.stamp) : null;
}

/** 背景同步：本機沒同步過就上傳；別台換了新版就下載。有換檔才回傳新的 Guide。 */
export async function syncGuide(uid: string, onProgress: Progress): Promise<Guide | null> {
  const saved = await readSaved(uid);
  if (!saved) return null;
  if (!saved.stamp) {
    await save(uid, { ...saved, stamp: await cloudUpload(uid, saved.name, saved.data) });
    return null;
  }
  const meta = await cloudMeta(uid);
  if (!meta || meta.stamp === saved.stamp) return null;
  return importGuide(uid, await cloudDownload(uid, meta), meta.name, onProgress, meta.stamp);
}
