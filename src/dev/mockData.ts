/**
 * 本機開發專用的測試帳號與假病患資料。
 * 僅在 import.meta.env.DEV 條件下動態載入，npm run build（正式上線）不會打包此檔。
 */
import type { User } from 'firebase/auth';
import type { Patient } from '../types';

export const DEV_TEST_UID = '__dev_test_user__';
export const DEV_STORAGE_KEY = 'ent_list_dev_mock_patients_v3';

export const DEV_MOCK_USER = {
  uid: DEV_TEST_UID,
  displayName: '測試住院醫師 (DEV)',
  email: 'demo@ent.local',
  emailVerified: true,
  photoURL: null,
} as unknown as User;

const isoOffset = (days: number): string => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

export function createSeedPatients(): Patient[] {
  const today = isoOffset(0);
  const yesterday = isoOffset(-1);
  const twoDaysAgo = isoOffset(-2);
  const tomorrow = isoOffset(1);
  const in3Days = isoOffset(3);

  return [
    {
      id: 'demo-1',
      name: '王大明',
      secondLine: '測試甲',
      bedNumber: '1405-2',
      age: 62,
      gender: 'Male',
      chartNumber: '00991234',
      admissionDate: isoOffset(-3),
      diagnosis: 'Right tonsillar SCC, cT2N1M0, s/p TORS + Right MRND',
      status: 'Stable',
      opDate: twoDaysAgo,
      opProcedure: 'TORS + Right MRND',
      dischargeDate: in3Days,
      briefing:
        '## 交班\n- 62M，右側扁桃腺鱗狀細胞癌，術後第 2 天。\n- 生命徵象穩定，傷口乾淨無滲血，右側 JP drain 昨日 25 mL 淡血水。\n\n### Plan\n- 持續 Augmentin 1.2g IV Q8H\n- 明日評估拔除 JP drain 並嘗試軟質飲食',
      medications: [
        {
          id: 'm1',
          name: 'Augmentin 1.2g IV',
          dose: '1.2 g',
          frequency: 'Q8H',
          route: 'IV',
          startDate: isoOffset(-3),
        },
        {
          id: 'm2',
          name: 'Acetaminophen 500mg',
          dose: '1 tab',
          frequency: 'Q6H PRN',
          route: 'PO',
          startDate: twoDaysAgo,
        },
        {
          id: 'm3',
          name: 'Ketorolac 30mg IV',
          dose: '30 mg',
          frequency: 'Q8H PRN',
          route: 'IV',
          startDate: twoDaysAgo,
          endDate: yesterday,
          stopReason: '疼痛緩解改口服止痛',
        },
      ],
      labTests: [
        {
          id: 'l1',
          name: 'WBC',
          orderedDate: yesterday,
          resultDate: yesterday,
          value: '11.8',
          unit: '10^3/uL',
          referenceRange: '4.0-10.0',
          isAbnormal: true,
          abnormalDir: 'H',
          status: 'resulted',
          category: 'CBC/DC',
        },
        {
          id: 'l2',
          name: 'Hb',
          orderedDate: yesterday,
          resultDate: yesterday,
          value: '12.9',
          unit: 'g/dL',
          referenceRange: '13.5-17.5',
          isAbnormal: true,
          abnormalDir: 'L',
          status: 'resulted',
          category: 'CBC/DC',
        },
        {
          id: 'l3',
          name: 'CRP',
          orderedDate: today,
          status: 'pending',
          category: '生化',
        },
      ],
      examinations: [
        {
          id: 'e1',
          name: 'Head & Neck CT with contrast',
          orderedDate: isoOffset(-5),
          status: 'resulted',
          category: 'CT',
          isAbnormal: true,
          finding: 'Right tonsillar mass 2.4 cm with right level II necrotic lymphadenopathy 1.8 cm.',
        },
        {
          id: 'e2',
          name: 'CXR PA',
          orderedDate: isoOffset(-3),
          status: 'resulted',
          category: 'X光',
          isAbnormal: false,
          finding: 'No active lung lesion.',
        },
      ],
      dailyChecks: [
        {
          id: 'c1',
          date: today,
          notes: [
            { text: '評估右側 JP drain 量 < 20 mL 可拔除', completed: false },
            { text: '追蹤今日 CRP 報告', completed: false },
            { text: '衛教出院傷口照護', completed: true },
          ],
        },
      ],
    },
    {
      id: 'demo-2',
      name: '陳淑芬',
      bedNumber: '1460',
      age: 48,
      gender: 'Female',
      chartNumber: '00995678',
      admissionDate: yesterday,
      diagnosis: 'Chronic rhinosinusitis with nasal polyps, s/p Bilateral FESS',
      status: 'Discharge Pending',
      opDate: yesterday,
      opProcedure: 'Bilateral FESS + Septoplasty',
      dischargeDate: tomorrow,
      briefing: '## 交班\n- 48F，雙側鼻竇炎合併鼻息肉，昨日接受 FESS，目前鼻填塞物在位無活動性出血。',
      medications: [
        {
          id: 'm21',
          name: 'Cefazolin 1g IV',
          dose: '1 g',
          frequency: 'Q8H',
          route: 'IV',
          startDate: yesterday,
        },
      ],
      labTests: [],
      examinations: [
        {
          id: 'e21',
          name: 'Paranasal Sinus CT',
          orderedDate: isoOffset(-10),
          status: 'resulted',
          category: 'CT',
          isAbnormal: true,
          finding: 'Bilateral maxillary and ethmoid sinus opacification.',
        },
      ],
      dailyChecks: [
        {
          id: 'c21',
          date: today,
          notes: [{ text: '明日移除鼻填塞物並開立出院帶藥', completed: false }],
        },
      ],
    },
    {
      id: 'demo-3',
      name: '林志豪',
      bedNumber: '9I1-5',
      age: 55,
      gender: 'Male',
      chartNumber: '00998811',
      admissionDate: isoOffset(-3),
      diagnosis: 'Deep neck infection (right parapharyngeal & retropharyngeal abscess) with airway compromise, s/p I&D + Tracheostomy',
      status: 'Critical',
      opDate: twoDaysAgo,
      opProcedure: 'Right transcervical I&D of parapharyngeal abscess + Tracheostomy + Direct laryngoscopy',
      dischargeDate: isoOffset(5),
      briefing:
        '## 交班\n- **55M**，DM (HbA1c 9.2%)，深頸部感染併呼吸道壓迫，急診插管後行頸部切開引流與氣切（POD 2）。\n- 目前 ICU 觀察中，氣切管 #7.5 cuff 充氣通暢，右側 Penrose drain 引流淡黃膿液約 15 mL/day。\n\n| 項目 | 昨日 | 今日 |\n| --- | --- | --- |\n| BT (°C) | 38.4 | 37.2 |\n| Drain (mL) | 35 | 15 |\n| WBC | 22.1 | 18.4 |\n\n### Plan\n- 續用 **Tazocin + Vancomycin**，待 Pus culture 回報降階\n- 嚴格控制血糖（目標 140–180 mg/dL），明早安排追蹤頸部 CT',
      medications: [
        {
          id: 'm31',
          name: 'Tazocin 4.5g IV',
          dose: '4.5 g',
          frequency: 'Q6H',
          route: 'IV',
          startDate: isoOffset(-3),
        },
        {
          id: 'm32',
          name: 'Vancomycin 1g IV',
          dose: '1 g',
          frequency: 'Q12H',
          route: 'IV',
          startDate: twoDaysAgo,
        },
        {
          id: 'm33',
          name: 'Acetaminophen 500mg',
          dose: '1 tab',
          frequency: 'Q6H',
          route: 'NG',
          startDate: twoDaysAgo,
        },
        {
          id: 'm34',
          name: 'Augmentin 1.2g IV',
          dose: '1.2 g',
          frequency: 'Q8H',
          route: 'IV',
          startDate: isoOffset(-3),
          endDate: twoDaysAgo,
          stopReason: '升階為 Tazocin + Vancomycin',
        },
        {
          id: 'm35',
          name: 'Dexamethasone 5mg IV',
          dose: '5 mg',
          frequency: 'Q12H',
          route: 'IV',
          startDate: isoOffset(-3),
          endDate: yesterday,
          stopReason: '氣道水腫改善停用',
        },
      ],
      labTests: [
        {
          id: 'l31a',
          name: 'WBC',
          orderedDate: twoDaysAgo,
          resultDate: twoDaysAgo,
          value: '22.1',
          unit: '10^3/uL',
          referenceRange: '4.0-10.0',
          isAbnormal: true,
          abnormalDir: 'H',
          status: 'resulted',
          category: 'CBC/DC',
        },
        {
          id: 'l31b',
          name: 'WBC',
          orderedDate: today,
          resultDate: today,
          value: '18.4',
          unit: '10^3/uL',
          referenceRange: '4.0-10.0',
          isAbnormal: true,
          abnormalDir: 'H',
          status: 'resulted',
          category: 'CBC/DC',
        },
        {
          id: 'l32a',
          name: 'Hb',
          orderedDate: twoDaysAgo,
          resultDate: twoDaysAgo,
          value: '13.2',
          unit: 'g/dL',
          referenceRange: '13.5-17.5',
          isAbnormal: true,
          abnormalDir: 'L',
          status: 'resulted',
          category: 'CBC/DC',
        },
        {
          id: 'l32b',
          name: 'Hb',
          orderedDate: today,
          resultDate: today,
          value: '12.6',
          unit: 'g/dL',
          referenceRange: '13.5-17.5',
          isAbnormal: true,
          abnormalDir: 'L',
          status: 'resulted',
          category: 'CBC/DC',
        },
        {
          id: 'l33a',
          name: 'CRP',
          orderedDate: twoDaysAgo,
          resultDate: twoDaysAgo,
          value: '24.8',
          unit: 'mg/dL',
          referenceRange: '<0.5',
          isAbnormal: true,
          abnormalDir: 'H',
          status: 'resulted',
          category: '生化',
        },
        {
          id: 'l33b',
          name: 'CRP',
          orderedDate: today,
          resultDate: today,
          value: '14.2',
          unit: 'mg/dL',
          referenceRange: '<0.5',
          isAbnormal: true,
          abnormalDir: 'H',
          status: 'resulted',
          category: '生化',
        },
        {
          id: 'l34',
          name: 'Cr',
          orderedDate: today,
          resultDate: today,
          value: '0.92',
          unit: 'mg/dL',
          referenceRange: '0.7-1.3',
          isAbnormal: false,
          status: 'resulted',
          category: '生化',
        },
        {
          id: 'l35',
          name: 'Na',
          orderedDate: today,
          resultDate: today,
          value: '133',
          unit: 'mEq/L',
          referenceRange: '136-145',
          isAbnormal: true,
          abnormalDir: 'L',
          status: 'resulted',
          category: '電解質',
        },
        {
          id: 'l36',
          name: 'K',
          orderedDate: today,
          resultDate: today,
          value: '4.1',
          unit: 'mEq/L',
          referenceRange: '3.5-5.1',
          isAbnormal: false,
          status: 'resulted',
          category: '電解質',
        },
        {
          id: 'l37',
          name: 'Vancomycin Trough',
          orderedDate: today,
          status: 'pending',
          category: '生化',
        },
        {
          id: 'l38',
          name: 'Pus Culture',
          orderedDate: twoDaysAgo,
          status: 'pending',
          category: '培養',
        },
      ],
      examinations: [
        {
          id: 'e31',
          name: 'Neck CT with contrast',
          orderedDate: isoOffset(-3),
          status: 'resulted',
          category: 'CT',
          isAbnormal: true,
          finding:
            'Rim-enhancing fluid collection (4.2 × 2.8 cm) in right parapharyngeal space extending to retropharyngeal space with rightward airway deviation. No mediastinal extension.',
        },
        {
          id: 'e32',
          name: 'Follow-up Neck CT',
          orderedDate: today,
          status: 'pending',
          category: 'CT',
        },
        {
          id: 'e33',
          name: 'Portable CXR',
          orderedDate: yesterday,
          status: 'resulted',
          category: 'X光',
          isAbnormal: false,
          finding: 'Tracheostomy tube in proper position. Clear bilateral lung fields, no pneumothorax.',
        },
        {
          id: 'e34',
          name: 'Neck Abscess Wall Biopsy',
          orderedDate: twoDaysAgo,
          status: 'resulted',
          category: '病理',
          isAbnormal: false,
          finding: 'Acute and chronic suppurative inflammation with granulation tissue. Negative for malignancy.',
        },
      ],
      dailyChecks: [
        {
          id: 'c30',
          date: yesterday,
          notes: [
            { text: '會診感染科確認抗生素療程', completed: false },
          ],
        },
        {
          id: 'c31',
          date: today,
          notes: [
            { text: '追蹤 Pus culture 與 Vancomycin trough', completed: false },
            { text: '確認氣切 cuff pressure 與頸部傷口滲液', completed: false },
            { text: '評估血糖趨勢並調整胰島素劑量', completed: true },
          ],
        },
        {
          id: 'c32',
          date: tomorrow,
          notes: [
            { text: '追蹤 Neck CT 評估是否可轉出 ICU', completed: false },
          ],
        },
      ],
    },
    {
      id: 'demo-3-prev',
      name: '林志豪',
      bedNumber: '1408-1',
      age: 55,
      gender: 'Male',
      chartNumber: '00998811',
      admissionDate: isoOffset(-95),
      diagnosis: 'Right peritonsillar abscess s/p needle aspiration',
      status: 'Discharged',
      opDate: isoOffset(-94),
      opProcedure: 'Right peritonsillar abscess aspiration',
      dischargeDate: isoOffset(-91),
      medications: [],
      labTests: [],
      examinations: [],
      dailyChecks: [],
    },
    {
      id: 'demo-4',
      name: '張美玲',
      bedNumber: '1712-1',
      age: 37,
      gender: 'Female',
      chartNumber: '00993322',
      admissionDate: today,
      diagnosis: 'Left thyroid papillary carcinoma, scheduled for left lobectomy',
      status: 'Stable',
      opDate: tomorrow,
      opProcedure: 'Left Thyroid Lobectomy with IONM',
      medications: [],
      labTests: [
        {
          id: 'l41',
          name: 'Free T4 / TSH',
          orderedDate: today,
          status: 'pending',
          category: '生化',
        },
      ],
      examinations: [],
      dailyChecks: [
        {
          id: 'c41',
          date: today,
          notes: [{ text: '完成術前同意書與 IONM 耗材確認', completed: false }],
        },
      ],
    },
    {
      id: 'demo-5',
      name: '黃國榮',
      bedNumber: '1755-2',
      age: 70,
      gender: 'Male',
      chartNumber: '00990044',
      admissionDate: isoOffset(-7),
      diagnosis: 'Epistaxis, posterior nasal bleeding s/p endoscopic cauterization',
      status: 'Discharged',
      dischargeDate: yesterday,
      medications: [],
      labTests: [],
      examinations: [],
      dailyChecks: [],
    },
  ];
}

export function loadDevPatients(): Patient[] {
  try {
    const raw = localStorage.getItem(DEV_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  const seed = createSeedPatients();
  saveDevPatients(seed);
  return seed;
}

export function saveDevPatients(list: Patient[]): void {
  try {
    localStorage.setItem(DEV_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}

export function resetDevPatients(): Patient[] {
  const seed = createSeedPatients();
  saveDevPatients(seed);
  return seed;
}
