import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const dist = resolve('dist');
const home = 'https://calendar.ismyh.cn/';
const annual = home + 'holidays/2027/';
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
assert.deepEqual([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]), [home, annual]);

const annualHtml = readFileSync(resolve(dist, 'holidays/2027/index.html'), 'utf8');
assert.equal(annualHtml, readFileSync('public/holidays/2027/index.html', 'utf8'));
assert.match(annualHtml, /<title>2027年放假安排与工作日历/);
assert.equal(annualHtml.match(/<link rel="canonical" href="([^"]+)"/)?.[1], annual);
assert.equal(annualHtml.match(/<meta property="og:url" content="([^"]+)"/)?.[1], annual);
assert.match(html, /href="\/holidays\/2027\/"/);
assert.match(annualHtml, /href="\/"/);
assert.equal([...annualHtml.matchAll(/<time datetime="2027-/g)].length, 365);
assert.equal([...annualHtml.matchAll(/class="day makeup"/g)].length, 5);
assert.equal([...annualHtml.matchAll(/class="day holiday"/g)].length, 29);
assert.equal([...annualHtml.matchAll(/class="day (?:workday|makeup)"/g)].length, 248);
assert.equal([...annualHtml.matchAll(/class="day (?:rest|holiday)"/g)].length, 117);
for (const label of ['元旦','春节','清明节','劳动节','端午节','中秋节','国庆节']) {
  assert.ok(annualHtml.includes(label), `Missing holiday: ${label}`);
}
console.log('SEO checks passed: metadata, canonical, structured data, static content, React entry, robots.txt, sitemap.xml.');
