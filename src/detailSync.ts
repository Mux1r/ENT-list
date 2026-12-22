// 匯入後背景抓詳情的純邏輯（佇列、合併時不蓋掉手動修改）。獨立成一支方便 check 檔直接跑。
import { Patient } from './types';
import { HisInpatient, HisPatientDetail, mergeHisDetailIntoPatient } from './services/hisService';

export type DetailBaseline = Pick<Patient, 'diagnosis' | 'opDate' | 'opProcedure'>;

export interface DetailTarget {
  patientId: string;
  hp: Pick<HisInpatient, 'chartNumber' | 'name' | 'bedNumber' | 'vsn' | 'idNo' | 'division'>;
  baseline: DetailBaseline;   // 排入佇列當下的值，用來判斷使用者之後有沒有手動改過
}

export const baselineOf = (p: DetailBaseline): DetailBaseline =>
  ({ diagnosis: p.diagnosis, opDate: p.opDate, opProcedure: p.opProcedure });

/** 以最新的病患資料合併詳情；排入佇列後被改過的診斷／手術欄位以使用者的為準。 */
export function mergeDetail(latest: Patient, detail: HisPatientDetail, baseline: DetailBaseline): Patient {
  const merged = mergeHisDetailIntoPatient(latest, detail);
  const keep: Partial<Patient> = {};
  for (const k of ['diagnosis', 'opDate', 'opProcedure'] as const) {
    if ((latest[k] ?? '') !== (baseline[k] ?? '')) keep[k] = latest[k];
  }
  return { ...merged, ...keep };
}

/** 依序取件、同時最多 concurrency 件。單件失敗不影響其他件；取消後不再取新件。 */
export async function runQueue<T>(
  items: T[],
  worker: (item: T) => Promise<void>,
  opts: { concurrency?: number; isCancelled: () => boolean; onSettled: (item: T, ok: boolean) => void },
): Promise<void> {
  let next = 0;
  const lane = async () => {
    while (next < items.length && !opts.isCancelled()) {
      const item = items[next++];
      let ok = true;
      try { await worker(item); } catch { ok = false; }
      if (!opts.isCancelled()) opts.onSettled(item, ok);
    }
  };
  await Promise.all(Array.from({ length: opts.concurrency ?? 2 }, lane));
}
