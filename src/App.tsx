import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import {
  Users,
  Plus,
  Ear,
  ClipboardList,
  ChevronRight,
  ChevronDown,
  Stethoscope,
  Menu,
  FileUp,
  LogIn,
  Loader2,
  Trash2,
  Hash,
  Clock,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  Activity,
  DoorOpen,
  Check,
  Pencil,
  Scissors,
  X,
  RefreshCw,
  Moon,
  Sun
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import HomeIconGuide from './components/HomeIconGuide';
import { installedPlatform, type IconStyle } from './homeIcon';
import { Patient, ENTChecklist, STATUS_TONE, GENDER_TEXT, relDay, asText } from './types';
import {
  HisInpatient,
  loadHisConfig,
  fetchHisPatientDetail,
  splitDiagnosisProblems,
  savePatientSyncMeta,
} from './services/hisService';
// PDF 閱讀器很大，打開臨床指引才下載
const GuidelineView = lazy(() => import('./components/GuidelineView'));

const DAILY_PROMPT_DATE_KEY = 'ent_his_last_daily_prompt_date';
import PatientDetails from './components/PatientDetails';
import { allTodos } from './todos';
import PatientForm from './components/PatientForm';
import ImportModal from './components/ImportModal';
import ImportToast from './components/ImportToast';
import { DetailBaseline, DetailTarget, baselineOf, mergeDetail, runQueue } from './detailSync';
import TodaySchedule from './components/TodaySchedule';
import { db, auth, loginWithGoogle, logout } from './lib/firebase';
import {
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  where,
  serverTimestamp,
  orderBy,
  setDoc,
  writeBatch
} from 'firebase/firestore';
import { onAuthStateChanged, User } from 'firebase/auth';
import { differenceInCalendarDays, format } from 'date-fns';
import { wardOf } from './wards';

// 排序用的臨床優先序（與 STATUS_TONE 的顯示順序無關）
const STATUS_ORDER: Record<string, number> = {
  Critical: 0,
  Stable: 1,
  'Discharge Pending': 2,
  Discharged: 3,
};



const byBed = (a: Patient, b: Patient) =>
  a.bedNumber.localeCompare(b.bedNumber, undefined, { numeric: true });

const STATUS_VALUES = Object.keys(STATUS_TONE) as Patient['status'][];

const DEV_TEST_UID = '__dev_test_user__';

// 一次匯入的結果：底部卡片顯示用，也是撤銷的依據
interface ImportResult {
  summary: string;
  note?: string;
  undo: {
    addedIds: string[];
    discharged: { id: string; status: Patient['status']; dischargeDate: string }[];
    moved: { id: string; bedNumber: string }[];
  };
  sync?: { total: number; done: number; running: boolean; failed: DetailTarget[] };
}

export default function App() {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');   // ponytail: 搜尋 UI 先收起來，過濾邏輯留著，要用時把 topbar 那段貼回來就好
  const [showAddForm, setShowAddForm] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [autoLoadImport, setAutoLoadImport] = useState(false);
  const [showSidebar, setShowSidebar] = useState(false);
  const [darkMode, setDarkMode] = useState(() => {
    try {
      const saved = localStorage.getItem('ent_list_theme');
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    } catch {
      return false;
    }
  });
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try { localStorage.setItem('ent_list_theme', darkMode ? 'dark' : 'light'); } catch {}
  }, [darkMode]);
  const [iconStyle, setIconStyle] = useState<IconStyle>(() => {
    try {
      return localStorage.getItem('ent_list_icon_style') === 'mascot' ? 'mascot' : 'pro';
    } catch {
      return 'pro';
    }
  });
  const appIconSrc = `${import.meta.env.BASE_URL}icons/${iconStyle === 'mascot' ? 'mascot-192x192.png' : 'pwa-192x192.png'}?v=3`;
  useEffect(() => {
    try { localStorage.setItem('ent_list_icon_style', iconStyle); } catch {}
    const fav = document.querySelector<HTMLLinkElement>('link[rel="icon"][type="image/png"]');
    if (fav) fav.href = `${import.meta.env.BASE_URL}icons/${iconStyle === 'mascot' ? 'mascot-64x64.png' : 'pwa-64x64.png'}?v=3`;
    const apple = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
    if (apple) apple.href = `${import.meta.env.BASE_URL}icons/${iconStyle === 'mascot' ? 'mascot-192x192.png' : 'apple-touch-icon-180x180.png'}?v=3`;
    const manifest = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (manifest) manifest.href = `${import.meta.env.BASE_URL}manifest${iconStyle === 'mascot' ? '-mascot' : ''}.webmanifest`;
  }, [iconStyle]);
  // 已安裝的 app 圖示不會跟著變，切換後引導使用者重新安裝
  const [showIconGuide, setShowIconGuide] = useState(false);
  const [iconGuidePlatform] = useState(installedPlatform);
  const chooseIconStyle = (style: IconStyle) => {
    if (style === iconStyle) return;
    setIconStyle(style);
    // 拿掉專用連結的參數，不然重新整理會蓋掉剛選的
    if (new URLSearchParams(window.location.search).has('icon')) {
      window.history.replaceState(window.history.state, '', window.location.pathname);
    }
    if (iconGuidePlatform && localStorage.getItem('ent_list_icon_guide_off') !== '1') setShowIconGuide(true);
  };
  const [navOpen, setNavOpen] = useState(false);   // topbar 上直接切畫面的下拉
  const [showSchedule, setShowSchedule] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  // 提到 App：從排程點進病患再返回時，分頁狀態要留著
  const [scheduleTab, setScheduleTab] = useState<'op' | 'todo'>('op');
  const [isEditMode, setIsEditMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showDischarged, setShowDischarged] = useState(false);
  const [openDischargeMonths, setOpenDischargeMonths] = useState<Set<string> | null>(null);
  const [showPatientSwitcher, setShowPatientSwitcher] = useState(false);
  const [sortBy, setSortBy] = useState<'bed' | 'status' | 'admission'>('bed');
  const [sortAsc, setSortAsc] = useState(true);
  const [showSort, setShowSort] = useState(false);
  // 病患內頁的 topbar 按鈕與院內同步狀態
  const [editHeader, setEditHeader] = useState(false);
  const [jsonOpen, setJsonOpen] = useState(false);
  const [syncingPatientId, setSyncingPatientId] = useState<string | null>(null);
  const lastPatientSyncAt = useRef<Map<string, number>>(new Map());
  useEffect(() => { setEditHeader(false); setJsonOpen(false); }, [selectedPatientId]);

  // 手機的返回鍵/手勢：進病患內頁時推一筆 history，返回就退回清單而不是離開 app
  const detailOpen = useRef(false);
  const fromPop = useRef(false);
  useEffect(() => {
    const onPop = () => { fromPop.current = true; setSelectedPatientId(null); };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  useEffect(() => {
    const open = !!selectedPatientId;
    // 換病患（A→B）時 open 沒變，不會多推也不會多退
    if (open && !detailOpen.current) history.pushState({ patientDetail: true }, '');
    else if (!open && detailOpen.current && !fromPop.current) history.back();  // 用 app 內的返回離開，把那筆收回來
    detailOpen.current = open;
    fromPop.current = false;
  }, [selectedPatientId]);
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const devMockRef = useRef<typeof import('./dev/mockData') | null>(null);
  const isDevUser = import.meta.env.DEV && user?.uid === DEV_TEST_UID;

  const updateDevPatients = (updater: (prev: Patient[]) => Patient[]) => {
    setPatients(prev => {
      const next = updater(prev);
      devMockRef.current?.saveDevPatients(next);
      return next;
    });
  };

  const handleDevLogin = async () => {
    if (!import.meta.env.DEV) return;
    const mod = devMockRef.current || (await import('./dev/mockData'));
    devMockRef.current = mod;
    setPatients(mod.loadDevPatients());
    setUser(mod.DEV_MOCK_USER);
    setAuthLoading(false);
  };

  // 選單開著時按 Esc 關閉
  useEffect(() => {
    if (!showSidebar) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setShowSidebar(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showSidebar]);

  const handleDevReset = () => {
    if (!isDevUser || !devMockRef.current) return;
    setPatients(devMockRef.current.resetDevPatients());
    setSelectedPatientId(null);
    setShowSidebar(false);
  };

  const handleLogout = () => {
    if (isDevUser) {
      setUser(null);
      setPatients([]);
      setSelectedPatientId(null);
      setShowSidebar(false);
      return;
    }
    logout();
  };

  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  // 背景同步是跨 render 的非同步流程，要讀「當下」的病患資料而不是啟動時的
  const patientsRef = useRef<Patient[]>([]);
  patientsRef.current = patients;
  const syncJob = useRef<{ cancelled: boolean; pending: Set<DetailTarget> } | null>(null);
  const cancelDetailSync = () => {
    if (syncJob.current) syncJob.current.cancelled = true;
    syncJob.current = null;
  };
  // 登出或換帳號：停掉背景同步，收起卡片
  useEffect(() => () => { cancelDetailSync(); setImportResult(null); }, [user]);
  // 全部順利完成後 10 秒自動收起；有失敗或提醒就留著
  useEffect(() => {
    if (!importResult || importResult.note || importResult.sync?.running || importResult.sync?.failed.length) return;
    const timer = setTimeout(() => setImportResult(null), 10_000);
    return () => clearTimeout(timer);
  }, [importResult]);
  const [undoStatus, setUndoStatus] = useState<{ id: string; name: string; prev: Patient['status'] } | null>(null);
  const [dischargePlan, setDischargePlan] = useState<{ id: string; name: string; date: string } | null>(null);
  const [statusPick, setStatusPick] = useState<{ patient: Patient; sel: Patient['status'] } | null>(null);
  const [justDischarged, setJustDischarged] = useState<Set<string>>(new Set());

  // 開場畫面在 index.html；登入狀態確認後就收掉
  useEffect(() => {
    if (!authLoading) (window as any).__hideSplash?.();
  }, [authLoading]);

  useEffect(() => {
    if (import.meta.env.DEV && new URLSearchParams(window.location.search).get('demo') === '1') {
      handleDevLogin();
      return;
    }
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(cur => (import.meta.env.DEV && cur?.uid === DEV_TEST_UID ? cur : u));
      setAuthLoading(false);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) {
      setPatients([]);
      return;
    }
    if (import.meta.env.DEV && user.uid === DEV_TEST_UID) {
      return;
    }

    const q = query(
      collection(db, 'patients'),
      where('ownerId', '==', user.uid),
      orderBy('updatedAt', 'desc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const patientData: Patient[] = [];
      snapshot.forEach((doc) => {
        const data = doc.data();
        if (data.dailyChecks) {
          // 匯入的紀錄可能缺 date/notes。缺 date 會讓 sort 與 date-fns format 直接 throw → 整個 app 白屏。
          // 這裡是唯一的讀取點，補在這裡下游就都乾淨。
          data.dailyChecks = [...data.dailyChecks]
            .map((c: any) => ({
              ...c,
              date: isNaN(Date.parse(c.date)) ? new Date(0).toISOString() : c.date,
              notes: Array.isArray(c.notes) ? c.notes : [],
            }))
            .sort((a: any, b: any) => new Date(a.date).getTime() - new Date(b.date).getTime());
        }
        patientData.push({
          medications: [],
          labTests: [],
          examinations: [],
          ...data,
          diagnosis: asText(data.diagnosis || data.admissionDiagnosis),
          id: doc.id,
        } as Patient);
      });
      setPatients(patientData);
    }, (error) => {
      console.error("Firestore Error:", error);
    });

    return () => unsubscribe();
  }, [user]);

  const selectedPatient = patients.find(p => p.id === selectedPatientId);
  // 同病歷號的其他住院紀錄（再次入院會開新的一筆），新的在前
  const otherStays = selectedPatient?.chartNumber
    ? patients
        .filter(p => p.id !== selectedPatient.id && p.chartNumber === selectedPatient.chartNumber)
        .sort((a, b) => (b.admissionDate || '').localeCompare(a.admissionDate || ''))
    : [];

  // 還有沒勾掉的待辦 → 床號上點一顆小紅點。與查房分頁的紅字同一組：
  // 排在未來的（先寫下之後要做的事）不算，否則紅點會從今天就一直亮著。
  // 字串型的舊資料由 allTodos 內部處理。
  const hasTodo = (p: Patient) =>
    allTodos(p.dailyChecks || [])
      .some(t => !t.note.completed && t.day <= format(new Date(), 'yyyy-MM-dd') && t.note.text.trim() !== '');

  // 剛按出院的先留在清單上，重整後才歸到出院清單 —— 免得點下去人就不見了
  const stillHere = (p: Patient) => p.status !== 'Discharged' || justDischarged.has(p.id);

  const filteredPatients = patients.filter(p => {
    const q = searchTerm.trim().toLowerCase();
    const matchSearch = !q ||
      p.name.toLowerCase().includes(q) ||
      p.bedNumber.toLowerCase().includes(q) ||
      p.chartNumber.toLowerCase().includes(q) ||
      (p.diagnosis || '').toLowerCase().includes(q);
    if (showDischarged) return p.status === 'Discharged' && matchSearch;
    return stillHere(p) && matchSearch;
  });
  const sortedPatients = [...filteredPatients].sort((a, b) => {
    if (showDischarged) {
      const da = a.dischargeDate || a.admissionDate || '';
      const db = b.dischargeDate || b.admissionDate || '';
      return db.localeCompare(da) || byBed(a, b);
    }
    const v = sortBy === 'bed' ? byBed(a, b)
      : sortBy === 'admission' ? (a.admissionDate || '').localeCompare(b.admissionDate || '') || byBed(a, b)
      : ((STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9)) || byBed(a, b);
    return sortAsc ? v : -v;
  });

  const dischargedCount = patients.filter(p => p.status === 'Discharged').length;
  const activeCount = patients.filter(stillHere).length;

  // 三個主畫面 + 臨床指引（疊在上面的全頁，不切換主畫面）。sidebar 與 topbar 的下拉共用這張表。
  const currentView = showSchedule ? 'schedule' : showDischarged ? 'discharged' : 'list';
  const NAV = [
    { key: 'list', label: '病患列表', icon: <Users className="w-4 h-4 shrink-0" />, count: activeCount, hint: '住院中', tone: 'sage' },
    { key: 'schedule', label: '今日排程', icon: <ClipboardList className="w-4 h-4 shrink-0" />, hint: '手術與待辦', tone: 'clinical' },
    { key: 'discharged', label: '出院清單', icon: <DoorOpen className="w-4 h-4 shrink-0" />, count: dischargedCount, hint: '依月份查看', tone: 'clay' },
    { key: 'guide', label: '臨床指引', icon: <Stethoscope className="w-4 h-4 shrink-0" />, overlay: true, hint: 'NCCN 頭頸部', tone: 'blush' },
  ] as { key: string; label: string; icon: React.ReactNode; count?: number; overlay?: boolean; hint: string; tone: string }[];
  const goNav = (key: string) => {
    setNavOpen(false);
    setShowSidebar(false);
    if (key === 'guide') return setShowGuide(true);
    setSelectedPatientId(null);
    setShowSchedule(key === 'schedule');
    setShowDischarged(key === 'discharged');
    setIsEditMode(false);
  };

  const handleUpdatePatient = async (updatedPatient: Patient) => {
    if (!user) return;
    if (isDevUser) {
      updateDevPatients(prev => prev.map(p => (p.id === updatedPatient.id ? updatedPatient : p)));
      return;
    }
    try {
      const patientRef = doc(db, 'patients', updatedPatient.id);

      const {
        name, bedNumber, age, gender, chartNumber,
        admissionDate, diagnosis, status, dailyChecks,
        medications, labTests, examinations, briefing,
        opDate, opProcedure,
      } = updatedPatient;

      // Firestore rejects undefined values — strip them via JSON round-trip
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const clean = (v: any) => JSON.parse(JSON.stringify(v));

      // 只寫入 firestore.rules 允許的欄位，避免 Missing or insufficient permissions
      await updateDoc(patientRef, {
        name, bedNumber, age, gender, chartNumber,
        admissionDate, diagnosis, status,
        briefing: briefing ?? '',
        opDate: opDate ?? '',
        opProcedure: opProcedure ?? '',
        dailyChecks: clean(dailyChecks || []),
        medications: clean(medications || []),
        labTests: clean(labTests || []),
        examinations: clean(examinations || []),
        updatedAt: serverTimestamp()
      });
    } catch (error) {
      console.error("Error updating patient:", error);
      alert(`儲存失敗：${error instanceof Error ? error.message : String(error)}`);
    }
  };

  // 清單上直接改狀態，不用進病患內頁
  const handleStatusChange = async (patient: Patient, status: Patient['status']) => {
    setStatusPick(null);
    if (status === patient.status) return;
    // 先開 UI 再寫入：await updateDoc 要等 server ack，接著開彈窗會卡好幾百毫秒
    // 準出院就順手問預計出院日，不確定可以取消不填
    if (status === 'Discharge Pending') {
      setDischargePlan({ id: patient.id, name: patient.name, date: patient.dischargeDate || '' });
    }
    // 出院的留在清單上到下次重整，另外給一條可復原的提示
    if (status === 'Discharged') {
      setUndoStatus({ id: patient.id, name: patient.name, prev: patient.status });
      setJustDischarged(s => new Set(s).add(patient.id));
    }
    // 不再準備出院了，原本排的出院日就沒意義，一起清掉；轉為已出院若尚無出院日則自動帶入今日
    const clearDate = patient.dischargeDate && status !== 'Discharge Pending' && status !== 'Discharged';
    const autoDischargeDate = status === 'Discharged' && !patient.dischargeDate ? format(new Date(), 'yyyy-MM-dd') : '';
    if (isDevUser) {
      updateDevPatients(prev =>
        prev.map(p => (p.id === patient.id ? {
          ...p,
          status,
          ...(clearDate ? { dischargeDate: '' } : {}),
          ...(autoDischargeDate ? { dischargeDate: autoDischargeDate } : {}),
        } : p))
      );
      return;
    }
    try {
      await updateDoc(doc(db, 'patients', patient.id), {
        status,
        ...(clearDate ? { dischargeDate: '' } : {}),
        ...(autoDischargeDate ? { dischargeDate: autoDischargeDate } : {}),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      console.error("Error updating status:", error);
      alert('狀態更新失敗，請稍後再試。');
    }
  };

  // date 傳 '' 就是刪掉出院日
  const handleDischargeDate = async (date: string) => {
    if (!dischargePlan) return;
    const { id } = dischargePlan;
    setDischargePlan(null);   // 同上，不要等寫入回來才關窗
    if (isDevUser) {
      updateDevPatients(prev => prev.map(p => (p.id === id ? { ...p, dischargeDate: date } : p)));
      return;
    }
    try {
      await updateDoc(doc(db, 'patients', id), { dischargeDate: date, updatedAt: serverTimestamp() });
    } catch (error) {
      console.error("Error setting discharge date:", error);
      alert('出院日儲存失敗，請稍後再試。');
    }
  };

  const handleUndoStatus = async () => {
    if (!undoStatus) return;
    if (isDevUser) {
      const target = undoStatus;
      updateDevPatients(prev => prev.map(p => (p.id === target.id ? { ...p, status: target.prev } : p)));
      setUndoStatus(null);
      return;
    }
    try {
      await updateDoc(doc(db, 'patients', undoStatus.id), { status: undoStatus.prev, updatedAt: serverTimestamp() });
      setUndoStatus(null);
    } catch (error) {
      console.error("Error undoing status:", error);
      alert('復原失敗，請稍後再試。');
    }
  };

  // 抓一位病患的院內詳情並寫回。合併以「抓完當下」的資料為準，只寫臨床欄位，不會蓋掉期間改的待辦／交班。
  const syncPatientDetail = async (
    patientId: string,
    query: { chartNumber: string; vsn?: string; idNo?: string; division?: string },
    baseline: DetailBaseline,
    isCancelled: () => boolean = () => false,
  ) => {
    const { chartNumber, ...opts } = query;
    const detail = await fetchHisPatientDetail(loadHisConfig().baseUrl, chartNumber, opts);
    const latest = patientsRef.current.find(p => p.id === patientId);
    if (isCancelled() || !latest) return detail;   // 已撤銷或病患已刪除，不寫回
    const merged = mergeDetail(latest, detail, baseline);
    if (isDevUser) {
      updateDevPatients(prev => prev.map(p => (p.id === patientId ? mergeDetail(p, detail, baseline) : p)));
    } else {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const clean = (v: any) => JSON.parse(JSON.stringify(v));
      await updateDoc(doc(db, 'patients', patientId), {
        diagnosis: merged.diagnosis,
        opDate: merged.opDate ?? '',
        opProcedure: merged.opProcedure ?? '',
        medications: clean(merged.medications || []),
        labTests: clean(merged.labTests || []),
        examinations: clean(merged.examinations || []),
        updatedAt: serverTimestamp(),
      });
    }
    const now = new Date().toISOString();
    const nursing = detail.nursing ? { nursing: { ...detail.nursing, fetchedAt: now } } : {};
    savePatientSyncMeta(patientId, { hisSyncedAt: now, ...nursing });
    if (detail.nursing) savePatientSyncMeta(`chart:${chartNumber}`, nursing);
    lastPatientSyncAt.current.set(patientId, Date.now());
    return detail;
  };

  // 單一病患手動或自動同步院內資料（問題清單診斷、現在用藥、檢驗、檢查）
  const handleSyncPatientFromHis = async (patient: Patient, silent = false) => {
    if (!user || !patient.chartNumber) {
      if (!silent) alert('此病患沒有病歷號，無法同步院內資料。');
      return;
    }
    setSyncingPatientId(patient.id);
    try {
      const detail = await syncPatientDetail(
        patient.id,
        { chartNumber: patient.chartNumber, division: loadHisConfig().division },
        baselineOf(patient),
      );
      if (!silent) {
        alert(`已同步 ${patient.name}：診斷 ${detail.problems.length} 項、用藥 ${detail.medications.length} 項、檢驗 ${detail.labTests.length} 項、檢查 ${detail.examinations.length} 項`);
      }
    } catch (err: any) {
      if (!silent) alert(`同步失敗：${err?.message || '請確認 Tailscale 與院內伺服器狀態'}`);
    } finally {
      setSyncingPatientId(cur => (cur === patient.id ? null : cur));
    }
  };

  // 匯入後背景抓詳情。上一輪還沒抓完就再匯入時，未完成的接在新一輪後面，不會漏掉。
  const startDetailSync = (targets: DetailTarget[]) => {
    const leftover = [...(syncJob.current?.pending ?? [])]
      .filter(old => !targets.some(t => t.patientId === old.patientId));
    cancelDetailSync();
    const all = [...targets, ...leftover];
    if (all.length === 0) return;
    const job = { cancelled: false, pending: new Set(all) };
    syncJob.current = job;
    const startedAt = Date.now();
    const isCancelled = () => job.cancelled;
    const patch = (fn: (s: NonNullable<ImportResult['sync']>) => ImportResult['sync']) =>
      setImportResult(cur => (cur?.sync && !job.cancelled ? { ...cur, sync: fn(cur.sync) } : cur));
    setImportResult(cur => cur && { ...cur, sync: { total: all.length, done: 0, running: true, failed: [] } });
    runQueue(all, async ({ patientId, hp, baseline }) => {
      // 排隊期間點進該病患頁已自動同步過，不必再抓
      if ((lastPatientSyncAt.current.get(patientId) ?? 0) > startedAt) return;
      await syncPatientDetail(
        patientId,
        { chartNumber: hp.chartNumber, vsn: hp.vsn, idNo: hp.idNo, division: hp.division },
        baseline,
        isCancelled,
      );
    }, {
      isCancelled,
      onSettled: (t, ok) => {
        job.pending.delete(t);
        patch(s => ({ ...s, done: s.done + 1, failed: ok ? s.failed : [...s.failed, t] }));
      },
    }).then(() => {
      patch(s => ({ ...s, running: false }));
      if (syncJob.current === job) syncJob.current = null;
    });
  };

  // 每日早上 07:00 後首次進入系統時自動跳出「匯入」畫面並預載今日科別名單（當天關閉或匯入後不再重複跳出）。
  useEffect(() => {
    if (!user || isDevUser) return;
    const maybeOpenDailyImport = () => {
      const cfg = loadHisConfig();
      if (!cfg.dailyAutoSync) return;
      const now = new Date();
      const sevenAm = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 7, 0, 0, 0);
      if (now.getTime() < sevenAm.getTime()) return;
      const todayStr = format(now, 'yyyy-MM-dd');
      try {
        if (localStorage.getItem(DAILY_PROMPT_DATE_KEY) === todayStr) return;
        localStorage.setItem(DAILY_PROMPT_DATE_KEY, todayStr);
      } catch {
        return;
      }
      setAutoLoadImport(true);
      setShowImportModal(true);
    };
    const initTimer = setTimeout(maybeOpenDailyImport, 800);
    const onVisible = () => {
      if (document.visibilityState === 'visible') maybeOpenDailyImport();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(initTimer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [user, isDevUser]);

  // 進入病患內頁時，若開啟自動同步且超過 10 分鐘未同步，自動背景拉取該病患最新診斷/用藥/檢驗/檢查
  useEffect(() => {
    if (!user || isDevUser || !selectedPatientId) return;
    const cfg = loadHisConfig();
    if (!cfg.autoSync) return;
    const pt = patients.find(p => p.id === selectedPatientId);
    if (!pt || !pt.chartNumber || pt.status === 'Discharged') return;
    const last = lastPatientSyncAt.current.get(pt.id) || 0;
    if (Date.now() - last < 10 * 60 * 1000) return;
    handleSyncPatientFromHis(pt, true);
  }, [selectedPatientId, user]);

  const handleDeletePatient = async (id: string) => {
    if (!user) return;
    if (confirm('確定要刪除這位病患嗎？這是不能復原的。')) {
      if (isDevUser) {
        updateDevPatients(prev => prev.filter(p => p.id !== id));
        setSelectedPatientId(null);
        return;
      }
      try {
        await deleteDoc(doc(db, 'patients', id));
        setSelectedPatientId(null);
      } catch (error) {
        console.error("Error deleting patient:", error);
      }
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const exitEditMode = () => {
    setIsEditMode(false);
    setSelectedIds(new Set());
  };

  const handleBatchDelete = async () => {
    if (!user || selectedIds.size === 0) return;
    if (!confirm(`確定要刪除選取的 ${selectedIds.size} 位病患？此操作無法復原。`)) return;
    if (isDevUser) {
      const ids = new Set(selectedIds);
      updateDevPatients(prev => prev.filter(p => !ids.has(p.id)));
      setSelectedIds(new Set());
      setIsEditMode(false);
      return;
    }
    try {
      const batch = writeBatch(db);
      selectedIds.forEach(id => batch.delete(doc(db, 'patients', id)));
      await batch.commit();
      setSelectedIds(new Set());
      setIsEditMode(false);
    } catch (error) {
      console.error("Error batch deleting:", error);
    }
  };

  const handleAddPatient = async (newPatientData: Omit<Patient, 'id'>) => {
    if (!user) return;
    if (isDevUser) {
      const created: Patient = {
        ...newPatientData,
        id: `demo-${Date.now().toString(36)}`,
      };
      updateDevPatients(prev => [created, ...prev]);
      setShowAddForm(false);
      return;
    }
    try {
      const patientsRef = collection(db, 'patients');
      const newDocRef = doc(patientsRef);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const clean = (v: any) => JSON.parse(JSON.stringify(v));
      await setDoc(newDocRef, {
        ...clean({ ...newPatientData, id: newDocRef.id, ownerId: user.uid }),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setShowAddForm(false);
    } catch (error) {
      console.error("Error adding patient:", error);
      alert('新增失敗，請稍後再試。');
    }
  };

  const handleBatchImport = async (importedPatients: Patient[], isFullList = false, detailRows: HisInpatient[] = []) => {
    if (!user) return;
    try {
      // 只比對在院病患：已出院的同病歷號 = 再次入院，開新的一筆，舊住院紀錄留在出院清單
      const activePatients = patients.filter(p => p.status !== 'Discharged');
      const existingChartNos = new Set(activePatients.map(p => p.chartNumber));
      const toImport = importedPatients.filter(p => !existingChartNos.has(p.chartNumber));
      const skipped = importedPatients.length - toImport.length;

      // 截圖／完整清單：在院但沒出現在清單裡的，視為已出院
      // 沒病歷號的病患不比對（手動新增的可能留空），避免誤判出院
      const importedChartNos = new Set(importedPatients.map(p => p.chartNumber));
      const toDischarge = isFullList
        ? activePatients.filter(p => p.chartNumber && !importedChartNos.has(p.chartNumber))
        : [];

      // 同一病歷號但床號不同 = 換床，直接更新原本那筆，不要開新病患
      const rowByChartNo = new Map(importedPatients.filter(p => p.chartNumber).map(p => [p.chartNumber, p]));
      const toMove = activePatients
        .filter(p => p.chartNumber)
        .map(p => ({ patient: p, bedNumber: rowByChartNo.get(p.chartNumber)?.bedNumber }))
        .filter((m): m is { patient: Patient; bedNumber: string } => !!m.bedNumber && m.bedNumber !== m.patient.bedNumber);

      // 二線標註有變的既有病患（截圖匯入沒有這項資訊，secondLine 為 undefined，不動既有值）
      const toMark = activePatients
        .filter(p => p.chartNumber)
        .map(p => ({ id: p.id, prev: p.secondLine ?? '', secondLine: rowByChartNo.get(p.chartNumber)?.secondLine }))
        .filter((m): m is { id: string; prev: string; secondLine: string } => m.secondLine !== undefined && m.secondLine !== m.prev);

      if (toDischarge.length > 0 &&
          !confirm(`以下 ${toDischarge.length} 位病患未出現在此清單中，將標記為出院：\n\n${toDischarge.map(p => `${p.bedNumber} ${p.name}`).join('\n')}`)) {
        return;
      }

      const todayStr = format(new Date(), 'yyyy-MM-dd');
      const importedIds: string[] = [];
      let note: string | undefined;

      if (isDevUser) {
        const newItems = toImport.map((patient, idx) => {
          const id = `demo-imp-${Date.now().toString(36)}-${idx}`;
          importedIds.push(id);
          return { ...patient, id };
        });
        const dischargeIds = new Set(toDischarge.map(p => p.id));
        const moveMap = new Map<string, string>(toMove.map(m => [m.patient.id, m.bedNumber] as const));
        const markMap = new Map<string, string>(toMark.map(m => [m.id, m.secondLine] as const));
        updateDevPatients(prev => [
          ...newItems,
          ...prev.map(p => ({
            ...p,
            ...(dischargeIds.has(p.id) ? { status: 'Discharged' as const, dischargeDate: p.dischargeDate || todayStr } : {}),
            ...(moveMap.has(p.id) ? { bedNumber: moveMap.get(p.id)! } : {}),
            ...(markMap.has(p.id) ? { secondLine: markMap.get(p.id)! } : {}),
          })),
        ]);
      } else {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const clean = (v: any) => JSON.parse(JSON.stringify(v));
        const batch = writeBatch(db);
        const patientsCol = collection(db, 'patients');
        for (const patient of toImport) {
          const newDocRef = doc(patientsCol);
          importedIds.push(newDocRef.id);
          batch.set(newDocRef, {
            ...clean(patient),
            id: newDocRef.id,
            ownerId: user.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          });
        }
        toDischarge.forEach(p =>
          batch.update(doc(db, 'patients', p.id), {
            status: 'Discharged',
            dischargeDate: p.dischargeDate || todayStr,
            updatedAt: serverTimestamp(),
          })
        );
        toMove.forEach(m =>
          batch.update(doc(db, 'patients', m.patient.id), { bedNumber: m.bedNumber, updatedAt: serverTimestamp() })
        );
        await batch.commit();
        // 獨立一批：firestore.rules 還沒部署 secondLine 時只有標註失敗，不拖累匯入本身
        if (toMark.length > 0) {
          try {
            const markBatch = writeBatch(db);
            toMark.forEach(m => markBatch.update(doc(db, 'patients', m.id), { secondLine: m.secondLine, updatedAt: serverTimestamp() }));
            await markBatch.commit();
          } catch (error) {
            console.error('Error saving secondLine:', error);
            note = '既有病患的二線標註未存入，請確認 Firestore 規則已部署';
          }
        }
      }

      const summary = [
        toImport.length > 0 && `新增\u00a0${toImport.length}`,
        toMove.length > 0 && `換床\u00a0${toMove.length}`,
        toDischarge.length > 0 && `出院\u00a0${toDischarge.length}`,
      ].filter(Boolean).join('・') || `名單無變動（${skipped} 位已在院）`;
      setImportResult({
        summary,
        note,
        undo: {
          addedIds: importedIds,
          discharged: toDischarge.map(p => ({ id: p.id, status: p.status, dischargeDate: p.dischargeDate ?? '' })),
          moved: toMove.map(m => ({ id: m.patient.id, bedNumber: m.patient.bedNumber })),
        },
      });
      setShowImportModal(false);
      setAutoLoadImport(false);

      // 新病患優先，已在院的排後面
      const rowOf = new Map(detailRows.filter(r => r.chartNumber).map(r => [r.chartNumber, r]));
      startDetailSync([
        ...toImport.map((p, i) => ({ ...p, id: importedIds[i] })),
        ...activePatients,
      ].flatMap(p => {
        const hp = p.chartNumber ? rowOf.get(p.chartNumber) : undefined;
        return hp ? [{ patientId: p.id, hp, baseline: baselineOf(p) }] : [];
      }));
    } catch (error) {
      console.error("Error batch importing:", error);
      alert(`匯入失敗：${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const handleUndoImport = async () => {
    if (!importResult) return;
    cancelDetailSync();
    // 匯入後已被刪掉的不處理，否則整批會失敗
    const exists = new Set(patientsRef.current.map(p => p.id));
    const added = importResult.undo.addedIds.filter(id => exists.has(id));
    const restore = new Map<string, Partial<Patient>>();
    importResult.undo.discharged.forEach(({ id, status, dischargeDate }) => restore.set(id, { status, dischargeDate }));
    importResult.undo.moved.forEach(({ id, bedNumber }) => restore.set(id, { ...restore.get(id), bedNumber }));
    try {
      if (isDevUser) {
        updateDevPatients(prev => prev
          .filter(p => !added.includes(p.id))
          .map(p => ({ ...p, ...restore.get(p.id) })));
      } else {
        const batch = writeBatch(db);
        added.forEach(id => batch.delete(doc(db, 'patients', id)));
        restore.forEach((fields, id) => {
          if (exists.has(id)) batch.update(doc(db, 'patients', id), { ...fields, updatedAt: serverTimestamp() });
        });
        await batch.commit();
      }
      setImportResult(null);
    } catch (error) {
      console.error("Error undoing import:", error);
      setImportResult(cur => cur && { ...cur, sync: undefined });
      alert('撤銷失敗，請稍後再試。');
    }
  };

  if (authLoading) {
    return (
      <div className="h-screen flex items-center justify-center bg-natural-50">
        <Loader2 className="w-8 h-8 text-sage-500 animate-spin" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="h-dvh flex flex-col items-center justify-center bg-natural-50 p-6">
        <div className="max-w-sm w-full bg-white p-8 sm:p-10 rounded-2xl border border-natural-200 text-center">
          <img
            src={appIconSrc}
            alt="Vitas"
            className="w-20 h-20 rounded-[22%] shadow-md ring-1 ring-black/5 mx-auto mb-5"
          />
          <h1 className="text-2xl font-bold text-natural-900 mb-2 tracking-tight">Vitas 查房</h1>
          <p className="text-natural-400 mb-8 text-xs">
            病房查房與病患追蹤
          </p>
          <button 
            onClick={loginWithGoogle}
            className="w-full flex items-center justify-center gap-3 bg-white border border-natural-200 text-natural-700 py-3 rounded-xl text-sm font-bold hover:bg-natural-50 transition-colors hover:border-sage-400 group"
          >
            <LogIn className="w-4 h-4 text-natural-400 group-hover:text-sage-600 transition-colors" />
            使用 Google 帳號登入
          </button>
          {import.meta.env.DEV && (
            <button
              onClick={handleDevLogin}
              className="mt-2.5 w-full flex items-center justify-center gap-2 bg-sage-50 border border-sage-200 text-sage-700 py-2.5 rounded-xl text-xs font-bold hover:bg-sage-100 transition-colors"
            >
              本機測試帳號（假資料）
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="h-dvh bg-natural-50 overflow-hidden font-sans text-natural-600">
      {/* Main Content */}
      <main className="h-full flex flex-col overflow-hidden relative">
        <header className="h-14 sm:h-15 bg-chrome border-b border-natural-200/70 px-2.5 sm:px-6 flex items-center gap-2 sm:gap-4 justify-between shrink-0 z-10">
          {/* Left: menu + nav context（病患內頁時右側動作靠右） */}
          <div className={`flex items-center gap-1 sm:gap-3 ${selectedPatientId ? 'flex-1 min-w-0' : 'shrink-0'}`}>
            <button
              onClick={() => setShowSidebar(true)}
              className="p-2 rounded-lg text-natural-400 hover:text-natural-700 hover:bg-natural-100 transition-colors"
            >
              <Menu className="w-4 h-4" />
            </button>
            {selectedPatientId ? (
              <>
                <button
                  onClick={() => setSelectedPatientId(null)}
                  className="flex items-center gap-1 text-xs font-bold uppercase tracking-widest text-natural-400 hover:text-sage-600 group transition-colors"
                >
                  <ChevronRight className="w-4 h-4 rotate-180 group-hover:-translate-x-0.5 transition-transform" />
                  <span className="hidden sm:inline">返回</span>
                </button>
                <span className="text-natural-200 mx-2 sm:mx-3">|</span>
                <button
                  onClick={() => setShowPatientSwitcher(true)}
                  className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-natural-400 hover:text-sage-600 transition-colors"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">切換</span>
                </button>

                <div className="flex items-center gap-0.5 ml-auto">
                  {selectedPatient && (
                    <button
                      onClick={() => handleSyncPatientFromHis(selectedPatient, false)}
                      disabled={syncingPatientId === selectedPatient.id}
                      title="從醫院系統同步診斷、手術、用藥、檢驗與檢查"
                      className="p-2 rounded-lg text-natural-400 hover:text-sage-600 hover:bg-natural-100 transition-colors disabled:opacity-50"
                    >
                      <RefreshCw className={`w-4 h-4 ${syncingPatientId === selectedPatient.id ? 'animate-spin text-sage-600' : ''}`} />
                    </button>
                  )}
                  <button
                    onClick={() => handleDeletePatient(selectedPatientId)}
                    title="刪除病患"
                    tabIndex={editHeader ? 0 : -1}
                    className={`rounded-lg text-natural-400 hover:text-terracotta-500 hover:bg-terracotta-50 overflow-hidden transition-all duration-200 ease-out ${
                      editHeader ? 'w-8 h-8 flex items-center justify-center opacity-100 scale-100' : 'w-0 h-8 opacity-0 scale-90 pointer-events-none'
                    }`}
                  >
                    <Trash2 className="w-4 h-4 shrink-0" />
                  </button>
                  <button
                    onClick={() => setEditHeader(e => !e)}
                    title={editHeader ? '完成編輯' : '編輯基本資料'}
                    className={`flex items-center justify-center gap-1 rounded-lg transition-all duration-200 ease-out whitespace-nowrap ${
                      editHeader
                        ? 'bg-sage-500 hover:bg-sage-600 text-white px-2.5 h-8 text-xs font-bold shadow-xs ml-1'
                        : 'w-8 h-8 text-natural-400 hover:text-sage-600 hover:bg-natural-100'
                    }`}
                  >
                    {editHeader ? (
                      <>
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        完成
                      </>
                    ) : (
                      <Pencil className="w-4 h-4 shrink-0" />
                    )}
                  </button>
                </div>
              </>
            ) : (
              /* 功能名稱本身就是切換入口，不用先開 sidebar */
              <div className="relative">
                <button
                  onClick={() => setNavOpen(v => !v)}
                  className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-natural-500 hover:text-sage-600 transition-colors"
                >
                  {NAV.find(n => n.key === currentView)!.label}
                  {!showSchedule && (
                    <span className="text-[10px] text-natural-300">{showDischarged ? dischargedCount : activeCount}</span>
                  )}
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform ${navOpen ? 'rotate-180' : ''}`} />
                </button>
                {navOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setNavOpen(false)} />
                    <motion.div
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="absolute top-full left-0 mt-2 glass-surface rounded-xl border border-natural-200/80 overflow-hidden z-50 min-w-40"
                    >
                      {NAV.map(n => (
                        <button
                          key={n.key}
                          onClick={() => goNav(n.key)}
                          className={`w-full flex items-center gap-3 px-4 py-2.5 text-xs font-bold text-left transition-colors ${
                            n.key === currentView ? 'bg-sage-50 text-sage-700' : 'text-natural-600 hover:bg-natural-50'
                          }`}
                        >
                          {n.icon}
                          {n.label}
                          {n.count !== undefined && <span className="ml-auto text-[10px] text-natural-300">{n.count}</span>}
                        </button>
                      ))}
                    </motion.div>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Right: actions（病患內頁不需要，全部收起）。搜尋列先收起來，沒在用 */}
          <div className={`flex items-center gap-3 sm:gap-5 min-w-0 flex-1 justify-end ${selectedPatientId ? 'hidden' : ''}`}>
            {!selectedPatientId && !showSchedule && (
              <button
                onClick={() => setShowSort(s => !s)}
                title="排序"
                className={`p-2 rounded-lg transition-colors shrink-0 ${
                  showSort ? 'bg-sage-100 text-sage-700' : 'text-natural-400 hover:text-natural-700 hover:bg-natural-100'
                }`}
              >
                <ArrowUpDown className="w-4 h-4" />
              </button>
            )}
            {!selectedPatientId && !showSchedule && (
              <button
                onClick={() => (isEditMode ? exitEditMode() : setIsEditMode(true))}
                title={isEditMode ? '完成' : '編輯'}
                className={`p-2 rounded-lg transition-colors shrink-0 ${
                  isEditMode ? 'bg-sage-100 text-sage-700' : 'text-natural-400 hover:text-natural-700 hover:bg-natural-100'
                }`}
              >
                <Pencil className="w-4 h-4" />
              </button>
            )}
            {/* 手動新增收進匯入彈窗裡，日常都是醫院系統／截圖匯入 */}
            <button
              onClick={() => { setAutoLoadImport(false); setShowImportModal(true); }}
              title="匯入"
              className="flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-lg text-xs font-bold bg-sage-100 text-sage-800 hover:bg-sage-200/80 transition-colors shrink-0"
            >
              <FileUp className="w-4 h-4" /><span className="hidden sm:inline">匯入</span>
            </button>
          </div>
        </header>

        <AnimatePresence>
          {isEditMode && !selectedPatientId && !showSchedule && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="shrink-0 overflow-hidden bg-natural-100 text-natural-700 border-b border-natural-200"
            >
              <div className="px-3 sm:px-6 py-2 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-3 whitespace-nowrap">
                  <button
                    onClick={() => {
                      const allIds = new Set(filteredPatients.map(p => p.id));
                      const allSelected = filteredPatients.length > 0 && filteredPatients.every(p => selectedIds.has(p.id));
                      setSelectedIds(allSelected ? new Set() : allIds);
                    }}
                    className="font-bold text-natural-700 hover:text-sage-700 transition-colors"
                  >
                    {filteredPatients.length > 0 && filteredPatients.every(p => selectedIds.has(p.id)) ? '取消全選' : '全選'}
                  </button>
                  <span className="text-natural-300">|</span>
                  <span className="text-natural-500">
                    已選 <span className="text-natural-900 font-bold tabular-nums">{selectedIds.size}</span> 位
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0 whitespace-nowrap">
                  <button
                    onClick={handleBatchDelete}
                    disabled={selectedIds.size === 0}
                    className="flex items-center gap-1.5 bg-terracotta-500 hover:bg-terracotta-600 disabled:bg-natural-200 disabled:text-natural-400 disabled:cursor-not-allowed text-white px-3 py-1.5 rounded-lg text-xs font-bold transition-all"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    刪除
                  </button>
                  <button
                    onClick={exitEditMode}
                    className="px-2.5 py-1.5 rounded-lg text-sage-700 hover:bg-sage-100 font-bold transition-colors"
                  >
                    完成
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {showAddForm && (
          <PatientForm 
            onSubmit={handleAddPatient} 
            onCancel={() => setShowAddForm(false)} 
          />
        )}

        {showImportModal && (
          <ImportModal
            onImport={handleBatchImport}
            onCancel={() => { setShowImportModal(false); setAutoLoadImport(false); }}
            onManualAdd={() => { setShowImportModal(false); setAutoLoadImport(false); setShowAddForm(true); }}
            autoLoadHis={autoLoadImport}
            existingChartNumbers={new Set(patients.filter(p => p.status !== 'Discharged' && p.chartNumber).map(p => p.chartNumber))}
          />
        )}

        <AnimatePresence>
          {importResult && (
            <ImportToast
              key="import-toast"
              summary={importResult.summary}
              note={importResult.note}
              sync={importResult.sync && {
                ...importResult.sync,
                failedNames: importResult.sync.failed.map(t => t.hp.name),
              }}
              onUndo={(importResult.undo.addedIds.length + importResult.undo.discharged.length + importResult.undo.moved.length) > 0 ? handleUndoImport : undefined}
              onRetry={() => startDetailSync(importResult.sync?.failed ?? [])}
              onClose={() => setImportResult(null)}
            />
          )}

          {undoStatus && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="mx-3 sm:mx-8 mt-4 flex items-center justify-between bg-clay-50 border border-clay-200 rounded-xl px-5 py-3 text-sm"
            >
              <span className="text-clay-800 font-medium">已將 {undoStatus.name} 標記為出院</span>
              <div className="flex items-center gap-3">
                <button
                  onClick={handleUndoStatus}
                  className="text-xs font-bold text-terracotta-600 hover:text-terracotta-800 transition-colors"
                >
                  復原
                </button>
                <button
                  onClick={() => setUndoStatus(null)}
                  className="text-natural-400 hover:text-natural-600 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </motion.div>
          )}

        </AnimatePresence>

        {statusPick && (
          <div className="fixed inset-0 bg-natural-900/30 backdrop-blur-xs z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setStatusPick(null)}>
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
              onClick={(e) => e.stopPropagation()}
              className="modal-surface w-full max-w-sm rounded-t-2xl sm:rounded-2xl border border-natural-200/80 overflow-hidden"
            >
              <div className="sm:hidden flex justify-center pt-2.5 pb-0.5">
                <span className="w-9 h-1 rounded-full bg-natural-200" />
              </div>
              <div className="px-4 py-3 border-b border-natural-100 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Activity className="w-4 h-4 text-sage-600 shrink-0" />
                  <h3 className="text-sm font-bold text-natural-900">變更狀態</h3>
                </div>
                <span className="text-xs font-bold text-natural-400 truncate max-w-[160px]">{statusPick.patient.name}</span>
              </div>
              <div className="p-2.5 space-y-1">
                {STATUS_VALUES.map(s => (
                  <button
                    key={s}
                    onClick={() => setStatusPick({ ...statusPick, sel: s })}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-bold transition-colors ${
                      s === statusPick.sel ? 'bg-sage-50 text-sage-800' : 'text-natural-600 hover:bg-natural-50'
                    }`}
                  >
                    <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${STATUS_TONE[s].dot}`} />
                    {STATUS_TONE[s].label}
                    {s === statusPick.sel && <Check className="w-4 h-4 ml-auto text-sage-600" />}
                  </button>
                ))}
              </div>
              <div className="px-4 py-3 border-t border-natural-100 flex items-center justify-between gap-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                <button
                  onClick={() => setStatusPick(null)}
                  className="px-4 py-2 rounded-xl text-natural-500 font-bold text-xs hover:text-natural-700 hover:bg-natural-100 transition-colors"
                >
                  取消
                </button>
                <button
                  onClick={() => handleStatusChange(statusPick.patient, statusPick.sel)}
                  className="bg-sage-500 text-white px-5 py-2 rounded-xl font-bold text-xs hover:bg-sage-600 transition-colors"
                >
                  確定
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {dischargePlan && (
          <div className="fixed inset-0 bg-natural-900/30 backdrop-blur-xs z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setDischargePlan(null)}>
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
              onClick={(e) => e.stopPropagation()}
              className="modal-surface w-full max-w-sm rounded-t-2xl sm:rounded-2xl border border-natural-200/80 overflow-hidden"
            >
              <div className="sm:hidden flex justify-center pt-2.5 pb-0.5">
                <span className="w-9 h-1 rounded-full bg-natural-200" />
              </div>
              <div className="px-4 py-3 border-b border-natural-100 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <DoorOpen className="w-4 h-4 text-clinical-600 shrink-0" />
                  <h3 className="text-sm font-bold text-natural-900">預計出院日</h3>
                </div>
                <span className="text-xs font-bold text-natural-400 truncate max-w-[160px]">{dischargePlan.name}</span>
              </div>
              <div className="p-4">
                <input
                  type="date"
                  autoFocus
                  value={dischargePlan.date}
                  onChange={(e) => setDischargePlan({ ...dischargePlan, date: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-natural-200 bg-natural-50 text-sm font-bold text-natural-800 outline-hidden focus:ring-2 focus:ring-sage-500/20 focus:border-sage-500 transition-all"
                />
              </div>
              <div className="px-4 py-3 border-t border-natural-100 flex justify-between items-center gap-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                <button
                  onClick={() => handleDischargeDate('')}
                  title="清除預計出院日"
                  aria-label="清除"
                  className="p-2 rounded-xl text-terracotta-500 hover:bg-terracotta-50 hover:text-terracotta-700 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setDischargePlan(null)}
                    className="px-4 py-2 rounded-xl text-natural-500 font-bold text-xs hover:text-natural-700 hover:bg-natural-100 transition-colors"
                  >
                    取消
                  </button>
                  <button
                    onClick={() => handleDischargeDate(dischargePlan.date)}
                    disabled={!dischargePlan.date}
                    className="bg-sage-500 text-white px-5 py-2 rounded-xl font-bold text-xs hover:bg-sage-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    儲存
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto overscroll-y-contain bg-chrome p-0 sm:p-6 lg:p-8">
          <AnimatePresence mode="wait">
            {!selectedPatientId && showSchedule ? (
              <motion.div
                key="schedule"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="min-h-full flex flex-col"
              >
                <TodaySchedule
                  patients={patients}
                  onSelect={setSelectedPatientId}
                  onUpdate={handleUpdatePatient}
                  tab={scheduleTab}
                  onTabChange={setScheduleTab}
                />
              </motion.div>
            ) : !selectedPatientId ? (
              <motion.div
                key="list"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="max-w-4xl mx-auto min-h-full sm:min-h-0 flex flex-col"
              >
                {/* 排序列：獨立在清單上方，由 topbar 的按鈕展開（出院清單固定依出院月份由新到舊） */}
                {showSort && !showDischarged && (
                  <div className="flex items-center gap-1 px-3 sm:px-1 py-2 border-b border-natural-100 sm:border-b-0">
                    {([['bed', '床號排序', <Hash key="i" className="w-4 h-4" />],
                       ['status', '狀態排序', <Activity key="i" className="w-4 h-4" />],
                       ['admission', '住院日排序', <Clock key="i" className="w-4 h-4" />]] as const).map(([key, label, icon]) => (
                      <button
                        key={key}
                        onClick={() => setSortBy(key)}
                        title={label}
                        className={`p-1.5 rounded-lg transition-colors ${
                          sortBy === key ? 'bg-sage-100 text-sage-700' : 'text-natural-300 hover:text-natural-600'
                        }`}
                      >
                        {icon}
                      </button>
                    ))}
                    <button
                      onClick={() => setSortAsc(a => !a)}
                      title={sortAsc ? '正序' : '倒序'}
                      className="p-1.5 rounded-lg text-natural-400 hover:text-sage-600 transition-colors ml-1"
                    >
                      {sortAsc ? <ArrowDown className="w-4 h-4" /> : <ArrowUp className="w-4 h-4" />}
                    </button>
                  </div>
                )}

                {sortedPatients.length === 0 ? (
                  <div className="bg-white flex-1 sm:flex-none sm:rounded-2xl sm:border sm:border-natural-200 py-20 text-center">
                    <Users className="w-10 h-10 text-natural-200 mx-auto mb-3" />
                    <p className="text-natural-400 font-bold uppercase tracking-widest text-xs">尚無病患資料</p>
                  </div>
                ) : showDischarged ? (
                  (() => {
                    const groups: { key: string; label: string; items: Patient[] }[] = [];
                    const groupMap = new Map<string, { key: string; label: string; items: Patient[] }>();
                    for (const p of sortedPatients) {
                      const ym = (p.dischargeDate || '').slice(0, 7);
                      const key = /^\d{4}-\d{2}$/.test(ym) ? ym : 'unknown';
                      let g = groupMap.get(key);
                      if (!g) {
                        const label = key === 'unknown'
                          ? '未填出院日'
                          : `${key.slice(0, 4)} 年 ${Number(key.slice(5, 7))} 月`;
                        g = { key, label, items: [] };
                        groupMap.set(key, g);
                        groups.push(g);
                      }
                      g.items.push(p);
                    }
                    const defaultOpenKey = groups[0]?.key || '';
                    const forceExpandAll = searchTerm.trim().length > 0;
                    const isMonthOpen = (key: string) =>
                      forceExpandAll
                        ? true
                        : openDischargeMonths !== null
                          ? openDischargeMonths.has(key)
                          : key === defaultOpenKey;
                    const toggleMonth = (key: string) => {
                      setOpenDischargeMonths(prev => {
                        const next = new Set(prev ?? (defaultOpenKey ? [defaultOpenKey] : []));
                        next.has(key) ? next.delete(key) : next.add(key);
                        return next;
                      });
                    };

                    return (
                      <div className="bg-white flex-1 sm:flex-none sm:rounded-2xl sm:border sm:border-natural-200 overflow-hidden">
                        {groups.map((g, gi) => {
                          const open = isMonthOpen(g.key);
                          return (
                            <div key={g.key} className={gi > 0 ? 'border-t border-natural-200/80' : ''}>
                              <button
                                type="button"
                                onClick={() => toggleMonth(g.key)}
                                className="w-full flex items-center justify-between px-4 sm:px-6 py-2.5 bg-natural-50/70 hover:bg-natural-100/70 transition-colors text-left"
                              >
                                <span className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-natural-600">
                                  {open ? <ChevronDown className="w-3.5 h-3.5 text-natural-400" /> : <ChevronRight className="w-3.5 h-3.5 text-natural-400" />}
                                  <span>{g.label}</span>
                                </span>
                                <span className="text-[11px] font-mono text-natural-400 tabular-nums">{g.items.length} 位</span>
                              </button>
                              {open && (
                                <div className="divide-y divide-natural-100">
                                  {g.items.map(patient => {
                                    const isSelected = selectedIds.has(patient.id);
                                    const dDate = patient.dischargeDate ? patient.dischargeDate.slice(5).replace('-', '/') : '—';
                                    const primaryDx = splitDiagnosisProblems(patient.diagnosis, patient.problems).primary || '—';
                                    return (
                                      <div
                                        key={patient.id}
                                        onClick={() => (isEditMode ? toggleSelect(patient.id) : setSelectedPatientId(patient.id))}
                                        className={`flex items-center gap-2.5 sm:gap-3 px-4 sm:px-6 py-2.5 cursor-pointer transition-colors ${
                                          isEditMode && isSelected ? 'bg-terracotta-50/70' : 'hover:bg-natural-50/70'
                                        }`}
                                      >
                                        {isEditMode && (
                                          <div className={`w-4.5 h-4.5 rounded-full border-2 flex items-center justify-center shrink-0 transition-all ${
                                            isSelected ? 'bg-terracotta-500 border-terracotta-500' : 'border-natural-300'
                                          }`}>
                                            {isSelected && <Check className="w-3 h-3 text-white" strokeWidth={3} />}
                                          </div>
                                        )}
                                        <span className="w-11 shrink-0 font-mono text-xs text-natural-400 tabular-nums">
                                          {dDate}
                                        </span>
                                        <span className={`text-sm font-bold shrink-0 truncate max-w-[5.5rem] ${GENDER_TEXT[patient.gender] ?? GENDER_TEXT.Other}`}>
                                          {patient.name}
                                        </span>
                                        <span className="font-mono text-xs text-natural-400 shrink-0 tabular-nums">
                                          {patient.chartNumber || '—'}
                                        </span>
                                        <span className="text-xs text-natural-500 truncate flex-1 min-w-0">
                                          {primaryDx}
                                        </span>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()
                ) : (
                  <div className="bg-white flex-1 sm:flex-none sm:rounded-2xl sm:border sm:border-natural-200 overflow-hidden">
                    {sortedPatients.map((patient, i) => {
                      const isSelected = selectedIds.has(patient.id);
                      const ward = wardOf(patient.bedNumber);
                      const newWard = i === 0 || ward !== wardOf(sortedPatients[i - 1].bedNumber);
                      const nextNewWard = i === sortedPatients.length - 1 || ward !== wardOf(sortedPatients[i + 1].bedNumber);
                      const status = STATUS_TONE[patient.status] ?? STATUS_TONE.Discharged;
                      const opDay = patient.opDate ? new Date(patient.opDate + 'T00:00') : null;
                      const pod = opDay && !isNaN(opDay.getTime())
                        ? differenceInCalendarDays(new Date(), opDay)
                        : null;
                      const opLabel = pod === null ? null
                        : pod <= 0 ? relDay(patient.opDate!)
                        : `POD ${pod}`;
                      return (
                        <React.Fragment key={patient.id}>
                          {newWard && (
                            <div className="flex items-center gap-3 px-4 sm:px-6 pt-3 pb-1">
                              <span className="h-px flex-1 bg-natural-200" />
                              <span className="text-[10px] font-bold uppercase tracking-widest text-natural-400">{ward}</span>
                              <span className="h-px flex-1 bg-natural-200" />
                            </div>
                          )}
                          <div
                            onClick={isEditMode ? () => toggleSelect(patient.id) : undefined}
                            className={`flex items-center gap-2.5 sm:gap-3 px-4 sm:px-6 py-3 sm:py-3.5 transition-colors ${
                              nextNewWard ? '' : 'border-b border-natural-100'
                            } ${
                              isEditMode ? `cursor-pointer ${isSelected ? 'bg-terracotta-50/70' : 'hover:bg-natural-50'}` : 'hover:bg-natural-50/60'
                            }`}
                          >
                            {isEditMode && (
                              <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-all ${
                                isSelected ? 'bg-terracotta-500 border-terracotta-500' : 'border-natural-300'
                              }`}>
                                {isSelected && <Check className="w-3 h-3 text-white" strokeWidth={3} />}
                              </div>
                            )}
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2.5">
                                {/* 床號 = 唯一色塊錨點（承載狀態色） */}
                                <button
                                  disabled={isEditMode}
                                  onClick={() => setStatusPick({ patient, sel: patient.status })}
                                  title={`${status.label}（點擊變更）`}
                                  className={`relative px-2 py-0.5 rounded-md border text-xs font-mono font-bold uppercase tracking-wider shrink-0 min-w-16 text-center whitespace-nowrap transition-colors disabled:pointer-events-none ${status.chip}`}
                                >
                                  {patient.bedNumber}
                                  {hasTodo(patient) && (
                                    <span
                                      title="有未完成的待辦"
                                      className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-terracotta-500 ring-2 ring-[var(--surface)]"
                                    />
                                  )}
                                </button>
                                <button
                                  disabled={isEditMode}
                                  onClick={() => setSelectedPatientId(patient.id)}
                                  className="flex-1 min-w-0 text-left disabled:pointer-events-none"
                                >
                                  <div className="flex items-center gap-2">
                                    <span className={`text-[15px] font-bold leading-snug truncate ${GENDER_TEXT[patient.gender] ?? GENDER_TEXT.Other}`}>
                                      {patient.name}
                                    </span>
                                    <span className="text-xs text-natural-400 leading-none tabular-nums shrink-0">{patient.age}</span>
                                    {patient.secondLine && (
                                      <span
                                        title={`二線病患，主責醫師：${patient.secondLine}`}
                                        className="shrink-0 px-1.5 py-0.5 rounded border border-clay-200 bg-clay-50 text-[10px] font-bold text-clay-700 leading-none whitespace-nowrap"
                                      >
                                        二線・{patient.secondLine}
                                      </span>
                                    )}
                                  </div>
                                </button>
                                {/* 去膠囊化：純語意色文字呈現出院日與 POD */}
                                <div className="shrink-0 flex items-center gap-2.5">
                                  {patient.dischargeDate && (
                                    <button
                                      disabled={isEditMode}
                                      onClick={() => setDischargePlan({ id: patient.id, name: patient.name, date: patient.dischargeDate! })}
                                      className="inline-flex items-center gap-0.5 text-clinical-600 text-[11px] font-bold leading-none tabular-nums whitespace-nowrap hover:text-clinical-800 disabled:pointer-events-none"
                                      title={`預計出院日 ${patient.dischargeDate}（點擊修改）`}
                                    >
                                      <DoorOpen className="w-3 h-3 shrink-0" />
                                      <span>{relDay(patient.dischargeDate)}</span>
                                    </button>
                                  )}
                                  {opLabel && (
                                    <span
                                      className={`inline-flex items-center gap-0.5 text-[11px] font-mono font-bold leading-none tabular-nums whitespace-nowrap ${
                                        pod! <= 0 ? 'text-clay-700' : 'text-clay-500'
                                      }`}
                                      title={`手術日 ${patient.opDate}${patient.opProcedure ? `：${patient.opProcedure}` : ''}`}
                                    >
                                      {pod! <= 0 && <Scissors className="w-3 h-3 shrink-0" />}
                                      <span>{opLabel}</span>
                                    </span>
                                  )}
                                </div>
                              </div>
                              <button
                                disabled={isEditMode}
                                onClick={() => setSelectedPatientId(patient.id)}
                                className="block w-full text-left disabled:pointer-events-none"
                              >
                                <p className="text-xs text-natural-500 truncate mt-1">{splitDiagnosisProblems(patient.diagnosis, patient.problems).primary || '—'}</p>
                              </button>
                            </div>
                          </div>
                        </React.Fragment>
                      );
                    })}
                  </div>
                )}
              </motion.div>
            ) : selectedPatient ? (
              <motion.div
                key="details"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="max-w-6xl mx-auto min-h-full sm:min-h-0 flex flex-col"
              >
                <PatientDetails
                  patient={selectedPatient}
                  onUpdate={handleUpdatePatient}
                  onStatusChange={handleStatusChange}
                  onDelete={handleDeletePatient}
                  editHeader={editHeader}
                  jsonOpen={jsonOpen}
                  onOpenJson={() => setJsonOpen(true)}
                  onCloseJson={() => setJsonOpen(false)}
                  otherStays={otherStays}
                  onOpenStay={setSelectedPatientId}
                />
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>

        {showGuide && (
          <Suspense fallback={<div role="status" className="fixed inset-0 z-50 flex items-center justify-center bg-natural-50"><Loader2 className="w-6 h-6 text-sage-500 animate-spin" /></div>}>
            <GuidelineView uid={isDevUser ? null : user.uid} onClose={() => setShowGuide(false)} />
          </Suspense>
        )}

        {/* 選單：全頁毛玻璃＋卡片，與 Pheluna（DS）、Rixvia（HMSS）的設定頁同一套 */}
        <AnimatePresence>
          {showSidebar && (
            <motion.div
              key="menu-panel"
              role="dialog"
              aria-modal="true"
              aria-labelledby="menu-title"
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 24 }}
              transition={{ type: 'spring', damping: 32, stiffness: 300 }}
              className="fixed inset-0 z-50 flex flex-col menu-backdrop pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
            >
              <div className="shrink-0 border-b border-natural-200/70">
                <div className="max-w-md mx-auto px-4 py-4 flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <img
                      src={iconStyle === 'mascot' ? `${import.meta.env.BASE_URL}splash.webp` : appIconSrc}
                      alt=""
                      className={`w-9 h-9 shrink-0 ${iconStyle === 'mascot' ? 'rounded-full' : 'rounded-[22%]'}`}
                    />
                    <div>
                      <h2 id="menu-title" className="text-base font-bold leading-tight text-natural-900">選單</h2>
                      <p className="text-[11px] text-natural-500">Vitas</p>
                    </div>
                  </div>
                  <button
                    onClick={() => setShowSidebar(false)}
                    aria-label="關閉選單"
                    className="p-2 rounded-full text-natural-500 hover:bg-natural-200/60 transition-colors"
                  >
                    <X className="w-[18px] h-[18px]" />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto">
                <div className="max-w-md mx-auto px-4 py-6 space-y-5">
                  {/* 帳號：一條橫的 */}
                  <div className="menu-card flex items-center gap-3 px-4 py-3">
                    {user.photoURL ? (
                      <img src={user.photoURL} alt="" referrerPolicy="no-referrer" className="w-10 h-10 rounded-full shrink-0 object-cover" />
                    ) : (
                      <span className="w-10 h-10 rounded-full bg-sage-100 flex items-center justify-center font-bold text-sage-700 text-sm shrink-0">
                        {user.displayName?.charAt(0) || 'D'}
                      </span>
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-natural-900 truncate">{user.displayName || 'Doctor'}</p>
                      <p className="text-[11px] text-natural-500 truncate">
                        {isDevUser ? '本機測試（不會同步）' : (user.email || '')}
                      </p>
                    </div>
                    <button onClick={handleLogout} className="text-xs font-bold text-terracotta-600 hover:underline shrink-0">
                      登出
                    </button>
                  </div>

                  {/* 功能頁：兩兩並排的卡片，各有自己的顏色，目前所在頁加外框 */}
                  <div className="grid grid-cols-2 gap-3">
                    {NAV.map(n => {
                      const active = !selectedPatientId && !n.overlay && n.key === currentView;
                      return (
                        <button
                          key={n.key}
                          onClick={() => goNav(n.key)}
                          aria-current={active ? 'page' : undefined}
                          className="menu-card menu-card-btn p-4 text-left"
                          style={{ '--tone': `var(--color-${n.tone}-500)`, '--tone-ink': `var(--color-${n.tone}-600)` } as React.CSSProperties}
                        >
                          <span className="flex items-center justify-between">
                            <span className="menu-icon">{n.icon}</span>
                            {n.count !== undefined && (
                              <span className="text-xl font-bold leading-none tabular-nums text-natural-900">{n.count}</span>
                            )}
                          </span>
                          <span className="block text-sm font-bold mt-3 text-natural-900">{n.label}</span>
                          <span className="block text-[11px] mt-1 text-natural-500">{n.hint}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* 外觀、重新整理：一組分隔列表 */}
                  <div className="menu-card divide-y divide-natural-200/70">
                    <div className="flex items-center justify-between gap-3 px-4 py-3">
                      <span className="text-sm font-bold text-natural-900">外觀</span>
                      <div className="relative w-28 h-10 p-1 rounded-xl flex items-center gap-1 bg-natural-100 border border-natural-200">
                        <span
                          aria-hidden
                          className="absolute top-1 bottom-1 left-1 w-[calc(50%-6px)] rounded-lg menu-thumb shadow-sm transition-transform duration-300"
                          style={{ transform: darkMode ? 'translateX(calc(100% + 4px))' : 'none' }}
                        />
                        <button
                          onClick={() => setDarkMode(false)}
                          aria-label="淺色"
                          aria-pressed={!darkMode}
                          className={`relative flex-1 h-full flex items-center justify-center ${darkMode ? 'text-natural-400' : 'text-clay-600'}`}
                        >
                          <Sun className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => setDarkMode(true)}
                          aria-label="深色"
                          aria-pressed={darkMode}
                          className={`relative flex-1 h-full flex items-center justify-center ${darkMode ? 'text-sage-700' : 'text-natural-400'}`}
                        >
                          <Moon className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-3 px-4 py-3">
                      <span className="text-sm font-bold text-natural-900">圖示風格</span>
                      <div className="relative w-44 h-10 p-1 rounded-xl flex items-center gap-1 bg-natural-100 border border-natural-200">
                        <span
                          aria-hidden
                          className="absolute top-1 bottom-1 left-1 w-[calc(50%-6px)] rounded-lg menu-thumb shadow-sm transition-transform duration-300"
                          style={{ transform: iconStyle === 'mascot' ? 'translateX(calc(100% + 4px))' : 'none' }}
                        />
                        {([['pro', '原始', 'pwa-192x192.png'], ['mascot', '醫療姬', 'mascot-192x192.png']] as const).map(([style, label, file]) => (
                          <button
                            key={style}
                            onClick={() => chooseIconStyle(style)}
                            aria-pressed={iconStyle === style}
                            className={`relative flex-1 h-full flex items-center justify-center gap-1.5 text-xs ${iconStyle === style ? 'font-bold text-natural-900' : 'text-natural-500'}`}
                          >
                            <img src={`${import.meta.env.BASE_URL}icons/${file}?v=3`} alt="" className="w-4 h-4 rounded-[22%] shrink-0" />
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                    {iconGuidePlatform && (
                      <button
                        onClick={() => setShowIconGuide(true)}
                        aria-haspopup="dialog"
                        className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left"
                      >
                        <span className="text-sm font-bold text-natural-900">{iconGuidePlatform === 'windows' ? '更換 App 圖示' : '更換主畫面圖示'}</span>
                        <ChevronRight className="w-4 h-4 text-natural-400 shrink-0" />
                      </button>
                    )}
                    <div className="flex items-center justify-between gap-3 px-4 py-3">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-natural-900">重新整理</p>
                        <p className="text-[11px] text-natural-500 truncate">畫面怪怪的或想抓最新版本時用</p>
                      </div>
                      <button
                        onClick={() => window.location.reload()}
                        className="flex items-center gap-1.5 px-3 h-8 rounded-full shrink-0 bg-sage-100 text-sage-700 hover:bg-sage-200 text-xs font-bold transition-colors"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        重新整理
                      </button>
                    </div>
                    {isDevUser && (
                      <div className="flex items-center justify-between gap-3 px-4 py-3">
                        <span className="text-sm font-bold text-natural-900">本機假資料</span>
                        <button
                          onClick={handleDevReset}
                          className="flex items-center gap-1.5 px-3 h-8 rounded-full shrink-0 bg-sage-100 text-sage-700 hover:bg-sage-200 text-xs font-bold transition-colors"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          重設假資料
                        </button>
                      </div>
                    )}
                  </div>

                  <p className="text-center text-[10px] font-mono text-natural-500">Vitas v{__APP_VERSION__}</p>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {showIconGuide && iconGuidePlatform && (
          <HomeIconGuide
            platform={iconGuidePlatform}
            iconStyle={iconStyle}
            iconSrc={appIconSrc}
            onClose={() => setShowIconGuide(false)}
            onLater={() => { localStorage.setItem('ent_list_icon_guide_off', '1'); setShowIconGuide(false); }}
          />
        )}

        <AnimatePresence>
          {showPatientSwitcher && (
            <>
              <div className="fixed inset-0 bg-natural-900/25 backdrop-blur-[1px] z-40" onClick={() => setShowPatientSwitcher(false)} />
              <motion.div
                initial={{ x: -288 }}
                animate={{ x: 0 }}
                exit={{ x: -288 }}
                transition={{ type: 'spring', stiffness: 420, damping: 36 }}
                className="fixed top-0 left-0 bottom-0 w-72 glass-chrome border-r border-natural-200/80 z-50 flex flex-col"
              >
                <div className="h-14 sm:h-15 px-4 border-b border-natural-200/70 flex items-center justify-between shrink-0">
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-sage-600 shrink-0" />
                    <p className="text-sm font-bold text-natural-900 tracking-tight">切換病患</p>
                  </div>
                  <button
                    onClick={() => setShowPatientSwitcher(false)}
                    aria-label="關閉"
                    className="p-1.5 -mr-1 rounded-lg text-natural-400 hover:text-natural-700 hover:bg-natural-100 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto px-2 py-2 space-y-0.5">
                  {/* 用主頁同一份排序結果，順序才一致；床號色票／病房分隔線也跟主頁一致 */}
                  {sortedPatients.map((patient, i) => {
                    const ward = wardOf(patient.bedNumber);
                    const newWard = i === 0 || ward !== wardOf(sortedPatients[i - 1].bedNumber);
                    const status = STATUS_TONE[patient.status] ?? STATUS_TONE.Discharged;
                    // 抽屜窄，badge 只留數字／日期，標題寫全稱
                    const opDay = patient.opDate ? new Date(patient.opDate + 'T00:00') : null;
                    const pod = opDay && !isNaN(opDay.getTime())
                      ? differenceInCalendarDays(new Date(), opDay)
                      : null;
                    return (
                    <React.Fragment key={patient.id}>
                    {newWard && (
                      <div className="flex items-center gap-3 px-2.5 pt-2.5 pb-1">
                        <span className="h-px flex-1 bg-natural-200" />
                        <span className="text-[10px] font-bold uppercase tracking-widest text-natural-400">{ward}</span>
                        <span className="h-px flex-1 bg-natural-200" />
                      </div>
                    )}
                    <button
                      onClick={() => { setSelectedPatientId(patient.id); setShowPatientSwitcher(false); }}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2.5 rounded-xl text-left transition-colors ${
                        patient.id === selectedPatientId ? 'bg-white shadow-2xs' : 'hover:bg-white/60'
                      }`}
                    >
                      <span
                        title={status.label}
                        className={`px-2 py-0.5 rounded-md border text-xs font-mono font-bold uppercase tracking-wider shrink-0 min-w-16 text-center whitespace-nowrap ${status.chip}`}
                      >
                        {patient.bedNumber}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className={`text-sm font-bold leading-snug truncate ${GENDER_TEXT[patient.gender] ?? GENDER_TEXT.Other}`}>{patient.name}</span>
                          <span className="text-xs text-natural-400 leading-none tabular-nums shrink-0">{patient.age}</span>
                        </div>
                        <p className="text-xs text-natural-500 truncate mt-0.5">{splitDiagnosisProblems(patient.diagnosis, patient.problems).primary || '—'}</p>
                      </div>
                      <div className="flex flex-col items-end gap-0.5 shrink-0">
                        {patient.dischargeDate && (
                          <span
                            title={`預計出院日 ${patient.dischargeDate}`}
                            className="inline-flex items-center gap-0.5 text-clinical-600 text-[10px] font-bold leading-none tabular-nums whitespace-nowrap"
                          >
                            <DoorOpen className="w-2.5 h-2.5 shrink-0" />
                            <span>{relDay(patient.dischargeDate)}</span>
                          </span>
                        )}
                        {pod !== null && (
                          <span
                            title={pod <= 0 ? `手術日 ${patient.opDate}` : `POD ${pod}`}
                            className={`inline-flex items-center gap-0.5 text-[10px] font-mono font-bold leading-none tabular-nums whitespace-nowrap ${
                              pod <= 0 ? 'text-clay-700' : 'text-clay-500'
                            }`}
                          >
                            {pod <= 0 && <Scissors className="w-2.5 h-2.5 shrink-0" />}
                            <span>{pod <= 0 ? relDay(patient.opDate!) : `POD ${pod}`}</span>
                          </span>
                        )}
                      </div>
                    </button>
                    </React.Fragment>
                    );
                  })}
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>

      </main>
    </div>
  );
}
