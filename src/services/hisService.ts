import { Examination, Gender, LabTest, Medication, Patient } from '../types';

export interface HisConfig {
  baseUrl: string;
  division: string;
  doctorCode: string;
  autoSync: boolean;
  dailyAutoSync: boolean;
}

export interface HisDivision {
  code: string;
  shortName: string;
  fullName: string;
}

export interface HisDoctor {
  code: string;
  name: string;
}

export interface HisInpatient {
  chartNumber: string;
  vsn: string;
  idNo: string;
  name: string;
  bedNumber: string;
  ward: string;
  gender: Gender;
  age: number;
  admissionDate: string;
  doctorCode: string;
  doctorName: string;
  secondaryDoctorCodes?: string[];
  secondaryDoctorNames?: string[];
  isSecondary?: boolean;
  division: string;
  fallbackDiagnosis: string;
  problems?: string[];
}

export interface HisDrainEntry {
  time: string;
  ml: number;
}

export interface HisDrainDay {
  date: string;
  totalMl: number;
  entries?: HisDrainEntry[];
}

export interface HisNursingDay {
  vitalTime?: string;
  bt?: string;
  btMax?: string;
  hr?: string;
  rr?: string;
  sbp?: string;
  dbp?: string;
  spo2?: string;
  o2Device?: string;
  pain?: string;
  stool?: string;
  drainTotalMl?: number;
  drainEntries?: HisDrainEntry[];
  urineMl?: number;
  intakeMl?: number;
}

export interface HisNursingData {
  vitalTime?: string;
  bt?: string;
  btMax24h?: string;
  hr?: string;
  rr?: string;
  sbp?: string;
  dbp?: string;
  spo2?: string;
  o2Device?: string;
  pain?: string;
  stool?: string;
  drains?: HisDrainDay[];
  urineDate?: string;
  urineMl?: number;
  intakeDate?: string;
  intakeMl?: number;
  byDate?: Record<string, HisNursingDay>;
  fetchedAt?: string;
}

export interface HisPatientDetail {
  chartNumber: string;
  diagnosis: string;
  problems: string[];
  opDate?: string;
  opProcedure?: string;
  medications: Medication[];
  labTests: LabTest[];
  examinations: Examination[];
  nursing?: HisNursingData;
  elapsedMs?: number;
}

const STORAGE_KEY = 'ent_his_config';
const MIGRATED_CLUSTER_KEY = 'ent_his_migrated_cluster_v1';

export const HIS_CLUSTER_URL = 'https://mux1r.github.io/his-bridge';
export const HIS_CLUSTER_NODES = [
  'https://wpb005.tail54a813.ts.net',
  'https://wpb128.tail54a813.ts.net',
  'https://wpb265.tail54a813.ts.net',
  'https://wpi018.tail54a813.ts.net',
];
const LOCAL_BRIDGE_NODE = 'http://127.0.0.1:8080';
const SINGLE_NODE_URLS = new Set(HIS_CLUSTER_NODES.map(u => u.toLowerCase()));

export const DEFAULT_HIS_CONFIG: HisConfig = {
  baseUrl: HIS_CLUSTER_URL,
  division: '330',
  doctorCode: '',
  autoSync: false,
  dailyAutoSync: true,
};

export function isClusterBaseUrl(url: string): boolean {
  const clean = (url || '').trim().replace(/\/+$/, '').toLowerCase();
  return !clean || clean === 'auto' || clean === HIS_CLUSTER_URL.toLowerCase();
}

let cachedActiveNode: { url: string; at: number } | null = null;
const ACTIVE_NODE_TTL_MS = 3 * 60 * 1000;

function firstResolved<T>(promises: Promise<T>[]): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (promises.length === 0) {
      reject(new Error('沒有可用的院內節點'));
      return;
    }
    let pending = promises.length;
    let settled = false;
    let lastErr: unknown = null;
    for (const p of promises) {
      p.then(
        val => {
          if (!settled) {
            settled = true;
            resolve(val);
          }
        },
        err => {
          lastErr = err;
          pending -= 1;
          if (!settled && pending === 0) {
            reject(lastErr || new Error('全部院內節點皆無法連線'));
          }
        }
      );
    }
  });
}

function shuffledNodes(exclude?: string): string[] {
  const list = HIS_CLUSTER_NODES.filter(u => u !== exclude);
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  if (LOCAL_BRIDGE_NODE !== exclude) list.unshift(LOCAL_BRIDGE_NODE);
  return list;
}

async function probeNode(url: string, timeoutMs = 2500): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${url}/api/auth`, { signal: controller.signal });
    if (res.ok || res.status === 401) return url;
    throw new Error(`HTTP ${res.status}`);
  } finally {
    clearTimeout(timer);
  }
}

export async function resolveHisClusterNode(exclude?: string): Promise<string> {
  const now = Date.now();
  if (!exclude && cachedActiveNode && now - cachedActiveNode.at < ACTIVE_NODE_TTL_MS) {
    return cachedActiveNode.url;
  }
  const candidates = shuffledNodes(exclude);
  const winner = await firstResolved(candidates.map(u => probeNode(u, 2500)));
  cachedActiveNode = { url: winner, at: Date.now() };
  return winner;
}

export function loadHisConfig(): HisConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_HIS_CONFIG };
    const parsed = JSON.parse(raw);
    let baseUrl = typeof parsed.baseUrl === 'string' && parsed.baseUrl.trim()
      ? parsed.baseUrl.trim().replace(/\/+$/, '')
      : DEFAULT_HIS_CONFIG.baseUrl;
    if (!localStorage.getItem(MIGRATED_CLUSTER_KEY)) {
      if (SINGLE_NODE_URLS.has(baseUrl.toLowerCase())) {
        baseUrl = HIS_CLUSTER_URL;
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...parsed, baseUrl }));
      }
      localStorage.setItem(MIGRATED_CLUSTER_KEY, '1');
    }
    return {
      baseUrl,
      division: typeof parsed.division === 'string' && parsed.division.trim() ? parsed.division.trim() : DEFAULT_HIS_CONFIG.division,
      doctorCode: typeof parsed.doctorCode === 'string' ? parsed.doctorCode.trim() : '',
      autoSync: Boolean(parsed.autoSync),
      dailyAutoSync: parsed.dailyAutoSync === undefined ? true : Boolean(parsed.dailyAutoSync),
    };
  } catch {
    return { ...DEFAULT_HIS_CONFIG };
  }
}

export function saveHisConfig(cfg: HisConfig): void {
  try {
    cachedActiveNode = null;
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      ...cfg,
      baseUrl: cfg.baseUrl.trim().replace(/\/+$/, '') || HIS_CLUSTER_URL,
    }));
  } catch {
    // ignore storage errors
  }
}

async function singleHisFetch<T>(nodeUrl: string, path: string, timeoutMs = 15000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${nodeUrl}${path}`, { signal: controller.signal });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
    return data as T;
  } catch (err: any) {
    if (err?.name === 'AbortError') throw new Error('連線逾時，請確認 Tailscale 已開啟且院內電腦伺服器運行中');
    if (err instanceof TypeError) throw new Error('無法連線至院內伺服器（請確認 Tailscale 已開啟並已啟用 HTTPS Serve）');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function hisFetch<T>(baseUrl: string, path: string, timeoutMs = 15000): Promise<T> {
  const cleanBase = baseUrl.trim().replace(/\/+$/, '');
  if (!isClusterBaseUrl(cleanBase)) {
    return singleHisFetch<T>(cleanBase, path, timeoutMs);
  }
  let node: string;
  try {
    node = await resolveHisClusterNode();
  } catch {
    throw new Error('無法連線至任一院內節點（wpb005 / wpb128 / wpb265 / wpi018），請確認 Tailscale 已開啟');
  }
  try {
    return await singleHisFetch<T>(node, path, timeoutMs);
  } catch {
    cachedActiveNode = null;
    const fallbackNode = await resolveHisClusterNode(node);
    return singleHisFetch<T>(fallbackNode, path, timeoutMs);
  }
}

export async function fetchHisMeta(baseUrl: string): Promise<{ divisions: HisDivision[]; doctors: HisDoctor[] }> {
  return hisFetch(baseUrl, '/api/meta', 10000);
}

export async function fetchHisDivDoctors(baseUrl: string, division: string): Promise<HisDoctor[]> {
  const data = await hisFetch<{ doctors: HisDoctor[] }>(baseUrl, `/api/div-doctors?div=${encodeURIComponent(division)}`, 10000);
  return data.doctors || [];
}

export async function fetchHisPatients(baseUrl: string, division: string, doctorCode = ''): Promise<HisInpatient[]> {
  const qs = new URLSearchParams({ div: division });
  if (doctorCode.trim()) qs.set('dr', doctorCode.trim());
  const data = await hisFetch<{ patients: HisInpatient[] }>(baseUrl, `/api/mo/patients?${qs.toString()}`, 15000);
  return data.patients || [];
}

export async function fetchHisPatientDetail(
  baseUrl: string,
  chartNumber: string,
  opts?: { vsn?: string; idNo?: string; division?: string }
): Promise<HisPatientDetail> {
  const qs = new URLSearchParams({ chart: chartNumber });
  if (opts?.vsn) qs.set('vsn', opts.vsn);
  if (opts?.idNo) qs.set('id_no', opts.idNo);
  if (opts?.division) qs.set('div', opts.division);
  return hisFetch<HisPatientDetail>(baseUrl, `/api/mo/patient-detail?${qs.toString()}`, 25000);
}

export async function fetchHisNursingVitals(
  baseUrl: string,
  chartNumber: string,
  division = '330'
): Promise<HisNursingData> {
  const qs = new URLSearchParams({ chart: chartNumber, div: division });
  const data = await hisFetch<{ nursing?: HisNursingData }>(baseUrl, `/api/np/vitals?${qs.toString()}`, 15000);
  return data.nursing || {};
}

export interface GmrBriefingResponse {
  output: string;
  elapsedMs: number;
  dataLength: number;
}

/**
 * 透過院內橋接伺服器自動抓取病患 DCOM 資料（問題清單/用藥/檢驗/檢查）並直接呼叫院內 GMR AI 產生交班報告。
 */
export async function generateHisBriefing(
  baseUrl: string,
  payload: { chartNumber: string; division?: string; promptText: string; extraNotes?: string; userId?: string }
): Promise<GmrBriefingResponse> {
  const cleanBase = baseUrl.trim().replace(/\/+$/, '');
  const postTo = async (nodeUrl: string): Promise<GmrBriefingResponse> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 180000);
    try {
      const res = await fetch(`${nodeUrl}/api/gmr/briefing`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chart: payload.chartNumber,
          division: payload.division || '330',
          promptText: payload.promptText,
          extraNotes: payload.extraNotes || '',
          userId: payload.userId || '15300',
        }),
        signal: controller.signal,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      return data as GmrBriefingResponse;
    } catch (err: any) {
      if (err?.name === 'AbortError') throw new Error('GMR 生成逾時，請稍後再試');
      if (err instanceof TypeError) throw new Error('無法連線至院內伺服器（請確認 Tailscale 已開啟）');
      throw err;
    } finally {
      clearTimeout(timer);
    }
  };

  if (!isClusterBaseUrl(cleanBase)) {
    return postTo(cleanBase);
  }
  let node: string;
  try {
    node = await resolveHisClusterNode();
  } catch {
    throw new Error('無法連線至任一院內節點（wpb005 / wpb128 / wpb265 / wpi018），請確認 Tailscale 已開啟');
  }
  try {
    return await postTo(node);
  } catch (err: any) {
    if (String(err?.message || '').includes('GMR 生成逾時')) throw err;
    cachedActiveNode = null;
    const fallbackNode = await resolveHisClusterNode(node);
    return postTo(fallbackNode);
  }
}

export function splitDiagnosisProblems(diagnosis?: string, problems?: string[]): { primary: string; all: string[] } {
  const seen = new Set<string>();
  const all: string[] = [];
  const push = (s: string) => {
    // 單一問題過長換行不應被拆成多個問題，將內部換行壓成空白
    const t = s.replace(/[\r\n]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
    if (!t || seen.has(t)) return;
    seen.add(t);
    all.push(t);
  };
  if (Array.isArray(problems) && problems.length > 0) {
    for (const p of problems) {
      if (typeof p === 'string') push(p);
    }
  }
  if (all.length === 0 && diagnosis?.trim()) {
    for (const part of diagnosis.split(/[；;]+/)) push(part);
  }
  return {
    primary: all[0] || (diagnosis || '').replace(/[\r\n]+/g, ' ').trim(),
    all,
  };
}

export function extractBriefingMarkdown(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  const sentinelIdx = trimmed.indexOf('===IMPORT-JSON===');
  const body = sentinelIdx >= 0 ? trimmed.slice(0, sentinelIdx).trim() : trimmed;
  const i = body.search(/(^|\n)\s*(#+\s*交班|#*\s*病患摘要)/);
  return i > 0 ? body.slice(i).trimStart() : body;
}

export function extractBriefingImportJson(raw: string): Record<string, any> | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  const sentinelIdx = trimmed.indexOf('===IMPORT-JSON===');
  if (sentinelIdx < 0) return null;
  let jsonPart = trimmed.slice(sentinelIdx + '===IMPORT-JSON==='.length).trim();
  jsonPart = jsonPart.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  const start = jsonPart.indexOf('{');
  const end = jsonPart.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(jsonPart.slice(start, end + 1));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function extractBriefingDiagnosis(raw: string): string {
  const parsed = extractBriefingImportJson(raw);
  if (!parsed || typeof parsed.diagnosis !== 'string') return '';
  return parsed.diagnosis.replace(/[\r\n]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
}

export function applyAiDiagnosisToPatient(
  currentDiagnosis?: string,
  currentProblems?: string[],
  aiDiagnosis?: string
): string {
  const cleanAi = (aiDiagnosis || '').replace(/[\r\n]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  const { all } = splitDiagnosisProblems(currentDiagnosis, currentProblems);
  if (!cleanAi) return all.length > 0 ? all.join('；') : (currentDiagnosis || '').trim();

  const norm = (s: string) => s.toLowerCase().replace(/[\s,;；，.]+/g, '');
  const seen = new Set<string>([norm(cleanAi)]);
  const merged = [cleanAi];
  for (const item of all) {
    const k = norm(item);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    merged.push(item);
  }
  return merged.join('；');
}

/**
 * 計算病患臨床資料（診斷/問題清單/手術/用藥/檢驗/檢查）的穩定指紋，
 * 用於每日 07:00 自動更新時判斷是否有新資料；無變動則跳過重跑 GMR 交班。
 */
export function computeClinicalDataHash(
  p: Pick<Patient, 'diagnosis' | 'problems' | 'opDate' | 'opProcedure' | 'medications' | 'labTests' | 'examinations'>
): string {
  const payload = JSON.stringify({
    dx: (p.diagnosis || '').trim(),
    probs: (p.problems || []).map(s => s.trim()).filter(Boolean),
    opD: (p.opDate || '').trim(),
    opP: (p.opProcedure || '').trim(),
    meds: (p.medications || [])
      .map(m => `${(m.name || '').trim()}|${(m.dose || '').trim()}|${(m.frequency || '').trim()}|${(m.route || '').trim()}|${(m.startDate || '').trim()}|${(m.endDate || '').trim()}`)
      .sort(),
    labs: (p.labTests || [])
      .map(l => `${(l.orderedDate || '').trim()}|${(l.name || '').trim()}|${(l.value || '').trim()}|${(l.unit || '').trim()}|${l.status || ''}|${l.abnormalDir || ''}`)
      .sort(),
    exams: (p.examinations || [])
      .map(e => `${(e.orderedDate || '').trim()}|${(e.name || '').trim()}|${e.status || ''}|${(e.finding || '').trim()}|${e.isAbnormal ? '1' : '0'}`)
      .sort(),
  });
  // Dual FNV-1a 32-bit hash -> 16-char hex string
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < payload.length; i++) {
    const c = payload.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

export interface PatientSyncMeta {
  hisSyncedAt?: string;
  briefingUpdatedAt?: string;
  briefingDataHash?: string;
  aiDiagnosis?: string;
  nursing?: HisNursingData;
}

const SYNC_META_KEY = 'ent_his_sync_meta';

export function loadPatientSyncMeta(patientId: string): PatientSyncMeta {
  try {
    const raw = localStorage.getItem(SYNC_META_KEY);
    if (!raw) return {};
    const all = JSON.parse(raw);
    return (all && typeof all[patientId] === 'object' && all[patientId]) ? all[patientId] : {};
  } catch {
    return {};
  }
}

export function savePatientSyncMeta(patientId: string, patch: Partial<PatientSyncMeta>): void {
  if (!patientId) return;
  try {
    const raw = localStorage.getItem(SYNC_META_KEY);
    const all = raw ? JSON.parse(raw) : {};
    all[patientId] = { ...(all[patientId] || {}), ...patch };
    localStorage.setItem(SYNC_META_KEY, JSON.stringify(all));
  } catch {
    // ignore storage errors
  }
}

export function hisInpatientToPatient(hp: HisInpatient): Patient {
  const { primary, all } = splitDiagnosisProblems(hp.fallbackDiagnosis, hp.problems);
  return {
    id: '',
    name: hp.name || 'Unknown',
    bedNumber: hp.bedNumber || 'N/A',
    age: typeof hp.age === 'number' ? hp.age : 0,
    gender: hp.gender === 'Female' ? 'Female' : (hp.gender === 'Other' ? 'Other' : 'Male'),
    chartNumber: hp.chartNumber || '',
    admissionDate: hp.admissionDate || new Date().toISOString().split('T')[0],
    // Firestore 安全規則只允許既有欄位，多筆問題以「；」存於 diagnosis，UI 端由 splitDiagnosisProblems 拆出主診斷與問題按鈕
    diagnosis: all.length > 0 ? all.join('；') : primary,
    status: 'Stable',
    medications: [],
    labTests: [],
    examinations: [],
    dailyChecks: [],
  };
}

/**
 * 將醫院系統抓回的詳情智慧合併進既有 Patient，
 * 保留使用者手動新增的用藥/檢驗/檢查與所有查房待辦 (dailyChecks) / 交班報告 (briefing)。
 */
export function mergeHisDetailIntoPatient(
  patient: Patient,
  detail: HisPatientDetail,
  opts?: { aiDiagnosis?: string }
): Patient {
  // 1. 診斷：問題清單有內容時以「；」存入 diagnosis（UI 主診斷只顯示第 1 項，其餘放問題按鈕）；
  //    若已有 AI 維護的精簡主診斷，保留其為第 1 項，後方維持最新 HIS 問題清單。
  const savedAiDx = (opts?.aiDiagnosis ?? (typeof localStorage !== 'undefined' ? loadPatientSyncMeta(patient.id).aiDiagnosis : '') ?? '').trim();
  const hasIncomingDx = (Array.isArray(detail.problems) && detail.problems.length > 0) || Boolean(detail.diagnosis?.trim());
  const split = hasIncomingDx
    ? splitDiagnosisProblems(detail.diagnosis, detail.problems)
    : splitDiagnosisProblems(patient.diagnosis, patient.problems);
  const rawHisDx = hasIncomingDx
    ? (split.all.length > 0 ? split.all.join('；') : (split.primary || patient.diagnosis))
    : patient.diagnosis;
  const diagnosis = savedAiDx
    ? applyAiDiagnosisToPatient(rawHisDx, split.all, savedAiDx)
    : rawHisDx;

  // 1b. 手術紀錄（OR系統）：有抓到時更新，否則保留原本資料
  const opDate = detail.opDate?.trim() ? detail.opDate.trim() : patient.opDate;
  const opProcedure = detail.opProcedure?.trim() ? detail.opProcedure.trim() : patient.opProcedure;

  // 2. 用藥：保留非 HIS 來源的手動用藥 + 用最新 HIS 現行用藥取代舊的 his-med-*
  const manualMeds = (patient.medications || []).filter(m => !m.id.startsWith('his-med-'));
  const manualMedKeys = new Set(manualMeds.map(m => `${m.name.toLowerCase()}|${m.startDate}`));
  const hisMeds = (detail.medications || []).filter(m => !manualMedKeys.has(`${m.name.toLowerCase()}|${m.startDate}`));
  const medications = [...manualMeds, ...hisMeds];

  // 3. 檢驗：依 id 或 (name + orderedDate) 去重，HIS 有新結果則更新
  const labMap = new Map<string, LabTest>();
  for (const l of patient.labTests || []) {
    const key = l.id.startsWith('his-') ? l.id : `${l.name.toLowerCase()}|${l.orderedDate}`;
    labMap.set(key, l);
  }
  for (const l of detail.labTests || []) {
    const altKey = `${l.name.toLowerCase()}|${l.orderedDate}`;
    if (labMap.has(altKey)) {
      const prev = labMap.get(altKey)!;
      labMap.set(altKey, { ...prev, ...l, id: prev.id });
    } else {
      labMap.set(l.id, l);
    }
  }
  const labTests = Array.from(labMap.values());

  // 4. 檢查：依 id 或 (name + orderedDate) 去重，保留已填的 finding / category
  const examMap = new Map<string, Examination>();
  for (const e of patient.examinations || []) {
    const key = e.id.startsWith('his-') ? e.id : `${e.name.toLowerCase()}|${e.orderedDate}`;
    examMap.set(key, e);
  }
  for (const e of detail.examinations || []) {
    const altKey = `${e.name.toLowerCase()}|${e.orderedDate}`;
    const existing = examMap.get(e.id) || examMap.get(altKey);
    if (existing) {
      const targetKey = examMap.has(e.id) ? e.id : altKey;
      examMap.set(targetKey, {
        ...existing,
        ...e,
        id: existing.id,
        finding: e.finding || existing.finding,
        category: existing.category || e.category,
      });
    } else {
      examMap.set(e.id, e);
    }
  }
  const examinations = Array.from(examMap.values());

  return {
    ...patient,
    diagnosis,
    opDate,
    opProcedure,
    medications,
    labTests,
    examinations,
  };
}
