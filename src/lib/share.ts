import html2canvas from 'html2canvas';
import type { CalendarStatus } from './useCalendarStatus';

export const SITE_URL = 'https://calendar.ismyh.cn/';
export const SITE_HOST = 'calendar.ismyh.cn';

/** 无论是否拿到日历数据，复制的文案都包含可访问的网站地址。 */
export function buildShareText(now: Date, calendar: CalendarStatus | null): string {
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const dateLine = `${date} · 星期${'日一二三四五六'[now.getDay()]}`;
  const lines = ['🐟 今日摸鱼日历', dateLine];
  if (calendar?.date === date) {
    lines.push(calendar.daysToFriday === 0 ? '今天就是周五！' : `距离周五：${calendar.daysToFriday}天`);
    lines.push(calendar.daysToRestDay === 0 ? '今天是休息日！' : `距离休息日：${calendar.daysToRestDay}天`);
    const holiday = calendar.nextHoliday;
    if (holiday) lines.push(holiday.active ? `${holiday.name}假期进行中！` : `距离${holiday.name}：${holiday.days}天`);
  }
  lines.push('认真工作，也认真休息。', SITE_URL);
  return lines.join('\n');
}

/** 摸鱼金句，每次随机取一句 */
const QUOTES = [
  '代码是公司的，身体是自己的。',
  '你摸的不是鱼，是带薪休息时间。',
  'Deadline 是第一生产力，但今天是周一。',
  '好好摸鱼，天天快乐。',
  '上班是生存，摸鱼是生活。',
  '认真工作，也认真休息。',
  '工资的一半是精神损失费。',
  '准时下班是基本人权。',
  '今天的鱼，明天再摸。',
  '摸鱼一时爽，一直摸鱼一直爽。',
  '上班如上坟？不如摸会儿鱼。',
  '距离财富自由还剩 47 年。',
  '人在工位，心在远方。',
  '你以为我在思考，其实我在发呆。',
  '午饭吃啥比工作重要多了。',
];

export function getRandomQuote(): string {
  return QUOTES[Math.floor(Math.random() * QUOTES.length)];
}

/** 用 html2canvas 截取指定元素的图片 */
export async function captureShareImage(element: HTMLElement): Promise<Blob> {
  const canvas = await html2canvas(element, {
    scale: 2,
    useCORS: true,
    backgroundColor: null,
    logging: false,
  });
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to create image blob'));
      },
      'image/png',
      1.0,
    );
  });
}

/** 触发浏览器下载 */
export function downloadImage(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

/** 分享图片：优先用 Web Share API，不支持则下载 */
export async function shareImage(blob: Blob, filename: string): Promise<void> {
  if (navigator.share && navigator.canShare) {
    const file = new File([blob], filename, { type: 'image/png' });
    const data = { files: [file] };
    if (navigator.canShare(data)) {
      try {
        await navigator.share(data);
        return;
      } catch (error) {
        // 用户主动取消分享时不要再自动下载；不支持分享则保留下载回退。
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
  }
  downloadImage(blob, filename);
}
