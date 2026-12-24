import React, { useState } from 'react';
import { Patient, Gender } from '../types';
import { X, Save, UserPlus, FileEdit, Trash2 } from 'lucide-react';
import { motion } from 'motion/react';

interface PatientFormProps {
  patient?: Patient;
  onSubmit: (patient: Patient) => void;
  onCancel: () => void;
  onDelete?: () => void;
}

export default function PatientForm({ patient, onSubmit, onCancel, onDelete }: PatientFormProps) {
  const [formData, setFormData] = useState<Partial<Patient>>(
    patient || {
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
    }
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name || !formData.bedNumber) {
      alert('請填寫姓名與床號');
      return;
    }
    onSubmit({ ...formData as Patient, id: patient?.id || Math.random().toString(36).substring(7) });
  };

  const updateField = (field: keyof Patient, value: any) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  return (
    <div className="fixed inset-0 bg-natural-900/30 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.16, ease: 'easeOut' }}
        className="modal-surface w-full max-w-xl max-h-[88vh] sm:max-h-[90vh] flex flex-col rounded-2xl overflow-hidden border border-natural-200/80"
      >
        <div className="shrink-0 bg-white px-4 py-3.5 sm:px-5 border-b border-natural-100 flex justify-between items-center">
          <div className="flex items-center gap-2">
            {patient ? <FileEdit className="w-4 h-4 text-sage-600 shrink-0" /> : <UserPlus className="w-4 h-4 text-sage-600 shrink-0" />}
            <h3 className="text-base font-extrabold text-natural-900">{patient ? '編輯病患' : '新增病患'}</h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="關閉"
            className="p-1.5 -mr-1.5 rounded-lg text-natural-400 hover:text-natural-700 hover:bg-natural-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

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
                  className="w-full px-3 py-2.5 bg-natural-50 border border-natural-200 rounded-xl text-sm focus:ring-2 focus:ring-sage-500/20 focus:border-sage-500 outline-hidden font-bold transition-all"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-natural-400 mb-1 px-0.5">床號 *</label>
                <input
                  type="text"
                  value={formData.bedNumber}
                  onChange={(e) => updateField('bedNumber', e.target.value)}
                  placeholder="1405-1"
                  className="w-full px-3 py-2.5 bg-natural-50 border border-natural-200 rounded-xl text-sm font-mono focus:ring-2 focus:ring-sage-500/20 focus:border-sage-500 outline-hidden font-bold transition-all"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-natural-400 mb-1 px-0.5">性別</label>
                <select
                  value={formData.gender}
                  onChange={(e) => updateField('gender', e.target.value as Gender)}
                  className="w-full px-3 py-2.5 bg-natural-50 border border-natural-200 rounded-xl text-sm focus:ring-2 focus:ring-sage-500/20 focus:border-sage-500 outline-hidden font-bold transition-all cursor-pointer"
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
                  className="w-full px-3 py-2.5 bg-natural-50 border border-natural-200 rounded-xl text-sm focus:ring-2 focus:ring-sage-500/20 focus:border-sage-500 outline-hidden font-bold transition-all"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-natural-400 mb-1 px-0.5">病歷號</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={formData.chartNumber}
                  onChange={(e) => updateField('chartNumber', e.target.value)}
                  className="w-full px-3 py-2.5 bg-natural-50 border border-natural-200 rounded-xl text-sm font-mono focus:ring-2 focus:ring-sage-500/20 focus:border-sage-500 outline-hidden font-bold transition-all"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-natural-400 mb-1 px-0.5">入院日</label>
                <input
                  type="date"
                  value={formData.admissionDate}
                  onChange={(e) => updateField('admissionDate', e.target.value)}
                  className="w-full min-w-0 px-2.5 py-2.5 bg-natural-50 border border-natural-200 rounded-xl text-sm focus:ring-2 focus:ring-sage-500/20 focus:border-sage-500 outline-hidden font-bold transition-all"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-natural-400 mb-1 px-0.5">診斷</label>
              <textarea
                rows={3}
                value={formData.diagnosis}
                onChange={(e) => updateField('diagnosis', e.target.value)}
                className="w-full px-3.5 py-2.5 bg-natural-50 border border-natural-200 rounded-xl text-sm focus:ring-2 focus:ring-sage-500/20 focus:border-sage-500 outline-hidden transition-all resize-none font-medium text-natural-800"
              />
            </div>

            {patient && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-natural-400 mb-1 px-0.5">手術日</label>
                    <input
                      type="date"
                      value={formData.opDate || ''}
                      onChange={(e) => updateField('opDate', e.target.value)}
                      className="w-full min-w-0 px-2.5 py-2.5 bg-natural-50 border border-natural-200 rounded-xl text-sm focus:ring-2 focus:ring-sage-500/20 focus:border-sage-500 outline-hidden font-bold transition-all"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-natural-400 mb-1 px-0.5">預計出院日</label>
                    <input
                      type="date"
                      value={formData.dischargeDate || ''}
                      onChange={(e) => updateField('dischargeDate', e.target.value)}
                      className="w-full min-w-0 px-2.5 py-2.5 bg-natural-50 border border-natural-200 rounded-xl text-sm focus:ring-2 focus:ring-sage-500/20 focus:border-sage-500 outline-hidden font-bold transition-all"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-natural-400 mb-1 px-0.5">術式</label>
                  <input
                    type="text"
                    value={formData.opProcedure || ''}
                    onChange={(e) => updateField('opProcedure', e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-natural-50 border border-natural-200 rounded-xl text-sm focus:ring-2 focus:ring-sage-500/20 focus:border-sage-500 outline-hidden font-medium text-natural-800 transition-all"
                  />
                </div>
              </>
            )}
          </div>

          <div className="shrink-0 border-t border-natural-100 bg-white px-4 py-3 sm:px-5 flex items-center justify-between gap-2">
            {onDelete ? (
              <button
                type="button"
                onClick={onDelete}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-terracotta-500 hover:text-terracotta-700 hover:bg-terracotta-50 font-bold text-xs transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                刪除
              </button>
            ) : (
              <button
                type="button"
                onClick={onCancel}
                className="px-4 py-2 rounded-xl text-natural-500 font-bold text-xs tracking-wider hover:text-natural-700 hover:bg-natural-100 transition-colors whitespace-nowrap"
              >
                取消
              </button>
            )}
            <div className="flex items-center gap-2">
              {onDelete && (
                <button
                  type="button"
                  onClick={onCancel}
                  className="px-4 py-2 rounded-xl text-natural-500 font-bold text-xs tracking-wider hover:text-natural-700 hover:bg-natural-100 transition-colors whitespace-nowrap"
                >
                  取消
                </button>
              )}
              <button
                type="submit"
                className="flex items-center gap-1.5 bg-sage-500 text-white px-5 py-2.5 rounded-xl font-bold text-xs tracking-wider shadow-xs hover:bg-sage-600 transition-all whitespace-nowrap"
              >
                <Save className="w-4 h-4 shrink-0" />
                儲存
              </button>
            </div>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
