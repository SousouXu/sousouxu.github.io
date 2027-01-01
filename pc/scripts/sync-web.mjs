/**
 * 组装 Tauri 前端目录：把站点（含手机端 PWA 资源）同步到 pc/web/site。
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');
const DEST = path.resolve(__dirname, '..', 'web', 'site');

const FILES = ['index.html', 'tool.html', 'office.html', 'manifest.webmanifest', 'robots.txt'];
const DIRS = ['css', 'js', 'img', 'fonts', 'tool'];

async function main() {
  await fsp.rm(DEST, { recursive: true, force: true });
  await fsp.mkdir(DEST, { recursive: true });

  for (const file of FILES) {
    const src = path.join(ROOT, file);
    if (fs.existsSync(src)) await fsp.copyFile(src, path.join(DEST, file));
  }
  for (const dir of DIRS) {
    const src = path.join(ROOT, dir);
    if (fs.existsSync(src)) await fsp.cp(src, path.join(DEST, dir), { recursive: true });
  }

  // 浏览器内起始页不加载 Service Worker（离线由内置静态文件保证），并去掉统计脚本
  const indexPath = path.join(DEST, 'index.html');
  let html = await fsp.readFile(indexPath, 'utf8');
  html = html.replace(/\r?\n<!--百度统计-->[\s\S]*?<\/script>\r?\n/, '\n');
  html = html.replace(/\r?\n<!--引入不蒜子计数[^>]*-->\r?\n?/, '\n');
  html = html.replace(/<script async src="https:\/\/busuanzi\.ibruce\.info\/[^"]+"><\/script>\r?\n?/, '');
  html = html.replace(/\r?\n<script>\s*\/\/ 脚本或 JSONP 被拦截[\s\S]*?6000\);\s*<\/script>\r?\n/, '\n');
  html = html.replace(/丨<span id="busuanzi_container_site_pv">[\s\S]*?<\/span><\/span>/, '');
  html = html.replace(/<!--PWA：预缓存静态资源[\s\S]*?<\/script>\r?\n/, '');
  await fsp.writeFile(indexPath, html, 'utf8');

  console.log('[sync-web] 站点已同步到 pc/web/site');
}

main().catch((err) => {
  console.error('[sync-web] 失败：', err);
  process.exit(1);
});
