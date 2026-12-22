import { differenceInCalendarDays } from 'date-fns';

export type Gender = 'Male' | 'Female' | 'Other';

// AI 匯入的 diagnosis 常是 problem list 陣列（甚至 [{problem: '...'}]），
// 直接放進 string 欄位畫面上就變 [object Object]。匯入／讀取邊界一律過這裡。
export const asText = (v: unknown): string =>
  v == null ? ''
    : Array.isArray(v) ? v.map(asText).filter(Boolean).join('；')
    : typeof v === 'object' ? Object.values(v as object).map(asText).filter(Boolean).join(' ')
    : String(v);

// 病患列表與病患詳情共用的色票：床號底色＝狀態，姓名文字色＝性別
export const STATUS_TONE: Record<string, { label: string; dot: string; chip: string }> = {
  // 框線用飽和色 + 半透明：色相夠鮮，明度還是淡的
  Stable: { label: 'Stable', dot: 'bg-sage-400', chip: 'bg-sage-50 text-sage-700 border-sage-500/45' },
  Critical: { label: 'Critical', dot: 'bg-terracotta-500', chip: 'bg-terracotta-50 text-terracotta-700 border-terracotta-500/45' },
  'Discharge Pending': { label: 'Discharge Pending', dot: 'bg-clinical-500', chip: 'bg-clinical-50 text-clinical-700 border-clinical-500/45' },
  Discharged: { label: 'Discharged', dot: 'bg-natural-300', chip: 'bg-natural-100 text-natural-500 border-natural-400/40' },
};

// 近日期講「今／明／後」，其餘寫 MM/DD。出院日與手術日的 badge 共用。
export const relDay = (isoDate: string) => {
  const d = new Date(isoDate + 'T00:00');
  if (isNaN(d.getTime())) return isoDate;
  const n = differenceInCalendarDays(d, new Date());
  return n === 0 ? '今' : n === 1 ? '明' : n === 2 ? '後' : isoDate.slice(5).replace('-', '/');
};

export const GENDER_TEXT: Record<string, string> = {
  Male: 'text-clinical-700',
  Female: 'text-blush-600',
  Other: 'text-natural-500',
};

// 各評估項目一律選填：「鍵不存在」＝未評估，與「評估了，正常」是不同的事。
// 舊資料的必填值仍可直接讀取，不需 migration。
export interface ENTChecklist {
  id: string;
  date: string;
  bleeding?: 'None' | 'Minor' | 'Significant';
  airway?: 'Clear' | 'Stridor' | 'Obstructed';
  swallowing?: 'Normal' | 'Dysphagia' | 'NPO';
  facialNerve?: 'Intact' | 'Paresis' | 'Paralysis';
  hoarseness?: boolean;
  drainAmount?: number;
  woundStatus?: 'Clean' | 'Hyperemia' | 'Discharge';
  painLevel?: number;
  fever?: number;
  flap?: 'Viable' | 'Congested' | 'Ischemic' | 'Failed';
  tracheostomy?: 'In situ' | 'Capped' | 'Decannulated';
  calcium?: number;
  // ponytail: 單一總量。雙側/多條 drain 分別記錄的話改成 drains[]，目前先寫進 notes
  notes: { text: string; completed: boolean; order?: number }[];
}

export interface Medication {
  id: string;
  name: string;
  dose: string;
  frequency: string;
  route?: string;
  startDate: string;
  endDate?: string;
  stopReason?: string;
}

export interface LabTest {
  id: string;
  name: string;
  rawName?: string;
  orderedDate: string;
  resultDate?: string;
  value?: string;
  unit?: string;
  referenceRange?: string;
  isAbnormal?: boolean;
  abnormalDir?: 'H' | 'L';
  status: 'pending' | 'resulted';
  category?: string;
}

export interface Examination {
  id: string;
  name: string;
  orderedDate: string;
  status: 'pending' | 'resulted';
  finding?: string;
  // X光／CT／MRI／PET／病理。沒填就由 examCategory() 從名稱猜（見 exams.ts）
  category?: string;
  // 報告有沒有異常發現。影像是文字報告，只有「有／無」，不像檢驗分 H/L
  isAbnormal?: boolean;
}

export interface Patient {
  id: string;
  name: string;
  bedNumber: string;
  age: number;
  gender: Gender;
  chartNumber: string;
  admissionDate: string;
  diagnosis: string;
  problems?: string[];       // 完整問題清單（主診斷顯示第 1 項，其餘放按鈕）
  status: 'Stable' | 'Critical' | 'Discharge Pending' | 'Discharged';
  medications: Medication[];
  labTests: LabTest[];
  examinations: Examination[];
  dailyChecks: ENTChecklist[];
  briefing?: string;          // 交班報告原文 (markdown)
  briefingUpdatedAt?: string; // 交班最後更新時間 (ISO)
  briefingDataHash?: string;  // 上次產生交班時的臨床資料指紋（無變動可跳過重跑 GMR）
  hisSyncedAt?: string;       // 院內資料最後同步時間 (ISO)
  // ponytail: 單場刀。一人多場/多天要排的話再改成 operations[]
  opDate?: string;       // YYYY-MM-DD
  opProcedure?: string;  // 術式
  dischargeDate?: string; // YYYY-MM-DD 預計出院日，沒定就留空
  secondLine?: string;    // 二線病患：主責醫師名。''＝非二線；沒填＝未知（手動新增、截圖匯入）
  // kept optional for backward compat with existing Firestore docs
  admissionDiagnosis?: string;
  preliminaryDiagnosis?: string;
  treatmentPlan?: string;
}
