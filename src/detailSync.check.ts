// 執行：npx tsx src/detailSync.check.ts
import assert from 'node:assert/strict';
import { baselineOf, mergeDetail, runQueue } from './detailSync';
import { hisInpatientToPatient, HisInpatient, HisPatientDetail } from './services/hisService';

const hp: HisInpatient = {
  chartNumber: '1', vsn: '1', idNo: '', name: '甲', bedNumber: '1405-1', ward: '', gender: 'Male', age: 50,
  admissionDate: '2026-12-20', doctorCode: '9', doctorName: '陳主治', division: '40', fallbackDiagnosis: '入院診斷',
};
const detail: HisPatientDetail = {
  chartNumber: '1', diagnosis: 'HIS 診斷', problems: ['HIS 診斷'], opDate: '2026-12-21', opProcedure: 'FESS',
  medications: [], labTests: [], examinations: [],
};

// 二線：存主責醫師名；非二線存空字串；醫師名缺漏時退回代碼
assert.equal(hisInpatientToPatient({ ...hp, isSecondary: true }).secondLine, '陳主治');
assert.equal(hisInpatientToPatient({ ...hp, isSecondary: true, doctorName: '' }).secondLine, '9');
assert.equal(hisInpatientToPatient(hp).secondLine, '');

// 沒動過 → 用 HIS；背景抓取期間手動改過 → 保留手動值，其餘照樣更新；待辦不受影響
const p = hisInpatientToPatient(hp);
const base = baselineOf(p);
assert.equal(mergeDetail(p, detail, base).diagnosis, 'HIS 診斷');
const edited = { ...p, diagnosis: '我改的', dailyChecks: [{ id: 'c', date: '2026-12-22', notes: [{ text: '拔管', completed: false }] }] };
const m = mergeDetail(edited, detail, base);
assert.equal(m.diagnosis, '我改的');
assert.equal(m.opProcedure, 'FESS');
assert.equal(m.dailyChecks[0].notes[0].text, '拔管');
// Firestore 會把沒填的手術日存成 ''，與 undefined 視為相同
assert.equal(mergeDetail({ ...p, opDate: '' }, detail, base).opDate, '2026-12-21');

const tick = () => new Promise(r => setTimeout(r, 1));

// 同時最多 2 件、依序取件、單件失敗不中斷
{
  let running = 0, peak = 0;
  const started: number[] = [], failed: number[] = [];
  await runQueue([1, 2, 3, 4, 5], async n => {
    started.push(n); running++; peak = Math.max(peak, running);
    await tick(); running--;
    if (n === 2) throw new Error('x');
  }, { isCancelled: () => false, onSettled: (n, ok) => { if (!ok) failed.push(n); } });
  assert.deepEqual(started, [1, 2, 3, 4, 5]);
  assert.equal(peak, 2);
  assert.deepEqual(failed, [2]);
}

// 取消後不再取新件，也不再回報
{
  let cancelled = false;
  const started: number[] = [], settled: number[] = [];
  await runQueue([1, 2, 3, 4], async n => { started.push(n); await tick(); cancelled = true; },
    { isCancelled: () => cancelled, onSettled: n => settled.push(n) });
  assert.deepEqual(started, [1, 2]);
  assert.deepEqual(settled, []);
}

console.log('detailSync ok');
