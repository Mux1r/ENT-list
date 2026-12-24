import React, { useState, useRef, useEffect } from 'react';
import { Patient, Gender } from '../types';
import { X, Clipboard, ImageIcon, Loader2, Check, Plus, RefreshCw, Settings2, Building2 } from 'lucide-react';
import { motion } from 'motion/react';
import { analyzePatientListImage, ExtractedPatientRow } from '../services/geminiService';
import {
  HisDivision,
  HisDoctor,
  HisInpatient,
  HisPinError,
  loadHisConfig,
  saveHisConfig,
  fetchHisMeta,
  fetchHisDivDoctors,
  fetchHisPatients,
  hisInpatientToPatient,
} from '../services/hisService';

interface ImportModalProps {
  // detailRows：要在背景抓詳情的病患。沒帶＝只匯入名單
  onImport: (patients: Patient[], isFullList?: boolean, detailRows?: HisInpatient[]) => Promise<void>;
  onCancel: () => void;
  onManualAdd: () => void;
  autoLoadHis?: boolean;
  existingChartNumbers?: Set<string>;
}

type ImportMode = 'his' | 'screenshot';

export default function ImportModal({ onImport, onCancel, onManualAdd, autoLoadHis = false, existingChartNumbers }: ImportModalProps) {
  const [importMode, setImportMode] = useState<ImportMode>('his');

  // HIS tab state
  const [hisCfg, setHisCfg] = useState(() => loadHisConfig());
  const [showHisSettings, setShowHisSettings] = useState(false);
  const [hisDivs, setHisDivs] = useState<HisDivision[]>([]);
  const [hisDocs, setHisDocs] = useState<HisDoctor[]>([]);
  const [hisPatients, setHisPatients] = useState<HisInpatient[] | null>(null);
  const [hisSelectedCharts, setHisSelectedCharts] = useState<Set<string>>(new Set());
  const [hisIncludeDetails, setHisIncludeDetails] = useState(true);
  const [hisFullList, setHisFullList] = useState(true);
  const [hisLoading, setHisLoading] = useState(false);
  const [hisError, setHisError] = useState('');
  const didAutoLoadRef = useRef(false);

  // Load HIS divisions & doctors when HIS tab opens; auto-load patients on daily 07:00 prompt
  useEffect(() => {
    if (importMode !== 'his') return;
    let cancelled = false;
    (async () => {
      try {
        const meta = await fetchHisMeta(hisCfg.baseUrl);
        if (cancelled) return;
        setHisDivs(meta.divisions || []);
        const docs = await fetchHisDivDoctors(hisCfg.baseUrl, hisCfg.division);
        if (!cancelled) setHisDocs(docs);
        setHisError('');
        if (autoLoadHis && !didAutoLoadRef.current && !cancelled) {
          didAutoLoadRef.current = true;
          handleHisLoadPatients();
        }
      } catch (err: any) {
        if (cancelled) return;
        setHisError(err?.message || '無法連線至院內伺服器');
        if (err instanceof HisPinError) setShowHisSettings(true);
      }
    })();
    return () => { cancelled = true; };
  }, [importMode, hisCfg.baseUrl, hisCfg.pin]);

  const handleHisDivChange = async (divCode: string) => {
    const next = { ...hisCfg, division: divCode, doctorCode: '' };
    setHisCfg(next);
    saveHisConfig(next);
    setHisPatients(null);
    try {
      const docs = await fetchHisDivDoctors(next.baseUrl, divCode);
      setHisDocs(docs);
    } catch {
      setHisDocs([]);
    }
  };

  const handleHisDrChange = (drCode: string) => {
    const next = { ...hisCfg, doctorCode: drCode };
    setHisCfg(next);
    saveHisConfig(next);
  };

  const handleHisLoadPatients = async () => {
    setHisLoading(true);
    setHisError('');
    saveHisConfig(hisCfg);
    try {
      const list = await fetchHisPatients(hisCfg.baseUrl, hisCfg.division, hisCfg.doctorCode);
      setHisPatients(list);
      setHisSelectedCharts(new Set(list.map(p => p.chartNumber)));
      setHisFullList(!hisCfg.doctorCode);
      if (list.length === 0 && (!existingChartNumbers || existingChartNumbers.size === 0)) {
        setHisError('該條件下目前無在院病患。');
      }
    } catch (err: any) {
      setHisError(err?.message || '載入失敗');
    } finally {
      setHisLoading(false);
    }
  };

  const toggleHisChart = (chart: string) => {
    setHisSelectedCharts(prev => {
      const next = new Set(prev);
      next.has(chart) ? next.delete(chart) : next.add(chart);
      return next;
    });
  };

  const canConfirmZeroDischarge = Boolean(
    hisPatients && hisPatients.length === 0 && hisFullList && (existingChartNumbers?.size ?? 0) > 0
  );

  const handleConfirmHisImport = async () => {
    if (!hisPatients) return;
    const chosen = hisPatients.filter(p => hisSelectedCharts.has(p.chartNumber));
    if (chosen.length === 0 && !canConfirmZeroDischarge) return;

    setHisLoading(true);
    setHisError('');
    try {
      // 名單先寫入並關窗，詳情由 App 在背景抓
      await onImport(
        chosen.map(hisInpatientToPatient),
        hisFullList && chosen.length === hisPatients.length,
        hisIncludeDetails ? chosen : [],
      );
    } catch (err: any) {
      setHisError(err?.message || '匯入失敗');
    } finally {
      setHisLoading(false);
    }
  };

  // Screenshot tab state
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [extractedRows, setExtractedRows] = useState<ExtractedPatientRow[] | null>(null);
  const [analyzeError, setAnalyzeError] = useState('');
  const imageInputRef = useRef<HTMLInputElement>(null);

  const handleImageSelect = (file: File) => {
    setImageFile(file);
    setImagePreviewUrl(URL.createObjectURL(file));
    setExtractedRows(null);
    setAnalyzeError('');
  };

  // Ctrl+V 直接貼上截圖（螢幕擷取工具會把圖片放進剪貼簿）
  useEffect(() => {
    if (importMode !== 'screenshot') return;
    const onPaste = (e: ClipboardEvent) => {
      const file = Array.from(e.clipboardData?.items || [])
        .find(i => i.type.startsWith('image/'))?.getAsFile();
      if (file) { e.preventDefault(); handleImageSelect(file); }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [importMode]);

  const handleAnalyze = async () => {
    if (!imageFile) return;
    setAnalyzing(true);
    setAnalyzeError('');
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const base64 = (e.target?.result as string).split(',')[1];
        const rows = await analyzePatientListImage(base64, imageFile.type);
        if (rows.length === 0) {
          setAnalyzeError('截圖解析結果為空，建議：① 確認截圖夠清晰 ② 截取僅包含病患清單的區域（去除多餘邊框）再重試。');
        } else {
          setExtractedRows(rows);
        }
      } catch (err: any) {
        const msg: string = err?.message || '';
        if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('quota')) {
          setAnalyzeError('Gemini API 配額已用盡（429）。請至 Google AI Studio 啟用付費方案，或等待明日配額重置後再試。');
        } else if (msg.includes('API_KEY') || msg.includes('401') || msg.includes('403')) {
          setAnalyzeError('API Key 無效或未授權，請確認 .env 中的 GEMINI_API_KEY 是否正確。');
        } else {
          setAnalyzeError(`分析失敗：${msg || '未知錯誤，請重試。'}`);
        }
      } finally {
        setAnalyzing(false);
      }
    };
    reader.readAsDataURL(imageFile);
  };

  const handleConfirmScreenshot = () => {
    if (!extractedRows) return;
    const today = new Date().toISOString().split('T')[0];
    const patients: Patient[] = extractedRows.map(row => ({
      id: '',
      name: row.name,
      bedNumber: row.bedNumber,
      chartNumber: row.chartNumber,
      age: row.age,
      gender: (row.gender === 'Female' ? 'Female' : 'Male') as Gender,
      admissionDate: row.admissionDate || today,
      diagnosis: '',
      status: 'Stable',
      medications: [],
      labTests: [],
      examinations: [],
      dailyChecks: [],
    }));
    onImport(patients, true); // 截圖是最新的完整清單
  };

  const segmentClass = (active: boolean) =>
    `flex items-center justify-center gap-1.5 py-2.5 px-2 text-xs font-bold transition-[color] duration-150 whitespace-nowrap ${
      active
        ? 'folder-tab-active text-sage-700'
        : 'rounded-t-xl text-natural-400 hover:text-natural-700'
    }`;

  return (
    <div className="fixed inset-0 bg-natural-900/30 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.16, ease: 'easeOut' }}
        className="modal-surface w-full max-w-2xl max-h-[88vh] sm:max-h-[90vh] flex flex-col rounded-2xl overflow-hidden border border-natural-200/80"
      >
        <div className="shrink-0 bg-chrome px-4 py-3.5 sm:px-5 flex justify-between items-center">
          <div className="flex items-center gap-2 min-w-0">
            <Clipboard className="w-4 h-4 text-sage-600 shrink-0" />
            <h3 className="text-base font-bold text-natural-900 leading-tight">匯入病患</h3>
          </div>
          <button
            onClick={onCancel}
            aria-label="關閉"
            className="p-1.5 -mr-1.5 rounded-lg text-natural-400 hover:text-natural-700 hover:bg-natural-100 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 3 種匯入方式：與病患內頁、今日排程一致的柔和色帶＋凹圓角白底頁籤 */}
        <div className="shrink-0 folder-tab-tray px-2.5 pt-1.5 grid grid-cols-3 gap-1 overflow-hidden">
          <button onClick={() => setImportMode('his')} className={segmentClass(importMode === 'his')}>
            <Building2 className="w-3.5 h-3.5 shrink-0" />
            醫院系統
          </button>
          <button onClick={() => setImportMode('screenshot')} className={segmentClass(importMode === 'screenshot')}>
            <ImageIcon className="w-3.5 h-3.5 shrink-0" />
            截圖
          </button>
          <button onClick={onManualAdd} className={segmentClass(false)}>
            <Plus className="w-3.5 h-3.5 shrink-0 text-sage-600" />
            手動
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {/* ── 醫院系統直接同步 ── */}
          {importMode === 'his' && (
            <div className="space-y-3.5">
              <div className="space-y-2 sm:space-y-0 sm:flex sm:items-center sm:gap-2">
                <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-1">
                  <select
                    value={hisCfg.division}
                    onChange={(e) => handleHisDivChange(e.target.value)}
                    className="w-full min-w-0 sm:flex-1 px-3 py-2.5 rounded-xl border border-natural-200 bg-natural-50 text-xs font-bold text-natural-800 outline-hidden focus:border-sage-500"
                  >
                    {hisDivs.length === 0 ? (
                      <option value={hisCfg.division}>耳鼻喉科 {hisCfg.division}</option>
                    ) : (
                      hisDivs.map(d => (
                        <option key={d.code} value={d.code}>
                          {d.fullName} {d.code}
                        </option>
                      ))
                    )}
                  </select>
                  <select
                    value={hisCfg.doctorCode}
                    onChange={(e) => handleHisDrChange(e.target.value)}
                    className="w-full min-w-0 sm:flex-1 px-3 py-2.5 rounded-xl border border-natural-200 bg-natural-50 text-xs font-bold text-natural-800 outline-hidden focus:border-sage-500"
                  >
                    <option value="">全部主治醫師</option>
                    {hisDocs.map(d => (
                      <option key={d.code} value={d.code}>
                        {d.name} {d.code}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={handleHisLoadPatients}
                    disabled={hisLoading}
                    className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 bg-sage-500 text-white px-4 py-2.5 rounded-xl font-bold text-xs tracking-wider hover:bg-sage-600 transition-all disabled:opacity-60"
                  >
                    {hisLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                    載入病患
                  </button>
                  <button
                    onClick={() => setShowHisSettings(s => !s)}
                    title="院內伺服器設定與自動同步"
                    aria-label="院內伺服器設定"
                    className={`p-2.5 rounded-xl border transition-colors shrink-0 ${
                      showHisSettings ? 'border-sage-400 bg-sage-50 text-sage-700' : 'border-natural-200 text-natural-400 hover:text-natural-700'
                    }`}
                  >
                    <Settings2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {showHisSettings && (
                <div className="bg-natural-50 border border-natural-200 rounded-xl p-3.5 space-y-2.5 text-xs">
                  <div className="space-y-1">
                    <label className="font-bold text-natural-600">伺服器網址（固定入口自動選可用節點）</label>
                    <input
                      type="url"
                      value={hisCfg.baseUrl}
                      onChange={(e) => {
                        const next = { ...hisCfg, baseUrl: e.target.value };
                        setHisCfg(next);
                        saveHisConfig(next);
                      }}
                      placeholder="https://mux1r.github.io/his-bridge"
                      className="w-full px-3 py-2 rounded-lg border border-natural-200 bg-white font-mono text-xs text-natural-800 outline-hidden focus:border-sage-500"
                    />
                    <p className="text-[11px] text-natural-500">
                      預設 https://mux1r.github.io/his-bridge 會自動從 wpb005 / wpb128 / wpb265 / wpi018 與本機挑選可用節點
                    </p>
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="his-pin" className="font-bold text-natural-600">PIN 碼</label>
                    {/* 離開欄位或按 Enter 才送出：邊打邊連線會被當成一直輸入錯誤而鎖住 */}
                    <input
                      id="his-pin"
                      type="password"
                      inputMode="numeric"
                      autoComplete="off"
                      defaultValue={hisCfg.pin}
                      onBlur={(e) => {
                        const pin = e.target.value.trim();
                        if (pin === hisCfg.pin) return;
                        const next = { ...hisCfg, pin };
                        saveHisConfig(next);
                        setHisError('');
                        setHisCfg(next);
                      }}
                      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                      placeholder="填完按 Enter"
                      className="w-full px-3 py-2 rounded-lg border border-natural-200 bg-white font-mono text-xs text-natural-800 outline-hidden focus:border-sage-500"
                    />
                    <p className="text-[11px] text-natural-500">沒有開 Tailscale 時才需要。只存在這台裝置，登出時會清掉。</p>
                  </div>
                  <label className="flex items-center gap-2 font-bold text-natural-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hisCfg.dailyAutoSync}
                      onChange={(e) => {
                        const next = { ...hisCfg, dailyAutoSync: e.target.checked };
                        setHisCfg(next);
                        saveHisConfig(next);
                      }}
                      className="accent-sage-600 w-4 h-4 shrink-0"
                    />
                    <span>每日 07:00 後首次開啟自動跳出匯入視窗</span>
                  </label>
                  <label className="flex items-center gap-2 font-bold text-natural-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hisCfg.autoSync}
                      onChange={(e) => {
                        const next = { ...hisCfg, autoSync: e.target.checked };
                        setHisCfg(next);
                        saveHisConfig(next);
                      }}
                      className="accent-sage-600 w-4 h-4 shrink-0"
                    />
                    <span>進入病患頁自動同步詳情（不自動匯入名單）</span>
                  </label>
                </div>
              )}

              {hisError && (
                <p className="text-xs text-terracotta-700 bg-terracotta-50 border border-terracotta-200/70 rounded-xl px-3.5 py-2.5 leading-relaxed">
                  {hisError}
                </p>
              )}

              {hisPatients && hisPatients.length === 0 && (existingChartNumbers?.size ?? 0) > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-3 space-y-2.5 text-xs text-natural-700">
                  <p className="font-semibold text-amber-800">
                    該條件下目前無在院病患（0 位）。若原本的病患皆已出院，勾選下方選項即可將未在清單者轉為出院。
                  </p>
                  <label className="flex items-center gap-1.5 cursor-pointer font-medium">
                    <input
                      type="checkbox"
                      checked={hisFullList}
                      onChange={(e) => setHisFullList(e.target.checked)}
                      className="accent-sage-600 shrink-0"
                    />
                    <span>未在清單者轉出院（自動帶入今日出院日）</span>
                  </label>
                </div>
              )}

              {hisPatients && hisPatients.length > 0 && (
                <div className="space-y-3">
                  <div className="border border-natural-200 rounded-xl overflow-hidden">
                    <div className="max-h-64 overflow-y-auto overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="sticky top-0 bg-natural-100 text-natural-500 whitespace-nowrap">
                          <tr>
                            <th className="px-3 py-2 text-left w-8">
                              <input
                                type="checkbox"
                                checked={hisSelectedCharts.size === hisPatients.length}
                                onChange={(e) =>
                                  setHisSelectedCharts(e.target.checked ? new Set(hisPatients.map(p => p.chartNumber)) : new Set())
                                }
                                className="accent-sage-600"
                              />
                            </th>
                            <th className="px-2 py-2 text-left font-bold">床號</th>
                            <th className="px-2 py-2 text-left font-bold">姓名</th>
                            <th className="px-2 py-2 text-left font-bold">病歷號</th>
                            <th className="px-2 py-2 text-left font-bold">性/齡</th>
                            <th className="px-2 py-2 text-left font-bold">入院日</th>
                            <th className="px-2 py-2 text-left font-bold">主治</th>
                          </tr>
                        </thead>
                        <tbody className="whitespace-nowrap">
                          {hisPatients.map((row, i) => (
                            <tr
                              key={row.chartNumber}
                              onClick={() => toggleHisChart(row.chartNumber)}
                              className={`cursor-pointer ${i % 2 === 0 ? 'bg-white' : 'bg-natural-50'} hover:bg-sage-50/50`}
                            >
                              <td className="px-3 py-2">
                                <input
                                  type="checkbox"
                                  checked={hisSelectedCharts.has(row.chartNumber)}
                                  onChange={() => {}}
                                  className="accent-sage-600"
                                />
                              </td>
                              <td className="px-2 py-2 font-mono font-bold text-natural-800">{row.bedNumber}</td>
                              <td className="px-2 py-2 font-bold text-natural-900">
                                {row.name}
                                {existingChartNumbers?.has(row.chartNumber) && (
                                  <span className="ml-1.5 text-[10px] font-bold text-sage-600 bg-sage-50 px-1.5 py-0.5 rounded">在院</span>
                                )}
                              </td>
                              <td className="px-2 py-2 font-mono text-natural-500">{row.chartNumber}</td>
                              <td className="px-2 py-2">{row.gender === 'Female' ? '女' : '男'} {row.age}</td>
                              <td className="px-2 py-2 font-mono text-natural-500">{row.admissionDate}</td>
                              <td className="px-2 py-2 text-natural-600">
                                {row.doctorName || row.doctorCode}
                                {row.isSecondary && (
                                  <span
                                    title={row.secondaryDoctorNames?.length ? `二線主治：${row.secondaryDoctorNames.join('、')}` : '二線主治'}
                                    className="ml-1.5 text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded"
                                  >
                                    二線{row.secondaryDoctorNames?.length ? ` ${row.secondaryDoctorNames[0]}` : ''}
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-natural-600">
                    <label className="flex items-center gap-1.5 cursor-pointer font-medium">
                      <input
                        type="checkbox"
                        checked={hisIncludeDetails}
                        onChange={(e) => setHisIncludeDetails(e.target.checked)}
                        className="accent-sage-600 shrink-0"
                      />
                      <span>背景同步診斷、手術、用藥、檢驗與檢查（含既有病患更新）</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer font-medium">
                      <input
                        type="checkbox"
                        checked={hisFullList}
                        onChange={(e) => setHisFullList(e.target.checked)}
                        className="accent-sage-600 shrink-0"
                      />
                      <span>未在清單者轉出院</span>
                    </label>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ── 截圖辨識匯入 ── */}
          {importMode === 'screenshot' && (
            <div className="space-y-3.5">
              {/* Drop zone */}
              <div
                className="border-2 border-dashed border-natural-200 rounded-2xl p-6 sm:p-8 text-center hover:border-sage-300 transition-colors bg-natural-50 relative group cursor-pointer"
                onClick={() => imageInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files[0];
                  if (file?.type.startsWith('image/')) handleImageSelect(file);
                }}
              >
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) handleImageSelect(f); }}
                />
                {imagePreviewUrl ? (
                  <img src={imagePreviewUrl} alt="preview" className="max-h-48 mx-auto rounded-lg object-contain" />
                ) : (
                  <div className="space-y-2">
                    <ImageIcon className="w-9 h-9 text-natural-300 group-hover:text-sage-400 mx-auto transition-colors" />
                    <p className="text-sm font-bold text-natural-600">選擇或貼上截圖</p>
                  </div>
                )}
              </div>

              {analyzeError && (
                <p className="text-xs text-terracotta-700 bg-terracotta-50 border border-terracotta-200/70 rounded-xl px-3.5 py-2.5 leading-relaxed">
                  {analyzeError}
                </p>
              )}

              {/* Extracted result table */}
              {extractedRows && extractedRows.length > 0 && (
                <div className="border border-natural-200 rounded-xl overflow-hidden">
                  <div className="max-h-64 overflow-y-auto overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="sticky top-0 bg-natural-100 text-natural-500 whitespace-nowrap">
                        <tr>
                          <th className="px-3 py-2 text-left font-bold">床號</th>
                          <th className="px-3 py-2 text-left font-bold">姓名</th>
                          <th className="px-3 py-2 text-left font-bold">病歷號</th>
                          <th className="px-3 py-2 text-left font-bold">性別</th>
                          <th className="px-3 py-2 text-left font-bold">年齡</th>
                          <th className="px-3 py-2 text-left font-bold">入院日期</th>
                        </tr>
                      </thead>
                      <tbody className="whitespace-nowrap">
                        {extractedRows.map((row, i) => (
                          <tr key={i} className={i % 2 === 0 ? 'bg-white' : 'bg-natural-50'}>
                            <td className="px-3 py-2 font-mono font-bold text-natural-800">{row.bedNumber}</td>
                            <td className="px-3 py-2 font-bold text-natural-900">{row.name}</td>
                            <td className="px-3 py-2 font-mono text-natural-500">{row.chartNumber}</td>
                            <td className="px-3 py-2">{row.gender === 'Female' ? '女' : '男'}</td>
                            <td className="px-3 py-2">{row.age}</td>
                            <td className="px-3 py-2 font-mono text-natural-500">{row.admissionDate || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 固定底部操作列 */}
        <div className="shrink-0 border-t border-natural-100 bg-white px-4 py-3 sm:px-5 flex items-center justify-between gap-2">
          <button
            onClick={onCancel}
            className="px-4 py-2 rounded-xl text-natural-500 font-bold text-xs tracking-wider hover:text-natural-700 hover:bg-natural-100 transition-colors"
          >
            取消
          </button>

          {importMode === 'his' && (
            <div className="flex items-center gap-2.5 min-w-0">
              {hisPatients && (hisSelectedCharts.size > 0 || canConfirmZeroDischarge) && (
                <button
                  onClick={handleConfirmHisImport}
                  disabled={hisLoading}
                  className="shrink-0 flex items-center gap-1.5 bg-sage-500 text-white px-4 py-2.5 rounded-xl font-bold text-xs tracking-wider shadow-xs hover:bg-sage-600 transition-all disabled:opacity-60"
                >
                  {hisLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  {hisSelectedCharts.size > 0 ? `確認匯入 ${hisSelectedCharts.size} 位` : '同步轉出院（0 位在院）'}
                </button>
              )}
            </div>
          )}

          {importMode === 'screenshot' && (
            <div className="flex items-center gap-2">
              {imageFile && !extractedRows && (
                <button
                  onClick={handleAnalyze}
                  disabled={analyzing}
                  className="flex items-center gap-1.5 bg-sage-500 text-white px-4 py-2.5 rounded-xl font-bold text-xs tracking-wider shadow-xs hover:bg-sage-600 transition-all disabled:opacity-60"
                >
                  {analyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImageIcon className="w-4 h-4" />}
                  {analyzing ? '分析中...' : '分析截圖'}
                </button>
              )}
              {extractedRows && extractedRows.length > 0 && (
                <>
                  <button
                    onClick={() => { setExtractedRows(null); setImageFile(null); setImagePreviewUrl(null); }}
                    className="px-3.5 py-2.5 rounded-xl border border-natural-200 bg-white text-natural-600 font-bold text-xs hover:bg-natural-50 transition-colors"
                  >
                    重選
                  </button>
                  <button
                    onClick={handleConfirmScreenshot}
                    className="flex items-center gap-1.5 bg-sage-500 text-white px-4 py-2.5 rounded-xl font-bold text-xs tracking-wider shadow-xs hover:bg-sage-600 transition-all"
                  >
                    <Check className="w-4 h-4" />
                    匯入 {extractedRows.length} 位
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
}
