# 飕飕丨个人导航

> 执剑话江湖 · 一个轻量的个人导航页与浏览器本地工具集

**在线访问**：[https://sousouxu.github.io/](https://sousouxu.github.io/)

纯静态站点，无构建、无后端、无数据库。所有计算、加密、图片与文本处理都在浏览器本地完成，不上传任何数据。

## 飕飕浏览器

把导航页与工具集装进一款无广告、轻快的浏览器：

- **PC 端（Windows）**：`pc/` 目录下的 Tauri v2 桌面客户端，**不自带内核**，直接复用系统 Microsoft Edge WebView2（开源 Chromium 内核），安装包体积仅数 MB。内置本导航页与 Angus 工具集作为起始页，支持多标签、地址栏 / 必应搜索、后退前进、会话恢复、窗口尺寸记忆、广告与追踪域名拦截（可一键开关）、书签收藏与导入导出、外壳主题随导航页同步、开源用户脚本插件（搜索 / 安装 / 管理），无弹窗、无推荐流、无统计脚本。
- **手机端（Android）**：站点本身即完整 PWA（`manifest.webmanifest` + `sw.js` 离线缓存 + 192 / 512 / maskable 图标）。用 Chrome 或任意开源轻量浏览器（如 Via 一类）打开站点，「添加到主屏幕」后即以独立 App 方式启动，并支持断网使用导航页与工具集。Service Worker 采用**网络优先**策略：联网时页面与资源照常走 GitHub Pages（不改变站点原有行为，更新即时生效），仅断网时才回退到本地缓存。

### 下载

前往 **[Releases](https://github.com/SousouXu/sousouxu.github.io/releases)** 获取最新版本：

| 平台 | 文件 | 说明 |
| --- | --- | --- |
| Windows x64 | `SousouBrowser-V0.2.0-win-x64-setup.exe` | 安装版（约 2.6 MB），自动创建开始菜单快捷方式，缺 WebView2 时引导下载 |
| Windows x64 | `SousouBrowser-V0.2.0-win-x64-portable.zip` | 免安装版，解压后双击 `sousou-browser.exe`（须与同目录 `WebView2Loader.dll` 一起） |
| Android / 手机 | `SousouBrowser-V0.2.0-pwa.zip` | PWA 站点离线包，含全部静态资源、`manifest` 与 `sw.js`，可自行托管；也可直接在手机浏览器打开在线站点后「添加到主屏幕」 |

### V0.2.0 客户端新增功能

- **书签系统**：地址栏星标一键收藏（`Ctrl+D`）、书签管理面板（新建 / 编辑 / 删除 / 搜索 / 文件夹分组）、导入 Chrome / Edge / Firefox / Via 等浏览器导出的 Netscape HTML 书签（自动去重、保留文件夹）、导出标准书签 HTML。
- **主题同步**：浏览器外壳明暗主题实时跟随导航页的 `sousou-theme` 设置（白天 / 黑夜 / 自动 / 跟随系统），切换导航页主题时外壳同步变化，新标签页背景色也一致。
- **开源扩展插件**：兼容油猴 / Violentmonkey 用户脚本（`.user.js`）格式，支持 `@match` / `@include` / `@exclude` 与常用 `GM_*` API；可从内置精选开源脚本与 GitHub 开源仓库搜索安装，也支持粘贴 `.user.js` 链接或导入本地脚本文件，可开关、在线更新、删除。

> 应用图标为透明底矢量图，源文件 [`img/app-icon.svg`](img/app-icon.svg)（512 视口、背景全透明；外圈三条暖色「剑风」弧线——珊瑚橙红 / 琥珀金 / 蜜桃粉，形状一致、由粗到细收尖、均匀相隔 120°；中央为暖墨色「风剑」徽标）；PWA 的 `pwa-192.png` / `pwa-512.png` 与 Windows 客户端 `pc/src-tauri/icons/` 全套图标均由它导出。Android 专用 `pwa-maskable-512.png` 按规范保留不透明底板。

### PC 端开发与构建

需要 Rust 工具链（Windows 下需 MSVC 或 GNU 工具链均可）与 Node.js：

```bash
cd pc
npm install
npm run sync       # 同步根站点到 pc/web/site，并剔除第三方统计
npm run build      # 生成 release 可执行文件与 NSIS 安装包
```

> 广告拦截表内嵌在 `pc/src-tauri/assets/blocklist.txt`（约 8.6 万条，来源 [StevenBlack/hosts](https://github.com/StevenBlack/hosts)，MIT）。需要更新时运行 `npm run blocklist` 重新生成。
>
> 产物位于 `pc/src-tauri/target/release/`：`sousou-browser.exe`（运行需同目录的 `WebView2Loader.dll`）与 `bundle/nsis/` 下的安装包。首次运行若系统缺少 WebView2，安装包会自动引导下载。

## 功能

### 导航首页
- **多引擎搜索**：谷歌 / 必应 / 百度 / GitHub / 码云 / 知乎 / 京东 / 淘宝 / 1688 / YouTube / bilibili / 影视 / 网盘 / 语雀 / 翻译 / AI / BT，共 17 个引擎；回车默认走必应。
- **常用网站**：电路、程序、工具、社区四类站点导航。
- **外观设置**：白天 / 黑夜 / 自动（06:00–18:00 白天）/ 跟随系统四种主题；默认背景或三张原创 SVG 壁纸，也可填任意网络图片地址。设置存于 `localStorage`，首屏同步应用避免闪屏，多标签页之间保持一致。
- **响应式**：桌面、平板与手机（含安全区适配）均有对应布局。

### Angus 工具集
从首页左上角「Angus工具集」下拉菜单进入，两套工作台共用同一套侧栏 + iframe 引擎（`js/toolset.js`），支持菜单搜索、`?tool=xxx` 深链与主题实时同步。

| 电子工具集 `tool.html` | 办公工具集 `office.html` |
| --- | --- |
| 电源IC电压计算工具 | 鼠绘板 |
| NTC热敏电阻计算器 | 文字加密工具 |
| 电池续航计算工具 | 图片压缩 / 格式转换 |
| 发热片温升计算工具 | 文本对比工具 |

**文字加密**：AES-256-GCM + PBKDF2(SHA-256, 150000 次)，随机 salt / IV；密文以 CJK 扩展 A 区生僻字一字节一汉字呈现，开头可自定义，兼容旧版 Base64 密文。
**图片压缩 / 格式转换**：批量处理、缩放、JPG / PNG / WebP 互转、透明转白底，全程 canvas 本地处理。
**文本对比**：Myers 行级 diff、字符级行内高亮、折叠相同段、仅看差异、忽略空白 / 大小写、左右交换。

## 技术特性

- **零依赖静态站点**：原生 HTML / CSS / JavaScript，无框架、无打包步骤；`.nojekyll` 关闭 Jekyll 处理。
- **主题系统**：`js/theme-boot.js`（首屏防闪屏）→ `js/theme.js`（设置与交互）→ `js/tool-theme.js`（iframe 内工具页跟随父页面 `data-theme`），三层分工，共用 `sousou-theme` 键。
- **工作台引擎**：`js/toolset.js` 单文件维护工具注册表与图标；`replaceState` 同步地址栏但不堆叠历史，切换时回到顶部并回放淡入动画，空闲时错峰预载其余工具。
- **资源本地化**：字体、图标、CSS 均随仓库提供，工具页不依赖任何 CDN。
- **缓存控制**：改动过的 CSS / JS 用 `?v=` 查询串破缓存，其余静态资源保持长缓存。

## 目录结构

```
├── index.html          导航首页
├── tool.html           电子工具集工作台
├── office.html          办公工具集工作台
├── tool/                8 个独立工具页（也可单独访问）
├── css/                 站点 / 工作台 / 工具页样式
├── js/                  主题、工作台引擎、搜索等脚本
├── img/                 徽标、壁纸、favicon 与分享封面（`app-icon.svg` 为应用图标矢量源文件）
├── fonts/               本地字体
├── manifest.webmanifest PWA 清单（手机端「添加到主屏幕」）
├── sw.js                Service Worker 离线缓存
├── pc/                  PC 桌面客户端（Tauri v2 超薄外壳，复用系统 WebView2）
├── robots.txt           爬虫规则
└── sitemap.xml          站点地图
```

## 本地预览

站点为纯静态文件，直接双击 `index.html` 也能查看，但部分能力（WebCrypto 加密、剪贴板）需要安全上下文，建议用本地 HTTP 服务：

```bash
python -m http.server 8765
```

然后访问 `http://127.0.0.1:8765/`。工具页在工作台中以 `?embed=1` 嵌入，独立打开则显示完整页头。Service Worker 仅在 HTTPS 或 localhost / 127.0.0.1 下生效。

## 部署

托管在 GitHub Pages（`SousouXu/sousouxu.github.io` 的 `main` 分支根目录），推送即生效；无需 CI 或构建命令。

## 许可与致谢

- 代码沿用 [MIT License](LICENSE)，页脚的知识共享图标遵循 CC BY-NC-SA 4.0。
- PC 客户端基于 [Tauri](https://tauri.app/) 与系统 WebView2；广告拦截表来自 [StevenBlack/hosts](https://github.com/StevenBlack/hosts)（MIT）。
- 首页形态参考 [Morey 丨个人导航](https://amiron0188.github.io/daohang/)。
