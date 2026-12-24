import React, { useState, useRef, useEffect } from 'react';
import {
  ClipboardList,
  DoorOpen,
  FileText,
  Plus,
  Clock,
  Trash2,
  X,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Copy,
  Check as CheckIcon,
  Pill,
  FlaskConical,
  Scan,
  Scissors,
  Ban,
  Edit3,
  History,
  GripVertical,
  Sparkles,
  Loader2,
  ListChecks,
  RefreshCw,
  MoreHorizontal,
} from 'lucide-react';
import { Medication, LabTest, Examination } from '../types';
import {
  loadHisConfig,
  generateHisBriefing,
  fetchHisNursingVitals,
  HisNursingData,
  splitDiagnosisProblems,
  extractBriefingMarkdown,
  extractBriefingDiagnosis,
  applyAiDiagnosisToPatient,
  computeClinicalDataHash,
  loadPatientSyncMeta,
  savePatientSyncMeta,
  normalizeLabName,
  normalizeLabCategory,
} from '../services/hisService';
import { motion, AnimatePresence, Reorder, useDragControls } from 'motion/react';
import { Patient, ENTChecklist, STATUS_TONE, GENDER_TEXT, relDay, asText } from '../types';
import Markdown from './Markdown';
import { allTodos, dayOf, isBlankCheck, normalizeNotes } from '../todos';
import { EXAM_CATEGORIES, ExamCategory, examCategory } from '../exams';
import { format, differenceInCalendarDays, startOfWeek, addDays } from 'date-fns';
// 「複製 Prompt」直接給 repo 根目錄那份 briefing prompt 本體（會產交班報告 + JSON）。
// 用 ?raw 讀檔而非在這裡複製一份，規格才只有一個來源，改 md 就生效。
import BRIEFING_PROMPT_BODY from '../../ENT_ward_round_briefing_prompt.md?raw';
// 縮寫與習慣表獨立一檔，方便使用者自己增修；複製時接在 prompt 最後面
import ABBREVIATIONS from '../../ENT_abbreviations.md?raw';
const BRIEFING_PROMPT = `${BRIEFING_PROMPT_BODY.trimEnd()}\n\n${ABBREVIATIONS.trim()}\n`;

// 交班報告與匯入 JSON 的分隔標記，與 ENT_ward_round_briefing_prompt.md 一致
const BRIEFING_SENTINEL = '===IMPORT-JSON===';

// 院內 AI 常在報告前面加上安全聲明或「以下為查房報告：」之類的開場白。
// 報告一律從【病患摘要】起算，之前的東西全部丟掉。
// 新版 prompt 第一段是「交班」，舊版是「病患摘要」，兩種都認
const stripPreamble = (md: string) => {
  const i = md.search(/(^|\n)\s*(#+\s*交班|#*\s*病患摘要)/);
  return i > 0 ? md.slice(i).trimStart() : md;
};

// 分頁。badge 為右上角的提醒（數字或符號），回傳 0/'' 就不顯示。
// label 只當 tooltip/aria 用；tab 本身只顯示 icon + 右上角提醒
const TABS: { key: string; label: string; icon: React.ReactNode; badge?: (p: Patient) => number | string; tone?: string }[] = [
  {
    key: 'briefing', label: '交班', icon: <FileText className="w-4 h-4" />,
    // 交班報告沒打就用與「檢驗異常」同一支紅色提醒
    badge: p => (p.briefing ? '' : '!'),
    tone: 'bg-terracotta-500 text-white',
  },
  { key: 'med', label: '用藥（使用中）', icon: <Pill className="w-4 h-4" /> },
  {
    key: 'lab', label: '檢驗（異常）', icon: <FlaskConical className="w-4 h-4" />,
    badge: p => (p.labTests || []).filter(l => l.isAbnormal).length,
    tone: 'bg-terracotta-500 text-white',
  },
  {
    key: 'exam', label: '檢查（待結果）', icon: <Scan className="w-4 h-4" />,
    badge: p => (p.examinations || []).filter(e => e.status === 'pending').length,
    tone: 'bg-clay-600 text-white',
  },
  {
    key: 'rounds', label: 'Daily Round', icon: <ClipboardList className="w-4 h-4" />,
    // 只提醒還沒勾掉的待辦，不是紀錄筆數。
    // 排在未來的（先寫下明天要做的事）不算進來，否則紅字會從今天就一直亮著。
    badge: p => allTodos(p.dailyChecks || [])
      .filter(t => !t.note.completed && t.day <= format(new Date(), 'yyyy-MM-dd') && t.note.text.trim()).length,
    tone: 'bg-terracotta-500 text-white',
  },
];

const LAB_CATEGORIES = ['CBC/DC', '生化', '凝血', '電解質', '尿液', '培養', '其他'] as const;

const STATUS_OPTIONS = [
  { value: 'Stable',            label: 'Stable',            triggerClass: 'bg-sage-50 text-sage-700 border-sage-200',                dotColor: 'bg-sage-500' },
  { value: 'Critical',          label: 'Critical',          triggerClass: 'bg-terracotta-50 text-terracotta-700 border-terracotta-200', dotColor: 'bg-terracotta-500' },
  { value: 'Discharge Pending', label: 'Discharge Pending', triggerClass: 'bg-clinical-50 text-clinical-700 border-clinical-100',     dotColor: 'bg-clinical-500' },
  { value: 'Discharged',        label: 'Discharged',        triggerClass: 'bg-natural-100 text-natural-500 border-natural-200',       dotColor: 'bg-natural-400' },
] as const;

type ConflictItem = {
  field: keyof Patient;
  label: string;
  oldValue: string;
  newValue: string;
  selected: 'old' | 'new';
};

// 比對診斷時忽略標點、空白與大小寫差異，只看實質字詞
const normalizeDx = (v: unknown) =>
  String(v ?? '').toLowerCase().replace(/[^a-z0-9一-鿿]/g, '');

const CONFLICT_FIELDS: { field: keyof Patient; label: string }[] = [
  { field: 'diagnosis', label: 'Diagnosis' },
  { field: 'status', label: 'Status' },
];

interface PatientDetailsProps {
  patient: Patient;
  onUpdate: (patient: Patient) => void;
  /** 改狀態走 App 那條：準出院會順手問預計出院日、出院會給復原提示 */
  onStatusChange: (patient: Patient, status: Patient['status']) => void;
  onDelete: (id: string) => void;
  /** 由 App topbar 切換基本資料原地編輯 */
  editHeader: boolean;
  jsonOpen: boolean;
  onOpenJson?: () => void;
  onCloseJson: () => void;
  /** 同病歷號的其他住院紀錄（App 算好傳進來），點了切到那一筆 */
  otherStays: Patient[];
  onOpenStay: (id: string) => void;
}

// 邊打邊存的文字欄位（自動換行撐高，長待辦不被裁切）。
// 值由本地持有，沒在編輯時才吃外部更新，避免中文選字被回程舊值蓋掉。
function LiveInput({ value, onChange, onEnter, autoFocus, className, placeholder }: {
  value: string; onChange: (v: string) => void; onEnter?: () => void;
  autoFocus?: boolean; className?: string; placeholder?: string;
}) {
  const [text, setText] = useState(value);
  const editing = useRef(false);
  useEffect(() => { if (!editing.current) setText(value); }, [value]);
  return (
    <textarea
      rows={1}
      value={text}
      placeholder={placeholder}
      className={`[field-sizing:content] resize-none overflow-hidden block ${className || ''}`}
      autoFocus={autoFocus}
      onFocus={() => { editing.current = true; }}
      onBlur={() => { editing.current = false; setText(value); }}
      onChange={e => { const v = e.target.value.replace(/\r?\n/g, ''); setText(v); onChange(v); }}
      onKeyDown={e => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
          e.preventDefault();
          if (text.trim()) onEnter?.();
        }
      }}
    />
  );
}

export default function PatientDetails({ patient, onUpdate, onStatusChange, onDelete, editHeader, jsonOpen, onOpenJson, onCloseJson, otherStays, onOpenStay }: PatientDetailsProps) {
  const [showStays, setShowStays] = useState(false);
  const [showProblems, setShowProblems] = useState(false);
  const [copiedProbIdx, setCopiedProbIdx] = useState<number | null>(null);
  useEffect(() => { setShowStays(false); setShowProblems(false); setCopiedProbIdx(null); }, [patient.id]);
  const { primary: primaryDiagnosis, all: allProblems } = splitDiagnosisProblems(patient.diagnosis, patient.problems);
  const [activeTab, setActiveTab] = useState('rounds');
  // 查房卡片內部：待辦／評估項目
  // 各分頁預設唯讀，按下鉛筆才露出編輯/刪除
  const [editData, setEditData] = useState(false);
  // 分頁共用的「哪一天」；檢驗/檢查是累積資料，不受它影響
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const [selectedDay, setSelectedDay] = useState(todayStr);
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date(), { weekStartsOn: 1 }));
  const [showWeek, setShowWeek] = useState(false);
  const [jsonText, setJsonText] = useState('');
  const [jsonError, setJsonError] = useState('');
  const [promptCopied, setPromptCopied] = useState(false);
  const [gmrGenerating, setGmrGenerating] = useState(false);
  const [briefingInlineError, setBriefingInlineError] = useState('');
  const readCachedNursing = () =>
    loadPatientSyncMeta(patient.id).nursing ||
    (patient.chartNumber ? loadPatientSyncMeta(`chart:${patient.chartNumber}`).nursing : undefined) ||
    null;
  const [nursing, setNursing] = useState<HisNursingData | null>(readCachedNursing);
  const [nursingLoading, setNursingLoading] = useState(false);

  useEffect(() => {
    setNursing(readCachedNursing());
  }, [patient.id, patient.chartNumber, patient.diagnosis, patient.medications?.length, patient.labTests?.length]);

  const handleRefreshNursing = async (silent = false) => {
    if (!patient.chartNumber) return;
    const cfg = loadHisConfig();
    setNursingLoading(true);
    try {
      const data = await fetchHisNursingVitals(cfg.baseUrl, patient.chartNumber, cfg.division || '330');
      const stamped: HisNursingData = { ...data, fetchedAt: new Date().toISOString() };
      setNursing(stamped);
      savePatientSyncMeta(patient.id, { nursing: stamped });
      savePatientSyncMeta(`chart:${patient.chartNumber}`, { nursing: stamped });
    } catch (err: any) {
      if (!silent) setBriefingInlineError(err?.message || '無法讀取生命徵象與引流量');
    } finally {
      setNursingLoading(false);
    }
  };

  const handleGenerateGmrBriefing = async () => {
    if (!patient.chartNumber && !jsonText.trim()) {
      setJsonError('此病患沒有病歷號，請先貼上補充病歷文字。');
      return;
    }
    const cfg = loadHisConfig();
    setGmrGenerating(true);
    setJsonError('');
    try {
      const res = await generateHisBriefing(cfg.baseUrl, {
        chartNumber: patient.chartNumber || '',
        division: cfg.division || '330',
        promptText: BRIEFING_PROMPT,
        extraNotes: jsonText.trim(),
      });
      if (!res.output?.trim()) {
        setJsonError('GMR 回傳空白內容，請稍後再試。');
      } else {
        setJsonText(res.output);
      }
    } catch (err: any) {
      setJsonError(err?.message || 'GMR 產生失敗');
    } finally {
      setGmrGenerating(false);
    }
  };

  const handleDirectGmrBriefing = async () => {
    if (!patient.chartNumber) {
      setBriefingInlineError('此病患沒有病歷號，請使用「貼上交班」手動匯入。');
      return;
    }
    const cfg = loadHisConfig();
    setGmrGenerating(true);
    setBriefingInlineError('');
    try {
      const res = await generateHisBriefing(cfg.baseUrl, {
        chartNumber: patient.chartNumber,
        division: cfg.division || '330',
        promptText: BRIEFING_PROMPT,
      });
      const md = extractBriefingMarkdown(res.output || '');
      const aiDx = extractBriefingDiagnosis(res.output || '');
      if (!md) {
        setBriefingInlineError('GMR 回傳空白內容，請稍後再試。');
      } else {
        const nextDiagnosis = aiDx
          ? applyAiDiagnosisToPatient(patient.diagnosis, patient.problems, aiDx)
          : patient.diagnosis;
        const nextPatient = {
          ...patient,
          briefing: md,
          ...(aiDx ? { diagnosis: nextDiagnosis } : {}),
        };
        savePatientSyncMeta(patient.id, {
          briefingUpdatedAt: new Date().toISOString(),
          briefingDataHash: computeClinicalDataHash(nextPatient),
          ...(aiDx ? { aiDiagnosis: aiDx } : {}),
        });
        onUpdate(nextPatient);
      }
    } catch (err: any) {
      setBriefingInlineError(err?.message || 'GMR 更新失敗，請確認 Tailscale 與院內伺服器狀態');
    } finally {
      setGmrGenerating(false);
    }
  };
  const [briefingCopied, setBriefingCopied] = useState(false);
  const [conflicts, setConflicts] = useState<ConflictItem[]>([]);
  const [pendingMerged, setPendingMerged] = useState<Patient | null>(null);
  const [checksInfo, setChecksInfo] = useState<{ added: number; updated: number } | null>(null);

  useEffect(() => { setEditData(false); setShowWeek(false); }, [activeTab, patient.id]);

  const selectedCheck = patient.dailyChecks.find(c => dayOf(c.date) === selectedDay);

  const goDay = (day: string) => {
    setSelectedDay(day);
    setWeekStart(startOfWeek(new Date(day + 'T00:00'), { weekStartsOn: 1 }));
  };
  const pickDay = (day: string) => {
    goDay(day);
    setShowWeek(false);
  };
  const shiftDay = (n: number) => goDay(format(addDays(new Date(selectedDay + 'T00:00'), n), 'yyyy-MM-dd'));

  // 選到的那天還沒有紀錄時，畫面上先給一張草稿卡：不寫進 dailyChecks，被改到才落地（見 updateCheck）
  const draftCheck: ENTChecklist = {
    id: `draft-${selectedDay}`,
    date: new Date(`${selectedDay}T${format(new Date(), 'HH:mm')}`).toISOString(),
    notes: [],
  };
  const shownCheck = selectedCheck ?? draftCheck;

  const todoItems = allTodos(patient.dailyChecks);


  // 手術當天 = POD 0；明天要開 = -1。用 T00:00 解析成當地午夜，跨時區不會差一天
  const opDay = patient.opDate ? new Date(patient.opDate + 'T00:00') : null;
  const pod = opDay && !isNaN(opDay.getTime())
    ? differenceInCalendarDays(new Date(), opDay)
    : null;
  // 還沒開的刀講 POD -3 很怪，改寫日期（今／明／後）＋剪刀，與主頁清單同一套
  const opLabel = pod === null ? null
    : pod <= 0 ? relDay(patient.opDate!)
    : `POD ${pod}`;

  const [localFields, setLocalFields] = useState({
    name: patient.name,
    bedNumber: patient.bedNumber,
    chartNumber: patient.chartNumber,
    age: patient.age ? String(patient.age) : '',
    admissionDate: patient.admissionDate,
    diagnosis: patient.diagnosis || '',
    opDate: patient.opDate || '',
    opProcedure: patient.opProcedure || '',
    dischargeDate: patient.dischargeDate || '',
  });

  useEffect(() => {
    setLocalFields({
      name: patient.name,
      bedNumber: patient.bedNumber,
      chartNumber: patient.chartNumber,
      age: patient.age ? String(patient.age) : '',
      admissionDate: patient.admissionDate,
      diagnosis: patient.diagnosis || '',
      opDate: patient.opDate || '',
      opProcedure: patient.opProcedure || '',
      dischargeDate: patient.dischargeDate || '',
    });
  }, [patient.id, patient.name, patient.bedNumber, patient.chartNumber, patient.age, patient.admissionDate, patient.diagnosis, patient.opDate, patient.opProcedure, patient.dischargeDate]);

  const handleLocalChange = (field: keyof typeof localFields, value: string) => {
    setLocalFields(prev => ({ ...prev, [field]: value }));
  };

  const syncField = (field: keyof Patient, value: any) => {
    if (patient[field] === value) return;
    onUpdate({ ...patient, [field]: value });
  };

  // 查房紀錄的唯一寫入點。改到草稿卡就順勢把它建成當天的紀錄。
  const updateCheck = (checkId: string, fn: (c: ENTChecklist) => ENTChecklist) => {
    const base = patient.dailyChecks.some(c => c.id === checkId)
      ? patient.dailyChecks
      : [...patient.dailyChecks, draftCheck];
    onUpdate({
      ...patient,
      // 正在編輯的那筆留著（剛按＋的待辦還沒打字），其餘空白紀錄順手清掉
      dailyChecks: base.map(c => (c.id === checkId ? fn(c) : c)).filter(c => c.id === checkId || !isBlankCheck(c)),
    });
  };

  const updateNotes = (checkId: string, fn: (notes: ENTChecklist['notes']) => ENTChecklist['notes']) =>
    updateCheck(checkId, c => ({ ...c, notes: fn(normalizeNotes(c.notes)) }));

  const handleToggleNoteCompletion = (checkId: string, index: number) =>
    updateNotes(checkId, notes => notes.map((n, i) => (i === index ? { ...n, completed: !n.completed } : n)));

  const handleReorderActiveTodos = (nextOrder: { checkId: string; idx: number }[]) => {
    // 寫入明確 order（0, 1, 2...），讓跨日期的未完成待辦也能自由拖曳到最頂端或最底端
    const orderMap = new Map<string, number>();
    nextOrder.forEach((item, pos) => orderMap.set(`${item.checkId}:${item.idx}`, pos));
    onUpdate({
      ...patient,
      dailyChecks: patient.dailyChecks.map(c => {
        const notes = normalizeNotes(c.notes);
        let changed = false;
        const updated = notes.map((n, i) => {
          const ord = orderMap.get(`${c.id}:${i}`);
          if (ord === undefined) return n;
          changed = true;
          return { ...n, order: ord };
        });
        return changed ? { ...c, notes: updated } : c;
      }),
    });
  };

  const handleUpdateNoteText = (checkId: string, index: number, text: string) =>
    updateNotes(checkId, notes => notes.map((n, i) => (i === index ? { ...n, text } : n)));

  const handleDeleteNote = (checkId: string, index: number) =>
    updateNotes(checkId, notes => notes.filter((_, i) => i !== index));

  // 新增一則空待辦並把游標移過去（打完字按 Enter 就是連續輸入下一則）
  const [focusNote, setFocusNote] = useState('');
  const addNote = (checkId: string) => {
    const at = normalizeNotes(patient.dailyChecks.find(c => c.id === checkId)?.notes).length;
    setFocusNote(`${checkId}-${at}`);
    updateNotes(checkId, notes => [...notes, { text: '', completed: false }]);
  };


  const closeJsonModal = () => {
    onCloseJson();
    setJsonText('');
    setJsonError('');
    setConflicts([]);
    setPendingMerged(null);
    setChecksInfo(null);
  };

  const handleJsonImport = () => {
    setJsonError('');

    // 交班報告整份貼上時：分隔標記之前是 markdown 原文，之後才是 JSON。
    // 找不到標記 = 貼的是純 JSON，行為與過去完全相同。
    const raw = jsonText.trim();
    const sentinelIdx = raw.indexOf(BRIEFING_SENTINEL);
    const briefing = sentinelIdx >= 0 ? stripPreamble(raw.slice(0, sentinelIdx).trim()) : '';
    // ponytail: 容錯 LLM 常自作主張加上的 ``` 圍欄
    const jsonPart = (sentinelIdx >= 0 ? raw.slice(sentinelIdx + BRIEFING_SENTINEL.length) : raw)
      .trim().replace(/^```(?:json)?\s*|\s*```$/g, '');

    let parsed: any;
    try {
      parsed = JSON.parse(jsonPart);
    } catch {
      // 院內 AI 輸出被截斷時 JSON 會壞在尾端，但人要讀的報告仍完整 → 至少把報告存下來
      if (briefing) {
        onUpdate({ ...patient, briefing });
        setJsonError('交班報告已儲存，但 JSON 解析失敗（可能被截斷），結構化資料未匯入。');
      } else {
        setJsonError('JSON 格式有誤，請確認內容完整（無多餘的 ```json 標記）。');
      }
      return;
    }

    // diagnosis 可能被 AI 輸出成 problem list 陣列 → 先壓平，後面 merge 與衝突比對才拿得到字串
    if (parsed && typeof parsed === 'object' && 'diagnosis' in parsed) parsed.diagnosis = asText(parsed.diagnosis);

    const allowed = [
      'name', 'bedNumber', 'chartNumber', 'age', 'gender', 'admissionDate',
      'diagnosis', 'status', 'opDate', 'opProcedure',
      'medications', 'labTests', 'examinations', 'dailyChecks',
    ] as const;

    const merged: Patient = { ...patient };
    let added = 0;
    let updated = 0;

    for (const key of allowed) {
      if (!(key in parsed) || parsed[key] === undefined) continue;
      if (key === 'dailyChecks' && Array.isArray(parsed.dailyChecks)) {
        // AI 不輸出 id，故以「日曆日」比對：同一天已有紀錄就覆寫，不再無限新增。
        const dayOf = (d: string) => (d || '').slice(0, 10);
        const existingMap = new Map(patient.dailyChecks.map(c => [c.id, c]));
        for (const c of parsed.dailyChecks) {
          const prev = (c.id && existingMap.get(c.id))
            || patient.dailyChecks.find(x => dayOf(x.date) === dayOf(c.date));
          if (prev) {
            updated++;
            // 覆寫該日全部評估欄位（未評估的項目就該消失），但匯入沒帶 notes 時保留原本手寫的
            existingMap.set(prev.id, { ...c, id: prev.id, notes: c.notes ?? prev.notes });
          } else {
            added++;
            const id = crypto.randomUUID();
            existingMap.set(id, { ...c, id });
          }
        }
        merged.dailyChecks = Array.from(existingMap.values());
      } else if ((key === 'medications' || key === 'labTests' || key === 'examinations') && Array.isArray(parsed[key])) {
        (merged as any)[key] = parsed[key].map((item: any) => ({
          ...item,
          id: item.id || crypto.randomUUID(),
          // labTests 的 status 不強求 AI 輸出，依有無 value 自動判定（與 saveLab 同一條規則）
          ...(key === 'labTests' && !item.status
            ? { status: String(item.value ?? '').trim() ? 'resulted' : 'pending' }
            : {}),
        }));
      } else {
        (merged as any)[key] = parsed[key];
      }
    }

    // 每次查房本就該覆蓋昨天的報告，故不納入 CONFLICT_FIELDS
    if (briefing) {
      merged.briefing = briefing;
      const importedAiDx = typeof parsed.diagnosis === 'string' ? parsed.diagnosis.trim() : '';
      savePatientSyncMeta(patient.id, {
        briefingUpdatedAt: new Date().toISOString(),
        briefingDataHash: computeClinicalDataHash(merged),
        ...(importedAiDx ? { aiDiagnosis: importedAiDx } : {}),
      });
    }

    // 用字漂移（標點、空白、大小寫）不算變化。診斷已錨定 progress note 的 problem list，
    // 正規化後仍不同 = problem list 真的改了，才值得攔下來問。
    for (const { field } of CONFLICT_FIELDS) {
      const incoming = parsed[field];
      const current = patient[field];
      if (incoming !== undefined && current && normalizeDx(current) === normalizeDx(incoming)) {
        (merged as any)[field] = current;   // 保留原本字串，避免每天被改寫
      }
    }

    const found: ConflictItem[] = CONFLICT_FIELDS
      .filter(({ field }) =>
        parsed[field] !== undefined &&
        patient[field] &&
        normalizeDx(patient[field]) !== normalizeDx(parsed[field])
      )
      .map(({ field, label }) => ({
        field, label,
        oldValue: String(patient[field]),
        newValue: String(parsed[field]),
        selected: 'new' as const,
      }));

    if (found.length === 0) {
      applyMerged(merged);
    } else {
      setConflicts(found);
      setPendingMerged(merged);
      setChecksInfo(added + updated > 0 ? { added, updated } : null);
    }
  };

  const applyMerged = (merged: Patient) => {
    onUpdate(merged);
    closeJsonModal();
  };

  const handleApplyResolution = () => {
    if (!pendingMerged) return;
    const resolved = { ...pendingMerged };
    for (const c of conflicts) {
      if (c.selected === 'old') (resolved as any)[c.field] = patient[c.field];
    }
    applyMerged(resolved);
  };

  // 新增資料一律預設在「目前選到的那天」
  const today = selectedDay;
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

  // Medications
  const [showMedModal, setShowMedModal] = useState(false);
  const [editingMedId, setEditingMedId] = useState<string | null>(null);
  const [medForm, setMedForm] = useState({ name: '', dose: '', frequency: '', route: '', startDate: today });
  const [stoppingMedId, setStoppingMedId] = useState<string | null>(null);
  const [stopReason, setStopReason] = useState('');
  const [showStoppedMeds, setShowStoppedMeds] = useState(false);

  const openAddMed = () => {
    setEditingMedId(null);
    setMedForm({ name: '', dose: '', frequency: '', route: '', startDate: today });
    setShowMedModal(true);
  };
  const openEditMed = (med: Medication) => {
    setEditingMedId(med.id);
    setMedForm({ name: med.name, dose: med.dose, frequency: med.frequency, route: med.route || '', startDate: med.startDate });
    setShowMedModal(true);
  };
  const saveMed = () => {
    if (!medForm.name.trim()) return;
    const meds = [...(patient.medications || [])];
    if (editingMedId) {
      const idx = meds.findIndex(m => m.id === editingMedId);
      if (idx >= 0) meds[idx] = { ...meds[idx], ...medForm };
    } else {
      meds.push({ id: uid(), ...medForm });
    }
    onUpdate({ ...patient, medications: meds });
    setShowMedModal(false);
  };
  const stopMed = () => {
    if (!stoppingMedId) return;
    const meds = (patient.medications || []).map(m =>
      m.id === stoppingMedId
        ? { ...m, endDate: today, stopReason: stopReason || undefined }
        : m
    );
    onUpdate({ ...patient, medications: meds });
    setStoppingMedId(null);
    setStopReason('');
  };
  // 某一天在用的藥＝已開始且尚未停用。用藥本身就是區間資料，不需要每天複製一份
  const medsOnDay = (day: string) =>
    (patient.medications || []).filter(m => (!m.startDate || m.startDate <= day) && (!m.endDate || m.endDate >= day));

  const deleteMed = (id: string, name: string) => {
    if (!window.confirm(`刪除用藥「${name}」？`)) return;
    onUpdate({ ...patient, medications: (patient.medications || []).filter(m => m.id !== id) });
  };

  // Lab tests
  const [showLabModal, setShowLabModal] = useState(false);
  const [editingLabId, setEditingLabId] = useState<string | null>(null);
  const emptyLabForm = { name: '', orderedDate: today, value: '', unit: '', referenceRange: '', isAbnormal: false, abnormalDir: '' as '' | 'H' | 'L', resultDate: '', category: 'CBC/DC' };
  const [labForm, setLabForm] = useState(emptyLabForm);
  const [showPendingOnly, setShowPendingOnly] = useState(false);

  const openAddLab = () => { setEditingLabId(null); setLabForm(emptyLabForm); setShowLabModal(true); };
  const openEditLab = (lab: LabTest) => {
    setEditingLabId(lab.id);
    setLabForm({ name: lab.name, orderedDate: lab.orderedDate, value: lab.value || '', unit: lab.unit || '', referenceRange: lab.referenceRange || '', isAbnormal: lab.isAbnormal || false, abnormalDir: lab.abnormalDir || '', resultDate: lab.resultDate || '', category: lab.category || '其他' });
    setShowLabModal(true);
  };
  const saveLab = () => {
    if (!labForm.name.trim()) return;
    const status: LabTest['status'] = labForm.value.trim() ? 'resulted' : 'pending';
    const labs = [...(patient.labTests || [])];
    if (editingLabId) {
      const idx = labs.findIndex(l => l.id === editingLabId);
      if (idx >= 0) labs[idx] = { ...labs[idx], ...labForm, status };
    } else {
      labs.push({ id: uid(), ...labForm, status });
    }
    onUpdate({ ...patient, labTests: labs });
    setShowLabModal(false);
  };
  const deleteLab = (id: string, name: string) => {
    if (!window.confirm(`刪除檢驗「${name}」？`)) return;
    onUpdate({ ...patient, labTests: (patient.labTests || []).filter(l => l.id !== id) });
  };

  // Examinations
  const [showExamModal, setShowExamModal] = useState(false);
  const [editingExamId, setEditingExamId] = useState<string | null>(null);
  const emptyExamForm = { name: '', orderedDate: today, status: 'pending' as Examination['status'], finding: '', category: '', isAbnormal: false };
  const [examForm, setExamForm] = useState(emptyExamForm);
  // 分類篩選：null = 全部
  const [examCat, setExamCat] = useState<ExamCategory | null>(null);

  const openAddExam = () => { setEditingExamId(null); setExamForm(emptyExamForm); setShowExamModal(true); };
  const openEditExam = (exam: Examination) => {
    setEditingExamId(exam.id);
    setExamForm({ name: exam.name, orderedDate: exam.orderedDate, status: exam.status, finding: exam.finding || '', category: exam.category || '', isAbnormal: exam.isAbnormal || false });
    setShowExamModal(true);
  };
  const saveExam = () => {
    if (!examForm.name.trim()) return;
    const exams = [...(patient.examinations || [])];
    if (editingExamId) {
      const idx = exams.findIndex(e => e.id === editingExamId);
      if (idx >= 0) exams[idx] = { ...exams[idx], ...examForm };
    } else {
      exams.push({ id: uid(), ...examForm });
    }
    onUpdate({ ...patient, examinations: exams });
    setShowExamModal(false);
  };
  const deleteExam = (id: string, name: string) => {
    if (!window.confirm(`刪除檢查「${name}」？`)) return;
    onUpdate({ ...patient, examinations: (patient.examinations || []).filter(e => e.id !== id) });
  };

  // 檢驗／檢查 單點高光 + 浮動選單（長按保留原生選字，桌面亦支援右鍵）
  type PopoverAnchor = { top: number; bottom: number; left: number; width: number };
  const [activeLabMenu, setActiveLabMenu] = useState<{
    lab: LabTest;
    displayName: string;
    cat: string;
    date: string;
    catItems: LabTest[];
    anchor: PopoverAnchor;
  } | null>(null);
  const [activeExamMenu, setActiveExamMenu] = useState<{
    exam: Examination;
    anchor: PopoverAnchor;
  } | null>(null);
  const [actionToast, setActionToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const examFindingRefs = useRef<Record<string, HTMLParagraphElement | null>>({});

  useEffect(() => {
    setActiveLabMenu(null);
    setActiveExamMenu(null);
  }, [patient.id, activeTab]);

  useEffect(() => {
    if (!activeLabMenu && !activeExamMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveLabMenu(null);
        setActiveExamMenu(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeLabMenu, activeExamMenu]);

  const showActionToast = (msg: string) => {
    setActionToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setActionToast(null), 1600);
  };

  const copyWithToast = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setActiveLabMenu(null);
    setActiveExamMenu(null);
    showActionToast(label);
  };

  const hasTextSelection = () => {
    try {
      return Boolean(window.getSelection()?.toString().trim());
    } catch {
      return false;
    }
  };

  const getAnchorFromEl = (el: HTMLElement): PopoverAnchor => {
    const r = el.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, left: r.left, width: r.width };
  };

  const getPopoverStyle = (anchor: PopoverAnchor, estWidth = 264, estHeight = 148): React.CSSProperties => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 390;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 844;
    const pad = 12;
    const w = Math.min(estWidth, vw - pad * 2);
    const centerX = anchor.left + anchor.width / 2;
    const left = Math.max(pad, Math.min(centerX - w / 2, vw - w - pad));
    const spaceBelow = vh - anchor.bottom - pad;
    const top = spaceBelow >= estHeight
      ? anchor.bottom + 8
      : Math.max(pad, anchor.top - estHeight - 8);
    return { top, left, width: w };
  };

  const formatSingleLabText = (lab: LabTest, displayName: string) => {
    const dt = lab.orderedDate.length >= 10 ? lab.orderedDate.slice(5).replace('-', '/') : lab.orderedDate;
    const val = lab.status === 'pending' ? 'pending' : (lab.value || '—');
    const unit = lab.unit ? ` ${lab.unit}` : '';
    const ref = lab.referenceRange ? ` (ref ${lab.referenceRange})` : '';
    return `${dt} ${displayName}: ${val}${unit}${ref}`;
  };

  const formatDayLabsText = (date: string) => {
    const dt = date.length >= 10 ? date.slice(5).replace('-', '/') : date;
    const items = (patient.labTests || []).filter(l => l.orderedDate === date);
    const parts = items.map(l => {
      const nm = normalizeLabName(l.name);
      const v = l.status === 'pending' ? 'pending' : (l.value || '—');
      return `${nm} ${v}`;
    });
    return `${dt}: ${parts.join(', ')}`;
  };

  const formatCategoryLabsText = (cat: string, catItems: LabTest[]) => {
    const dates = [...new Set(catItems.map(l => l.orderedDate))].sort();
    const lines = dates.map(d => {
      const dt = d.length >= 10 ? d.slice(5).replace('-', '/') : d;
      const row = catItems
        .filter(l => l.orderedDate === d)
        .map(l => `${normalizeLabName(l.name)} ${l.status === 'pending' ? 'pending' : (l.value || '—')}`);
      return `${dt}: ${row.join(', ')}`;
    });
    return `【${cat}】\n${lines.join('\n')}`;
  };

  const selectExamFinding = (examId: string) => {
    setActiveExamMenu(null);
    window.requestAnimationFrame(() => {
      const el = examFindingRefs.current[examId];
      if (!el) return;
      try {
        const sel = window.getSelection();
        if (!sel) return;
        const range = document.createRange();
        range.selectNodeContents(el);
        sel.removeAllRanges();
        sel.addRange(range);
      } catch {
        // ignore selection error
      }
    });
  };
  // ───────────────────────────────────────────────────────────────

  const tabCardClass = `bg-white overflow-hidden transition-colors duration-200 ${
    editData ? 'bg-sage-50/20' : ''
  }`;

  // 各分頁第一列：編輯開關 · 日期 · 新增（圖示）。固定 h-8 防切換跳動
  const tabBar = (onAdd: (() => void) | null, dayCount?: (day: string) => number, rightSlot?: React.ReactNode, extraEditAction?: React.ReactNode, hideEditToggle = false) => {
    const week = Array.from({ length: 7 }, (_, i) => format(addDays(weekStart, i), 'yyyy-MM-dd'));
    return (
      <>
        {/* 左右兩側固定寬度且按鈕固定 h-8，切換編輯模式零高度跳動 */}
        <div className={`flex items-center px-3 sm:px-5 py-2 transition-colors duration-200 ${editData && !hideEditToggle ? 'bg-sage-50/60' : 'bg-white'}`}>
          <div className="w-16 shrink-0 flex items-center">
            {!hideEditToggle && (
              <button
                onClick={() => setEditData(v => !v)}
                title={editData ? '完成編輯' : '編輯'}
                className={`h-8 flex items-center justify-center gap-1 rounded-lg transition-all duration-200 whitespace-nowrap ${
                  editData
                    ? 'bg-sage-500 hover:bg-sage-600 text-white px-2.5 text-xs font-bold shadow-xs'
                    : 'w-8 text-natural-400 hover:text-sage-600 hover:bg-sage-50'
                }`}
              >
                {editData ? (
                  <>
                    <CheckIcon className="w-3.5 h-3.5 shrink-0" />
                    完成
                  </>
                ) : (
                  <Edit3 className="w-4 h-4 shrink-0" />
                )}
              </button>
            )}
          </div>
          <div className="flex-1 flex items-center justify-center gap-0.5 min-w-0">
            {/* 前後一天：最常用的動作，不必展開週曆 */}
            <button onClick={() => shiftDay(-1)} title="前一天" className="shrink-0 w-7 h-8 flex items-center justify-center rounded-lg text-natural-300 hover:text-sage-600 hover:bg-natural-50 transition-colors">
              <ChevronLeft className="w-4 h-4" />
            </button>
            {/* 固定寬度：Today 與 08/10 (MON) 長度不同，不鎖死箭頭會左右跳 */}
            <button
              onClick={() => setShowWeek(v => !v)}
              className={`w-28 sm:w-30 shrink-0 h-8 rounded-lg text-xs font-bold uppercase tracking-widest transition-colors ${
                showWeek ? 'bg-natural-100 text-natural-700' : 'text-natural-500 hover:bg-natural-50'
              }`}
            >
              {selectedDay === todayStr ? 'Today' : format(new Date(selectedDay), 'MM/dd (EEE)')}
            </button>
            {/* 未來的日期可以選：查房當下就把之後要做的事先排進去 */}
            <button onClick={() => shiftDay(1)} title="後一天" className="shrink-0 w-7 h-8 flex items-center justify-center rounded-lg text-natural-300 hover:text-sage-600 hover:bg-natural-50 transition-colors">
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <div className="w-16 shrink-0 flex items-center justify-end gap-0.5">
            {editData && extraEditAction}
            {onAdd ? (
              <button onClick={onAdd} title="新增" className="w-8 h-8 flex items-center justify-center rounded-lg text-sage-600 hover:bg-sage-50 transition-colors">
                <Plus className="w-4 h-4" />
              </button>
            ) : rightSlot}
          </div>
        </div>

        {showWeek && (
          <div className="border-t border-natural-100 bg-natural-50/60">
            <div className="flex items-center justify-between px-2 sm:px-4 pt-2 sm:pt-3">
              <button onClick={() => setWeekStart(addDays(weekStart, -7))} className="p-1.5 rounded-lg text-natural-300 hover:text-sage-600 hover:bg-white transition-colors">
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => pickDay(todayStr)}
                className="text-[10px] font-bold uppercase tracking-widest text-natural-400 hover:text-sage-600 transition-colors"
              >
                {format(weekStart, 'MM/dd')} – {format(addDays(weekStart, 6), 'MM/dd')} · 今天
              </button>
              <button
                onClick={() => setWeekStart(addDays(weekStart, 7))}
                className="p-1.5 rounded-lg text-natural-300 hover:text-sage-600 hover:bg-white transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <div className="flex justify-between gap-0.5 sm:gap-1 px-2 sm:px-4 pt-2 pb-4">
              {week.map(day => {
                const isPicked = day === selectedDay;
                const n = dayCount?.(day);
                return (
                  <button key={day} onClick={() => pickDay(day)} className="flex flex-col items-center gap-1.5 flex-1 min-w-0 group">
                    <span className={`text-[10px] font-bold uppercase tracking-widest ${isPicked ? 'text-sage-600' : 'text-natural-300'}`}>
                      {format(new Date(day), 'EEE')}
                    </span>
                    <span
                      className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center text-sm font-bold border-2 transition-all ${
                        isPicked
                          ? 'bg-sage-500 border-sage-500 text-white shadow-sm'
                          : `bg-white text-natural-500 group-hover:border-sage-300 ${day === todayStr ? 'border-sage-300' : 'border-natural-200'}`
                      }`}
                    >
                      {format(new Date(day), 'd')}
                    </span>
                    {n !== undefined && (
                      <span className={`text-[10px] font-bold ${n === 0 ? 'text-natural-200' : isPicked ? 'text-sage-600' : 'text-clay-500'}`}>
                        {n === 0 ? '—' : n}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </>
    );
  };

  return (
    <div className="text-natural-600 bg-white flex-1 sm:flex-none flex flex-col sm:rounded-2xl sm:border sm:border-natural-200 sm:overflow-hidden">
      {/* Patient Header Section：與 Topbar 及頁籤底槽同屬底層框架（bg-chrome），讓下方選中分頁與內容區自然浮起 */}
      <div
        className={`px-4 sm:px-6 pt-3.5 pb-3.5 transition-colors duration-200 ease-out ${
          editHeader ? 'bg-sage-50/45' : 'bg-chrome'
        }`}
      >
        {/* Row 1: 床號 · 姓名 · 年齡 ｜ 右側（檢視：去膠囊語意文字；編輯：男/女） */}
        <div className="relative flex items-center gap-2 min-h-[32px]">
          <div className="shrink-0">
            {editHeader ? (
              <input
                value={localFields.bedNumber}
                onChange={(e) => handleLocalChange('bedNumber', e.target.value)}
                onBlur={() => syncField('bedNumber', localFields.bedNumber.trim() || patient.bedNumber)}
                placeholder="床號"
                className={`w-[72px] h-[28px] px-1.5 rounded-md border text-xs font-mono font-bold uppercase tracking-wider text-center outline-hidden focus:ring-2 focus:ring-sage-500/25 transition-all duration-200 ${(STATUS_TONE[patient.status] ?? STATUS_TONE.Discharged).chip}`}
              />
            ) : (
              <DropdownSelect
                value={patient.status}
                onChange={(v) => onStatusChange(patient, v as Patient['status'])}
                options={STATUS_OPTIONS as unknown as { value: string; label: string; triggerClass: string; dotColor: string }[]}
                triggerContent={patient.bedNumber}
                triggerClassName={`min-w-[68px] h-[26px] px-2 rounded-md border text-xs font-mono font-bold uppercase tracking-wider text-center whitespace-nowrap flex items-center justify-center transition-colors ${(STATUS_TONE[patient.status] ?? STATUS_TONE.Discharged).chip}`}
              />
            )}
          </div>

          <input
            value={localFields.name}
            readOnly={!editHeader}
            tabIndex={editHeader ? 0 : -1}
            onChange={(e) => handleLocalChange('name', e.target.value)}
            onBlur={() => syncField('name', localFields.name.trim() || patient.name)}
            placeholder="姓名"
            className={`min-w-0 font-extrabold tracking-tight outline-hidden transition-all duration-200 ease-out ${GENDER_TEXT[patient.gender] ?? GENDER_TEXT.Other} ${
              editHeader
                ? 'flex-1 text-sm h-[28px] px-2 rounded-lg bg-white border border-natural-200 focus:border-sage-500'
                : 'text-[17px] h-[28px] px-0 bg-transparent border border-transparent [field-sizing:content] max-w-[120px] truncate pointer-events-none'
            }`}
          />

          <input
            type="number"
            inputMode="numeric"
            value={localFields.age}
            readOnly={!editHeader}
            tabIndex={editHeader ? 0 : -1}
            onChange={(e) => handleLocalChange('age', e.target.value)}
            onBlur={() => syncField('age', parseInt(localFields.age) || 0)}
            placeholder="歲"
            className={`shrink-0 text-xs font-medium tabular-nums outline-hidden appearance-none [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none transition-all duration-200 ease-out ${
              editHeader
                ? 'w-12 h-[28px] px-1.5 rounded-lg bg-white border border-natural-200 text-natural-700 font-bold text-center focus:border-sage-500'
                : 'w-7 h-[28px] px-0 bg-transparent border border-transparent text-natural-400 text-left pointer-events-none'
            }`}
          />

          {/* 右側槽位：去膠囊語意文字 ↔ 性別鈕 */}
          <div className="ml-auto shrink-0 flex items-center gap-3">
            {editHeader ? (
              <div className="flex rounded-lg overflow-hidden border border-natural-200 text-[11px] font-bold h-[28px]">
                <button
                  type="button"
                  onClick={() => syncField('gender', 'Male')}
                  className={`px-2 transition-colors ${patient.gender === 'Male' ? 'bg-clinical-600 text-white' : 'bg-white text-natural-400 hover:text-natural-600'}`}
                >
                  男
                </button>
                <button
                  type="button"
                  onClick={() => syncField('gender', 'Female')}
                  className={`px-2 border-l border-natural-200 transition-colors ${patient.gender === 'Female' ? 'bg-blush-500 text-white' : 'bg-white text-natural-400 hover:text-natural-600'}`}
                >
                  女
                </button>
              </div>
            ) : (
              <>
                {allProblems.length > 1 && (
                  <button
                    onClick={() => { setShowProblems(v => !v); setShowStays(false); }}
                    title="問題清單（其他診斷）"
                    className={`inline-flex items-center gap-1 text-xs font-bold leading-none whitespace-nowrap transition-colors ${
                      showProblems ? 'text-sage-700' : 'text-natural-400 hover:text-sage-600'
                    }`}
                  >
                    <ListChecks className="w-3.5 h-3.5 shrink-0" />
                    <span>{allProblems.length}</span>
                  </button>
                )}
                {otherStays.length > 0 && (
                  <button
                    onClick={() => { setShowStays(v => !v); setShowProblems(false); }}
                    title="過去住院紀錄"
                    className={`inline-flex items-center gap-1 text-xs font-bold leading-none whitespace-nowrap transition-colors ${
                      showStays ? 'text-sage-700' : 'text-natural-400 hover:text-sage-600'
                    }`}
                  >
                    <History className="w-3.5 h-3.5 shrink-0" />
                    <span>{otherStays.length}</span>
                  </button>
                )}
                {patient.dischargeDate && (
                  <span
                    className="relative inline-flex items-center gap-1 text-clinical-600 text-xs font-bold leading-none tabular-nums whitespace-nowrap"
                    title={`預計出院日 ${patient.dischargeDate}`}
                  >
                    <DoorOpen className="w-3.5 h-3.5 shrink-0" />
                    <span>{relDay(patient.dischargeDate)}</span>
                    <input
                      type="date"
                      value={patient.dischargeDate}
                      onChange={(e) => syncField('dischargeDate', e.target.value)}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                  </span>
                )}
              </>
            )}
          </div>

          {/* 問題清單彈窗：與過去住院紀錄相同位置，點項目可直接複製 */}
          <AnimatePresence>
            {showProblems && allProblems.length > 1 && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setShowProblems(false)} />
                <motion.div
                  initial={{ opacity: 0, y: -4, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.98 }}
                  transition={{ duration: 0.15, ease: 'easeOut' }}
                  className="absolute right-0 top-full mt-2 z-40 w-full max-w-[340px] glass-surface border border-natural-200/80 rounded-xl overflow-hidden"
                >
                  <p className="px-3.5 py-2 text-[10px] font-bold uppercase tracking-widest text-natural-400 border-b border-natural-100">
                    問題清單（{allProblems.length}）
                  </p>
                  <ul className="max-h-72 overflow-y-auto divide-y divide-natural-100">
                    {allProblems.map((prob, idx) => (
                      <li key={idx}>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(prob).catch(() => {});
                            setCopiedProbIdx(idx);
                            setTimeout(() => setCopiedProbIdx(cur => (cur === idx ? null : cur)), 1200);
                          }}
                          className="w-full text-left px-3.5 py-2 hover:bg-natural-50 transition-colors flex items-start gap-2"
                        >
                          <span className="text-[11px] font-mono font-bold text-natural-400 shrink-0 pt-0.5">{idx + 1}.</span>
                          <span className="flex-1 text-xs font-medium text-natural-700 leading-relaxed break-words">{prob}</span>
                          {copiedProbIdx === idx && (
                            <span className="text-[10px] font-bold text-sage-600 shrink-0 pt-0.5">已複製</span>
                          )}
                        </button>
                      </li>
                    ))}
                  </ul>
                </motion.div>
              </>
            )}
          </AnimatePresence>

          {/* 過去住院紀錄彈窗：錨定整列右側且寬度限於容器內，手機絕不超出左側視窗 */}
          <AnimatePresence>
            {showStays && otherStays.length > 0 && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setShowStays(false)} />
                <motion.div
                  initial={{ opacity: 0, y: -4, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.98 }}
                  transition={{ duration: 0.15, ease: 'easeOut' }}
                  className="absolute right-0 top-full mt-2 z-40 w-full max-w-[320px] glass-surface border border-natural-200/80 rounded-xl overflow-hidden"
                >
                  <p className="px-3.5 py-2 text-[10px] font-bold uppercase tracking-widest text-natural-400 border-b border-natural-100">
                    住院紀錄
                  </p>
                  <ul className="max-h-72 overflow-y-auto divide-y divide-natural-100">
                    {otherStays.map(s => (
                      <li key={s.id}>
                        <button
                          onClick={() => onOpenStay(s.id)}
                          className="w-full text-left px-3.5 py-2.5 hover:bg-natural-50 transition-colors space-y-1"
                        >
                          <div className="flex items-center gap-2 text-[11px] font-mono font-bold text-natural-500">
                            <span>{s.admissionDate || '—'} → {s.dischargeDate || (s.status === 'Discharged' ? '出院' : '在院')}</span>
                            {s.status !== 'Discharged' && (
                              <span className="text-sage-700 font-sans">在院</span>
                            )}
                          </div>
                          <p className="text-xs font-bold text-natural-700 line-clamp-2">{asText(s.diagnosis) || '未填診斷'}</p>
                          {(s.opDate || s.opProcedure) && (
                            <p className="flex items-center gap-1 text-[11px] text-natural-400">
                              <Scissors className="w-3 h-3 text-clay-600 shrink-0" />
                              <span className="truncate">{[s.opDate, s.opProcedure].filter(Boolean).join(' ')}</span>
                            </p>
                          )}
                        </button>
                      </li>
                    ))}
                  </ul>
                </motion.div>
              </>
            )}
          </AnimatePresence>
        </div>

        {/* Row 2: 診斷（檢視模式只顯示問題清單第 1 項，編輯模式可改主診斷） */}
        <textarea
          value={editHeader ? localFields.diagnosis : primaryDiagnosis}
          readOnly={!editHeader}
          tabIndex={editHeader ? 0 : -1}
          onChange={(e) => handleLocalChange('diagnosis', e.target.value)}
          onBlur={() => syncField('diagnosis', localFields.diagnosis)}
          rows={1}
          placeholder={editHeader ? '診斷' : '未填診斷'}
          className={`mt-2 w-full [field-sizing:content] min-h-[2.8em] text-[13px] font-semibold leading-relaxed resize-none outline-hidden transition-all duration-200 ease-out placeholder-natural-300 ${
            editHeader
              ? 'px-3 py-2 rounded-xl bg-white border border-natural-200 text-natural-800 focus:border-sage-500 focus:ring-2 focus:ring-sage-500/15'
              : 'px-0 py-0 rounded-none bg-transparent border border-transparent text-natural-700 pointer-events-none overflow-hidden'
          }`}
        />

        {/* Row 3a (檢視模式)：行內流式排版，長術式第二行從最左（日期下方）接續以節省垂直空間 */}
        {(patient.opDate || patient.opProcedure) && (
          <div
            className={`grid transition-[grid-template-rows,opacity,margin] duration-200 ease-out ${
              editHeader ? 'grid-rows-[0fr] opacity-0 mt-0 pointer-events-none' : 'grid-rows-[1fr] opacity-100 mt-2'
            }`}
          >
            <div className="overflow-hidden min-h-0">
              <p className="pt-2 border-t border-natural-200/70 text-xs leading-relaxed break-words">
                <span
                  title={patient.opDate ? `手術日 ${patient.opDate}` : '手術'}
                  className="inline-flex items-center gap-1 text-clay-700 font-mono font-bold text-[11px] leading-none tabular-nums align-middle -mt-[1px] mr-1.5"
                >
                  <Scissors className="w-3 h-3 shrink-0" />
                  {patient.opDate && (
                    <span>{patient.opDate.length >= 10 ? patient.opDate.slice(5).replace('-', '/') : patient.opDate}</span>
                  )}
                  {opLabel && pod! > 0 && (
                    <span className="text-clay-500 font-semibold">· {opLabel}</span>
                  )}
                </span>
                {patient.opDate && patient.opProcedure && (
                  <span className="inline-block align-middle leading-none text-natural-300 select-none mr-1.5">|</span>
                )}
                {patient.opProcedure && (
                  <span className="align-middle font-medium text-natural-600">{patient.opProcedure}</span>
                )}
              </p>
            </div>
          </div>
        )}

        {/* Row 3b (編輯模式)：病歷號、入院日、手術日、預計出院日、術式 — min-h-0 確保收合時 0px 高度 */}
        <div
          className={`grid transition-[grid-template-rows,opacity,margin] duration-200 ease-out ${
            editHeader ? 'grid-rows-[1fr] opacity-100 mt-2.5' : 'grid-rows-[0fr] opacity-0 mt-0 pointer-events-none'
          }`}
        >
          <div className="overflow-hidden min-h-0">
            <div className="grid grid-cols-2 gap-2.5 pt-2.5 border-t border-sage-200/60">
              <div>
                <label className="block text-[10px] font-bold text-natural-400 mb-1 px-0.5">病歷號</label>
                <input
                  value={localFields.chartNumber}
                  inputMode="numeric"
                  tabIndex={editHeader ? 0 : -1}
                  onChange={(e) => handleLocalChange('chartNumber', e.target.value)}
                  onBlur={() => syncField('chartNumber', localFields.chartNumber)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-natural-200 font-mono text-xs font-bold text-natural-700 outline-hidden focus:border-sage-500"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-natural-400 mb-1 px-0.5">入院日</label>
                <input
                  type="date"
                  tabIndex={editHeader ? 0 : -1}
                  value={localFields.admissionDate}
                  onChange={(e) => {
                    handleLocalChange('admissionDate', e.target.value);
                    syncField('admissionDate', e.target.value);
                  }}
                  className="w-full min-w-0 px-2 py-1.5 rounded-lg bg-white border border-natural-200 text-xs font-bold text-natural-700 outline-hidden focus:border-sage-500"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-natural-400 mb-1 px-0.5">手術日</label>
                <input
                  type="date"
                  tabIndex={editHeader ? 0 : -1}
                  value={localFields.opDate}
                  onChange={(e) => {
                    handleLocalChange('opDate', e.target.value);
                    syncField('opDate', e.target.value);
                  }}
                  className="w-full min-w-0 px-2 py-1.5 rounded-lg bg-white border border-natural-200 text-xs font-bold text-natural-700 outline-hidden focus:border-sage-500"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-natural-400 mb-1 px-0.5">預計出院日</label>
                <input
                  type="date"
                  tabIndex={editHeader ? 0 : -1}
                  value={localFields.dischargeDate}
                  onChange={(e) => {
                    handleLocalChange('dischargeDate', e.target.value);
                    syncField('dischargeDate', e.target.value);
                  }}
                  className="w-full min-w-0 px-2 py-1.5 rounded-lg bg-white border border-natural-200 text-xs font-bold text-natural-700 outline-hidden focus:border-sage-500"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-[10px] font-bold text-natural-400 mb-1 px-0.5">術式</label>
                <textarea
                  rows={2}
                  tabIndex={editHeader ? 0 : -1}
                  value={localFields.opProcedure}
                  onChange={(e) => handleLocalChange('opProcedure', e.target.value)}
                  onBlur={() => syncField('opProcedure', localFields.opProcedure)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-natural-200 text-xs font-medium text-natural-800 leading-relaxed resize-none outline-hidden focus:border-sage-500"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ═══ Tabs：頁籤底槽與上方病患摘要同色無縫銜接，選中頁籤＋內容區連成抬升表面 ═══ */}
      <div className="flex-1 flex flex-col bg-white">
        <div className="flex folder-tab-tray px-2.5 pt-1 gap-1 overflow-hidden">
          {TABS.map(t => {
            const badge = t.badge?.(patient) || '';
            const active = activeTab === t.key;
            return (
              <button
                key={t.key}
                onClick={() => setActiveTab(t.key)}
                title={t.label}
                aria-label={t.label}
                className={`relative flex-1 flex items-center justify-center py-2.5 transition-[color] duration-150 ${
                  active
                    ? 'folder-tab-active text-sage-700'
                    : 'rounded-t-xl text-natural-400 hover:text-natural-700'
                }`}
              >
                {t.icon}
                {badge !== '' && (
                  <span className={`absolute top-1 right-1/2 -mr-4 min-w-[15px] h-[15px] px-1 rounded-full text-[9px] font-bold flex items-center justify-center ${t.tone}`}>
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* ── 交班報告 ── */}
        {activeTab === 'briefing' && (
          <div className={tabCardClass}>
            {tabBar(null, day => (nursing?.byDate?.[day] ? 1 : 0), (
              <button
                onClick={() => { navigator.clipboard.writeText(patient.briefing || ''); setBriefingCopied(true); setTimeout(() => setBriefingCopied(false), 1500); }}
                title="複製"
                className="w-8 h-8 flex items-center justify-center rounded-lg text-sage-600 hover:bg-sage-50 transition-colors"
              >
                {briefingCopied ? <CheckIcon className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              </button>
            ))}
            <div className="px-4 sm:px-6 pb-5 pt-1">
              {/* 固定顯示於交班上方：生命徵象列（Vitals & Drain），固定欄格不因內容多寡跑版 */}
              {!editData && patient.chartNumber && (() => {
                const dayData = nursing?.byDate?.[selectedDay];
                const btNum = dayData?.bt ? parseFloat(dayData.bt) : NaN;
                const btMaxNum = dayData?.btMax ? parseFloat(dayData.btMax) : NaN;
                const spo2Num = dayData?.spo2 ? parseFloat(dayData.spo2) : NaN;
                const o2Parsed = (() => {
                  const raw = (dayData?.o2Device || '').trim();
                  if (!raw) return { label: 'O2', value: '', isRoomAir: false };
                  if (/^(room\s*air|ra)$/i.test(raw)) return { label: 'O2', value: 'RA', isRoomAir: true };
                  // 擷取 L/min（例：Simple mask 6L/min(%) -> label: "Simple mask", value: "6L"）
                  const cleaned = raw.replace(/\(\s*%?\s*\)/g, '').trim();
                  const flowMatch = cleaned.match(/(\d+(?:\.\d+)?)\s*(?:L\/min|LPM|L)\b/i);
                  const pctMatch = cleaned.match(/(\d+(?:\.\d+)?)\s*%/);
                  if (flowMatch) {
                    const device = cleaned
                      .replace(flowMatch[0], '')
                      .replace(/\s+/g, ' ')
                      .trim();
                    return { label: device || 'O2', value: `${flowMatch[1]}L`, isRoomAir: false };
                  }
                  if (pctMatch) {
                    const device = cleaned
                      .replace(pctMatch[0], '')
                      .replace(/\s+/g, ' ')
                      .trim();
                    return { label: device || 'O2', value: `${pctMatch[1]}%`, isRoomAir: false };
                  }
                  return { label: raw, value: '', isRoomAir: false };
                })();
                const hasRow2 = Boolean(
                  (dayData?.drainTotalMl !== undefined && dayData.drainTotalMl > 0) ||
                  dayData?.pain ||
                  dayData?.urineMl ||
                  dayData?.intakeMl ||
                  dayData?.stool
                );

                return (
                  <div className="pb-2 mb-2 border-b border-natural-100 space-y-1.5">
                    {/* 頂部細標列：名稱 · 量測時間 · 手動更新鈕 */}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-widest text-natural-400 leading-none shrink-0">
                        Vitals &amp; Drain
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {dayData?.vitalTime && (
                          <span className="text-[10px] font-mono tabular-nums text-natural-300 leading-none">{dayData.vitalTime}</span>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRefreshNursing(false)}
                          disabled={nursingLoading}
                          title="更新生命徵象與引流量"
                          aria-label="更新生命徵象與引流量"
                          className="p-0.5 -mr-0.5 rounded text-natural-300 hover:text-sage-600 transition-colors disabled:opacity-50"
                        >
                          <RefreshCw className={`w-3 h-3 ${nursingLoading ? 'animate-spin text-sage-600' : ''}`} />
                        </button>
                      </div>
                    </div>

                    {/* Row 1：依實際內容寬度＋justify-between 均勻排滿整列寬度，數字間距完全平均 */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="shrink-0">
                        <div className="flex items-baseline gap-0.5 text-[10px] font-bold uppercase tracking-wider text-natural-400 leading-none mb-0.5">
                          <span>BT</span>
                          {btMaxNum >= 38 && (
                            <span className="text-[9px] font-mono text-terracotta-500">↑{dayData?.btMax}</span>
                          )}
                        </div>
                        <div className={`text-[13px] font-mono font-bold tabular-nums leading-tight truncate ${
                          !dayData?.bt ? 'text-natural-200 font-normal' : (btNum >= 38 || btMaxNum >= 38) ? 'text-terracotta-600' : 'text-natural-900'
                        }`}>
                          {dayData?.bt ? `${dayData.bt}°` : '—'}
                        </div>
                      </div>

                      <div className="shrink-0">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-natural-400 leading-none mb-0.5">HR</div>
                        <div className={`text-[13px] font-mono font-bold tabular-nums leading-tight truncate ${
                          dayData?.hr ? 'text-natural-900' : 'text-natural-200 font-normal'
                        }`}>
                          {dayData?.hr || '—'}
                        </div>
                      </div>

                      <div className="shrink-0">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-natural-400 leading-none mb-0.5">RR</div>
                        <div className={`text-[13px] font-mono font-bold tabular-nums leading-tight truncate ${
                          dayData?.rr ? 'text-natural-900' : 'text-natural-200 font-normal'
                        }`}>
                          {dayData?.rr || '—'}
                        </div>
                      </div>

                      <div className="shrink-0">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-natural-400 leading-none mb-0.5">BP</div>
                        <div className={`text-[13px] font-mono font-bold tabular-nums leading-tight truncate ${
                          dayData?.sbp ? 'text-natural-900' : 'text-natural-200 font-normal'
                        }`}>
                          {dayData?.sbp ? `${dayData.sbp}${dayData.dbp ? `/${dayData.dbp}` : ''}` : '—'}
                        </div>
                      </div>

                      <div className="shrink-0">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-natural-400 leading-none mb-0.5">SpO2</div>
                        <div className={`text-[13px] font-mono font-bold tabular-nums leading-tight ${
                          !dayData?.spo2 ? 'text-natural-200 font-normal' : spo2Num < 92 ? 'text-terracotta-600' : 'text-natural-900'
                        }`}>
                          {dayData?.spo2 ? `${dayData.spo2}%` : '—'}
                        </div>
                      </div>

                      <div className="min-w-0 max-w-[96px]" title={dayData?.o2Device || undefined}>
                        <div className="text-[10px] font-bold tracking-normal text-natural-400 leading-none mb-0.5 truncate">
                          {o2Parsed.label}
                        </div>
                        <div className={`text-[13px] font-mono tabular-nums leading-tight truncate ${
                          !o2Parsed.value
                            ? 'text-natural-200 font-normal'
                            : o2Parsed.isRoomAir
                              ? 'text-natural-400 font-medium'
                              : 'text-clinical-700 font-bold'
                        }`}>
                          {o2Parsed.value || '—'}
                        </div>
                      </div>
                    </div>

                    {/* Row 2：同樣依內容寬度＋justify-between 均勻排滿整列寬度 */}
                    {hasRow2 && (
                      <div className="flex items-start justify-between gap-3 pt-1.5 border-t border-natural-100/80">
                        <div className="min-w-0">
                          <div className="flex items-baseline gap-1 text-[10px] font-bold uppercase tracking-wider text-clay-600 leading-none mb-0.5">
                            <span>Drain</span>
                            {dayData?.drainEntries && dayData.drainEntries.length > 1 && (
                              <span className="text-[9px] font-mono font-normal text-natural-400 truncate">
                                ({dayData.drainEntries.map(e => e.ml).join('+')})
                              </span>
                            )}
                          </div>
                          <div className={`text-[13px] font-mono font-bold tabular-nums leading-tight truncate ${
                            dayData?.drainTotalMl ? 'text-clay-700' : 'text-natural-200 font-normal'
                          }`}>
                            {dayData?.drainTotalMl ? `${dayData.drainTotalMl} mL` : '—'}
                          </div>
                        </div>

                        <div className="min-w-0">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-natural-400 leading-none mb-0.5">Pain</div>
                          <div className={`text-[13px] font-mono font-bold tabular-nums leading-tight truncate ${
                            dayData?.pain ? 'text-natural-900' : 'text-natural-200 font-normal'
                          }`}>
                            {dayData?.pain || '—'}
                          </div>
                        </div>

                        <div className="min-w-0">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-natural-400 leading-none mb-0.5">Urine</div>
                          <div className={`text-[13px] font-mono font-bold tabular-nums leading-tight truncate ${
                            dayData?.urineMl ? 'text-natural-900' : 'text-natural-200 font-normal'
                          }`}>
                            {dayData?.urineMl ? `${dayData.urineMl} mL` : '—'}
                          </div>
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-baseline gap-1 text-[10px] font-bold uppercase tracking-wider text-natural-400 leading-none mb-0.5">
                            <span>{dayData?.intakeMl ? 'Intake' : 'Stool'}</span>
                            {dayData?.intakeMl && dayData?.stool && (
                              <span className="text-[9px] font-mono font-normal text-natural-400 truncate">S:{dayData.stool}</span>
                            )}
                          </div>
                          <div className={`text-[13px] font-mono font-bold tabular-nums leading-tight truncate ${
                            (dayData?.intakeMl || dayData?.stool) ? 'text-natural-900' : 'text-natural-200 font-normal'
                          }`}>
                            {dayData?.intakeMl ? `${dayData.intakeMl} mL` : (dayData?.stool || '—')}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {(() => {
                const updatedAt = loadPatientSyncMeta(patient.id).briefingUpdatedAt || patient.briefingUpdatedAt;
                if (!updatedAt || editData) return null;
                const d = new Date(updatedAt);
                return (
                  <p className="text-[11px] text-natural-400 font-mono mb-2">
                    更新於 {isNaN(d.getTime()) ? updatedAt : format(d, 'MM/dd HH:mm')}
                  </p>
                );
              })()}
              {/* ponytail: 編輯就是直接改 markdown 原始碼，離開輸入框才寫回 Firestore。
                  不做所見即所得編輯器；真的需要再換 @uiw/react-md-editor 之類的。 */}
              {editData ? (
                <textarea
                  key={patient.id}
                  defaultValue={patient.briefing || ''}
                  onBlur={e => {
                    if (e.target.value !== (patient.briefing || '')) {
                      savePatientSyncMeta(patient.id, { briefingUpdatedAt: new Date().toISOString() });
                      onUpdate({ ...patient, briefing: e.target.value });
                    }
                  }}
                  placeholder="交班報告…"
                  className="w-full min-h-[60vh] p-3 bg-natural-50 border border-natural-200 rounded-xl font-mono text-xs leading-relaxed text-natural-800 placeholder-natural-300 resize-y focus:outline-hidden focus:border-sage-500 focus:ring-1 focus:ring-sage-500"
                />
              ) : patient.briefing ? (
                <Markdown text={patient.briefing} />
              ) : (
                <p className="text-center text-xs font-bold uppercase tracking-widest text-natural-300 py-8">
                  尚未貼上交班報告
                </p>
              )}

              {!editData && (
                <div className="mt-4 pt-3 border-t border-natural-100 space-y-2">
                  {briefingInlineError && (
                    <p className="text-xs text-terracotta-700 bg-terracotta-50 border border-terracotta-200/70 rounded-xl px-3 py-2">
                      {briefingInlineError}
                    </p>
                  )}
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleDirectGmrBriefing}
                      disabled={gmrGenerating}
                      title={gmrGenerating ? 'GMR 更新中…' : 'GMR AI 更新交班'}
                      aria-label="GMR AI 更新交班"
                      className="w-9 h-9 flex items-center justify-center bg-sage-500 hover:bg-sage-600 disabled:opacity-60 text-white rounded-xl transition-all shadow-xs"
                    >
                      {gmrGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                    </button>
                    <button
                      onClick={() => onOpenJson?.()}
                      title="匯入交班 / 貼上 JSON"
                      aria-label="匯入交班 / 貼上 JSON"
                      className="w-9 h-9 flex items-center justify-center bg-natural-50 hover:bg-natural-100 border border-natural-200 text-natural-600 hover:text-sage-700 rounded-xl transition-colors"
                    >
                      <ClipboardPaste className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── 用藥 ── */}
        {activeTab === 'med' && (
          <div className={tabCardClass}>
            {tabBar(openAddMed, day => medsOnDay(day).length)}
            <div className="px-4 sm:px-6 pb-5 pt-1">
                  {(() => {
                    const meds = patient.medications || [];
                    const active = medsOnDay(selectedDay);
                    const stopped = meds.filter(m => m.endDate && m.endDate < selectedDay);
                    return (
                      <div className="divide-y divide-natural-100">
                        {active.length === 0 && <p className="text-xs text-natural-300 italic py-3">這天沒有用藥</p>}
                        {active.map(med => (
                          <div key={med.id} className="flex items-center gap-2 min-h-[42px] py-1.5">
                            {/* 編輯模式下整列就是編輯鈕；右側預留固定高度避免切編輯時上下跳動 */}
                            <button
                              onClick={() => openEditMed(med)}
                              disabled={!editData}
                              title={editData ? '編輯這筆用藥' : undefined}
                              className={`flex-1 min-w-0 flex items-baseline gap-2 text-left transition-colors ${editData ? 'cursor-pointer hover:text-sage-700' : 'cursor-default'}`}
                            >
                              <span className="text-sm font-bold text-natural-900 shrink-0">{med.name}</span>
                              <span className="text-xs text-natural-400 truncate">{med.dose} · {med.frequency}{med.route ? ` · ${med.route}` : ''}</span>
                            </button>
                            <button
                              onClick={() => { setStoppingMedId(med.id); setStopReason(''); }}
                              tabIndex={editData ? 0 : -1}
                              title="停用"
                              className={`shrink-0 h-7 flex items-center justify-center text-natural-300 hover:text-terracotta-500 overflow-hidden transition-all duration-200 ${
                                editData ? 'w-7 opacity-100' : 'w-0 opacity-0 pointer-events-none'
                              }`}
                            >
                              <Ban className="w-3.5 h-3.5 shrink-0" />
                            </button>
                          </div>
                        ))}
                        {stopped.length > 0 && (
                          <div className="pt-2.5">
                            <button onClick={() => setShowStoppedMeds(p => !p)} className="flex items-center gap-1 text-[10px] font-bold text-natural-400 uppercase tracking-widest hover:text-natural-600 transition-colors">
                              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showStoppedMeds ? 'rotate-180' : ''}`} />
                              已停用 ({stopped.length})
                            </button>
                            {showStoppedMeds && (
                              <div className="mt-1 divide-y divide-natural-100/70">
                                {stopped.map(med => (
                                  <div key={med.id} className="flex items-center gap-2 min-h-[38px] py-1.5 opacity-55">
                                    <div className="flex-1 min-w-0 flex items-baseline gap-2">
                                      <span className="text-sm font-bold text-natural-400 line-through shrink-0">{med.name}</span>
                                      <span className="text-xs text-natural-400 truncate">{med.dose} · {med.frequency}{med.route ? ` · ${med.route}` : ''}{med.stopReason ? ` ｜ ${med.stopReason}` : ''}</span>
                                    </div>
                                    <button
                                      onClick={() => deleteMed(med.id, med.name)}
                                      tabIndex={editData ? 0 : -1}
                                      className={`shrink-0 h-7 flex items-center justify-center text-natural-300 hover:text-terracotta-500 overflow-hidden transition-all duration-200 ${
                                        editData ? 'w-7 opacity-100' : 'w-0 opacity-0 pointer-events-none'
                                      }`}
                                    >
                                      <Trash2 className="w-3.5 h-3.5 shrink-0" />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}
            </div>
          </div>
        )}

        {/* ── 檢驗 ── */}
        {activeTab === 'lab' && (
          <div className={tabCardClass}>
            {tabBar(openAddLab, day => (patient.labTests || []).filter(l => (l.resultDate || l.orderedDate) === day).length, undefined, undefined, true)}
            <div className="px-4 sm:px-6 pb-5 pt-2">
                  {(() => {
                    const labs = patient.labTests || [];
                    const pending = labs.filter(l => l.status === 'pending');
                    const displayed = showPendingOnly ? pending : labs;
                    return (
                      <div className="space-y-3">
                        {pending.length > 0 && (
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => setShowPendingOnly(p => !p)}
                              className={`inline-flex items-center gap-1 text-xs font-bold leading-none transition-colors ${showPendingOnly ? 'text-clay-700 underline underline-offset-4' : 'text-clay-500 hover:text-clay-700'}`}
                            >
                              <Clock className="w-3.5 h-3.5 shrink-0" />
                              <span>待報告 {pending.length}</span>
                            </button>
                          </div>
                        )}
                        {displayed.length === 0 && <p className="text-xs text-natural-300 italic py-2">{showPendingOnly ? '無待報告項目' : '尚無檢驗紀錄'}</p>}
                        {displayed.length > 0 && (() => {
                          // 同項目（跨不同檢驗碼或機台寫法）透過 normalizeLabName 自動合併至同一欄，
                          // 每筆資料仍保留各自的 referenceRange 與 abnormalDir 供判讀與彈窗檢視
                          const normNameOf = (l: LabTest) => normalizeLabName(l.name) || l.name;
                          const catOf = (l: LabTest) => normalizeLabCategory(normNameOf(l), l.category);
                          const grouped = LAB_CATEGORIES
                            .map(cat => {
                              const catItems = displayed.filter(l => catOf(l) === cat);
                              if (!catItems.length) return null;
                              const testNames = [...new Set(catItems.map(l => normNameOf(l)))];
                              const dates = [...new Set(catItems.map(l => l.orderedDate))].sort();
                              const lookup = new Map<string, Map<string, LabTest>>();
                              for (const lab of catItems) {
                                const nm = normNameOf(lab);
                                if (!lookup.has(lab.orderedDate)) lookup.set(lab.orderedDate, new Map());
                                lookup.get(lab.orderedDate)!.set(nm, lab);
                              }
                              return { cat, catItems, testNames, dates, lookup };
                            })
                            .filter(Boolean) as { cat: string; catItems: LabTest[]; testNames: string[]; dates: string[]; lookup: Map<string, Map<string, LabTest>> }[];

                          // 高低值僅以顏色呈現（不加箭頭）
                          const valColor = (lab: LabTest) =>
                            lab.abnormalDir === 'H' ? 'text-terracotta-600 font-bold' :
                            lab.abnormalDir === 'L' ? 'text-clinical-600 font-bold' :
                            lab.isAbnormal ? 'text-terracotta-600 font-bold' :
                            'text-natural-800 font-medium';

                          const openLabMenu = (lab: LabTest, displayName: string, cat: string, date: string, catItems: LabTest[], el: HTMLElement) => {
                            if (activeLabMenu?.lab.id === lab.id) {
                              setActiveLabMenu(null);
                              return;
                            }
                            setActiveExamMenu(null);
                            setActiveLabMenu({ lab, displayName, cat, date, catItems, anchor: getAnchorFromEl(el) });
                          };

                          return (
                            <div className="space-y-4">
                              {grouped.map(({ cat, catItems, testNames, dates, lookup }) => (
                                <div key={cat} className="overflow-x-auto">
                                  <table className="text-xs border-collapse select-text">
                                    <thead>
                                      <tr className="border-b border-natural-200">
                                        <td className="py-1.5 pr-6 text-[9px] font-bold text-natural-400 uppercase tracking-widest whitespace-nowrap">{cat}</td>
                                        {testNames.map(name => (
                                          <th key={name} className="text-left py-1.5 px-3 font-bold text-natural-700 min-w-[64px] whitespace-nowrap">
                                            {name}
                                          </th>
                                        ))}
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {dates.map((date, di) => (
                                        <tr key={date} className={di < dates.length - 1 ? 'border-b border-natural-100' : ''}>
                                          <td className="py-1.5 pr-6 font-mono text-natural-400 whitespace-nowrap tabular-nums">
                                            {date.length >= 10 ? date.slice(5).replace('-', '/') : date}
                                          </td>
                                          {testNames.map(name => {
                                            const lab = lookup.get(date)?.get(name);
                                            const isSelected = Boolean(lab && activeLabMenu?.lab.id === lab.id);
                                            return (
                                              <td key={name} className="py-1 px-2">
                                                {lab ? (
                                                  <div
                                                    role="button"
                                                    tabIndex={0}
                                                    onClick={(e) => {
                                                      if (hasTextSelection()) return;
                                                      openLabMenu(lab, name, cat, date, catItems, e.currentTarget);
                                                    }}
                                                    onContextMenu={(e) => {
                                                      e.preventDefault();
                                                      openLabMenu(lab, name, cat, date, catItems, e.currentTarget);
                                                    }}
                                                    onKeyDown={(e) => {
                                                      if (e.key === 'Enter' || e.key === ' ') {
                                                        e.preventDefault();
                                                        openLabMenu(lab, name, cat, date, catItems, e.currentTarget);
                                                      }
                                                    }}
                                                    title={lab.referenceRange ? `${lab.rawName || name}｜參考值 ${lab.referenceRange}` : (lab.rawName || name)}
                                                    className={`inline-flex items-center px-1.5 py-0.5 rounded-md cursor-pointer select-text transition-all ${
                                                      isSelected
                                                        ? 'ring-2 ring-sage-400/80 bg-sage-50'
                                                        : 'hover:bg-sage-50/70'
                                                    }`}
                                                  >
                                                    {lab.status === 'pending'
                                                      ? <span className="text-natural-300 italic text-[10px]">pending</span>
                                                      : <span className={valColor(lab)}>{lab.value || '—'}</span>}
                                                  </div>
                                                ) : (
                                                  <span className="px-1.5 text-natural-200">—</span>
                                                )}
                                              </td>
                                            );
                                          })}
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              ))}
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })()}
            </div>
          </div>
        )}

        {/* ── 檢查 ── */}
        {activeTab === 'exam' && (
          <div className={tabCardClass}>
            {tabBar(openAddExam, day => (patient.examinations || []).filter(e => e.orderedDate === day).length, undefined, undefined, true)}
            <div className="px-4 sm:px-6 pb-5 pt-2">
                  {(() => {
                    // 新的排前面；日期缺漏的沉底
                    const all = [...(patient.examinations || [])]
                      .sort((a, b) => (b.orderedDate || '').localeCompare(a.orderedDate || ''));
                    const latestOf = (c: string) => all.find(e => examCategory(e) === c)?.orderedDate || '';
                    const cats = EXAM_CATEGORIES
                      .filter(c => all.some(e => examCategory(e) === c))
                      .sort((a, b) => latestOf(b).localeCompare(latestOf(a)));
                    const exams = examCat && cats.includes(examCat) ? all.filter(e => examCategory(e) === examCat) : all;

                    const openExamMenu = (exam: Examination, el: HTMLElement) => {
                      if (activeExamMenu?.exam.id === exam.id) {
                        setActiveExamMenu(null);
                        return;
                      }
                      setActiveLabMenu(null);
                      setActiveExamMenu({ exam, anchor: getAnchorFromEl(el) });
                    };

                    return (
                      <div className="space-y-2.5">
                        {cats.length > 1 && (
                          <div className="flex flex-wrap gap-1.5 pb-1">
                            {[null, ...cats].map(c => {
                              const items = c === null ? all : all.filter(e => examCategory(e) === c);
                              const on = examCat === c;
                              return (
                                <button
                                  key={c ?? '全部'}
                                  onClick={() => setExamCat(c)}
                                  title={items.some(e => e.status === 'pending') ? `有 ${items.filter(e => e.status === 'pending').length} 筆還沒回報` : undefined}
                                  className={`relative inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold transition-colors ${
                                    on ? 'bg-sage-100 text-sage-800' : 'text-natural-500 hover:bg-natural-100 hover:text-natural-700'
                                  }`}
                                >
                                  {c ?? '全部'} <span className="text-[10px] font-mono opacity-70">{items.length}</span>
                                  {items.some(e => e.status === 'pending') && (
                                    <span className="w-1.5 h-1.5 rounded-full bg-clay-500" />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                        {exams.length === 0 && <p className="text-xs text-natural-300 italic py-2">尚無檢查紀錄</p>}
                        {/* 只露日期＋名稱；展開後長按保留原生選字，單點報告或點 ⋯ / 右鍵開浮動操作彈窗 */}
                        <div className="divide-y divide-natural-100">
                        {exams.map(exam => {
                          const isSelected = activeExamMenu?.exam.id === exam.id;
                          return (
                            <details
                              key={exam.id}
                              onContextMenu={(e) => {
                                e.preventDefault();
                                openExamMenu(exam, e.currentTarget);
                              }}
                              className={`group py-2 transition-all rounded-xl ${
                                isSelected ? 'ring-2 ring-sage-400/70 bg-sage-50/50 px-2.5 -mx-2.5' : ''
                              }`}
                            >
                              <summary className="flex items-center gap-2 min-h-[28px] cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                                <span className="text-[11px] font-mono text-natural-400 shrink-0 tabular-nums">{exam.orderedDate.length >= 10 ? exam.orderedDate.slice(5).replace('-', '/') : exam.orderedDate}</span>
                                <span className="text-sm font-bold text-natural-900 truncate select-text">{exam.name}</span>
                                {exam.status === 'pending' && (
                                  <span className="text-[11px] font-bold text-clay-600 shrink-0">待報告</span>
                                )}
                                {exam.isAbnormal && (
                                  <span className="text-[11px] font-bold text-terracotta-600 shrink-0">異常</span>
                                )}
                                <button
                                  type="button"
                                  aria-label="檢查操作選單"
                                  title="操作選單（複製 / 編輯 / 刪除）"
                                  onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    openExamMenu(exam, e.currentTarget);
                                  }}
                                  className={`ml-auto shrink-0 w-7 h-7 flex items-center justify-center rounded-lg transition-colors ${
                                    isSelected
                                      ? 'bg-sage-100 text-sage-700'
                                      : 'text-natural-300 hover:text-sage-600 hover:bg-sage-50'
                                  }`}
                                >
                                  <MoreHorizontal className="w-4 h-4" />
                                </button>
                                {exam.finding && (
                                  <ChevronDown className="w-3.5 h-3.5 text-natural-300 shrink-0 transition-transform group-open:rotate-180" />
                                )}
                              </summary>
                              {exam.finding && (
                                <p
                                  ref={el => { examFindingRefs.current[exam.id] = el; }}
                                  onClick={(e) => {
                                    if (hasTextSelection()) return;
                                    openExamMenu(exam, e.currentTarget);
                                  }}
                                  onContextMenu={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    openExamMenu(exam, e.currentTarget);
                                  }}
                                  className="mt-2 ml-10 px-2 py-1.5 rounded-lg text-xs text-natural-600 leading-relaxed whitespace-pre-wrap select-text cursor-pointer hover:bg-sage-50/60 transition-colors"
                                >
                                  {exam.finding}
                                </p>
                              )}
                            </details>
                          );
                        })}
                        </div>
                      </div>
                    );
                  })()}
            </div>
          </div>
        )}

        {/* ── Daily Rounds ── */}
        {activeTab === 'rounds' && (
          <div className={tabCardClass}>
            {tabBar(
              () => addNote(shownCheck.id),
              day => patient.dailyChecks.some(c => dayOf(c.date) === day) ? 1 : 0,
              undefined,
              selectedCheck ? (
                <button
                  onClick={() => {
                    if (window.confirm('刪除這筆查房紀錄？')) {
                      onUpdate({ ...patient, dailyChecks: patient.dailyChecks.filter(c => c.id !== selectedCheck.id) });
                    }
                  }}
                  title="刪除這天的查房紀錄"
                  className="w-8 h-8 flex items-center justify-center rounded-lg text-natural-400 hover:text-terracotta-500 hover:bg-terracotta-50 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              ) : undefined,
            )}
            <div className="px-4 sm:px-6 pb-5 pt-1">
              {(() => {
                const check = shownCheck;
                // 為每筆待辦產出穩定 key，拖曳換位時動畫才會絲滑跟隨同一元素
                const seenCount = new Map<string, number>();
                const keyedTodos = todoItems.map(item => {
                  const base = `${item.checkId}::${item.note.text}`;
                  const n = seenCount.get(base) ?? 0;
                  seenCount.set(base, n + 1);
                  return { ...item, stableKey: `${base}#${n}` };
                });
                const activeTodos = keyedTodos.filter(t => !t.note.completed);
                const completedTodos = keyedTodos.filter(t => t.note.completed);
                return (
                  <div className={editData ? 'select-none' : ''}>
                    {/* 未完成待辦：可自由拖曳到最開頭或最結尾（含跨日期項目） */}
                    {activeTodos.length > 0 && (
                      <Reorder.Group
                        axis="y"
                        values={activeTodos}
                        onReorder={handleReorderActiveTodos}
                        className="divide-y divide-natural-100/70"
                      >
                        {activeTodos.map(item => (
                          <TodoReorderRow
                            key={item.stableKey}
                            item={item}
                            editData={editData}
                            todayStr={todayStr}
                            focusNote={focusNote}
                            onToggle={handleToggleNoteCompletion}
                            onChangeText={handleUpdateNoteText}
                            onEnter={() => addNote(check.id)}
                            onDelete={handleDeleteNote}
                          />
                        ))}
                      </Reorder.Group>
                    )}

                    {/* 已完成待辦：沉在下方不需拖曳，勾號固定 12×12px 絕不縮水 */}
                    {completedTodos.length > 0 && (
                      <ul className={`divide-y divide-natural-100/70 ${activeTodos.length > 0 ? 'border-t border-natural-100/70' : ''}`}>
                        {completedTodos.map(({ checkId, day, idx, note, stableKey }) => (
                          <li
                            key={stableKey}
                            className="flex gap-2 items-start min-h-[42px] py-2 opacity-50 group/item"
                          >
                            {/* 編輯態留白對齊未完成項目的手把欄 */}
                            <div className={`shrink-0 overflow-hidden transition-all duration-200 ${editData ? 'w-5' : 'w-0'}`} />
                            <button
                              type="button"
                              onClick={() => handleToggleNoteCompletion(checkId, idx)}
                              aria-label="取消完成"
                              className="w-7 h-7 -ml-1 -mt-0.5 flex items-center justify-center shrink-0 cursor-pointer active:scale-90 transition-transform duration-100"
                            >
                              <span className="w-[18px] h-[18px] rounded-full border-[1.5px] bg-sage-500 border-sage-500 flex items-center justify-center">
                                <CheckIcon className="w-3 h-3 text-white" strokeWidth={3} />
                              </span>
                            </button>
                            <div className="flex-1 min-w-0 flex items-start gap-2 pt-0.5">
                              <LiveInput
                                value={note.text}
                                placeholder="待辦…"
                                onChange={(v) => handleUpdateNoteText(checkId, idx, v)}
                                onEnter={() => addNote(check.id)}
                                className="flex-1 min-w-0 bg-transparent text-sm font-medium leading-snug focus:outline-hidden line-through text-natural-400"
                              />
                              <span className="shrink-0 text-[11px] font-bold tabular-nums text-natural-300 leading-snug pt-0.5 empty:hidden">
                                {relDay(day)}
                              </span>
                            </div>
                            <button
                              onClick={() => handleDeleteNote(checkId, idx)}
                              tabIndex={editData ? 0 : -1}
                              aria-label="刪除待辦"
                              className={`shrink-0 h-7 -mt-0.5 flex items-center justify-center text-natural-300 hover:text-terracotta-500 overflow-hidden transition-all duration-200 ${
                                editData ? 'w-7 opacity-100' : 'w-0 opacity-0 pointer-events-none'
                              }`}
                            >
                              <Trash2 className="w-3.5 h-3.5 shrink-0" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}

                    {/* 底部快速新增列（類似 Apple Reminders / Things 3，不必伸手點頂部 +） */}
                    <button
                      type="button"
                      onClick={() => addNote(check.id)}
                      className="mt-1 w-full flex items-center gap-2 py-2.5 text-xs font-medium text-natural-400 hover:text-sage-600 transition-colors"
                    >
                      <span className="w-[18px] h-[18px] rounded-full border border-dashed border-natural-300 flex items-center justify-center shrink-0">
                        <Plus className="w-3 h-3" />
                      </span>
                      新增待辦…
                    </button>
                  </div>
                );
              })()}
            </div>
          </div>
        )}

      </div>

      {/* JSON Import Modal */}
      {jsonOpen && (
        <div className="fixed inset-0 bg-natural-900/30 backdrop-blur-[2px] z-50 flex items-center justify-center p-3 sm:p-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="bg-white w-full max-w-xl max-h-[88vh] flex flex-col rounded-2xl shadow-xl border border-natural-200 overflow-hidden"
          >
            <div className="shrink-0 flex items-center justify-between gap-2 px-4 sm:px-6 py-3.5 border-b border-natural-100">
              <div className="flex items-center gap-2 min-w-0">
                <ClipboardPaste className="w-4 h-4 text-sage-500 shrink-0" />
                <h3 className="font-serif font-bold text-natural-900 truncate">
                  {conflicts.length > 0 ? `資料衝突（${conflicts.length}）` : '貼上交班 / JSON'}
                </h3>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {conflicts.length === 0 && (
                  <>
                    <button
                      onClick={handleGenerateGmrBriefing}
                      disabled={gmrGenerating}
                      title="自動抓取院內診斷/用藥/檢驗/檢查並呼叫院內 GMR AI 產生交班（若下方有貼補充文字會一併送出）"
                      className="flex items-center gap-1.5 bg-sage-500 hover:bg-sage-600 disabled:opacity-60 text-white px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap"
                    >
                      {gmrGenerating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                      {gmrGenerating ? 'GMR 生成中…' : 'GMR AI 產生'}
                    </button>
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(BRIEFING_PROMPT);
                        setPromptCopied(true);
                        setTimeout(() => setPromptCopied(false), 2000);
                      }}
                      className="flex items-center gap-1.5 bg-natural-50 border border-natural-200 text-natural-600 hover:border-sage-400 hover:text-sage-600 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap"
                    >
                      {promptCopied ? <CheckIcon className="w-3.5 h-3.5 text-sage-500" /> : <Copy className="w-3.5 h-3.5" />}
                      {promptCopied ? '已複製' : '複製 Prompt'}
                    </button>
                  </>
                )}
                <button onClick={closeJsonModal} aria-label="關閉" className="p-1 text-natural-400 hover:text-natural-700 transition-colors">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
              {/* ── Conflict diff view ── */}
              {conflicts.length > 0 ? (
                <>
                  <div className="divide-y divide-natural-100 border border-natural-200 rounded-xl overflow-hidden">
                    {conflicts.map((c, i) => (
                      <div key={c.field} className="p-3.5 sm:p-4 space-y-2 bg-white">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-natural-500">{c.label}</span>
                          <div className="flex rounded-lg overflow-hidden border border-natural-200 text-[10px] font-bold shrink-0">
                            <button
                              onClick={() => setConflicts(prev => prev.map((x, j) => j === i ? { ...x, selected: 'old' } : x))}
                              className={`px-2.5 py-1 transition-all ${c.selected === 'old' ? 'bg-natural-200 text-natural-800' : 'text-natural-400 hover:bg-natural-50'}`}
                            >
                              保留現有
                            </button>
                            <button
                              onClick={() => setConflicts(prev => prev.map((x, j) => j === i ? { ...x, selected: 'new' } : x))}
                              className={`px-2.5 py-1 transition-all ${c.selected === 'new' ? 'bg-sage-100 text-sage-800' : 'text-natural-400 hover:bg-natural-50'}`}
                            >
                              新資料
                            </button>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div className={`p-2 rounded-lg text-[11px] font-mono leading-relaxed border break-words ${c.selected === 'old' ? 'border-natural-400 bg-natural-50' : 'border-natural-100 bg-natural-50 opacity-50'}`}>
                            <span className="text-[9px] font-bold text-natural-400 block mb-1">現有</span>
                            {c.oldValue.length > 120 ? c.oldValue.slice(0, 120) + '…' : c.oldValue}
                          </div>
                          <div className={`p-2 rounded-lg text-[11px] font-mono leading-relaxed border break-words ${c.selected === 'new' ? 'border-sage-400 bg-sage-50' : 'border-natural-100 bg-natural-50 opacity-50'}`}>
                            <span className="text-[9px] font-bold text-sage-500 block mb-1">新資料</span>
                            {c.newValue.length > 120 ? c.newValue.slice(0, 120) + '…' : c.newValue}
                          </div>
                        </div>
                      </div>
                    ))}

                    {checksInfo && (
                      <div className="px-4 py-2.5 bg-natural-50 flex items-center justify-between text-xs text-natural-500">
                        <span className="font-bold text-natural-400">查房紀錄</span>
                        <span>新增 <strong>{checksInfo.added}</strong> 筆・更新 <strong>{checksInfo.updated}</strong> 筆</span>
                      </div>
                    )}
                  </div>

                  <div className="flex justify-between items-center pt-1">
                    <button
                      onClick={() => setConflicts([])}
                      className="px-4 py-2 text-xs font-bold text-natural-400 hover:text-natural-600 transition-colors"
                    >
                      ← 返回
                    </button>
                    <button
                      onClick={handleApplyResolution}
                      className="flex items-center gap-1.5 bg-sage-500 hover:bg-sage-600 text-white px-4 py-2.5 rounded-xl text-xs font-bold transition-all"
                    >
                      <CheckIcon className="w-3.5 h-3.5" />
                      確認更新
                    </button>
                  </div>
                </>
              ) : (
                /* ── Normal paste view ── */
                <>
                  <textarea
                    rows={10}
                    value={jsonText}
                    onChange={(e) => { setJsonText(e.target.value); setJsonError(''); }}
                    placeholder="貼上交班報告或 JSON…"
                    className="w-full px-3.5 py-3 bg-natural-50 border border-natural-200 rounded-xl text-xs font-mono text-natural-800 placeholder-natural-300 focus:ring-2 focus:ring-sage-500/20 focus:border-sage-500 outline-hidden resize-none"
                  />
                  {jsonError && (
                    <p className="text-xs text-terracotta-600 bg-terracotta-50 border border-terracotta-100 rounded-lg px-3 py-2">{jsonError}</p>
                  )}
                  <div className="flex justify-between items-center pt-1">
                    <button
                      onClick={closeJsonModal}
                      className="px-4 py-2 text-xs font-bold text-natural-500 hover:text-natural-700 transition-colors"
                    >
                      取消
                    </button>
                    <button
                      onClick={handleJsonImport}
                      disabled={!jsonText.trim()}
                      className="flex items-center gap-1.5 bg-sage-500 hover:bg-sage-600 disabled:opacity-50 disabled:cursor-not-allowed text-white px-4 py-2.5 rounded-xl text-xs font-bold transition-all"
                    >
                      <ClipboardPaste className="w-3.5 h-3.5" />
                      更新
                    </button>
                  </div>
                </>
              )}
            </div>
          </motion.div>
        </div>
      )}

      {/* ── Stop Medication Confirm ── */}
      {stoppingMedId && (
        <div className="fixed inset-0 bg-natural-900/30 backdrop-blur-xs z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setStoppingMedId(null)}>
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
                <Ban className="w-4 h-4 text-terracotta-500 shrink-0" />
                <h3 className="text-sm font-bold text-natural-900">停用藥物</h3>
              </div>
              <span className="text-xs font-bold text-natural-400 truncate max-w-[170px]">
                {(patient.medications || []).find(m => m.id === stoppingMedId)?.name}
              </span>
            </div>
            <div className="p-4">
              <label className="block text-[11px] font-bold text-natural-400 mb-1.5">停藥原因</label>
              <input
                autoFocus
                value={stopReason}
                onChange={e => setStopReason(e.target.value)}
                placeholder="選填…"
                className="w-full px-3 py-2 bg-natural-50 border border-natural-200 rounded-xl text-sm focus:ring-2 focus:ring-sage-500/20 focus:border-sage-500 outline-hidden"
              />
            </div>
            <div className="px-4 py-3 border-t border-natural-100 flex justify-end gap-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <button onClick={() => setStoppingMedId(null)} className="px-4 py-2 rounded-xl text-xs font-bold text-natural-500 hover:text-natural-700 hover:bg-natural-100 transition-colors">取消</button>
              <button onClick={stopMed} className="px-5 py-2 bg-terracotta-500 hover:bg-terracotta-600 text-white rounded-xl text-xs font-bold transition-colors">停用</button>
            </div>
          </motion.div>
        </div>
      )}

      {/* ── Medication Add/Edit Modal ── */}
      {showMedModal && (
        <div className="fixed inset-0 bg-natural-900/30 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4" onClick={() => setShowMedModal(false)}>
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.15, ease: 'easeOut' }}
            onClick={(e) => e.stopPropagation()}
            className="modal-surface rounded-2xl w-full max-w-md border border-natural-200/80 overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-natural-100 flex justify-between items-center">
              <div className="flex items-center gap-2">
                <Pill className="w-4 h-4 text-sage-600 shrink-0" />
                <h3 className="text-sm font-bold text-natural-900">{editingMedId ? '編輯用藥' : '新增用藥'}</h3>
              </div>
              <button onClick={() => setShowMedModal(false)} aria-label="關閉" className="p-1.5 -mr-1.5 rounded-lg text-natural-400 hover:text-natural-700 hover:bg-natural-100 transition-colors">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-natural-400 mb-1">藥物名稱 *</label>
                <input value={medForm.name} onChange={e => setMedForm(p => ({ ...p, name: e.target.value }))} className="w-full px-3 py-2 bg-natural-50 border border-natural-200 rounded-xl text-sm focus:ring-2 focus:ring-sage-500/20 focus:border-sage-500 outline-hidden" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-natural-400 mb-1">劑量</label>
                  <input value={medForm.dose} onChange={e => setMedForm(p => ({ ...p, dose: e.target.value }))} className="w-full px-3 py-2 bg-natural-50 border border-natural-200 rounded-xl text-sm focus:ring-2 focus:ring-sage-500/20 focus:border-sage-500 outline-hidden" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-natural-400 mb-1">頻率</label>
                  <input value={medForm.frequency} onChange={e => setMedForm(p => ({ ...p, frequency: e.target.value }))} className="w-full px-3 py-2 bg-natural-50 border border-natural-200 rounded-xl text-sm focus:ring-2 focus:ring-sage-500/20 focus:border-sage-500 outline-hidden" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-natural-400 mb-1">途徑</label>
                  <input value={medForm.route} onChange={e => setMedForm(p => ({ ...p, route: e.target.value }))} className="w-full px-3 py-2 bg-natural-50 border border-natural-200 rounded-xl text-sm focus:ring-2 focus:ring-sage-500/20 focus:border-sage-500 outline-hidden" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-natural-400 mb-1">開始日期</label>
                  <input type="date" value={medForm.startDate} onChange={e => setMedForm(p => ({ ...p, startDate: e.target.value }))} className="w-full min-w-0 px-2.5 py-2 bg-natural-50 border border-natural-200 rounded-xl text-sm focus:ring-2 focus:ring-sage-500/20 focus:border-sage-500 outline-hidden" />
                </div>
              </div>
            </div>
            <div className="px-4 py-3 border-t border-natural-100 flex justify-end gap-2">
              <button onClick={() => setShowMedModal(false)} className="px-4 py-2 rounded-xl text-xs font-bold text-natural-500 hover:text-natural-700 hover:bg-natural-100 transition-colors">取消</button>
              <button onClick={saveMed} disabled={!medForm.name.trim()} className="px-5 py-2 bg-sage-500 hover:bg-sage-600 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-colors">儲存</button>
            </div>
          </motion.div>
        </div>
      )}

      {/* ── Lab Add/Edit Modal ── */}
      {showLabModal && (
        <div className="fixed inset-0 bg-natural-900/30 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4" onClick={() => setShowLabModal(false)}>
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.15, ease: 'easeOut' }}
            onClick={(e) => e.stopPropagation()}
            className="modal-surface rounded-2xl w-full max-w-md border border-natural-200/80 overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-natural-100 flex justify-between items-center">
              <div className="flex items-center gap-2">
                <FlaskConical className="w-4 h-4 text-sage-600 shrink-0" />
                <h3 className="text-sm font-bold text-natural-900">{editingLabId ? '編輯檢驗' : '新增檢驗'}</h3>
              </div>
              <button onClick={() => setShowLabModal(false)} aria-label="關閉" className="p-1.5 -mr-1.5 rounded-lg text-natural-400 hover:text-natural-700 hover:bg-natural-100 transition-colors">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-natural-400 mb-1">項目名稱 *</label>
                <input value={labForm.name} onChange={e => setLabForm(p => ({ ...p, name: e.target.value }))} className="w-full px-3 py-2 bg-natural-50 border border-natural-200 rounded-xl text-sm focus:ring-2 focus:ring-sage-500/20 focus:border-sage-500 outline-hidden" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-natural-400 mb-1">分類</label>
                  <select value={labForm.category} onChange={e => setLabForm(p => ({ ...p, category: e.target.value }))} className="w-full px-3 py-2 bg-natural-50 border border-natural-200 rounded-xl text-sm focus:ring-2 focus:ring-sage-500/20 focus:border-sage-500 outline-hidden">
                    {LAB_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-natural-400 mb-1">採檢日期</label>
                  <input type="date" value={labForm.orderedDate} onChange={e => setLabForm(p => ({ ...p, orderedDate: e.target.value }))} className="w-full min-w-0 px-2.5 py-2 bg-natural-50 border border-natural-200 rounded-xl text-sm focus:ring-2 focus:ring-sage-500/20 focus:border-sage-500 outline-hidden" />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 sm:gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-natural-400 mb-1">數值</label>
                  <input value={labForm.value} onChange={e => setLabForm(p => ({ ...p, value: e.target.value }))} className="w-full px-3 py-2 bg-natural-50 border border-natural-200 rounded-xl text-sm focus:ring-2 focus:ring-sage-500/20 focus:border-sage-500 outline-hidden" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-natural-400 mb-1">單位</label>
                  <input value={labForm.unit} onChange={e => setLabForm(p => ({ ...p, unit: e.target.value }))} className="w-full px-3 py-2 bg-natural-50 border border-natural-200 rounded-xl text-sm focus:ring-2 focus:ring-sage-500/20 focus:border-sage-500 outline-hidden" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-natural-400 mb-1">參考範圍</label>
                  <input value={labForm.referenceRange} onChange={e => setLabForm(p => ({ ...p, referenceRange: e.target.value }))} className="w-full px-3 py-2 bg-natural-50 border border-natural-200 rounded-xl text-sm focus:ring-2 focus:ring-sage-500/20 focus:border-sage-500 outline-hidden" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-natural-400 mb-1">回報日期</label>
                  <input type="date" value={labForm.resultDate} onChange={e => setLabForm(p => ({ ...p, resultDate: e.target.value }))} className="w-full min-w-0 px-2.5 py-2 bg-natural-50 border border-natural-200 rounded-xl text-sm focus:ring-2 focus:ring-sage-500/20 focus:border-sage-500 outline-hidden" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-natural-400 mb-1">判讀</label>
                  <div className="flex rounded-xl overflow-hidden border border-natural-200 text-xs font-bold h-[38px]">
                    <button type="button" onClick={() => setLabForm(p => ({ ...p, isAbnormal: false, abnormalDir: '' }))} className={`flex-1 transition-all ${!labForm.isAbnormal ? 'bg-sage-100 text-sage-800' : 'bg-white text-natural-400 hover:bg-natural-50'}`}>正常</button>
                    <button type="button" onClick={() => setLabForm(p => ({ ...p, isAbnormal: true, abnormalDir: 'H' }))} className={`flex-1 transition-all border-x border-natural-200 ${labForm.abnormalDir === 'H' ? 'bg-terracotta-100 text-terracotta-700' : 'bg-white text-natural-400 hover:bg-natural-50'}`}>H</button>
                    <button type="button" onClick={() => setLabForm(p => ({ ...p, isAbnormal: true, abnormalDir: 'L' }))} className={`flex-1 transition-all ${labForm.abnormalDir === 'L' ? 'bg-clinical-100 text-clinical-700' : 'bg-white text-natural-400 hover:bg-natural-50'}`}>L</button>
                  </div>
                </div>
              </div>
            </div>
            <div className="px-4 py-3 border-t border-natural-100 flex justify-between items-center gap-2">
              <div>
                {editingLabId && (
                  <button
                    onClick={() => { deleteLab(editingLabId, labForm.name); setShowLabModal(false); }}
                    title="刪除檢驗"
                    aria-label="刪除檢驗"
                    className="p-2 rounded-xl text-terracotta-500 hover:bg-terracotta-50 hover:text-terracotta-700 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
              <div className="flex gap-2">
                <button onClick={() => setShowLabModal(false)} className="px-4 py-2 rounded-xl text-xs font-bold text-natural-500 hover:text-natural-700 hover:bg-natural-100 transition-colors">取消</button>
                <button onClick={saveLab} disabled={!labForm.name.trim()} className="px-5 py-2 bg-sage-500 hover:bg-sage-600 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-colors">儲存</button>
              </div>
            </div>
          </motion.div>
        </div>
      )}

      {/* ── Examination Add/Edit Modal ── */}
      {showExamModal && (
        <div className="fixed inset-0 bg-natural-900/30 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4" onClick={() => setShowExamModal(false)}>
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.15, ease: 'easeOut' }}
            onClick={(e) => e.stopPropagation()}
            className="modal-surface rounded-2xl w-full max-w-md border border-natural-200/80 overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-natural-100 flex justify-between items-center">
              <div className="flex items-center gap-2">
                <Scan className="w-4 h-4 text-sage-600 shrink-0" />
                <h3 className="text-sm font-bold text-natural-900">{editingExamId ? '編輯檢查' : '新增檢查'}</h3>
              </div>
              <button onClick={() => setShowExamModal(false)} aria-label="關閉" className="p-1.5 -mr-1.5 rounded-lg text-natural-400 hover:text-natural-700 hover:bg-natural-100 transition-colors">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-natural-400 mb-1">檢查名稱 *</label>
                  <input value={examForm.name} onChange={e => setExamForm(p => ({ ...p, name: e.target.value }))} className="w-full px-3 py-2 bg-natural-50 border border-natural-200 rounded-xl text-sm focus:ring-2 focus:ring-sage-500/20 focus:border-sage-500 outline-hidden" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-natural-400 mb-1">開立日期</label>
                  <input type="date" value={examForm.orderedDate} onChange={e => setExamForm(p => ({ ...p, orderedDate: e.target.value }))} className="w-full min-w-0 px-2.5 py-2 bg-natural-50 border border-natural-200 rounded-xl text-sm focus:ring-2 focus:ring-sage-500/20 focus:border-sage-500 outline-hidden" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-natural-400 mb-1">分類</label>
                  <select value={examForm.category} onChange={e => setExamForm(p => ({ ...p, category: e.target.value }))} className="w-full px-3 py-2 bg-natural-50 border border-natural-200 rounded-xl text-sm focus:ring-2 focus:ring-sage-500/20 focus:border-sage-500 outline-hidden">
                    <option value="">自動</option>
                    {EXAM_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-natural-400 mb-1">狀態</label>
                  <div className="flex rounded-xl overflow-hidden border border-natural-200 text-xs font-bold h-[38px]">
                    <button type="button" onClick={() => setExamForm(p => ({ ...p, status: 'pending' }))} className={`flex-1 transition-all ${examForm.status === 'pending' ? 'bg-clay-100 text-clay-700' : 'bg-white text-natural-400 hover:bg-natural-50'}`}>待報告</button>
                    <button type="button" onClick={() => setExamForm(p => ({ ...p, status: 'resulted' }))} className={`flex-1 transition-all border-l border-natural-200 ${examForm.status === 'resulted' ? 'bg-sage-100 text-sage-800' : 'bg-white text-natural-400 hover:bg-natural-50'}`}>已回報</button>
                  </div>
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-natural-400 mb-1">判讀</label>
                <div className="flex rounded-xl overflow-hidden border border-natural-200 text-xs font-bold h-[38px]">
                  <button type="button" onClick={() => setExamForm(p => ({ ...p, isAbnormal: false }))} className={`flex-1 transition-all ${!examForm.isAbnormal ? 'bg-sage-100 text-sage-800' : 'bg-white text-natural-400 hover:bg-natural-50'}`}>無異常</button>
                  <button type="button" onClick={() => setExamForm(p => ({ ...p, isAbnormal: true }))} className={`flex-1 transition-all border-l border-natural-200 ${examForm.isAbnormal ? 'bg-terracotta-100 text-terracotta-700' : 'bg-white text-natural-400 hover:bg-natural-50'}`}>有異常</button>
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-natural-400 mb-1">結果</label>
                <textarea value={examForm.finding} onChange={e => setExamForm(p => ({ ...p, finding: e.target.value }))} rows={3} className="w-full px-3 py-2 bg-natural-50 border border-natural-200 rounded-xl text-sm focus:ring-2 focus:ring-sage-500/20 focus:border-sage-500 outline-hidden resize-none" />
              </div>
            </div>
            <div className="px-4 py-3 border-t border-natural-100 flex justify-end gap-2">
              <button onClick={() => setShowExamModal(false)} className="px-4 py-2 rounded-xl text-xs font-bold text-natural-500 hover:text-natural-700 hover:bg-natural-100 transition-colors">取消</button>
              <button onClick={saveExam} disabled={!examForm.name.trim()} className="px-5 py-2 bg-sage-500 hover:bg-sage-600 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-colors">儲存</button>
            </div>
          </motion.div>
        </div>
      )}

      {/* ── 檢驗浮動操作彈窗（高光點選／右鍵） ── */}
      {activeLabMenu && (
        <div
          className="fixed inset-0 z-50"
          onClick={() => setActiveLabMenu(null)}
          onContextMenu={(e) => { e.preventDefault(); setActiveLabMenu(null); }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.12 }}
            onClick={(e) => e.stopPropagation()}
            style={getPopoverStyle(activeLabMenu.anchor, 280, 152)}
            className="fixed glass-surface bg-white/95 backdrop-blur-md rounded-2xl border border-natural-200/90 shadow-lg p-3 space-y-2.5"
          >
            <div className="flex items-start justify-between gap-2 pb-2 border-b border-natural-100">
              <div className="min-w-0">
                <div className="flex items-baseline gap-1.5 flex-wrap">
                  <span className="text-xs font-bold text-natural-900">{activeLabMenu.displayName}</span>
                  <span className="text-[11px] font-mono text-natural-400">
                    {activeLabMenu.date.length >= 10 ? activeLabMenu.date.slice(5).replace('-', '/') : activeLabMenu.date}
                  </span>
                </div>
                {activeLabMenu.lab.rawName && activeLabMenu.lab.rawName !== activeLabMenu.displayName && (
                  <p className="text-[10px] text-natural-400 truncate mt-0.5">{activeLabMenu.lab.rawName}</p>
                )}
              </div>
              <div className="text-right shrink-0">
                <div className={`text-sm font-mono tabular-nums ${
                  activeLabMenu.lab.status === 'pending'
                    ? 'text-natural-400 italic text-xs'
                    : activeLabMenu.lab.abnormalDir === 'H'
                    ? 'text-terracotta-600 font-bold'
                    : activeLabMenu.lab.abnormalDir === 'L'
                    ? 'text-clinical-600 font-bold'
                    : activeLabMenu.lab.isAbnormal
                    ? 'text-terracotta-600 font-bold'
                    : 'text-natural-800 font-bold'
                }`}>
                  {activeLabMenu.lab.status === 'pending'
                    ? 'pending'
                    : `${activeLabMenu.lab.value || '—'}${activeLabMenu.lab.unit ? ` ${activeLabMenu.lab.unit}` : ''}`}
                </div>
                {activeLabMenu.lab.referenceRange && (
                  <div className="text-[10px] font-mono text-natural-400">
                    參考值 {activeLabMenu.lab.referenceRange}
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => copyWithToast(formatSingleLabText(activeLabMenu.lab, activeLabMenu.displayName), '已複製此筆檢驗')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-natural-50 hover:bg-sage-50 hover:text-sage-700 text-[11px] font-bold text-natural-700 transition-colors cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                複製此筆
              </button>
              <button
                type="button"
                onClick={() => copyWithToast(formatDayLabsText(activeLabMenu.date), '已複製當日檢驗')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-natural-50 hover:bg-sage-50 hover:text-sage-700 text-[11px] font-bold text-natural-700 transition-colors cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                複製整日
              </button>
              <button
                type="button"
                onClick={() => copyWithToast(formatCategoryLabsText(activeLabMenu.cat, activeLabMenu.catItems), `已複製${activeLabMenu.cat}整表`)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-natural-50 hover:bg-sage-50 hover:text-sage-700 text-[11px] font-bold text-natural-700 transition-colors cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                複製整表
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = activeLabMenu.lab;
                  setActiveLabMenu(null);
                  openEditLab(target);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sage-50 hover:bg-sage-100 text-[11px] font-bold text-sage-700 transition-colors cursor-pointer"
              >
                <Edit3 className="w-3 h-3" />
                編輯
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = activeLabMenu.lab.id;
                  const nm = activeLabMenu.displayName;
                  setActiveLabMenu(null);
                  deleteLab(id, nm);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-terracotta-50 hover:bg-terracotta-100 text-[11px] font-bold text-terracotta-600 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                刪除
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* ── 檢查浮動操作彈窗（高光點選／⋯／右鍵） ── */}
      {activeExamMenu && (
        <div
          className="fixed inset-0 z-50"
          onClick={() => setActiveExamMenu(null)}
          onContextMenu={(e) => { e.preventDefault(); setActiveExamMenu(null); }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.12 }}
            onClick={(e) => e.stopPropagation()}
            style={getPopoverStyle(activeExamMenu.anchor, 272, 116)}
            className="fixed glass-surface bg-white/95 backdrop-blur-md rounded-2xl border border-natural-200/90 shadow-lg p-3 space-y-2.5"
          >
            <div className="flex items-baseline gap-1.5 pb-2 border-b border-natural-100 min-w-0">
              <span className="text-[11px] font-mono text-natural-400 shrink-0">
                {activeExamMenu.exam.orderedDate.length >= 10
                  ? activeExamMenu.exam.orderedDate.slice(5).replace('-', '/')
                  : activeExamMenu.exam.orderedDate}
              </span>
              <span className="text-xs font-bold text-natural-900 truncate">{activeExamMenu.exam.name}</span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const ex = activeExamMenu.exam;
                  const fullText = ex.finding
                    ? `${ex.orderedDate} ${ex.name}\n${ex.finding}`
                    : `${ex.orderedDate} ${ex.name}`;
                  copyWithToast(fullText, '已複製檢查報告');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-natural-50 hover:bg-sage-50 hover:text-sage-700 text-[11px] font-bold text-natural-700 transition-colors cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                複製全文
              </button>
              {activeExamMenu.exam.finding && (
                <button
                  type="button"
                  onClick={() => selectExamFinding(activeExamMenu.exam.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-natural-50 hover:bg-sage-50 hover:text-sage-700 text-[11px] font-bold text-natural-700 transition-colors cursor-pointer"
                >
                  <ListChecks className="w-3 h-3" />
                  全選內容
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const target = activeExamMenu.exam;
                  setActiveExamMenu(null);
                  openEditExam(target);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sage-50 hover:bg-sage-100 text-[11px] font-bold text-sage-700 transition-colors cursor-pointer"
              >
                <Edit3 className="w-3 h-3" />
                編輯
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = activeExamMenu.exam.id;
                  const nm = activeExamMenu.exam.name;
                  setActiveExamMenu(null);
                  deleteExam(id, nm);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-terracotta-50 hover:bg-terracotta-100 text-[11px] font-bold text-terracotta-600 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                刪除
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* ── 操作提示 Toast ── */}
      <AnimatePresence>
        {actionToast && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.15 }}
            className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-3.5 py-1.5 rounded-full bg-natural-900/90 text-white text-xs font-bold shadow-md flex items-center gap-1.5 pointer-events-none"
          >
            <CheckIcon className="w-3.5 h-3.5 text-sage-400" />
            <span>{actionToast}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const TodoReorderRow: React.FC<{
  item: { checkId: string; day: string; idx: number; note: { text: string; completed: boolean; order?: number }; stableKey: string };
  editData: boolean;
  todayStr: string;
  focusNote: string;
  onToggle: (checkId: string, idx: number) => void;
  onChangeText: (checkId: string, idx: number, text: string) => void;
  onEnter: () => void;
  onDelete: (checkId: string, idx: number) => void;
}> = ({
  item,
  editData,
  todayStr,
  focusNote,
  onToggle,
  onChangeText,
  onEnter,
  onDelete,
}) => {
  const dragControls = useDragControls();
  const [dragging, setDragging] = useState(false);
  const { checkId, day, idx, note } = item;

  return (
    <Reorder.Item
      value={item}
      dragListener={false}
      dragControls={dragControls}
      onDragStart={() => setDragging(true)}
      onDragEnd={() => setDragging(false)}
      dragTransition={{ bounceStiffness: 750, bounceDamping: 44 }}
      transition={{
        type: 'spring',
        stiffness: 750,
        damping: 44,
        mass: 0.55,
      }}
      className={`relative flex gap-2 items-start min-h-[42px] py-2 rounded-lg bg-white group/item transition-shadow duration-100 ${
        dragging ? 'z-20 shadow-md ring-1 ring-sage-300/80 select-none' : 'z-0 shadow-none'
      }`}
    >
      {/* 拖曳手把：僅編輯模式平滑展開，支援觸控與滑鼠上下拖曳且不選取文字 */}
      <div
        onPointerDown={editData ? (e) => { e.preventDefault(); dragControls.start(e); } : undefined}
        aria-label="拖曳排序"
        className={`shrink-0 h-7 -mt-0.5 flex items-center justify-center text-natural-300 hover:text-sage-600 cursor-grab active:cursor-grabbing touch-none select-none overflow-hidden transition-all duration-200 ${
          editData ? 'w-5 opacity-100' : 'w-0 opacity-0 pointer-events-none'
        }`}
      >
        <GripVertical className="w-4 h-4 shrink-0" />
      </div>

      {/* 圓形勾選框：改用原生 CSS active:scale-90，避免 motion whileTap 與 layout 投影打架造成縮水 */}
      <button
        type="button"
        onClick={() => onToggle(checkId, idx)}
        aria-label="標為完成"
        className="w-7 h-7 -ml-1 -mt-0.5 flex items-center justify-center shrink-0 cursor-pointer active:scale-90 transition-transform duration-100"
      >
        <span className="w-[18px] h-[18px] rounded-full border-[1.5px] bg-white border-natural-300 group-hover/item:border-sage-400 flex items-center justify-center transition-colors duration-200" />
      </button>

      <div className={`flex-1 min-w-0 flex items-start gap-2 pt-0.5 ${dragging ? 'pointer-events-none select-none' : ''}`}>
        <LiveInput
          value={note.text}
          placeholder="待辦…"
          autoFocus={focusNote === `${checkId}-${idx}`}
          onChange={(v) => onChangeText(checkId, idx, v)}
          onEnter={onEnter}
          className="flex-1 min-w-0 bg-transparent text-sm font-medium leading-snug focus:outline-hidden border-b border-transparent focus:border-sage-400 placeholder-natural-300 text-natural-900"
        />
        <span
          className={`shrink-0 text-[11px] font-bold tabular-nums leading-snug pt-0.5 empty:hidden ${
            day < todayStr ? 'text-terracotta-500' : day === todayStr ? 'text-sage-600' : 'text-clinical-500'
          }`}
          title={day < todayStr ? `${day} 逾期未完成` : day === todayStr ? '今天' : `排定 ${day}`}
        >
          {relDay(day)}
        </span>
      </div>

      {/* 刪除鈕：檢視態隱藏避免誤觸，編輯態平滑展開 */}
      <button
        onClick={() => onDelete(checkId, idx)}
        tabIndex={editData ? 0 : -1}
        aria-label="刪除待辦"
        className={`shrink-0 h-7 -mt-0.5 flex items-center justify-center text-natural-300 hover:text-terracotta-500 overflow-hidden transition-all duration-200 ${
          editData ? 'w-7 opacity-100' : 'w-0 opacity-0 pointer-events-none'
        }`}
      >
        <Trash2 className="w-3.5 h-3.5 shrink-0" />
      </button>
    </Reorder.Item>
  );
}

function DropdownSelect({
  value,
  onChange,
  options,
  bare = false,
  triggerContent,
  triggerClassName,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string; triggerClass: string; dotColor: string }[];
  /** 只顯示文字（無點、無邊框），給性別這種已經用顏色表示的欄位 */
  bare?: boolean;
  /** 自訂觸發鈕的內容與樣式（例：拿床號 chip 當狀態選單的入口） */
  triggerContent?: React.ReactNode;
  triggerClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const current = options.find(o => o.value === value) ?? options[0];

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(p => !p)}
        title={triggerContent ? `${current.label}（點擊變更）` : current.label}
        className={triggerContent
          ? triggerClassName
          : bare
            ? 'text-sm font-bold text-natural-500 hover:text-natural-800 transition-colors'
            : `flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-bold tracking-wide transition-all ${current.triggerClass}`}
      >
        {triggerContent}
        {!triggerContent && !bare && <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${current.dotColor}`} />}
        {!triggerContent && current.label}
        {!triggerContent && !bare && <ChevronDown className={`w-3 h-3 transition-transform duration-150 ${open ? 'rotate-180' : ''}`} />}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.12 }}
            className="absolute top-full mt-1.5 left-0 glass-surface rounded-xl border border-natural-200/80 overflow-hidden z-50 min-w-max"
          >
            {options.map(o => (
              <button
                key={o.value}
                type="button"
                onClick={() => { onChange(o.value); setOpen(false); }}
                className={`w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-bold text-left transition-colors hover:bg-natural-50 ${
                  o.value === value ? 'bg-natural-50' : ''
                }`}
              >
                <span className={`w-2 h-2 rounded-full shrink-0 ${o.dotColor}`} />
                <span className={o.value === value ? 'text-natural-900' : 'text-natural-500'}>{o.label}</span>
                {o.value === value && <CheckIcon className="w-3.5 h-3.5 ml-auto text-sage-500" />}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

