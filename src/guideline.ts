// 臨床指引的純邏輯：從使用者自己的 NCCN PDF 認出每頁代碼（OR-1、SYST-A…），再分組、搜尋。
// NCCN 內容有版權且禁止散布，repo 與網站都是公開的：這裡只放自己寫的章節名稱，PDF 只存使用者裝置與本人的私人資料庫。

export interface TextItem { str: string; x: number; y: number }
export interface GuidePage {
  page: number;      // PDF 第幾頁（1 起算）
  code: string;      // OR-1；認不出來是空字串
  part: string;      // 同一代碼跨多頁時的「2/9」
  title: string;     // PDF 上的「PRINCIPLES OF …」標題
  stages: string[];  // 頁面左側的分期，例：T1–2, N0
  tags: string[];    // 這頁在做什麼：檢查與分期、輔助治療…
  text: string;
}
export interface GuideIndex { rev: number; version: string; pages: GuidePage[] }
export const INDEX_REV = 1; // 改抓取規則時加一，舊索引會自動重建

export type Group = '原發部位' | '治療原則' | '分期與附錄' | '討論';
export const SECTIONS: { key: string; label: string; group: Group; alias: string }[] = [
  { key: 'OR', label: '口腔（含唇黏膜）', group: '原發部位', alias: 'oral cavity lip tongue buccal gingiva 舌癌 頰黏膜 牙齦 口底' },
  { key: 'ORPH', label: '口咽 p16 陰性', group: '原發部位', alias: 'oropharynx hpv negative tonsil 扁桃腺 舌根 軟顎' },
  { key: 'ORPHPV', label: '口咽 p16 陽性', group: '原發部位', alias: 'oropharynx hpv positive tonsil 扁桃腺 舌根' },
  { key: 'HYPO', label: '下咽', group: '原發部位', alias: 'hypopharynx pyriform 梨狀窩' },
  { key: 'NASO', label: '鼻咽', group: '原發部位', alias: 'nasopharynx npc ebv' },
  { key: 'GLOT', label: '聲門型喉癌', group: '原發部位', alias: 'glottic larynx vocal cord 喉癌 聲帶' },
  { key: 'SUPRA', label: '聲門上型喉癌', group: '原發部位', alias: 'supraglottic larynx epiglottis 喉癌 會厭' },
  { key: 'ETHM', label: '篩竇', group: '原發部位', alias: 'ethmoid sinus paranasal 鼻竇' },
  { key: 'MAXI', label: '上頜竇', group: '原發部位', alias: 'maxillary sinus paranasal 鼻竇' },
  { key: 'ADV', label: '極晚期、復發、轉移', group: '原發部位', alias: 'very advanced recurrent persistent metastatic 無法切除' },
  { key: 'OCC', label: '原發不明', group: '原發部位', alias: 'occult primary unknown neck mass 頸部腫塊' },
  { key: 'SALI', label: '唾液腺', group: '原發部位', alias: 'salivary gland parotid submandibular 腮腺 頷下腺' },
  { key: 'MM', label: '黏膜黑色素瘤', group: '原發部位', alias: 'mucosal melanoma' },
  { key: 'FOLL', label: '追蹤', group: '治療原則', alias: 'follow-up surveillance' },
  { key: 'IMG', label: '影像', group: '治療原則', alias: 'imaging ct mri pet' },
  { key: 'SURG', label: '手術', group: '治療原則', alias: 'surgery neck dissection margin 頸部廓清 切緣' },
  { key: 'RAD', label: '放射治療', group: '治療原則', alias: 'radiation rt imrt 電療' },
  { key: 'SYST', label: '全身性治療', group: '治療原則', alias: 'systemic therapy chemotherapy immunotherapy cisplatin 化療 免疫 標靶' },
  { key: 'NUTR', label: '營養', group: '治療原則', alias: 'nutrition feeding tube 鼻胃管 胃造口' },
  { key: 'DENT', label: '牙科評估', group: '治療原則', alias: 'dental oral 拔牙' },
  { key: 'TEAM', label: '團隊照護', group: '治療原則', alias: 'multidisciplinary team' },
  { key: 'ST', label: 'TNM 分期', group: '分期與附錄', alias: 'staging ajcc tnm' },
  { key: 'ABBR', label: '縮寫表', group: '分期與附錄', alias: 'abbreviations' },
  { key: 'CAT', label: '證據等級', group: '分期與附錄', alias: 'categories of evidence preference' },
  { key: 'MS', label: '討論全文', group: '討論', alias: 'discussion manuscript' },
];
const SECTION = new Map(SECTIONS.map(s => [s.key, s]));
export const sectionOf = (code: string) => SECTION.get(code.slice(0, code.lastIndexOf('-')));

const clean = (s: string) => s.replace(/[\u00ad\u200b]/g, '').replace(/\s+/g, ' ').trim();

/** 頁碼代碼印在每頁右下角；內文也會提到別頁代碼，所以只看那個角落。y 由下往上。 */
export function readPage(page: number, items: TextItem[], width: number, height: number): GuidePage {
  const its = items.map(i => ({ ...i, str: clean(i.str) })).filter(i => i.str);
  // 代碼有時被拆成「MS」「-」「117」幾段，先把同一行接起來
  const lines: { y: number; items: TextItem[] }[] = [];
  for (const i of its.filter(t => t.y < height * 0.1 && t.x > width * 0.85)) {
    const line = lines.find(l => Math.abs(l.y - i.y) < 3);
    if (line) line.items.push(i);
    else lines.push({ y: i.y, items: [i] });
  }
  const corner = lines.map(l => l.items.sort((a, b) => a.x - b.x).map(i => i.str).join('').replace(/\s/g, ''));
  const code = corner.find(t => SECTION.has(/^([A-Z]{2,6})-(?:\d{1,3}|[A-Z])$/.exec(t)?.[1] ?? '')) ?? '';
  const of = code ? corner.map(t => /^(\d+)OF(\d+)$/i.exec(t)).find(Boolean) : null;
  const text = clean(its.map(i => i.str).join(' '));
  const title = code ? clean(/PRINCIPLES OF(?: (?:[A-Z][A-Z,/()-]+|&)(?![a-z])){1,8}/.exec(text)?.[0] ?? '') : '';
  // 下方四分之一是註解，裡面提到的分期不算
  const left = its.filter(i => i.x < width * 0.35 && i.y > height * 0.25).map(i => i.str).join(' ');
  const stages = /-\d/.test(code) && sectionOf(code)?.group === '原發部位'
    ? [...new Set([...left.matchAll(/\bT(?:is|[0-4][ab]?)(?:\s?[–-]\s?T?[0-4][ab]?)?,\s?(?:N[0-3][a-c]?(?:\s?[–-]\s?N?[0-3][a-c]?)?\+?|N\+|any N)/g)].map(m => clean(m[0]).replace(/,\s*/, ', ')))]
    : [];
  const flow = /-\d/.test(code) && sectionOf(code)?.group === '原發部位';
  const tags = flow
    ? PURPOSE.filter(([re]) => re.test(text)).map(([, name]) => name)
    : title ? PRINCIPLE.filter(([re]) => re.test(title)).map(([, name]) => name).slice(0, 1) : [];
  return { page, code, part: of ? `${of[1]}/${of[2]}` : '', title, stages, tags, text };
}

// 頁面上的大寫標題 → 中文用途
const PURPOSE: [RegExp, string][] = [
  [/\bWORKUP\b/, '檢查與分期'],
  [/\bINDUCTION\b/, '前導化療'],
  [/\bTREATMENT OF (?:THE )?(?:PRIMARY|HEAD)|\bPRIMARY TREATMENT\b|\bPRIMARY THERAPY\b/, '主要治療'],
  [/\bADJUVANT\b/, '輔助治療'],
  [/\bRECURREN(?:T|CE)\b|\bPERSISTENT\b/, '復發與殘存'],
  [/\bMETASTATIC\b/, '轉移'],
];
const PRINCIPLE: [RegExp, string][] = [
  [/RADIATION/, '放射治療原則'], [/SYSTEMIC/, '全身性治療原則'], [/SURG/, '手術原則'], [/IMAGING/, '影像原則'],
  [/NUTRITION/, '營養原則'], [/DENTAL|ORAL/, '牙科原則'], [/P16|HPV/i, 'p16 檢測原則'], [/FOLLOW/, '追蹤建議'],
];

const T_ORDER = ['is', '0', '1', '2', '3', '4a', '4b'];
export const T_CHOICES = ['T1', 'T2', 'T3', 'T4a', 'T4b'];
export const N_CHOICES = ['N0', 'N1', 'N2', 'N3'];

/** 「T1–2, N0」是否涵蓋所選的 T、N；沒選的軸視為都可以 */
export function stageCovers(label: string, t: string | null, n: string | null): boolean {
  const [tp, np] = label.split(/,\s*/);
  const tOk = () => {
    if (!t || /any/i.test(tp)) return true;
    const m = /^T(is|\d[ab]?)(?:\s?[–-]\s?T?(\d[ab]?))?$/.exec(tp);
    if (!m) return false;
    const lo = T_ORDER.findIndex(x => x.startsWith(m[1]));
    const end = m[2] ?? m[1];
    const hi = T_ORDER.map(x => x.startsWith(end)).lastIndexOf(true);
    const i = T_ORDER.indexOf(t.slice(1));
    return i >= lo && i <= hi;
  };
  const nOk = () => {
    if (!n || /any/i.test(np)) return true;
    if (np === 'N+') return n !== 'N0';
    const m = /^N(\d)[a-c]?(?:\s?[–-]\s?N?(\d)?[a-c]?)?$/.exec(np);
    if (!m) return false;
    const i = +n.slice(1);
    return i >= +m[1] && i <= +(m[2] ?? m[1]);
  };
  return tOk() && nOk();
}

/** 依 T、N 篩出適用的頁；沒標分期的頁另外列，免得漏看 */
export function pickPages(pages: GuidePage[], t: string | null, n: string | null) {
  if (!t && !n) return { match: pages, other: [] as GuidePage[] };
  return {
    match: pages.filter(p => p.stages.some(s => stageCovers(s, t, n))),
    other: pages.filter(p => !p.stages.length),
  };
}

export const readVersion = (firstPage: string) => /Version\s+(\d+\.\d{4})/i.exec(firstPage)?.[1] ?? '';

/** 依章節表的順序分組；沒有代碼的頁（封面、更新摘要）不列。 */
export function toc(pages: GuidePage[]) {
  return SECTIONS
    .map(s => ({ ...s, pages: pages.filter(p => sectionOf(p.code)?.key === s.key) }))
    .filter(s => s.pages.length);
}

export interface Hit { page: GuidePage; snippet: string; term: string }

/** 空白分隔的關鍵字要全部符合。代碼最優先，其次章節名稱，再來內文；「討論」排在最後。 */
export function search(pages: GuidePage[], query: string, limit = 60): Hit[] {
  const terms = clean(query).toLowerCase().split(' ').filter(Boolean);
  if (!terms.length) return [];
  const hits: { hit: Hit; score: number }[] = [];
  for (const p of pages) {
    const s = sectionOf(p.code);
    if (!s) continue;
    const name = `${s.label} ${s.alias} ${p.title} ${p.stages.join(' ')} ${p.tags.join(' ')}`.toLowerCase();
    const body = p.text.toLowerCase();
    const code = p.code.toLowerCase();
    let score = s.group === '討論' ? 100 : 0;
    let at = -1;
    let term = '';
    const ok = terms.every(t => {
      if (code === t || code.startsWith(`${t}-`)) return true;
      if (name.includes(t)) { score += 10; return true; }
      const i = body.indexOf(t);
      if (i < 0) return false;
      if (at < 0) { at = i; term = t; }
      score += 20;
      return true;
    });
    if (!ok) continue;
    const from = Math.max(0, at - 40);
    hits.push({ hit: { page: p, term, snippet: at < 0 ? '' : `${from ? '…' : ''}${p.text.slice(from, at + term.length + 60)}…` }, score });
  }
  return hits.sort((a, b) => a.score - b.score || a.hit.page.page - b.hit.page.page).slice(0, limit).map(h => h.hit);
}
