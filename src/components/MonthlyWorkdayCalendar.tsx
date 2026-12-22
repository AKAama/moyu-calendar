import { useEffect, useRef, useState } from 'react';
import type { CalendarStatus, MonthlyCalendarDay } from '../lib/useCalendarStatus';

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];
const KIND_LABEL = { workday: '工作日', rest: '休息日', holiday: '节假日', makeup: '调休补班' };

type MonthResult = { days: MonthlyCalendarDay[]; count: number } | { error: true };

function shiftMonth(month: string, offset: number) {
  const [year, number] = month.split('-').map(Number);
  const next = new Date(year, number - 1 + offset, 1);
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`;
}

interface Props {
  today: string;
  count: number | string;
  days?: MonthlyCalendarDay[];
  loading: boolean;
}

export default function MonthlyWorkdayCalendar({ today, count, days, loading }: Props) {
  const month = today.slice(0, 7);
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const viewMonth = selectedMonth ?? month;
  const [months, setMonths] = useState<Record<string, MonthResult>>({});
  const pending = useRef(new Set<string>());
  const [year, monthNumber] = viewMonth.split('-').map(Number);
  const current = viewMonth === month;
  const cached = months[viewMonth];
  const monthlyDays = current
    ? (days?.[0]?.date.startsWith(month + '-') ? days : undefined)
    : cached && 'days' in cached ? cached.days : undefined;
  const displayCount = current ? count : cached && 'count' in cached ? cached.count : '—';
  const hasError = !current && !!cached && 'error' in cached;
  const isLoading = current ? loading : !cached;

  const leading = (new Date(year, monthNumber - 1, 1).getDay() + 6) % 7;

  useEffect(() => {
    if (current || months[viewMonth] || pending.current.has(viewMonth)) return;
    const requested = viewMonth;
    pending.current.add(requested);

    async function load() {
      let result: MonthResult;
      try {
        const res = await fetch(`/api/calendar?date=${encodeURIComponent(requested + '-01')}`);
        if (!res.ok) throw new Error('calendar request failed');
        const data: CalendarStatus = await res.json();
        const [y, m] = requested.split('-').map(Number);
        const list = data.monthlyDays;
        if (data.date !== requested + '-01' || !Array.isArray(list)
          || list.length !== new Date(y, m, 0).getDate()
          || list.some((day, index) => day.date !== `${requested}-${String(index + 1).padStart(2, '0')}`)) {
          throw new Error('incomplete monthly calendar');
        }
        result = { days: list, count: data.monthlyWorkdays };
      } catch {
        result = { error: true };
      }
      pending.current.delete(requested);
      setMonths(previous => ({ ...previous, [requested]: result }));
    }

    void load();
  }, [current, viewMonth, months]);

  function retry() {
    setMonths(previous => {
      const next = { ...previous };
      delete next[viewMonth];
      return next;
    });
  }

  function navigate(offset: number) {
    setSelectedMonth(previous => {
      const next = shiftMonth(previous ?? month, offset);
      return next === month ? null : next;
    });
  }

  const restCount = monthlyDays?.filter(day => day.kind === 'rest' || day.kind === 'holiday').length;

  return (
    <div className="month-calendar-module">
      <div className="month-calendar-info">
        <div className="month-calendar-header">
          <h3 aria-live="polite">{year} 年 {monthNumber} 月</h3>
          <div className="month-calendar-actions">
            <button type="button" className="month-calendar-nav" aria-label="上个月" onClick={() => navigate(-1)}>
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 16 16" fill="none"><path d="m10 4-4 4 4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>
            </button>
            <button type="button" className="month-calendar-nav" aria-label="下个月" onClick={() => navigate(1)}>
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 16 16" fill="none"><path d="m6 4 4 4-4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>
            </button>
          </div>
        </div>
        <div className="month-calendar-stats" aria-live="polite">
          <div className="month-calendar-stat month-calendar-stat-work">
            <span>工作日</span><div><strong>{displayCount}</strong> 天</div>
          </div>
          <div className="month-calendar-stat month-calendar-stat-rest">
            <span>休息日</span><div><strong>{restCount ?? '—'}</strong> 天</div>
          </div>
        </div>
        <div className="month-calendar-legend">
          <span><i className="month-calendar-rest" />普通休息日</span>
          <span><i className="month-calendar-holiday" />节假日</span>
          <span><i className="month-calendar-makeup" />调休补班</span>
          <span><i className="month-calendar-today" />今天</span>
        </div>
        <p className="month-calendar-note">节假日以已公布安排为准，工作日包含调休补班。</p>
        <button className="month-calendar-reset" type="button" onClick={() => setSelectedMonth(null)} disabled={current}>回到本月</button>
      </div>

      <div className="month-calendar-body" aria-label={`${year}年${monthNumber}月工作日历`} aria-busy={isLoading}>
        {monthlyDays ? (
          <div className="month-calendar-grid">
            {WEEKDAYS.map(day => <span className="month-calendar-weekday" key={day}>周{day}</span>)}
            {Array.from({ length: leading }, (_, index) => <span key={`empty-${index}`} aria-hidden="true" />)}
            {monthlyDays.map(day => (
              <span key={day.date}
                className={`month-calendar-day month-calendar-${day.kind}${day.date === today ? ' month-calendar-today' : ''}`}
                title={`${day.date} · ${day.name || KIND_LABEL[day.kind]}`}
                aria-label={`${day.date}，${day.name || KIND_LABEL[day.kind]}${day.date === today ? '，今天' : ''}`}
                aria-current={day.date === today ? 'date' : undefined}>
                {Number(day.date.slice(-2))}
                {day.kind === 'holiday' && <small>休</small>}
                {day.kind === 'makeup' && <small>班</small>}
              </span>
            ))}
          </div>
        ) : (
          <p className="month-calendar-empty" role="status">
            {isLoading ? '正在加载日历…' : '月历数据暂不可用。'}
            {hasError && <button className="month-calendar-retry" type="button" onClick={retry}>重试</button>}
          </p>
        )}
      </div>
    </div>
  );
}
