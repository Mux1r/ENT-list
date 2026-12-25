import React, { useState, useRef } from 'react';
import * as anim from '../motion';
import FolderShape from './FolderShape';
import { Patient, STATUS_TONE, GENDER_TEXT, relDay } from '../types';
import { Scissors, ClipboardList, ChevronRight, ChevronLeft, Check } from 'lucide-react';
import { format, startOfWeek, addDays } from 'date-fns';
import { dayOf, normalizeNotes } from '../todos';

interface Props {
  patients: Patient[];
  onSelect: (id: string) => void;
  onUpdate: (patient: Patient) => void;
  tab: 'op' | 'todo';
  onTabChange: (tab: 'op' | 'todo') => void;
}

const activeOnly = (patients: Patient[]) => patients.filter(p => p.status !== 'Discharged');

/** 本週一～日，每天一格 */
export const weekOps = (patients: Patient[], now = new Date()) => {
  const monday = startOfWeek(now, { weekStartsOn: 1 });
  const active = activeOnly(patients);
  return Array.from({ length: 7 }, (_, i) => {
    const day = format(addDays(monday, i), 'yyyy-MM-dd');
    return { day, ops: active.filter(p => p.opDate === day) };
  });
};

/**
 * 不分天，把每位病患所有記錄裡的待辦累積起來。
 * 同樣文字只留一筆，任一天沒打勾就算沒完成；沒完成的排前面，病患也是。
 * day 取最早出現的那天（同一句話寫在好幾天時，看的是「從哪天拖到現在」）。
 */
export const pendingTodos = (patients: Patient[]) =>
  activeOnly(patients)
    .map(p => {
      const byText = new Map<string, { completed: boolean; day: string }>();
      for (const c of p.dailyChecks ?? []) {
        const day = dayOf(c.date);
        for (const n of normalizeNotes(c.notes)) {
          if (!n.text.trim()) continue;   // 剛按＋還沒打字的空待辦不算一件事
          const prev = byText.get(n.text);
          byText.set(n.text, {
            completed: (prev?.completed ?? true) && n.completed,
            day: prev && prev.day < day ? prev.day : day,
          });
        }
      }
      const all = [...byText].map(([text, v]) => ({ text, ...v }));
      return { p, undone: all.filter(n => !n.completed), done: all.filter(n => n.completed) };
    })
    .filter(x => x.undone.length + x.done.length > 0)
    .sort((a, b) => Number(a.undone.length === 0) - Number(b.undone.length === 0));

/** 這裡的待辦是「同文字合併」的，勾掉就把所有記錄裡同一句話一起標成完成 */
export const setTodoDone = (p: Patient, text: string, done: boolean): Patient => ({
  ...p,
  dailyChecks: (p.dailyChecks ?? []).map(c => ({
    ...c,
    notes: (c.notes ?? []).map(raw => {
      const n = typeof raw === 'string' ? { text: raw as string, completed: false } : raw;
      return n.text === text ? { ...n, completed: done } : n;
    }),
  })),
});

export default function TodaySchedule({ patients, onSelect, onUpdate, tab, onTabChange }: Props) {
  const today = format(new Date(), 'yyyy-MM-dd');
  const [pickedDay, setPickedDay] = useState(today);
  const [weekOffset, setWeekOffset] = useState(0);

  const week = weekOps(patients, addDays(new Date(), weekOffset * 7));
  const picked = week.find(d => d.day === pickedDay) ?? week[0];
  // 換分頁整塊換；換日期只換下面的清單
  const contentRef = useRef<HTMLDivElement>(null);
  const dayRef = useRef<HTMLDivElement>(null);
  anim.useTurn(contentRef, tab === 'op' ? 0 : 1);
  anim.useTurn(dayRef, picked.day);

  const goWeek = (delta: number) => {
    const next = weekOps(patients, addDays(new Date(), (weekOffset + delta) * 7));
    setWeekOffset(weekOffset + delta);
    setPickedDay(next.some(d => d.day === today) ? today : next[0].day);
  };
  const todo = pendingTodos(patients);
  // 分頁上的數字＝今天該做完的。先排到之後幾天的不算，否則數字從今天就一直掛在那裡
  const undoneCount = todo.reduce((n, x) => n + x.undone.filter(t => t.day <= today).length, 0);

  // 勾掉的待辦先留在畫面上（跟主頁的「剛出院」一樣），離開這頁才會不見
  const [justDone, setJustDone] = useState<Set<string>>(new Set());
  const doneKey = (id: string, text: string) => `${id}|${text}`;
  const toggleTodo = (p: Patient, text: string, done: boolean) => {
    setJustDone(prev => {
      const next = new Set(prev);
      if (done) next.add(doneKey(p.id, text)); else next.delete(doneKey(p.id, text));
      return next;
    });
    onUpdate(setTodoDone(p, text, done));
  };

  // 勾一筆就重排的話畫面會跳。順序以「這次進頁面第一次看到的先後」為準，新出現的補在尾巴。
  const seen = useRef<string[]>([]);
  const rank = (key: string) => {
    const i = seen.current.indexOf(key);
    return i < 0 ? seen.current.push(key) - 1 : i;
  };

  // 床號＝狀態色、姓名＝性別色，與主頁同一套
  const Head: React.FC<{ p: Patient }> = ({ p }) => {
    const status = STATUS_TONE[p.status] ?? STATUS_TONE.Discharged;
    return (
      <>
        <span
          title={status.label}
          className={`px-2 py-0.5 rounded-md border text-xs font-mono font-bold uppercase tracking-wider shrink-0 min-w-16 text-center whitespace-nowrap ${status.chip}`}
        >
          {p.bedNumber}
        </span>
        <span className={`text-[15px] font-extrabold truncate ${GENDER_TEXT[p.gender] ?? GENDER_TEXT.Other}`}>{p.name}</span>
        <span className="text-xs text-natural-400 tabular-nums shrink-0">{p.age}</span>
      </>
    );
  };

  const empty = (text: string) => (
    <p className="py-10 text-center text-xs font-bold uppercase tracking-widest text-natural-300">{text}</p>
  );

  const TABS = [
    { key: 'op' as const, label: '手術', icon: <Scissors className="w-3.5 h-3.5" />, count: picked.ops.length },
    { key: 'todo' as const, label: '待辦', icon: <ClipboardList className="w-3.5 h-3.5" />, count: undoneCount },
  ];

  return (
        <div className="folder flex-1 flex flex-col sm:flex-none sm:rounded-2xl sm:border sm:border-natural-200 overflow-hidden max-w-4xl w-full mx-auto">
          <FolderShape active={tab} bleed />
          {/* 分頁採用與病患內頁一致的柔和色帶＋凹圓角白底頁籤 */}
          <div className="flex px-2.5 pt-1.5 gap-1">
            {TABS.map(t => (
              <button
                key={t.key}
                onClick={() => onTabChange(t.key)}
                aria-pressed={tab === t.key}
                data-folder-tab={tab === t.key || undefined}
                className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold tracking-wider ${
                  tab === t.key ? 'text-main-700' : 'rounded-t-xl text-natural-400 hover:text-natural-700'
                }`}
              >
                {t.icon}
                {t.label}
                <span className={`text-[10px] font-mono ${tab === t.key ? 'text-main-600' : 'text-natural-400'}`}>{t.count}</span>
              </button>
            ))}
          </div>

          <div ref={contentRef} className="flex-1">
          {/* 日期只有手術用得到，待辦是不分天的累積清單 */}
          {tab === 'op' && (<>
          {/* 週切換 */}
          <div className="flex items-center justify-between px-3 sm:px-5 pt-2.5">
            <button onClick={() => goWeek(-1)} className="p-1.5 rounded-lg text-natural-300 hover:text-main-600 hover:bg-natural-50">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={() => goWeek(-weekOffset)}
              disabled={weekOffset === 0}
              className="text-[11px] font-mono font-bold tracking-wider text-natural-400 hover:text-main-600 disabled:text-natural-400 disabled:cursor-default"
            >
              {format(new Date(week[0].day), 'MM/dd')} – {format(new Date(week[6].day), 'MM/dd')}
              {weekOffset !== 0 && ' · 回本週'}
            </button>
            <button onClick={() => goWeek(1)} className="p-1.5 rounded-lg text-natural-300 hover:text-main-600 hover:bg-natural-50">
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* 一週七點 */}
          <div className="flex justify-between gap-0.5 sm:gap-1 px-2 sm:px-4 pt-2 pb-3.5 border-b border-natural-100">
            {week.map(({ day, ops }) => {
              const isPicked = day === pickedDay;
              return (
                <button key={day} onClick={() => setPickedDay(day)} className="flex flex-col items-center gap-1.5 flex-1 min-w-0 group">
                  <span className={`text-[10px] font-bold uppercase tracking-widest ${isPicked ? 'text-main-600' : 'text-natural-300'}`}>
                    {format(new Date(day), 'EEE')}
                  </span>
                  <span
                    className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center text-sm font-bold border-2 transition-colors ${
                      isPicked
                        ? 'bg-[var(--main)] border-[var(--main)] text-[var(--on-main)] shadow-sm'
                        : `bg-white text-natural-500 group-hover:border-main-300 ${day === today ? 'border-main-300' : 'border-natural-200'}`
                    }`}
                  >
                    {format(new Date(day), 'd')}
                  </span>
                  <span className={`text-[10px] font-bold ${ops.length === 0 ? 'text-natural-200' : isPicked ? 'text-main-600' : 'text-natural-500'}`}>
                    {ops.length === 0 ? '—' : `${ops.length} 台`}
                  </span>
                </button>
              );
            })}
          </div>
          </>)}

          <div ref={dayRef}>
          {tab === 'op' ? (
            picked.ops.length === 0
              ? empty('這天沒有排刀')
              : picked.ops.map(p => (
                  <button
                    key={p.id}
                    onClick={() => onSelect(p.id)}
                    className="w-full flex items-center gap-2 sm:gap-3 px-3 sm:px-6 py-2.5 sm:py-3 text-left border-b border-natural-100 last:border-b-0 hover:bg-main-50/50 group"
                  >
                    <Head p={p} />
                    <span className="text-xs text-natural-500 truncate">{p.opProcedure || '術式未填'}</span>
                    <ChevronRight className="w-3.5 h-3.5 text-natural-200 group-hover:text-main-400 shrink-0 ml-auto" />
                  </button>
                ))
          ) : (() => {
            // 只列還沒完成的；剛剛在這頁勾掉的先留著
            const rows = todo
              .map(({ p, undone, done }) => ({
                p,
                items: [...undone, ...done.filter(n => justDone.has(doneKey(p.id, n.text)))]
                  .sort((a, b) => rank(doneKey(p.id, a.text)) - rank(doneKey(p.id, b.text))),
              }))
              .filter(x => x.items.length > 0)
              .sort((a, b) => rank(a.p.id) - rank(b.p.id));
            return rows.length === 0
              ? empty('沒有待辦')
              : rows.map(({ p, items }) => (
                  <div key={p.id} className="px-3 sm:px-6 py-2.5 sm:py-3 border-b border-natural-100 last:border-b-0">
                    <button
                      onClick={() => onSelect(p.id)}
                      className="w-full flex items-center gap-2 sm:gap-3 text-left hover:bg-main-50/50 -mx-1 px-1 rounded-lg group"
                    >
                      <Head p={p} />
                      <ChevronRight className="w-3.5 h-3.5 text-natural-200 group-hover:text-main-400 shrink-0 ml-auto" />
                    </button>
                    <ul className="mt-1.5 divide-y divide-natural-100/60">
                      {items.map(n => {
                        const checked = n.completed || justDone.has(doneKey(p.id, n.text));
                        return (
                          <li key={n.text} className="flex items-center gap-2 py-1.5">
                            <button
                              role="checkbox"
                              aria-checked={checked}
                              type="button"
                              onClick={() => toggleTodo(p, n.text, !checked)}
                              title={checked ? '取消完成' : '標為完成'}
                              className="w-6 h-6 -ml-0.5 flex items-center justify-center shrink-0 cursor-pointer"
                            >
                              <span
                                className={`w-[18px] h-[18px] rounded-full border-[1.5px] flex items-center justify-center transition-colors duration-200 ${
                                  checked ? 'bg-main-500 border-main-500' : 'bg-white border-natural-300 hover:border-main-400'
                                }`}
                              >
                                <Check className="check w-3 h-3 text-white" strokeWidth={3} />
                              </span>
                            </button>
                            <span className={`text-xs ${checked ? 'text-natural-300' : 'text-natural-700'}`}><span className={`strike ${checked ? 'done' : ''}`}>{n.text}</span></span>
                            {/* 逾期＝紅、今天＝主色、之後才要做的＝藍，與查房頁同一套 */}
                            <span
                              className={`ml-auto shrink-0 text-[10px] font-bold tabular-nums empty:hidden ${
                                checked ? 'text-natural-300' : n.day < today ? 'text-alert-500' : n.day === today ? 'text-main-600' : 'text-info-500'
                              }`}
                              title={n.day < today ? `${n.day} 留下來還沒做的` : n.day === today ? '今天的待辦' : `排在 ${n.day} 要做的`}
                            >
                              {relDay(n.day)}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ));
          })()}
          </div>
          </div>
        </div>
  );
}
