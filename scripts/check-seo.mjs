import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const dist = resolve('dist');
const home = 'https://calendar.ismyh.cn/';
const html = readFileSync(resolve(dist, 'index.html'), 'utf8');
const robots = readFileSync(resolve(dist, 'robots.txt'), 'utf8');
const sitemap = readFileSync(resolve(dist, 'sitemap.xml'), 'utf8');

assert.match(html, /<html lang="zh-CN">/);
assert.match(html, /<title>摸鱼日历[^<]+<\/title>/);
assert.match(html, /<meta name="description" content="[^"]+"\s*\/?\s*>/);
assert.equal(html.match(/<link rel="canonical" href="([^"]+)"/)?.[1], home);
assert.equal(html.match(/<meta property="og:url" content="([^"]+)"/)?.[1], home);
assert.ok(!/<meta[^>]+name="robots"[^>]+noindex/i.test(html));

const jsonLd = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];
assert.ok(jsonLd, 'WebSite structured data missing');
const data = JSON.parse(jsonLd);
assert.equal(data['@type'], 'WebSite');
assert.equal(data.url, home);

const body = html.match(/<body>([\s\S]*?)<\/body>/)?.[1];
assert.ok(body);
for (const label of ['摸鱼日历', '工作日历', '调休补班', '下班倒计时', '法定节假日', '午饭扭蛋机']) {
  assert.ok(body.includes(label), `No-JavaScript content missing: ${label}`);
}

const entry = html.match(/<script type="module"[^>]+src="([^"]+)"/)?.[1];
assert.ok(entry, 'React entry script missing');
assert.ok(existsSync(resolve(dist, entry.replace(/^\//, ''))), 'React entry not bundled');
assert.match(robots, /^User-agent: \*\s+Allow: \//m);
assert.equal(robots.match(/^Sitemap:\s*(.+)$/m)?.[1], home + 'sitemap.xml');
assert.deepEqual([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]), [home]);

console.log('SEO checks passed: metadata, canonical, structured data, static content, React entry, robots.txt, sitemap.xml.');
