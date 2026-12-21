import { init } from '@waline/client';
import '@waline/client/style';

export function mountWaline(el: HTMLDivElement) {
  return init({
    el,
    serverURL: 'https://waline.ismyh.cn',
    lang: 'zh-CN',
    dark: false,
    emoji: [
      '//unpkg.com/@waline/emojis@1.2.0/tieba',
      '//unpkg.com/@waline/emojis@1.2.0/bilibili',
    ],
    search: false,
    pageSize: 10,
  });
}
