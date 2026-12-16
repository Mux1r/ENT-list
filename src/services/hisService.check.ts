// 執行：npx tsx src/services/hisService.check.ts
import assert from 'node:assert/strict';
import { mergeHisDetailIntoPatient, computeClinicalDataHash, splitDiagnosisProblems, HisPatientDetail } from './hisService';
import { Patient } from '../types';

const basePatient: Patient = {
  id: 'p1',
  name: '王小明',
  bedNumber: '1701-1',
  age: 50,
  gender: 'Male',
  chartNumber: '123456',
  admissionDate: '2026-12-09',
  diagnosis: '舊診斷',
  status: 'Stable',
  briefing: '# 交班\n保留手動交班',
  dailyChecks: [{ id: 'c1', date: '2026-12-10', notes: [{ text: '抽血', completed: false }] }],
  medications: [
    { id: 'manual-1', name: 'Augmentin', dose: '1.2g', frequency: 'Q8H', startDate: '2026-12-09' },
    { id: 'his-med-old', name: 'OldDrug', dose: '1tab', frequency: 'QD', startDate: '2026-12-09' },
  ],
  labTests: [
    { id: 'l1', name: 'WBC', orderedDate: '2026-12-10', value: '12.5', unit: '10^3/uL', status: 'resulted', category: 'CBC/DC' },
  ],
  examinations: [
    { id: 'e1', name: 'CXR', orderedDate: '2026-12-09', status: 'resulted', finding: '手動備註', category: 'X光' },
  ],
};

const detail: HisPatientDetail = {
  chartNumber: '123456',
  diagnosis: 'Acute tonsillitis；Peritonsillar abscess',
  problems: ['Acute tonsillitis', 'Peritonsillar abscess'],
  opDate: '2026-12-11',
  opProcedure: 'Bilateral tonsillectomy',
  medications: [
    { id: 'his-med-100-ICOC', name: 'Cleocin', dose: '300 mg', frequency: 'Q8H', route: 'IV', startDate: '2026-12-10' },
  ],
  labTests: [
    { id: 'his-cbc-2026-12-10-WBC', name: 'WBC', orderedDate: '2026-12-10', value: '12.5', unit: '10^3/uL', status: 'resulted', category: 'CBC/DC' },
    { id: 'his-cbc-2026-12-10-Hb', name: 'Hb', orderedDate: '2026-12-10', value: '13.2', unit: 'g/dL', status: 'resulted', category: 'CBC/DC' },
  ],
  examinations: [
    { id: 'his-exm-1', name: 'CXR', orderedDate: '2026-12-09', status: 'resulted' },
    { id: 'his-exm-2', name: 'Neck CT', orderedDate: '2026-12-10', status: 'resulted', finding: 'Left peritonsillar abscess' },
  ],
};

const merged = mergeHisDetailIntoPatient(basePatient, detail);

assert.equal(merged.diagnosis, 'Acute tonsillitis；Peritonsillar abscess');
const split = splitDiagnosisProblems(merged.diagnosis, merged.problems);
assert.equal(split.primary, 'Acute tonsillitis');
assert.deepEqual(split.all, ['Acute tonsillitis', 'Peritonsillar abscess']);
assert.equal(merged.opDate, '2026-12-11');
assert.equal(merged.opProcedure, 'Bilateral tonsillectomy');
assert.equal(merged.briefing, '# 交班\n保留手動交班');
assert.equal(merged.dailyChecks.length, 1);

// 手動用藥保留，舊 his-med-* 替換成新的
assert.equal(merged.medications.length, 2);
assert.ok(merged.medications.some(m => m.id === 'manual-1'));
assert.ok(merged.medications.some(m => m.id === 'his-med-100-ICOC'));
assert.ok(!merged.medications.some(m => m.id === 'his-med-old'));

// 檢驗去重 + 新增
assert.equal(merged.labTests.length, 2);
assert.ok(merged.labTests.some(l => l.name === 'Hb' && l.value === '13.2'));

// 檢查保留原本的手動 finding/category，並新增 Neck CT
assert.equal(merged.examinations.length, 2);
const cxr = merged.examinations.find(e => e.name === 'CXR');
assert.equal(cxr?.finding, '手動備註');
assert.equal(cxr?.category, 'X光');
assert.ok(merged.examinations.some(e => e.name === 'Neck CT' && e.finding === 'Left peritonsillar abscess'));

// 臨床資料指紋：相同資料一致（且不受陣列順序影響），新增檢驗則改變
const h1 = computeClinicalDataHash(merged);
const h2 = computeClinicalDataHash({ ...merged, labTests: [...merged.labTests].reverse() });
assert.equal(h1, h2);
const h3 = computeClinicalDataHash({
  ...merged,
  labTests: [...merged.labTests, { id: 'l-new', name: 'CRP', orderedDate: '2026-12-11', value: '5.2', status: 'resulted' }],
});
assert.notEqual(h1, h3);

console.log('hisService ok');
