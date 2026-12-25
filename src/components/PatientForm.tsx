import React, { useState } from 'react';
import { Patient, Gender } from '../types';
import { Save } from 'lucide-react';

interface PatientFormProps {
  onSubmit: (patient: Omit<Patient, 'id'>) => void;
  onCancel: () => void;
}

/** 手動新增病患：匯入彈窗的「手動」分頁，自己帶底部的按鈕列 */
export default function PatientForm({ onSubmit, onCancel }: PatientFormProps) {
  const [formData, setFormData] = useState<Omit<Patient, 'id'>>({
    name: '',
    bedNumber: '',
    age: 0,
    gender: 'Male',
    chartNumber: '',
    admissionDate: new Date().toISOString().split('T')[0],
    diagnosis: '',
    opDate: '',
    opProcedure: '',
    dischargeDate: '',
    status: 'Stable',
    medications: [],
    labTests: [],
    examinations: [],
    dailyChecks: [],
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name || !formData.bedNumber) {
      alert('請填寫姓名與床號');
      return;
    }
    onSubmit(formData);
  };

  const updateField = (field: keyof Patient, value: any) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
        {/* 6 個基本欄位：手機 2×3、電腦 3×2，不留半行空白 */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-natural-400 mb-1 px-0.5">姓名 *</label>
            <input
              type="text"
              value={formData.name}
              onChange={(e) => updateField('name', e.target.value)}
              className="w-full px-3 py-2.5 border rounded-xl text-sm focus:ring-2 focus:ring-main-500/20 focus:border-main-500 outline-hidden font-bold"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-natural-400 mb-1 px-0.5">床號 *</label>
            <input
              type="text"
              value={formData.bedNumber}
              onChange={(e) => updateField('bedNumber', e.target.value)}
              placeholder="1405-1"
              className="w-full px-3 py-2.5 border rounded-xl text-sm font-mono focus:ring-2 focus:ring-main-500/20 focus:border-main-500 outline-hidden font-bold"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-natural-400 mb-1 px-0.5">性別</label>
            <select
              value={formData.gender}
              onChange={(e) => updateField('gender', e.target.value as Gender)}
              className="w-full px-3 py-2.5 border rounded-xl text-sm focus:ring-2 focus:ring-main-500/20 focus:border-main-500 outline-hidden font-bold cursor-pointer"
            >
              <option value="Male">男</option>
              <option value="Female">女</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-natural-400 mb-1 px-0.5">年齡</label>
            <input
              type="number"
              inputMode="numeric"
              value={formData.age || ''}
              onChange={(e) => updateField('age', parseInt(e.target.value) || 0)}
              className="w-full px-3 py-2.5 border rounded-xl text-sm focus:ring-2 focus:ring-main-500/20 focus:border-main-500 outline-hidden font-bold"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-natural-400 mb-1 px-0.5">病歷號</label>
            <input
              type="text"
              inputMode="numeric"
              value={formData.chartNumber}
              onChange={(e) => updateField('chartNumber', e.target.value)}
              className="w-full px-3 py-2.5 border rounded-xl text-sm font-mono focus:ring-2 focus:ring-main-500/20 focus:border-main-500 outline-hidden font-bold"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-natural-400 mb-1 px-0.5">入院日</label>
            <input
              type="date"
              value={formData.admissionDate}
              onChange={(e) => updateField('admissionDate', e.target.value)}
              className="w-full min-w-0 px-2.5 py-2.5 border rounded-xl text-sm focus:ring-2 focus:ring-main-500/20 focus:border-main-500 outline-hidden font-bold"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-natural-400 mb-1 px-0.5">診斷</label>
          <textarea
            rows={3}
            value={formData.diagnosis}
            onChange={(e) => updateField('diagnosis', e.target.value)}
            className="w-full px-3.5 py-2.5 border rounded-xl text-sm focus:ring-2 focus:ring-main-500/20 focus:border-main-500 outline-hidden resize-none font-medium text-natural-800"
          />
        </div>
      </div>

      <div className="shrink-0 border-t border-natural-100 px-4 py-3 sm:px-5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 rounded-xl text-natural-500 font-bold text-xs tracking-wider hover:text-natural-700 hover:bg-natural-100"
        >
          取消
        </button>
        <button
          type="submit"
          className="flex items-center gap-1.5 btn-main px-5 py-2.5 rounded-xl font-bold text-xs tracking-wider whitespace-nowrap"
        >
          <Save className="w-4 h-4 shrink-0" />
          儲存
        </button>
      </div>
    </form>
  );
}
