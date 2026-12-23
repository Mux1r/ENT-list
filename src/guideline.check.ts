// npx tsx src/guideline.check.ts
import assert from 'node:assert';
import { pickPages, readPage, readVersion, search, stageCovers, toc } from './guideline.ts';

const W = 792, H = 612;
const at = (str: string, x: number, y: number) => ({ str, x, y });
// 內文提到別頁代碼時，只認右下角那個
const p1 = readPage(12, [at('T1–2, N0', 60, 400), at('see', 300, 90), at('SURG-A', 420, 90), at('OR-1', 730, 30)], W, H);
assert.equal(p1.code, 'OR-1');
assert.deepEqual(p1.stages, ['T1–2, N0']);
const p2 = readPage(101, [at('PRINCIPLES OF SURGERY', 250, 520), at('Neck dissection', 60, 300), at('SURG-A', 720, 40), at('2 OF 9', 724, 28)], W, H);
assert.equal(p2.code, 'SURG-A');
assert.equal(p2.part, '2/9');
assert.equal(p2.title, 'PRINCIPLES OF SURGERY');
assert.equal(readPage(4, [at('KEYNOTE-1', 700, 30), at('PD-L', 700, 20)], W, H).code, '');
const p3 = readPage(150, [at('neck dissection trial', 60, 300), at('MS', 722, 25), at('117', 745, 25), at('-', 741, 25)], W, H);
assert.equal(p3.code, 'MS-117');
assert.equal(readVersion('Head and Neck Cancers Version 1.2026 — x'), '1.2026');
const all = [p3, p2, p1];
assert.deepEqual(toc(all).map(s => s.key), ['OR', 'SURG', 'MS']);
assert.deepEqual(search(all, 'neck dissection').map(h => h.page.code), ['SURG-A', 'MS-117']);
assert.equal(search(all, 'or-1')[0].page.page, 12);
assert.equal(search(all, '舌癌')[0].page.code, 'OR-1');
assert.equal(search(all, '查無此字').length, 0);
for (const [label, t, n, want] of [
  ['T1–2, N0', 'T2', 'N0', true], ['T1–2, N0', 'T3', 'N0', false], ['T1–2, N0', 'T1', 'N1', false],
  ['T4a, N0–3', 'T4a', 'N2', true], ['T4a, N0–3', 'T4b', 'N2', false], ['T3–4, N0', 'T4b', 'N0', true],
  ['Any T, N2–3', 'T1', 'N3', true], ['T1-3, N+', 'T2', 'N0', false], ['T1-3, any N', 'T2', 'N0', true],
  ['T1–2, N2a–b', 'T1', 'N2', true], ['T1–2, N0', null, 'N0', true],
] as [string, string | null, string | null, boolean][]) assert.equal(stageCovers(label, t, n), want, `${label} ${t} ${n}`);
const many = readPage(14, [at('T3,N0', 60, 400), at('T1–3,N1–3', 60, 350), at('T4a, N0–3', 60, 300), at('T1, N0', 60, 250), at('T2, N3', 60, 90), at('OR-3', 730, 30)], W, H);
assert.deepEqual(many.stages, ['T3, N0', 'T1–3, N1–3', 'T4a, N0–3', 'T1, N0']);
const bare = readPage(13, [at('WORKUP', 60, 500), at('OR-2', 730, 30)], W, H);
assert.deepEqual(bare.tags, ['檢查與分期']);
assert.deepEqual(pickPages([p1, bare], 'T3', null), { match: [], other: [bare] });
console.log('guideline ok');
