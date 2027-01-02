# 飕飕丨个人导航

> 执剑话江湖 · 轻量个人导航页与 Angus 工具集

**在线访问**：[https://sousouxu.github.io/](https://sousouxu.github.io/)

纯静态站点，无构建、无后端、无数据库；所有功能均在本地运行，不上传任何数据。

## 功能介绍

### 导航首页
- **多引擎搜索**：谷歌 / 必应 / 百度 / GitHub / 码云 / 知乎 / 京东 / 淘宝 / 视频 / 网盘 / 翻译 / AI 等 17 个引擎，回车默认走必应。
- **常用网站**：电路、程序、工具、社区四类站点导航。
- **外观设置**：白天 / 黑夜 / 自动 / 跟随系统四种主题，内置原创 SVG 壁纸，也可自定义背景图；设置存于 `localStorage`，多标签页保持一致。
- **响应式布局**：桌面、平板与手机均有适配。

### Angus 工具集
从首页左上角「Angus工具集」下拉菜单进入，分电子与办公两套工作台，支持菜单搜索、`?tool=xxx` 深链与主题跟随。

| 电子工具集 `tool.html` | 办公工具集 `office.html` |
| --- | --- |
| 电源IC电压计算工具 | 鼠绘板 |
| NTC热敏电阻计算器 | 文字加密工具 |
| 电池续航计算工具 | 图片压缩 / 格式转换 |
| 发热片温升计算工具 | 文本对比工具 |

## 技术特性

- **零依赖静态站点**：原生 HTML / CSS / JavaScript，无框架、无打包步骤，`.nojekyll` 关闭 Jekyll 处理。
- **主题系统**：`js/theme-boot.js` 首屏防闪屏、`js/theme.js` 设置与交互、`js/tool-theme.js` 工具页跟随父页面主题。
- **工作台引擎**：`js/toolset.js` 单文件维护工具注册表，支持地址栏同步、切换动画与空闲预载。
- **资源本地化**：字体、图标、CSS 均随仓库提供，不依赖任何 CDN。

## 目录结构

```
├── index.html      导航首页
├── tool.html       电子工具集工作台
├── office.html     办公工具集工作台
├── tool/           8 个独立工具页
├── css/            站点 / 工作台 / 工具页样式
├── js/             主题、工作台引擎、搜索等脚本
├── img/            徽标、壁纸、favicon 与分享封面
├── fonts/          本地字体
├── robots.txt      爬虫规则
└── sitemap.xml     站点地图
```

## 本地预览

纯静态文件，双击 `index.html` 即可查看；涉及加密、剪贴板等能力时建议起本地 HTTP 服务：

```bash
python -m http.server 8765
```

访问 `http://127.0.0.1:8765/`。

## 部署

托管在 GitHub Pages（`SousouXu/sousouxu.github.io` 的 `main` 分支根目录），推送即生效。

## 许可与致谢

- 代码沿用 [MIT License](LICENSE)，页脚的知识共享图标遵循 CC BY-NC-SA 4.0。
- 首页形态参考 [Morey 丨个人导航](https://amiron0188.github.io/daohang/)。
