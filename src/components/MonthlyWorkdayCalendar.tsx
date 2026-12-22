import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { MonthlyCalendarDay } from '../lib/useCalendarStatus';

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];
const KIND_LABEL = { workday: '工作日', rest: '休息日', holiday: '节假日', makeup: '调休补班' };

interface Props {
  today: string;
  count: number | string;
  days?: MonthlyCalendarDay[];
  loading: boolean;
}

export default function MonthlyWorkdayCalendar({ today, count, days, loading }: Props) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const id = useId();
  const month = today.slice(0, 7);
  const [year, monthNumber] = month.split('-').map(Number);
  const monthlyDays = days?.[0]?.date.startsWith(month + '-') ? days : undefined;
  const leading = (new Date(year, monthNumber - 1, 1).getDay() + 6) % 7;

  function close(restoreFocus = true) {
    setOpen(false);
    setPosition(null);
    if (restoreFocus) trigger.current?.focus();
  }

  useLayoutEffect(() => {
    if (!open) return;
    function reposition() {
      const anchor = trigger.current?.getBoundingClientRect();
      const floating = panel.current?.getBoundingClientRect();
      if (!anchor || !floating) return;
      const gutter = 12;
      const left = Math.max(gutter, Math.min(anchor.left, window.innerWidth - floating.width - gutter));
      const below = anchor.bottom + 8;
      const above = anchor.top - floating.height - 8;
      const top = below + floating.height <= window.innerHeight - gutter
        ? below
        : above >= gutter ? above : Math.max(gutter, window.innerHeight - floating.height - gutter);
      setPosition({ top, left });
    }
    reposition();
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return () => {
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
  }, [open, monthlyDays, loading]);

  useEffect(() => {
    if (!open) return;
    closeButton.current?.focus({ preventScroll: true });
    function onPointer(event: PointerEvent) {
      const target = event.target;
      if (target instanceof Node && !panel.current?.contains(target) && !trigger.current?.contains(target)) {
        close(false);
      }
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      }
    }
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const restCount = monthlyDays?.filter(day => day.kind === 'rest' || day.kind === 'holiday').length;

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="month-calendar-trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => open ? close() : setOpen(true)}
      >
        本月共 {count} 个工作日
        <svg aria-hidden="true" width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
          <rect x="2" y="3.5" width="12" height="10.5" rx="2" />
          <path d="M5 2v3M11 2v3M2 7h12" strokeLinecap="round" />
        </svg>
      </button>
      {open && createPortal(
        <div ref={panel} id={id} className="month-calendar-popover" role="dialog" aria-label={`${year}年${monthNumber}月工作日历`}
          style={position ? { top: position.top, left: position.left } : { top: 12, left: 12, visibility: 'hidden' }}>
          <header className="month-calendar-header">
            <div>
              <h3>{year} 年 {monthNumber} 月</h3>
              <span>{count} 个工作日{restCount !== undefined ? ` · ${restCount} 个休息日` : ''}</span>
            </div>
            <button ref={closeButton} type="button" onClick={() => close()} className="month-calendar-close" aria-label="关闭月历">×</button>
          </header>
          {monthlyDays ? (
            <>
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
              <div className="month-calendar-legend">
                <span><i className="month-calendar-rest" />休息日</span>
                <span><i className="month-calendar-holiday" />节假日</span>
                <span><i className="month-calendar-makeup" />补班</span>
              </div>
            </>
          ) : (
            <p className="month-calendar-empty" role="status">{loading ? '正在加载日历…' : '月历数据暂不可用，稍后刷新试试。'}</p>
          )}
        </div>, document.body
      )}
    </>
  );
}
