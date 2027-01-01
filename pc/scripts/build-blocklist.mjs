/**
 * 生成广告 / 追踪域名拦截表 src-tauri/assets/blocklist.txt。
 * 数据来源：StevenBlack/hosts（MIT，整合多份公开 hosts 规则）+ 少量人工补充的国内广告域名。
 * 运行：npm run blocklist
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(__dirname, '..', 'src-tauri', 'assets', 'blocklist.txt');
const CACHE = path.resolve(__dirname, '..', '.cache', 'stevenblack-hosts.txt');
const SOURCE_URL = 'https://raw.githubusercontent.com/StevenBlack/hosts/master/hosts';

// 补充：国内常见广告 / 统计 / 追踪域名（StevenBlack 基础列表未覆盖或覆盖不全的）
const EXTRA = [
  'pos.baidu.com', 'hm.baidu.com', 'cpro.baidustatic.com', 'cbjs.baidu.com', 'eclick.baidu.com',
  'gdt.qq.com', 'e.qq.com', 'mi.gdt.qq.com', 'pgdt.qq.com', 'ads.qq.com', 'v.gdt.qq.com',
  'tanx.com', 'alimama.com', 'alimama.cn', 'mmstat.com', 'simba.taobao.com', 're.taobao.com',
  'cnzz.com', 'umeng.com', 'umengcloud.com', 'uyunad.com', 'wumii.com',
  'pangolin-sdk-toutiao.com', 'pglstatp-toutiao.com', 'ads.pangle.cn', 'api-access.pangolin-sdk-toutiao.com',
  'ad.oceanengine.com', 'ad.toutiao.com', 'ad.360yield.com',
  'c.admaster.com.cn', 'miaozhen.com', 'admaster.com.cn',
  'g.163.com', 'ad.163.com', 'mimg.126.net', 'cpc.58.com', 'ads.csdn.net', 'ad.csdn.net',
  'sax.sina.com.cn', 'saxn.sina.com.cn', 'ad.sina.com.cn',
  'show.g.mediav.com', 'g.mediav.com', 'mediav.com',
  'ipinyou.com', 'ag.001cdn.com', 'static.adwo.com', 'atf.adsmoloco.com',
];

function isValidDomain(d) {
  return /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i.test(d);
}

async function fetchText() {
  try {
    const res = await fetch(SOURCE_URL, { signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.text();
  } catch (err) {
    if (fs.existsSync(CACHE)) {
      console.warn('[blocklist] 在线获取失败，回退本地缓存：', err.message);
      return await fsp.readFile(CACHE, 'utf8');
    }
    throw err;
  }
}

async function main() {
  const text = await fetchText();
  await fsp.mkdir(path.dirname(CACHE), { recursive: true });
  await fsp.writeFile(CACHE, text, 'utf8');

  const set = new Set();
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(?:0\.0\.0\.0|127\.0\.0\.1)\s+([^\s#]+)/.exec(line);
    if (!m) continue;
    const domain = m[1].trim().toLowerCase();
    if (domain === 'localhost' || domain.endsWith('.local') || domain === '0.0.0.0') continue;
    if (!isValidDomain(domain)) continue;
    set.add(domain);
  }
  for (const d of EXTRA) {
    if (isValidDomain(d)) set.add(d);
  }

  const out = [
    '# 飕飕浏览器 · 广告与追踪域名拦截表',
    '# 来源：https://github.com/StevenBlack/hosts (MIT) + 人工补充',
    `# 生成时间：${new Date().toISOString()}`,
    `# 条目数：${set.size}`,
    ...Array.from(set).sort(),
    '',
  ].join('\n');
  await fsp.mkdir(path.dirname(OUT), { recursive: true });
  await fsp.writeFile(OUT, out, 'utf8');
  console.log(`[blocklist] 已生成 ${path.relative(path.resolve(__dirname, '..'), OUT)}，共 ${set.size} 个域名`);
}

main().catch((err) => {
  console.error('[blocklist] 生成失败：', err);
  process.exit(1);
});
