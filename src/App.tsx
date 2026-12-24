import { Card, Cursor, Divider, Notification, Progress, Tag, Title, Tooltip } from 'animal-island-ui';
import { Analytics } from '@vercel/analytics/react';
import { type FormEvent, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  formatHolidayDate,
  getGanzhiYear,
  getLunarDate,
  getProgress,
} from './lib/calendar';
import { APP_VERSION, CHANGELOG } from './data/changelog';
import { buildShareText, captureShareImage, shareImage, SITE_URL } from './lib/share';
import { useCalendarStatus, type CalendarStatus } from './lib/useCalendarStatus';
import ShareCard from './components/ShareCard';
import WeatherCard from './components/WeatherCard';
import HolidayMode from './components/HolidayMode';
import WalineComments from './components/WalineComments';
import MonthlyWorkdayCalendar from './components/MonthlyWorkdayCalendar';

const WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
const BINGO_STORAGE_PREFIX = 'moyu-bingo';
const BINGO_NAME_PREFIX = '摸鱼';
const BINGO_BARE_NAME_MAX = 18;
const KFC_THURSDAY_STORAGE_PREFIX = 'moyu-kfc-thursday-dismissed';
const VISITOR_STORAGE_KEY = 'moyu-visitor-profile';
const WORK_HOUR_FACTOR_KEY = 'moyu-work-hour-factor';
const OFFWORK_TIME_KEY = 'moyu-offwork-time';
const PAYDAY_KEY = 'moyu-payday';
const OFFWORK_DISMISSED_PREFIX = 'moyu-offwork-dismissed';
const DAILY_WORK_HOURS = 8;
const DEFAULT_OFFWORK_TIME = '18:00';
const KFC_THURSDAY_COPIES = [
  '曾经有一份超级美味的 KFC 疯狂星期四套餐摆在我面前，我没有珍惜，等到失去的时候才后悔莫及。尘世间最痛苦的事莫过于此。如果上天能够给我一个再来一次的机会，我会对 KFC 疯狂星期四说三个字：我爱它！如果非要在这份套餐上加一个期限的话，我希望是……每周四都来一份。',
  '今天是疯狂星期四，我表面在上班，实际上灵魂已经坐在 KFC 门口等一个善良的人对我说：别装了，V 你 50。',
  '人生有三大错觉：他喜欢我、老板会准点下班、疯狂星期四不用人提醒。现在我提醒你了，剩下的你懂。',
  '我宣布今天的工作计划：上午保持神秘，下午保持沉默，傍晚保持对 KFC 疯狂星期四的高度关注。',
  '周四不是普通的一天，是打工人精神状态的分水岭。挺过去叫周五，挺不过去叫疯狂星期四。',
];
const BINGO_TASKS = [
  '喝水回血',
  '假装查资料',
  '看天气',
  '刷评论区',
  '盯进度条',
  '去厕所',
  '打开文档',
  '思考人生',
  '等周五',
];
const BINGO_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];
const MAX_VISIBLE_LUNCH_CAPSULES = 9;

interface LunchItem {
  id: number;
  item: string;
  name: string;
  source: 'preset' | 'user';
  createdAt: string;
}

function getDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function normalizeOffworkTime(value: string | null) {
  if (!value || !/^\d{2}:\d{2}$/.test(value)) return DEFAULT_OFFWORK_TIME;
  const [hour, minute] = value.split(':').map(Number);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return DEFAULT_OFFWORK_TIME;
  return value;
}

function getOffworkTarget(now: Date, offworkTime: string) {
  const [hour, minute] = offworkTime.split(':').map(Number);
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute, 0, 0);
}

function formatDuration(ms: number) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds].map((value) => String(value).padStart(2, '0')).join(':');
}

function formatPreciseDuration(ms: number) {
  const safeMs = Math.max(0, Math.floor(ms));
  const milliseconds = safeMs % 1000;
  return `${formatDuration(safeMs)}.${String(milliseconds).padStart(3, '0')}`;
}

function getVisitorProfile() {
  try {
    const stored = window.localStorage.getItem(VISITOR_STORAGE_KEY);
    if (stored) return JSON.parse(stored) as { id: string; name: string };
    const animals = ['小熊', '海獭', '企鹅', '水豚', '橘猫', '海豹'];
    const id = crypto.randomUUID();
    const profile = { id, name: `摸鱼${animals[id.charCodeAt(0) % animals.length]}` };
    window.localStorage.setItem(VISITOR_STORAGE_KEY, JSON.stringify(profile));
    return profile;
  } catch {
    return { id: `guest-${Date.now()}`, name: '匿名摸鱼人' };
  }
}

function bareBingoName(displayName: string) {
  return displayName.startsWith(BINGO_NAME_PREFIX)
    ? displayName.slice(BINGO_NAME_PREFIX.length)
    : displayName;
}

function toBingoDisplayName(raw: string, fallback: string) {
  const compact = raw.trim().replace(/\s+/g, '');
  const bare = bareBingoName(compact).slice(0, BINGO_BARE_NAME_MAX);
  if (!bare) return fallback;
  return `${BINGO_NAME_PREFIX}${bare}`.slice(0, 20);
}

function saveVisitorName(name: string) {
  try {
    const stored = window.localStorage.getItem(VISITOR_STORAGE_KEY);
    const profile = stored ? JSON.parse(stored) as { id?: string; name?: string } : null;
    if (!profile?.id) return;
    window.localStorage.setItem(VISITOR_STORAGE_KEY, JSON.stringify({ ...profile, name }));
  } catch {
    // 名字本次会话仍可用
  }
}

function getBingoTitle(count: number) {
  if (count >= 9) return '摸鱼全勤王';
  if (count >= 7) return '带薪游牧大师';
  if (count >= 5) return '办公室隐身术士';
  if (count >= 3) return '水分补充专家';
  return '摸鱼见习生';
}

function getKfcThursdayCopyIndex(date: Date) {
  const seed = Number(`${date.getFullYear()}${date.getMonth() + 1}${date.getDate()}`);
  return seed % KFC_THURSDAY_COPIES.length;
}

function copyTextFallback(text: string) {
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', 'true');
  textarea.style.position = 'fixed';
  textarea.style.left = '-9999px';
  textarea.style.top = '0';
  document.body.appendChild(textarea);
  textarea.select();

  try {
    return document.execCommand('copy');
  } finally {
    document.body.removeChild(textarea);
  }
}

interface CountdownCardProps {
  eyebrow: string;
  value: number | string;
  unit?: string;
  note: string;
  color: 'app-yellow' | 'app-teal' | 'app-pink' | 'app-blue';
  children?: ReactNode;
}

function CountdownCard({ eyebrow, value, unit = '天', note, color, children }: CountdownCardProps) {
  return (
    <Card pattern={color} className="countdown-card">
      <span className="card-eyebrow">{eyebrow}</span>
      <div className="countdown-value">
        <strong>{value}</strong>
        <span>{unit}</span>
      </div>
      <p>{note}</p>
      {children}
    </Card>
  );
}

/** 按本地日历日期计算，使用 UTC 的纯日期差避免夏令时导致天数偏差。 */
function getPaydayCountdown(now: Date, payday: number) {
  const year = now.getFullYear();
  const month = now.getMonth();
  const today = Date.UTC(year, month, now.getDate());
  const dateForMonth = (m: number) => {
    const lastDay = new Date(Date.UTC(year, m + 1, 0)).getUTCDate();
    return Date.UTC(year, m, Math.min(payday, lastDay));
  };
  const thisMonth = dateForMonth(month);
  const next = thisMonth >= today ? thisMonth : dateForMonth(month + 1);
  const target = new Date(next);
  return {
    days: (next - today) / 86_400_000,
    dateLabel: `${target.getUTCMonth() + 1}月${target.getUTCDate()}日`,
  };
}

function parsePayday(raw: string | null) {
  const value = Number(raw);
  return Number.isInteger(value) && value >= 1 && value <= 31 ? value : null;
}

function PaydayCountdownCard({ now }: { now: Date }) {
  const [payday, setPayday] = useState<number | null>(() => {
    try {
      return parsePayday(window.localStorage.getItem(PAYDAY_KEY));
    } catch {
      return null;
    }
  });
  const countdown = payday === null ? null : getPaydayCountdown(now, payday);
  const onPaydayChange = (raw: string) => {
    const next = parsePayday(raw);
    setPayday(next);
    try {
      if (next === null) window.localStorage.removeItem(PAYDAY_KEY);
      else window.localStorage.setItem(PAYDAY_KEY, String(next));
    } catch {
      // 存储不可用时仍可在当前会话使用。
    }
  };

  return (
    <CountdownCard
      eyebrow="距离发薪日"
      value={countdown ? countdown.days === 0 ? '今' : countdown.days : '—'}
      unit={countdown && countdown.days > 0 ? '天' : ''}
      note={countdown ? countdown.days === 0 ? '今天发工资，快乐加倍！' : `${countdown.dateLabel} · 工资正在路上` : '设置你的每月发薪日'}
      color="app-blue"
    >
      <Tooltip title="每月固定日期；当月没有该日时按月末计算，不自动调整周末或节假日。仅保存在本机。" variant="island" placement="bottom">
        <label className="work-hour-factor" style={{ display: 'inline-flex', alignItems: 'center', marginTop: 10, maxWidth: '100%', whiteSpace: 'nowrap' }}>
          每月发薪
          <select
            aria-label="每月发薪日"
            style={{ minWidth: 0 }}
            value={payday ?? ''}
            onChange={(event) => onPaydayChange(event.target.value)}
          >
            <option value="">未设置</option>
            {Array.from({ length: 31 }, (_, i) => i + 1).map((day) => (
              <option key={day} value={day}>{day === 31 ? '月末' : `${day}日`}</option>
            ))}
          </select>
        </label>
      </Tooltip>
    </CountdownCard>
  );
}

function ProgressRow({ label, value, tone }: { label: string; value: number; tone: 'teal' | 'blue' | 'pink' }) {
  const rounded = Math.round(value * 10) / 10;
  return (
    <div className={`progress-row progress-${tone}`}>
      <span className="progress-label">{label}</span>
      <Progress percent={rounded} size="middle" infoPosition="right" infoFormat={(percent) => `${percent}%`} />
    </div>
  );
}

interface QuickNavProps {
  onOpenChangelog: () => void;
  onOpenOffwork: () => void;
  onOpenComments: () => void;
}

function QuickNav({ onOpenChangelog, onOpenOffwork, onOpenComments }: QuickNavProps) {
  return (
    <nav className="quick-nav" aria-label="摸鱼日历快捷导航">
      <a href="#today-section">今日</a>
      <a href="#month-calendar-section">月历</a>
      <a href="/holidays/2027/">2027假期</a>
      <a href="#countdown-section">盼头</a>
      <a href="#progress-section">进度</a>
      <a href="#bingo-section">宾果</a>
      <a href="#lunch-section">午饭</a>
      <button type="button" onClick={onOpenOffwork}>
        下班
      </button>
      <button type="button" onClick={onOpenChangelog}>
        更新
      </button>
      <a href="#waline-section" onClick={onOpenComments}>吐槽</a>
    </nav>
  );
}

interface OffworkScene {
  label: string;
  kicker: string;
  waiting: string;
  done: string;
}

function resolveHolidayEveName(status: CalendarStatus | null): string | null {
  if (!status) return null;
  if (status.holidayEveName) return status.holidayEveName;
  const next = status.nextHoliday;
  if (next && !next.active && next.days === 1) return next.name;
  return null;
}

function getOffworkScene(now: Date, holidayEveName: string | null): OffworkScene {
  if (holidayEveName) {
    return {
      label: `${holidayEveName}前下班倒计时`,
      kicker: 'HOLIDAY EVE COUNTDOWN',
      waiting: `明天就是${holidayEveName}，今天先把班上完。`,
      done: `${holidayEveName}前最后一班，请有序撤离工位。`,
    };
  }

  if (now.getDay() === 5) {
    return {
      label: '周五下班倒计时',
      kicker: 'FRIDAY OFFWORK COUNTDOWN',
      waiting: '稳住，工位只是暂时的。',
      done: '本周存活成功。请有序撤离工位。',
    };
  }

  return {
    label: '下班倒计时',
    kicker: 'OFFWORK COUNTDOWN',
    waiting: '稳住，工位只是暂时的。',
    done: '今天的班上完了。请有序撤离工位。',
  };
}

interface OffworkCountdownModeProps {
  now: Date;
  offworkTime: string;
  holidayEveName: string | null;
  onChangeOffworkTime: (value: string) => void;
  onExit: () => void;
  shareActions: ReactNode;
}

function OffworkCountdownMode({ now, offworkTime, holidayEveName, onChangeOffworkTime, onExit, shareActions }: OffworkCountdownModeProps) {
  const target = useMemo(() => getOffworkTarget(now, offworkTime), [now, offworkTime]);
  const remainingMs = target.getTime() - now.getTime();
  const isAfterOffwork = remainingMs <= 0;
  const timeText = formatPreciseDuration(remainingMs);
  const scene = getOffworkScene(now, holidayEveName);

  return (
    <main className={`offwork-mode${isAfterOffwork ? ' offwork-done' : ''}`} aria-label={scene.label}>
      <div className="offwork-grid-bg" aria-hidden="true" />
      <section className="offwork-clock" aria-live="polite">
        <p className="offwork-kicker">{scene.kicker}</p>
        <h1>{isAfterOffwork ? '下班！' : '距离下班还有'}</h1>
        <div className="offwork-time-display">{isAfterOffwork ? '00:00:00.000' : timeText}</div>
        <p className="offwork-date-line">
          {now.getFullYear()}年{now.getMonth() + 1}月{now.getDate()}日 · {WEEKDAYS[now.getDay()]}
        </p>
        <p className="offwork-copy">
          {isAfterOffwork ? scene.done : scene.waiting}
        </p>
        <form className="offwork-settings" onSubmit={(event) => event.preventDefault()}>
          <label>
            目标下班时间
            <input
              type="time"
              value={offworkTime}
              onChange={(event) => onChangeOffworkTime(normalizeOffworkTime(event.target.value))}
            />
          </label>
          <span>{isAfterOffwork ? '已经到点，剩下的是自由。' : `当前目标 ${offworkTime}`}</span>
        </form>
        {shareActions}
        <button className="offwork-exit" type="button" onClick={onExit}>
          返回摸鱼日历
        </button>
        <a className="offwork-holidays-link" href="/holidays/2027/">查看 2027 年全年假期 →</a>
      </section>
    </main>
  );
}

function BingoCard() {
  const todayKey = getDateKey(new Date());
  const storageKey = `${BINGO_STORAGE_PREFIX}:${todayKey}`;
  const [selected, setSelected] = useState<number[]>(() => {
    try {
      const stored = window.localStorage.getItem(storageKey);
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });
  const [leaderboard, setLeaderboard] = useState<Array<{ displayName: string; score: number; title: string }>>([]);
  const profile = useMemo(getVisitorProfile, []);
  const [nameDraft, setNameDraft] = useState(() => bareBingoName(profile.name));
  const [displayName, setDisplayName] = useState(() => toBingoDisplayName(profile.name, profile.name));
  const nameDraftRef = useRef(nameDraft);
  const displayNameRef = useRef(displayName);
  const selectedLengthRef = useRef(selected.length);
  nameDraftRef.current = nameDraft;
  displayNameRef.current = displayName;
  selectedLengthRef.current = selected.length;
  const submittedRef = useRef({ score: 0, name: '' });

  const refreshLeaderboard = useCallback(async () => {
    try {
      const res = await fetch(`/api/bingo/leaderboard?date=${todayKey}`);
      if (res.ok) setLeaderboard((await res.json()).entries ?? []);
    } catch { /* 排行榜不可用不影响本地宾果 */ }
  }, [todayKey]);

  useEffect(() => {
    window.localStorage.setItem(storageKey, JSON.stringify(selected));
  }, [selected, storageKey]);

  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const completedLine = useMemo(
    () => BINGO_LINES.find((line) => line.every((index) => selectedSet.has(index))) ?? null,
    [selectedSet],
  );
  const achievement = completedLine
    ? {
        title: getBingoTitle(selected.length),
        route: completedLine.map((index) => BINGO_TASKS[index]).join(' / '),
      }
    : null;
  const achievementText = achievement
    ? `今日摸鱼成就：${achievement.title}\n我完成了「${achievement.route}」摸鱼宾果！\n#摸鱼宾果\n${SITE_URL}`
    : '';

  useEffect(() => { void refreshLeaderboard(); }, [refreshLeaderboard]);

  const commitName = useCallback((raw: string) => {
    const next = toBingoDisplayName(raw, displayNameRef.current);
    setNameDraft(bareBingoName(next));
    setDisplayName(next);
    saveVisitorName(next);
    return next;
  }, []);

  const publishScore = useCallback((name: string, score: number, title: string) => {
    submittedRef.current = { score, name };
    void fetch('/api/bingo/complete', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        date: todayKey,
        visitorId: profile.id,
        displayName: name,
        score,
        title,
      }),
    }).then((response) => {
      if (!response.ok) throw new Error('save failed');
      Notification.success({ message: '摸鱼成就已上榜', description: `${name} · ${score}/9` });
      return refreshLeaderboard();
    }).catch(() => Notification.error({ message: '上榜失败', description: '本地进度还在，稍后再试。' }));
  }, [profile.id, refreshLeaderboard, todayKey]);

  useEffect(() => {
    if (!achievement) return;
    if (selected.length <= submittedRef.current.score) return;
    const name = toBingoDisplayName(nameDraftRef.current, displayNameRef.current);
    if (name !== displayNameRef.current) {
      setNameDraft(bareBingoName(name));
      setDisplayName(name);
      saveVisitorName(name);
    }
    publishScore(name, selected.length, achievement.title);
  }, [achievement, publishScore, selected.length]);

  useEffect(() => {
    if (!achievement || submittedRef.current.score < 1) return;
    if (displayName === submittedRef.current.name) return;
    if (selectedLengthRef.current < submittedRef.current.score) return;
    publishScore(displayName, selectedLengthRef.current, achievement.title);
  }, [achievement, displayName, publishScore]);

  const toggleCell = (index: number) => {
    setSelected((current) =>
      current.includes(index) ? current.filter((item) => item !== index) : [...current, index].sort((a, b) => a - b),
    );
  };

  const resetBingo = () => {
    setSelected([]);
  };

  const copyAchievement = async () => {
    if (!achievementText) return;

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(achievementText);
      } else if (!copyTextFallback(achievementText)) {
        throw new Error('copy failed');
      }
      Notification.success({ message: '成就文案已复制', description: '去评论区优雅地晒一下吧。' });
    } catch {
      if (copyTextFallback(achievementText)) {
        Notification.success({ message: '成就文案已复制' });
      } else {
        Notification.error({ message: '复制失败', description: '可以手动选中文案。' });
      }
    }
  };

  return (
    <section id="bingo-section" className="bingo-section" aria-labelledby="bingo-title">
      <div className="section-title" id="bingo-title">
        <Title size="middle" color="app-teal">今日摸鱼宾果</Title>
      </div>
      <Card pattern="app-yellow" className="bingo-card">
        <div className="bingo-intro">
          <div>
            <span className="card-eyebrow">DAILY SIDE QUEST</span>
            <h2>点亮一条线，领取今日成就</h2>
          </div>
          <span className="bingo-count">{selected.length}/9</span>
        </div>
        <form className="bingo-name" onSubmit={(event) => { event.preventDefault(); commitName(nameDraft); }}>
          <label>
            榜上的名字
            <span className="bingo-name-field">
              <span className="bingo-name-prefix" aria-hidden="true">{BINGO_NAME_PREFIX}</span>
              <input
                value={nameDraft}
                maxLength={20}
                placeholder="张三"
                aria-label="榜上的名字，会自动加上摸鱼"
                enterKeyHint="done"
                onChange={(event) => {
                  const value = event.target.value;
                  const nativeEvent = event.nativeEvent;
                  if ('isComposing' in nativeEvent && nativeEvent.isComposing) {
                    setNameDraft(value);
                    return;
                  }
                  setNameDraft(bareBingoName(value.replace(/\s+/g, '')).slice(0, BINGO_BARE_NAME_MAX));
                }}
                onCompositionEnd={(event) => {
                  setNameDraft(bareBingoName(event.currentTarget.value.replace(/\s+/g, '')).slice(0, BINGO_BARE_NAME_MAX));
                }}
                onBlur={() => commitName(nameDraft)}
              />
            </span>
          </label>
          <span className="bingo-name-note">上榜显示 {toBingoDisplayName(nameDraft, displayName)}</span>
        </form>
        <div className="bingo-board" role="group" aria-label="今日摸鱼宾果格子">
          {BINGO_TASKS.map((task, index) => {
            const isActive = selectedSet.has(index);
            const isWinning = completedLine?.includes(index) ?? false;

            return (
              <button
                key={task}
                type="button"
                className={`bingo-cell${isActive ? ' active' : ''}${isWinning ? ' winning' : ''}`}
                aria-pressed={isActive}
                onClick={() => toggleCell(index)}
              >
                <span>{task}</span>
              </button>
            );
          })}
        </div>
        <div className={`bingo-result${achievement ? ' unlocked' : ''}`}>
          {achievement ? (
            <>
              <span className="bingo-result-label">今日摸鱼成就</span>
              <strong>{achievement.title}</strong>
              <p>完成路线：{achievement.route}</p>
              <pre className="bingo-share-text">{achievementText}</pre>
              <div className="bingo-actions">
                <button className="bingo-copy-btn" type="button" onClick={copyAchievement}>
                  复制成就去吐槽区
                </button>
                <button className="bingo-reset-btn" type="button" onClick={resetBingo}>
                  重新摸
                </button>
              </div>
            </>
          ) : (
            <p>还差一条连线。摸鱼讲究节奏，不要急，慢慢点。</p>
          )}
        </div>
        <div className="bingo-leaderboard">
          <span className="bingo-result-label">今日摸鱼榜</span>
          {leaderboard.length === 0 ? <p>还没人上榜，你来当第一条鱼。</p> : (
            <ol>{leaderboard.slice(0, 5).map((entry, index) => (
              <li key={`${entry.displayName}-${index}`}><span>{entry.displayName}</span><strong>{entry.score}/9</strong></li>
            ))}</ol>
          )}
        </div>
      </Card>
    </section>
  );
}

function LunchWheelCard() {
  const [items, setItems] = useState<LunchItem[]>([]);
  const [pickedItem, setPickedItem] = useState<LunchItem | null>(null);
  const [itemInput, setItemInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadItems = useCallback(async () => {
    try {
      setError(null);
      const response = await fetch('/api/lunch/items');
      if (!response.ok) throw new Error('午饭盒加载失败');
      const data = await response.json() as { items?: LunchItem[] };
      setItems(data.items ?? []);
    } catch {
      setError('午饭盒暂时没打开，稍后再来投喂。');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadItems(); }, [loadItems]);
  const visibleCapsules = useMemo(() => items.slice(0, MAX_VISIBLE_LUNCH_CAPSULES), [items]);

  const submitLunchItem = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const item = itemInput.trim();
    const name = nameInput.trim();

    if (!item || !name) {
      Notification.warning({ message: '还差一点点', description: '饭名和投喂人都要填。' });
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch('/api/lunch/items', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ item, name }),
      });
      if (!response.ok) throw new Error('save failed');
      const data = await response.json() as { item: LunchItem };
      setItems((current) => [...current, data.item]);
      setItemInput('');
      setNameInput('');
      Notification.success({ message: '投喂成功', description: `${data.item.item} 已放进午饭盒。` });
    } catch {
      Notification.error({ message: '投喂失败', description: '午饭盒盖子卡住了，稍后再试。' });
    } finally {
      setSubmitting(false);
    }
  };

  const spinLunchWheel = async () => {
    if (spinning || items.length === 0) return;
    setSpinning(true);
    setPickedItem(null);

    try {
      const response = await fetch('/api/lunch/pick', { method: 'POST' });
      if (!response.ok) throw new Error('pick failed');
      const data = await response.json() as { item: LunchItem };

      window.setTimeout(() => {
        setPickedItem(data.item);
        setSpinning(false);
      }, 1800);
    } catch {
      setSpinning(false);
      Notification.error({ message: '扭蛋机卡住了', description: '今天的饭还在宇宙里漂，稍后再扭。' });
    }
  };

  return (
    <section id="lunch-section" className="lunch-section" aria-labelledby="lunch-title">
      <div className="section-title" id="lunch-title">
        <Title size="middle" color="app-teal">午饭扭蛋机</Title>
      </div>
      <Card pattern="app-pink" className="lunch-card">
        <div className="lunch-layout">
          <div className="lunch-machine-panel">
            <div className={`lunch-gacha-machine${spinning ? ' shaking' : ''}`} aria-hidden="true">
              <div className="lunch-gacha-dome">
                {visibleCapsules.length === 0 ? (
                  <>
                    <span className="lunch-capsule capsule-1">🍙</span>
                    <span className="lunch-capsule capsule-2">🍜</span>
                    <span className="lunch-capsule capsule-3">🍗</span>
                  </>
                ) : visibleCapsules.map((entry, index) => (
                  <span key={entry.id} className={`lunch-capsule capsule-${(index % 9) + 1}`}>
                    {entry.item.slice(0, 3)}
                  </span>
                ))}
                <div className="lunch-dome-shine" />
              </div>
              <div className="lunch-machine-body">
                <div className="lunch-machine-label">
                  <span>LUNCH</span>
                  <strong>午饭盒</strong>
                </div>
                <button
                  className="lunch-gacha-knob"
                  type="button"
                  disabled={loading || spinning || items.length === 0}
                  onClick={spinLunchWheel}
                >
                  <span>{spinning ? '扭动中' : '扭一下'}</span>
                </button>
                <div className="lunch-gacha-slot">
                  <span>{spinning ? '咔哒咔哒…' : '今日饭票出口'}</span>
                </div>
              </div>
              <div className="lunch-machine-feet" />
            </div>
            <div className={`lunch-result${pickedItem ? ' active' : ''}`}>
              {pickedItem ? (
                <>
                  <span className="bingo-result-label">今日饭票</span>
                  <strong>{pickedItem.item}</strong>
                  <p>由 {pickedItem.name} 投喂 · 吃饱了再假装忙。</p>
                </>
              ) : (
                <p>{loading ? '正在打开公共午饭盒…' : '扭一下，让命运替你点餐。'}</p>
              )}
            </div>
          </div>
          <div className="lunch-side-panel">
            <span className="card-eyebrow">PUBLIC LUNCH BOX</span>
            <h2>往午饭盒里投喂一个选择</h2>
            <p>大家添加的饭会永久进入公共午饭盒，后来的人也可能被你拯救午饭选择困难症。</p>
            <form className="lunch-form" onSubmit={submitLunchItem}>
              <input
                value={itemInput}
                maxLength={30}
                placeholder="饭的名称，比如 老乡鸡"
                aria-label="饭的名称"
                onChange={(event) => setItemInput(event.target.value)}
              />
              <input
                value={nameInput}
                maxLength={20}
                placeholder="你的名字，比如 Alex"
                aria-label="贡献者姓名"
                onChange={(event) => setNameInput(event.target.value)}
              />
              <button type="submit" disabled={submitting}>
                {submitting ? '投喂中…' : '放进午饭盒'}
              </button>
            </form>
            <div className="lunch-pool-meta">
              <Tag color="app-teal" variant="outlined">午饭盒共有 {items.length} 个选择</Tag>
              {error && <span>{error}</span>}
            </div>
          </div>
        </div>
      </Card>
    </section>
  );
}

interface ChangelogDialogProps {
  onClose: () => void;
}

function ChangelogDialog({ onClose }: ChangelogDialogProps) {
  return (
    <div className="changelog-overlay" role="presentation" onClick={onClose}>
      <section
        className="changelog-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="changelog-title"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="changelog-heading">
          <div>
            <p className="changelog-kicker">RELEASE NOTES</p>
            <Title size="middle" color="app-teal">更新日志</Title>
          </div>
          <button className="changelog-close" type="button" aria-label="关闭更新日志" onClick={onClose}>
            ×
          </button>
        </header>
        <span className="version-badge">当前版本 v{APP_VERSION}</span>
        <ol className="changelog-list">
          {CHANGELOG.map((entry) => (
            <li key={entry.version} className="changelog-item">
              <div className="changelog-meta">
                <span>v{entry.version}</span>
                <time dateTime={entry.date}>{entry.date}</time>
              </div>
              <h3>{entry.title}</h3>
              <ul>
                {entry.changes.map((change) => (
                  <li key={change}>{change}</li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

interface KfcThursdayDialogProps {
  todayKey: string;
  onClose: () => void;
}

function KfcThursdayDialog({ todayKey, onClose }: KfcThursdayDialogProps) {
  const today = useMemo(() => {
    const [year, month, day] = todayKey.split('-').map(Number);
    return new Date(year, month - 1, day);
  }, [todayKey]);
  const [copyIndex, setCopyIndex] = useState(() => getKfcThursdayCopyIndex(today));
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const currentCopy = KFC_THURSDAY_COPIES[copyIndex];

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const nextCopy = () => {
    setCopyState('idle');
    setCopyIndex((current) => (current + 1) % KFC_THURSDAY_COPIES.length);
  };

  const copyThursdayText = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(currentCopy);
      } else if (!copyTextFallback(currentCopy)) {
        throw new Error('copy failed');
      }
      setCopyState('copied');
    } catch {
      setCopyState(copyTextFallback(currentCopy) ? 'copied' : 'failed');
    }
  };

  return (
    <div className="kfc-overlay" role="presentation" onClick={onClose}>
      <section
        className="kfc-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="kfc-title"
        onClick={(event) => event.stopPropagation()}
      >
        <button className="kfc-close" type="button" aria-label="关闭疯狂星期四彩蛋" onClick={onClose}>
          ×
        </button>
        <div className="kfc-badge">THURSDAY EASTER EGG</div>
        <div className="kfc-emoji" aria-hidden="true">🍗</div>
        <Title size="middle" color="app-teal">
          <span id="kfc-title">今天是疯狂星期四</span>
        </Title>
        <p className="kfc-lead">打工人的周四精神补给已送达。</p>
        <blockquote className="kfc-copy">{currentCopy}</blockquote>
        <div className="kfc-actions">
          <button className="kfc-primary-btn" type="button" onClick={copyThursdayText}>
            复制疯四文案
          </button>
          <button className="kfc-secondary-btn" type="button" onClick={nextCopy}>
            再来一条
          </button>
        </div>
        {copyState === 'copied' && <span className="kfc-copy-hint">复制好了，去群里优雅发疯吧。</span>}
        {copyState === 'failed' && <span className="kfc-copy-hint">复制失败，可以手动选中文案。</span>}
      </section>
    </div>
  );
}

function App() {
  const [now, setNow] = useState(() => new Date());
  const [isSharing, setIsSharing] = useState(false);
  const [isChangelogOpen, setIsChangelogOpen] = useState(false);
  const [isKfcThursdayOpen, setIsKfcThursdayOpen] = useState(false);
  const [overrideHoliday, setOverrideHoliday] = useState(false);
  const [isOffworkModeOpen, setIsOffworkModeOpen] = useState(false);
  const [offworkDismissedToday, setOffworkDismissedToday] = useState(false);
  const [offworkTime, setOffworkTime] = useState(() => {
    try {
      return normalizeOffworkTime(window.localStorage.getItem(OFFWORK_TIME_KEY));
    } catch {
      return DEFAULT_OFFWORK_TIME;
    }
  });
  const [workHourFactor, setWorkHourFactor] = useState(() => {
    try {
      const stored = Number(window.localStorage.getItem(WORK_HOUR_FACTOR_KEY));
      return [0.5, 1, 1.25, 1.5, 2].includes(stored) ? stored : 1;
    } catch {
      return 1;
    }
  });
  const shareCardRef = useRef<HTMLDivElement>(null);
  const [commentsRequested, setCommentsRequested] = useState(false);
  const todayKey = getDateKey(now);
  const calendarStatus = useCalendarStatus(todayKey);

  useEffect(() => {
    try {
      setOffworkDismissedToday(window.localStorage.getItem(`${OFFWORK_DISMISSED_PREFIX}:${todayKey}`) === 'true');
    } catch {
      setOffworkDismissedToday(false);
    }
  }, [todayKey]);

  useEffect(() => {
    try {
      window.localStorage.setItem(OFFWORK_TIME_KEY, offworkTime);
    } catch {
      // 忽略存储失败，倒计时本次会话仍可用
    }
  }, [offworkTime]);

  useEffect(() => {
    const key = `moyu-page-view:${todayKey}`;
    if (window.sessionStorage.getItem(key)) return;
    window.sessionStorage.setItem(key, '1');
    const profile = getVisitorProfile();
    void fetch('/api/events', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'page_view', visitorId: profile.id, payload: { path: window.location.pathname } })
    }).catch(() => undefined);
  }, [todayKey]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), isOffworkModeOpen ? 16 : 60_000);
    return () => window.clearInterval(timer);
  }, [isOffworkModeOpen]);

  useEffect(() => {
    if (!isChangelogOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsChangelogOpen(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isChangelogOpen]);

  useEffect(() => {
    if (now.getDay() !== 4) return;

    const storageKey = `${KFC_THURSDAY_STORAGE_PREFIX}:${todayKey}`;
    try {
      if (window.localStorage.getItem(storageKey) === 'true') return;
    } catch {
      // localStorage 不可用时仍然展示彩蛋，不影响主页面
    }

    setIsKfcThursdayOpen(true);
  }, [now, todayKey]);

  const handleShare = useCallback(async () => {
    const cardEl = shareCardRef.current?.querySelector<HTMLElement>('[data-share-card]');
    if (!cardEl) return;

    setIsSharing(true);
    try {
      // Give the browser a tick to render the hidden card before capture
      await new Promise((r) => setTimeout(r, 100));
      const blob = await captureShareImage(cardEl);
      const filename = `moyu-calendar-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}.png`;
      await shareImage(blob, filename);
    } catch (err) {
      console.error('分享失败', err);
      Notification.error({ message: '海报生成失败', description: '可以先复制今日摸鱼文案，稍后再试。' });
    } finally {
      setIsSharing(false);
    }
  }, [now]);

  const handleCopyShare = useCallback(async () => {
    const text = buildShareText(now, calendarStatus.data);
    try {
      if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          if (!copyTextFallback(text)) throw new Error('copy failed');
        }
      } else if (!copyTextFallback(text)) {
        throw new Error('copy failed');
      }
      Notification.success({ message: '今日摸鱼文案已复制', description: '带上网址，分享给一起摸鱼的人吧。' });
    } catch {
      Notification.error({ message: '复制失败', description: '请检查浏览器的剪贴板权限。' });
    }
  }, [now, calendarStatus.data]);

  const holiday = calendarStatus.data?.nextHoliday;
  const progress = useMemo(() => getProgress(now), [now]);
  const monthlyWorkdays = calendarStatus.data?.monthlyWorkdays ?? '—';
  const monthlyRequiredHours = calendarStatus.data
    ? calendarStatus.data.monthlyWorkdays * DAILY_WORK_HOURS * workHourFactor
    : '—';
  const friday = calendarStatus.data?.daysToFriday;
  const restDay = calendarStatus.data?.daysToRestDay;

  const fridayNote = friday === undefined
    ? '正在向后端打听'
    : friday === 0 ? '今天就是周五，稳住别浪' : '再坚持一下，周五在招手';
  const restDayNote = restDay === undefined
    ? '正在向后端打听'
    : restDay === 0
      ? '休息日进行中，请放心摸鱼'
      : `${formatHolidayDate(calendarStatus.data!.nextRestDate)} · 自由活动时间`;
  const holidayNote = !holiday
    ? '正在向后端打听'
    : holiday.active
      ? `${holiday.name}假期进行中`
      : `${formatHolidayDate(holiday.start)} · ${holiday.name}`;

  const inHolidayMode = Boolean(calendarStatus.data?.isRestDay) && !overrideHoliday;
  const holidayEveName = resolveHolidayEveName(calendarStatus.data);
  const offworkTarget = useMemo(() => getOffworkTarget(now, offworkTime), [now, offworkTime]);
  const offworkRemainingMs = offworkTarget.getTime() - now.getTime();
  // 周五，或法定节假日开始前一天；当天仍要上班（含调休补班）才自动进入。
  const canAutoOpenOffworkMode = Boolean(calendarStatus.data?.isWorkday)
    && (now.getDay() === 5 || Boolean(holidayEveName))
    && !offworkDismissedToday
    && offworkRemainingMs > 0
    && !inHolidayMode;

  const closeKfcThursday = useCallback(() => {
    try {
      window.localStorage.setItem(`${KFC_THURSDAY_STORAGE_PREFIX}:${todayKey}`, 'true');
    } catch {
      // 忽略存储失败，关闭弹窗优先
    }
    setIsKfcThursdayOpen(false);
  }, [todayKey]);

  useEffect(() => {
    if (!canAutoOpenOffworkMode) return;
    setIsOffworkModeOpen(true);
  }, [canAutoOpenOffworkMode]);

  const handleOffworkTimeChange = useCallback((value: string) => {
    setOffworkTime(normalizeOffworkTime(value));
  }, []);

  const exitOffworkMode = useCallback(() => {
    try {
      window.localStorage.setItem(`${OFFWORK_DISMISSED_PREFIX}:${todayKey}`, 'true');
    } catch {
      // 忽略存储失败，先尊重当前关闭动作
    }
    setOffworkDismissedToday(true);
    setIsOffworkModeOpen(false);
  }, [todayKey]);

  // 全屏倒计时每帧刷新；海报只需要每分钟更新一次，避免额外重渲染。
  const shareTimestamp = Math.floor(now.getTime() / 60_000) * 60_000;
  const shareNow = useMemo(() => new Date(shareTimestamp), [shareTimestamp]);
  const shareActions = (
    <div className="share-quick-actions" aria-label="分享今日摸鱼状态">
      <button className="share-btn" type="button" disabled={isSharing || calendarStatus.data?.date !== todayKey} onClick={handleShare}>分享今日海报</button>
      <button className="share-copy-btn" type="button" onClick={handleCopyShare}>复制今日文案</button>
    </div>
  );
  const shareAssets = (
    <>
      <div ref={shareCardRef} className="share-card-wrapper" aria-hidden="true">
        <ShareCard now={shareNow} calendar={calendarStatus.data} />
      </div>
      {isSharing && (
        <div className="share-overlay" role="status">
          <div className="share-overlay-toast">正在生成分享图片…</div>
        </div>
      )}
    </>
  );

  if (inHolidayMode && calendarStatus.data) {
    return (
      <>
        <HolidayMode
          now={now}
          status={calendarStatus.data}
          onExit={() => setOverrideHoliday(true)}
          shareActions={shareActions}
        />
        {shareAssets}
      </>
    );
  }

  if (isOffworkModeOpen) {
    return (
      <>
        <OffworkCountdownMode
          now={now}
          offworkTime={offworkTime}
          holidayEveName={holidayEveName}
          onChangeOffworkTime={handleOffworkTimeChange}
          onExit={exitOffworkMode}
          shareActions={shareActions}
        />
        {shareAssets}
        <Analytics />
      </>
    );
  }

  return (
    <>
      <Cursor>
        <main className="page-shell">
          <section className="calendar-app" aria-label="打工人摸鱼日历">
            <header className="topbar">
              <div>
                <p className="kicker">WORKDAY SURVIVAL GUIDE</p>
                <h1>摸鱼日历</h1>
              </div>
              <div className="topbar-actions">
                <span className="status-pill">今天也有在努力</span>
                <button className="version-pill" type="button" onClick={() => setIsChangelogOpen(true)}>
                  v{APP_VERSION}
                </button>
              </div>
            </header>

            <QuickNav
              onOpenChangelog={() => setIsChangelogOpen(true)}
              onOpenOffwork={() => setIsOffworkModeOpen(true)}
              onOpenComments={() => setCommentsRequested(true)}
            />

            {shareActions}

            <section id="today-section" className="today-section">
              <Card pattern="default" className="today-card">
                <div className="date-block">
                  <span className="month-year">
                    {now.getFullYear()}年 {now.getMonth() + 1}月
                  </span>
                  <strong className="day-number">{String(now.getDate()).padStart(2, '0')}</strong>
                </div>
                <div className="today-copy">
                  <Tag color="app-green" size="large" className="weekday-tag">{WEEKDAYS[now.getDay()]}</Tag>
                  <h2>{getGanzhiYear(now)} · {getLunarDate(now)}</h2>
                  <p>宜：按时吃饭、适当发呆、准点下班</p>
                  <div className="work-hours-summary">
                    <Tag color="app-teal" variant="outlined">本月共 {monthlyWorkdays} 个工作日</Tag>
                    <Tag color="warm-peach-pink" variant="outlined">所需工时 <strong>{monthlyRequiredHours}</strong> 小时</Tag>
                    <Tooltip title="所需工时 = 本月工作日 × 8 小时 × 工时系数" variant="island" placement="bottom">
                      <label className="work-hour-factor">
                        工时系数
                        <select
                          value={workHourFactor}
                          onChange={(event) => {
                            const factor = Number(event.target.value);
                            setWorkHourFactor(factor);
                            try { window.localStorage.setItem(WORK_HOUR_FACTOR_KEY, String(factor)); } catch { /* 忽略 */ }
                            Notification.info({ message: `工时系数已调整为 ${factor}×`, duration: 2 });
                          }}
                        >
                          {[0.5, 1, 1.25, 1.5, 2].map((factor) => (
                            <option key={factor} value={factor}>{factor}×</option>
                          ))}
                        </select>
                      </label>
                    </Tooltip>
                  </div>
                </div>
                <WeatherCard />
              </Card>
            </section>

            <section id="month-calendar-section" className="month-calendar-section" aria-labelledby="month-calendar-title">
              <div className="section-title" id="month-calendar-title">
                <Title size="middle" color="app-teal">工作日历</Title>
                <a className="annual-holidays-link" href="/holidays/2027/">查看 2027 年全年假期 →</a>
              </div>
              <Card pattern="default" className="month-calendar-card">
                <MonthlyWorkdayCalendar today={todayKey} count={monthlyWorkdays} days={calendarStatus.data?.monthlyDays} loading={calendarStatus.loading} />
              </Card>
            </section>

            <section id="countdown-section" className="countdown-section" aria-labelledby="countdown-title">
              <div className="section-title" id="countdown-title">
                <Title size="middle" color="app-teal">盼头补给站</Title>
              </div>
              <div className="countdown-grid">
                <CountdownCard
                  eyebrow={holiday ? `下一个假期 · ${holiday.name}` : '下一个假期'}
                  value={holiday?.days ?? '—'}
                  note={holidayNote}
                  color="app-yellow"
                />
                <CountdownCard
                  eyebrow="距离周五"
                  value={friday ?? '—'}
                  note={fridayNote}
                  color="app-teal"
                />
                <CountdownCard
                  eyebrow="距离休息日"
                  value={restDay ?? '—'}
                  note={restDayNote}
                  color="app-pink"
                />
                <PaydayCountdownCard now={now} />
              </div>
            </section>

            <section id="progress-section" className="progress-section">
              <Card pattern="app-blue" className="progress-card">
                <div className="progress-heading">
                  <div>
                    <span className="card-eyebrow">时间进度条</span>
                    <h2>生活正在加载中</h2>
                  </div>
                  <span className="loading-copy">慢慢来，比较快</span>
                </div>
                <Divider />
                <div className="progress-list">
                  <ProgressRow label="本周已过" value={progress.week} tone="teal" />
                  <ProgressRow label="本月已过" value={progress.month} tone="blue" />
                  <ProgressRow label="本年已过" value={progress.year} tone="pink" />
                </div>
              </Card>
            </section>

            <BingoCard />

            <LunchWheelCard />

            <section id="waline-section" className="waline-section" aria-label="摸鱼吐槽区">
              <div className="waline-title">
                <Title size="middle" color="app-teal">摸鱼吐槽区</Title>
              </div>
              <p className="waline-hint">今天也在摸鱼吗？来留个言吧～</p>
              <Card pattern="app-teal" className="waline-card">
                <WalineComments requested={commentsRequested} />
              </Card>
            </section>

            <footer>
              <p>认真工作，也认真休息。</p>
              <div className="footer-actions">
                <span>数据按本机时间自动更新</span>
                <a
                  href="https://github.com/AKAama/moyu-calendar/issues"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="feedback-link"
                >
                  反馈
                </a>
                <button
                  className="share-btn"
                  type="button"
                  disabled={isSharing || calendarStatus.data?.date !== todayKey}
                  onClick={handleShare}
                >
                  分享摸鱼状态
                </button>
              </div>
            </footer>
          </section>

          {shareAssets}

          {isChangelogOpen && <ChangelogDialog onClose={() => setIsChangelogOpen(false)} />}
          {isKfcThursdayOpen && <KfcThursdayDialog todayKey={todayKey} onClose={closeKfcThursday} />}
        </main>
      </Cursor>
      <Analytics />
    </>
  );
}

export default App;
