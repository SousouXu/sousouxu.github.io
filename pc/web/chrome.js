/* 飕飕浏览器 · 外壳交互逻辑（Tauri v2 / 系统 WebView2） */
(function () {
  'use strict';

  var T = window.__TAURI__ || {};
  var invoke = T.core && T.core.invoke ? T.core.invoke.bind(T.core) : function () { return Promise.resolve(); };
  var listen = T.event && T.event.listen ? T.event.listen.bind(T.event) : function () { return Promise.resolve(function () {}); };
  var appWindow = null;
  try {
    appWindow = T.window.getCurrentWindow();
  } catch (e) {
    appWindow = null;
  }

  function $(id) {
    return document.getElementById(id);
  }

  var tabsEl = $('tabs');
  var address = $('address');
  var backBtn = $('backBtn');
  var fwdBtn = $('fwdBtn');
  var reloadBtn = $('reloadBtn');
  var homeBtn = $('homeBtn');
  var shieldBtn = $('shieldBtn');
  var shieldCount = $('shieldCount');
  var menuBtn = $('menuBtn');
  var starBtn = $('starBtn');
  var bookmarksBtn = $('bookmarksBtn');
  var extensionsBtn = $('extensionsBtn');
  var overlayEl = $('overlay');
  var menuPanel = $('menuPanel');
  var tabMenuPanel = $('tabMenuPanel');
  var aboutPanel = $('aboutPanel');
  var bookmarksPanel = $('bookmarksPanel');
  var bmEditPanel = $('bmEditPanel');
  var extensionsPanel = $('extensionsPanel');
  var adblockCheck = $('adblockCheck');
  var adblockLabel = $('adblockLabel');
  var themeStatus = $('themeStatus');
  var extBadge = $('extBadge');
  var aboutVersion = $('aboutVersion');
  var tabbar = $('tabbar');

  var START_FAVICON = 'site/img/brand-mark.svg';
  var THEME_KEY = 'sousou-theme';

  var state = null;
  var userEditing = false;
  var lastActiveId = null;
  var overlayKind = null;
  var contextTabId = null;
  var tabEls = new Map();
  var lastSyncedTheme = '';
  var bookmarkedUrl = '';
  var extCount = 0;

  // ---------------------------------------------------------------- 工具

  function noop() {}
  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
  function shortUrl(url) {
    return String(url || '').replace(/^https?:\/\//i, '').replace(/^www\./i, '');
  }
  function notify(text, isError) {
    var el = $('sousouToast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'sousouToast';
      el.style.cssText = 'position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:99;' +
        'padding:8px 16px;border-radius:9px;background:var(--bg-panel);border:1px solid var(--line);' +
        'color:var(--text);box-shadow:var(--shadow);font-size:12.5px;max-width:80vw;text-align:center;' +
        'pointer-events:none;transition:opacity .2s;';
      document.body.appendChild(el);
    }
    el.textContent = text;
    el.style.color = isError ? 'var(--accent)' : 'var(--text)';
    el.style.opacity = '1';
    clearTimeout(el._timer);
    el._timer = setTimeout(function () { el.style.opacity = '0'; }, 3200);
  }
  function downloadText(filename, text) {
    var blob = new Blob([text], { type: 'text/html;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  // ---------------------------------------------------------------- 主题同步（与导航页共用 localStorage）

  function resolveNavTheme() {
    var mode = 'auto';
    try {
      var saved = localStorage.getItem(THEME_KEY);
      if (saved === 'light' || saved === 'dark' || saved === 'auto' || saved === 'system') mode = saved;
    } catch (e) {}
    if (mode === 'light' || mode === 'dark') return mode;
    if (mode === 'auto') {
      var h = new Date().getHours();
      return (h >= 6 && h < 18) ? 'light' : 'dark';
    }
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }

  function syncTheme() {
    var theme = resolveNavTheme();
    if (theme !== lastSyncedTheme) {
      lastSyncedTheme = theme;
      document.documentElement.setAttribute('data-theme', theme);
      invoke('sync_theme', { theme: theme }).catch(noop);
    }
    if (themeStatus) {
      themeStatus.querySelector('span').textContent = '主题：跟随导航页（' + (theme === 'light' ? '白天' : '黑夜') + '）';
    }
  }

  window.addEventListener('storage', function (e) {
    if (e.key === THEME_KEY) syncTheme();
  });

  // ---------------------------------------------------------------- 标签渲染

  function createTabEl() {
    var el = document.createElement('div');
    el.className = 'tab';
    el.setAttribute('role', 'tab');

    var fav = document.createElement('span');
    fav.className = 'tab-favicon';
    var img = document.createElement('img');
    img.draggable = false;
    img.alt = '';
    var fallback = document.createElement('span');
    fallback.className = 'tab-fallback';
    fav.appendChild(img);
    fav.appendChild(fallback);

    var title = document.createElement('span');
    title.className = 'tab-title';

    var close = document.createElement('button');
    close.className = 'tab-close';
    close.type = 'button';
    close.title = '关闭标签页';
    close.setAttribute('aria-label', '关闭标签页');
    close.innerHTML = '<svg viewBox="0 0 10 10" width="9" height="9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M1.5 1.5l7 7M8.5 1.5l-7 7"/></svg>';

    el.appendChild(fav);
    el.appendChild(title);
    el.appendChild(close);

    el.addEventListener('click', function (e) {
      if (close.contains(e.target)) return;
      invoke('activate_tab', { id: Number(el.dataset.id) }).catch(noop);
    });
    close.addEventListener('click', function (e) {
      e.stopPropagation();
      invoke('close_tab', { id: Number(el.dataset.id) }).catch(noop);
    });
    el.addEventListener('auxclick', function (e) {
      if (e.button === 1) {
        e.preventDefault();
        invoke('close_tab', { id: Number(el.dataset.id) }).catch(noop);
      }
    });
    el.addEventListener('contextmenu', function (e) {
      e.preventDefault();
      openTabMenu(Number(el.dataset.id), e.clientX, e.clientY);
    });
    return el;
  }

  function shortLabel(tab) {
    if (tab.isStart) return '';
    var text = tab.title || tab.url || '?';
    text = text.replace(/^https?:\/\//i, '').replace(/^www\./i, '');
    return text.slice(0, 1).toUpperCase();
  }

  function updateTabEl(el, tab) {
    el.dataset.id = String(tab.id);
    var isActive = !!tab.active;
    el.classList.toggle('active', isActive);
    el.classList.toggle('loading', !!tab.loading && !tab.isStart);
    el.setAttribute('aria-selected', isActive ? 'true' : 'false');

    var img = el.querySelector('.tab-favicon img');
    var fallback = el.querySelector('.tab-fallback');
    if (tab.isStart) {
      if (img.getAttribute('src') !== START_FAVICON) img.src = START_FAVICON;
      img.style.display = '';
      fallback.style.display = 'none';
    } else {
      img.style.display = 'none';
      fallback.style.display = '';
      fallback.textContent = shortLabel(tab);
    }
    el.querySelector('.tab-title').textContent = tab.title || '新标签页';
  }

  function renderTabs(list) {
    var seen = new Set();
    list.forEach(function (tab, index) {
      var el = tabEls.get(tab.id);
      if (!el) {
        el = createTabEl();
        tabEls.set(tab.id, el);
      }
      updateTabEl(el, tab);
      if (tabsEl.children[index] !== el) {
        tabsEl.insertBefore(el, tabsEl.children[index] || null);
      }
      seen.add(tab.id);
    });
    tabEls.forEach(function (el, id) {
      if (!seen.has(id)) {
        el.remove();
        tabEls.delete(id);
      }
    });
  }

  // ---------------------------------------------------------------- 地址栏

  function activeTab() {
    if (!state) return null;
    for (var i = 0; i < state.tabs.length; i++) {
      if (state.tabs[i].active) return state.tabs[i];
    }
    return null;
  }

  function syncAddress(force) {
    var tab = activeTab();
    var value = tab && !tab.isStart ? tab.url || '' : '';
    var focused = document.activeElement === address;
    if (force || !focused || !userEditing) {
      if (address.value !== value) address.value = value;
    }
  }

  function focusAddress() {
    address.focus();
    address.select();
  }

  function submitAddress() {
    var text = address.value.trim();
    userEditing = false;
    if (!text) {
      address.blur();
      return;
    }
    address.blur();
    invoke('navigate', { text: text }).catch(noop);
  }

  // ---------------------------------------------------------------- 收藏星标

  function updateStar(url) {
    var starred = !!url && url === bookmarkedUrl;
    starBtn.classList.toggle('is-bookmarked', starred);
    starBtn.setAttribute('aria-pressed', starred ? 'true' : 'false');
    starBtn.title = starred ? '取消收藏 (Ctrl+D)' : '收藏当前页 (Ctrl+D)';
  }

  function refreshStar() {
    var tab = activeTab();
    var url = tab && !tab.isStart ? tab.url : '';
    if (!url) {
      bookmarkedUrl = '';
      updateStar('');
      return;
    }
    invoke('is_bookmarked', { url: url }).then(function (yes) {
      bookmarkedUrl = yes ? url : '';
      updateStar(url);
    }).catch(noop);
    updateStar(url);
  }

  function toggleCurrentBookmark() {
    var tab = activeTab();
    if (!tab || tab.isStart || !tab.url) {
      notify('当前页面无法收藏');
      return;
    }
    var url = tab.url;
    if (bookmarkedUrl === url) {
      invoke('get_bookmarks').then(function (res) {
        var hit = (res.items || []).find(function (b) { return b.url === url; });
        if (hit) return invoke('remove_bookmark', { id: hit.id });
      }).then(function () {
        bookmarkedUrl = '';
        updateStar(url);
        notify('已取消收藏');
      }).catch(noop);
    } else {
      invoke('add_bookmark', {
        title: tab.title || shortUrl(url),
        url: url,
        folder: '',
      }).then(function () {
        bookmarkedUrl = url;
        updateStar(url);
        notify('已加入书签');
      }).catch(function (e) { notify(String(e), true); });
    }
  }

  // ---------------------------------------------------------------- 书签管理

  var bookmarksData = [];
  var editingBookmarkId = null;

  function renderBookmarks() {
    var list = $('bmList');
    var q = ($('bmSearch').value || '').trim().toLowerCase();
    var folderFilter = $('bmFolderFilter').value;
    var folders = Array.from(new Set(bookmarksData.map(function (b) { return b.folder || ''; }))).sort();
    var select = $('bmFolderFilter');
    var prev = select.value;
    select.innerHTML = '<option value="">全部文件夹</option>' + folders.map(function (f) {
      return '<option value="' + escapeHtml(f) + '">' + escapeHtml(f || '主书签栏') + '</option>';
    }).join('');
    select.value = folders.indexOf(prev) >= 0 || prev === '' ? prev : '';

    var items = bookmarksData.filter(function (b) {
      if (folderFilter && (b.folder || '') !== folderFilter) return false;
      if (!q) return true;
      return (b.title + ' ' + b.url).toLowerCase().indexOf(q) >= 0;
    });
    if (!items.length) {
      list.innerHTML = '<div class="empty-tip">' +
        (bookmarksData.length ? '没有匹配的书签' : '还没有书签，点击右上角「新建」或「导入 HTML」开始') +
        '</div>';
      return;
    }

    var groupOrder = [];
    var groups = {};
    items.forEach(function (b) {
      var key = b.folder || '';
      if (!groups[key]) { groups[key] = []; groupOrder.push(key); }
      groups[key].push(b);
    });
    var html = '';
    groupOrder.forEach(function (folder) {
      html += '<div class="bm-group-title">' + escapeHtml(folder || '主书签栏') + '</div>';
      groups[folder].forEach(function (b) {
        html += '<div class="bm-item" data-id="' + escapeHtml(b.id) + '">' +
          '<div class="bm-main">' +
            '<div class="bm-title">' + escapeHtml(b.title) + '</div>' +
            '<div class="bm-url">' + escapeHtml(shortUrl(b.url)) + '</div>' +
          '</div>' +
          '<div class="bm-actions">' +
            '<button class="mini-btn" data-bm-open="' + escapeHtml(b.id) + '">打开</button>' +
            '<button class="mini-btn" data-bm-edit="' + escapeHtml(b.id) + '">编辑</button>' +
            '<button class="mini-btn" data-bm-del="' + escapeHtml(b.id) + '">删除</button>' +
          '</div>' +
        '</div>';
      });
    });
    list.innerHTML = html;
  }

  function loadBookmarks() {
    return invoke('get_bookmarks').then(function (res) {
      bookmarksData = res.items || [];
      renderBookmarks();
      refreshStar();
    }).catch(function (e) { notify(String(e), true); });
  }

  function openBookmarkEditor(id) {
    editingBookmarkId = id || null;
    $('bmEditTitle').textContent = id ? '编辑书签' : '新建书签';
    if (id) {
      var b = bookmarksData.find(function (x) { return x.id === id; }) || {};
      $('bmEditName').value = b.title || '';
      $('bmEditUrl').value = b.url || '';
      $('bmEditFolder').value = b.folder || '';
    } else {
      var tab = activeTab();
      $('bmEditName').value = tab ? (tab.title || '') : '';
      $('bmEditUrl').value = tab && !tab.isStart ? (tab.url || '') : '';
      $('bmEditFolder').value = '';
    }
    showOverlay('edit-bookmark');
    setTimeout(function () { $('bmEditName').focus(); }, 20);
  }

  function saveBookmarkEdit() {
    var title = $('bmEditName').value.trim();
    var url = $('bmEditUrl').value.trim();
    var folder = $('bmEditFolder').value.trim();
    if (!url || !/^https?:\/\//i.test(url)) {
      notify('请输入以 http:// 或 https:// 开头的网址', true);
      return;
    }
    var p = editingBookmarkId
      ? invoke('update_bookmark', { id: editingBookmarkId, title: title, url: url, folder: folder })
      : invoke('add_bookmark', { title: title, url: url, folder: folder });
    p.then(function () {
      hidePanels();
      overlayKind = null;
      overlayEl.hidden = true;
      invoke('set_overlay', { show: false }).catch(noop);
      return loadBookmarks();
    }).then(function () { notify('书签已保存'); })
      .catch(function (e) { notify(String(e), true); });
  }

  // ---------------------------------------------------------------- 扩展插件

  var extensionsData = [];
  var extSearchResults = [];

  function loadExtensions() {
    return invoke('get_extensions').then(function (res) {
      extensionsData = res.items || [];
      extCount = extensionsData.length;
      if (extBadge) extBadge.textContent = extCount ? extCount + ' 个' : '';
      renderExtensions();
    }).catch(function (e) { notify(String(e), true); });
  }

  function renderExtensions() {
    var list = $('extList');
    if (!extensionsData.length) {
      list.innerHTML = '<div class="empty-tip">尚未安装插件。可切换到「发现开源插件」搜索，或在上方粘贴 .user.js 链接安装。</div>';
      return;
    }
    list.innerHTML = extensionsData.map(function (e) {
      return '<div class="ext-item">' +
        '<button class="ext-switch' + (e.enabled ? ' on' : '') + '" data-ext-toggle="' + escapeHtml(e.id) + '" title="' + (e.enabled ? '点击停用' : '点击启用') + '" aria-label="启用/停用"></button>' +
        '<div class="ext-main">' +
          '<div class="ext-title">' + escapeHtml(e.name) + (e.version ? ' <span class="ext-meta">v' + escapeHtml(e.version) + '</span>' : '') + '</div>' +
          '<div class="ext-desc">' + escapeHtml(e.description || '开源用户脚本') + '</div>' +
          '<div class="ext-meta">' + escapeHtml((e.matches || []).slice(0, 3).join(', ') || '*://*/*') + (e.author ? ' · ' + escapeHtml(e.author) : '') + '</div>' +
        '</div>' +
        '<div class="ext-actions">' +
          (e.source_url ? '<button class="mini-btn" data-ext-update="' + escapeHtml(e.id) + '">更新</button>' : '') +
          '<button class="mini-btn" data-ext-del="' + escapeHtml(e.id) + '">删除</button>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  function renderExtSearch() {
    var list = $('extSearchList');
    if (!extSearchResults.length) {
      list.innerHTML = '<div class="empty-tip">没有找到插件，换一个关键词试试，或直接粘贴 .user.js 链接安装。</div>';
      return;
    }
    var installedUrls = new Set(extensionsData.map(function (e) { return e.source_url; }));
    list.innerHTML = extSearchResults.map(function (r, idx) {
      var installed = installedUrls.has(r.url);
      return '<div class="ext-item">' +
        '<div class="ext-main">' +
          '<div class="ext-title">' + escapeHtml(r.name) + (r.stars ? ' <span class="ext-meta">★ ' + Number(r.stars).toLocaleString() + '</span>' : '') + '</div>' +
          '<div class="ext-desc">' + escapeHtml(r.description || '') + '</div>' +
          '<div class="ext-meta">' + escapeHtml(r.source || '') + '</div>' +
        '</div>' +
        '<div class="ext-actions">' +
          '<button class="mini-btn' + (installed ? '' : ' primary') + '" data-ext-install="' + idx + '">' + (installed ? '已安装' : '安装') + '</button>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  function searchExtensions() {
    var q = $('extSearchInput').value.trim();
    $('extSearchStatus').textContent = '正在搜索开源插件…';
    invoke('search_extensions', { query: q }).then(function (res) {
      extSearchResults = res.results || [];
      $('extSearchStatus').textContent = '找到 ' + (res.count || 0) + ' 个开源用户脚本' + (q ? '（关键词：' + q + '）' : '（内置精选 + GitHub）');
      renderExtSearch();
    }).catch(function (e) {
      $('extSearchStatus').textContent = '搜索失败：' + String(e);
    });
  }

  function installExtension(input, fromUrl) {
    if (!input || !input.trim()) {
      notify('请输入脚本链接或选择脚本文件', true);
      return;
    }
    notify('正在安装插件…');
    invoke('install_extension', { input: input.trim(), fromUrl: !!fromUrl }).then(function (res) {
      return invoke('refresh_extensions').then(function () { return res; });
    }).then(function (res) {
      return loadExtensions().then(function () {
        renderExtSearch();
        notify('已安装「' + (res.installed || '插件') + '」，刷新页面或新开标签生效');
      });
    }).catch(function (e) { notify('安装失败：' + String(e), true); });
  }

  function refreshExtensionsAfterChange() {
    return invoke('refresh_extensions').then(loadExtensions).then(function () {
      renderExtSearch();
      notify('插件已更新，刷新页面或新开标签生效');
    }).catch(function (e) { notify(String(e), true); });
  }

  // ---------------------------------------------------------------- 状态渲染

  function render(next) {
    if (!next) return;
    state = next;

    renderTabs(next.tabs || []);

    var tab = activeTab();
    if (next.activeId !== lastActiveId) {
      lastActiveId = next.activeId;
      userEditing = false;
      refreshStar();
    }
    syncAddress(false);

    if (typeof next.canBack === 'boolean') backBtn.disabled = !next.canBack;
    if (typeof next.canForward === 'boolean') fwdBtn.disabled = !next.canForward;
    reloadBtn.classList.toggle('is-loading', !!next.isLoading);
    reloadBtn.title = next.isLoading ? '停止加载 (Esc)' : '刷新 (F5)';

    shieldBtn.classList.toggle('off', !next.adblock);
    shieldCount.textContent = next.activeBlocked > 0 ? String(next.activeBlocked) : '';
    shieldBtn.title = next.adblock
      ? '广告拦截：已开启' + (next.activeBlocked > 0 ? '（本页已拦截 ' + next.activeBlocked + ' 个请求）' : '') + '，点击关闭'
      : '广告拦截：已关闭，点击开启';

    adblockCheck.classList.toggle('off', !next.adblock);
    adblockLabel.textContent = '广告拦截：' + (next.adblock ? '已开启' : '已关闭');
    if (tab && tab.title) {
      document.title = tab.title + ' — 飕飕浏览器';
    } else {
      document.title = '飕飕浏览器';
    }
    aboutVersion.textContent = 'V' + (next.version || '0.2.0');
    syncTheme();
  }

  // ---------------------------------------------------------------- 浮层

  function hidePanels() {
    menuPanel.hidden = true;
    tabMenuPanel.hidden = true;
    aboutPanel.hidden = true;
    bookmarksPanel.hidden = true;
    bmEditPanel.hidden = true;
    extensionsPanel.hidden = true;
  }

  function showOverlay(kind, position) {
    hidePanels();
    overlayEl.hidden = false;
    overlayKind = kind;
    if (kind === 'menu') {
      menuPanel.hidden = false;
    } else if (kind === 'tabmenu') {
      tabMenuPanel.hidden = false;
      tabMenuPanel.style.left = '12px';
      tabMenuPanel.style.right = 'auto';
      tabMenuPanel.style.top = '78px';
      if (position) {
        var width = 236;
        var height = 190;
        var x = Math.max(8, Math.min(position.x, window.innerWidth - width - 8));
        var y = Math.max(48, Math.min(position.y, window.innerHeight - height - 8));
        tabMenuPanel.style.left = x + 'px';
        tabMenuPanel.style.top = y + 'px';
      }
    } else if (kind === 'about') {
      aboutPanel.hidden = false;
    } else if (kind === 'bookmarks') {
      bookmarksPanel.hidden = false;
      loadBookmarks();
    } else if (kind === 'edit-bookmark') {
      bmEditPanel.hidden = false;
    } else if (kind === 'extensions') {
      extensionsPanel.hidden = false;
      loadExtensions();
    }
    invoke('set_overlay', { show: true }).catch(noop);
  }

  function closeOverlay() {
    if (!overlayKind) return;
    var wasAbout = overlayKind === 'about';
    overlayKind = null;
    contextTabId = null;
    overlayEl.hidden = true;
    hidePanels();
    invoke('set_overlay', { show: false }).catch(noop);
    if (!wasAbout) syncAddress(true);
  }

  function openTabMenu(id, x, y) {
    contextTabId = id;
    showOverlay('tabmenu', { x: x, y: y });
  }

  // ---------------------------------------------------------------- 事件绑定

  $('newTabBtn').addEventListener('click', function () {
    invoke('new_tab').catch(noop);
  });
  $('brandBtn').addEventListener('click', function () {
    invoke('nav_home').catch(noop);
  });
  backBtn.addEventListener('click', function () {
    invoke('nav_back').catch(noop);
  });
  fwdBtn.addEventListener('click', function () {
    invoke('nav_forward').catch(noop);
  });
  reloadBtn.addEventListener('click', function () {
    if (state && state.isLoading) invoke('nav_stop').catch(noop);
    else invoke('nav_reload').catch(noop);
  });
  homeBtn.addEventListener('click', function () {
    invoke('nav_home').catch(noop);
  });
  shieldBtn.addEventListener('click', function () {
    invoke('toggle_adblock').catch(noop);
  });
  starBtn.addEventListener('click', function () {
    toggleCurrentBookmark();
  });
  bookmarksBtn.addEventListener('click', function () {
    showOverlay('bookmarks');
  });
  extensionsBtn.addEventListener('click', function () {
    showOverlay('extensions');
  });
  menuBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    if (overlayKind === 'menu') closeOverlay();
    else showOverlay('menu');
  });

  address.addEventListener('focus', function () {
    setTimeout(function () {
      address.select();
    }, 0);
  });
  address.addEventListener('input', function () {
    userEditing = true;
  });
  address.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      submitAddress();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      userEditing = false;
      syncAddress(true);
      address.blur();
      invoke('focus_content').catch(noop);
    }
  });
  address.addEventListener('blur', function () {
    userEditing = false;
    syncAddress(true);
  });

  overlayEl.addEventListener('mousedown', function (e) {
    if (e.target === overlayEl) closeOverlay();
  });

  overlayEl.addEventListener('click', function (e) {
    var closeBtn = e.target.closest('[data-close]');
    if (closeBtn) { closeOverlay(); return; }
    var bmOpen = e.target.closest('[data-bm-open]');
    if (bmOpen) {
      var b = bookmarksData.find(function (x) { return x.id === bmOpen.dataset.bmOpen; });
      if (b) { invoke('navigate', { text: b.url }).catch(noop); closeOverlay(); }
      return;
    }
    var bmEdit = e.target.closest('[data-bm-edit]');
    if (bmEdit) { openBookmarkEditor(bmEdit.dataset.bmEdit); return; }
    var bmDel = e.target.closest('[data-bm-del]');
    if (bmDel) {
      invoke('remove_bookmark', { id: bmDel.dataset.bmDel })
        .then(loadBookmarks).then(function () { notify('已删除书签'); }).catch(noop);
      return;
    }
    var extToggle = e.target.closest('[data-ext-toggle]');
    if (extToggle) {
      var item = extensionsData.find(function (x) { return x.id === extToggle.dataset.extToggle; });
      if (item) {
        invoke('set_extension_enabled', { id: item.id, enabled: !item.enabled })
          .then(refreshExtensionsAfterChange);
      }
      return;
    }
    var extUpdate = e.target.closest('[data-ext-update]');
    if (extUpdate) {
      notify('正在更新插件…');
      invoke('update_extension', { id: extUpdate.dataset.extUpdate })
        .then(refreshExtensionsAfterChange)
        .catch(function (err) { notify('更新失败：' + String(err), true); });
      return;
    }
    var extDel = e.target.closest('[data-ext-del]');
    if (extDel) {
      invoke('remove_extension', { id: extDel.dataset.extDel })
        .then(refreshExtensionsAfterChange);
      return;
    }
    var extInstall = e.target.closest('[data-ext-install]');
    if (extInstall) {
      var r = extSearchResults[Number(extInstall.dataset.extInstall)];
      if (r) installExtension(r.url, true);
      return;
    }
    var extTab = e.target.closest('[data-ext-tab]');
    if (extTab) {
      var tabName = extTab.dataset.extTab;
      document.querySelectorAll('.ext-tab').forEach(function (t) {
        t.classList.toggle('is-active', t === extTab);
      });
      $('extInstalledView').hidden = tabName !== 'installed';
      $('extDiscoverView').hidden = tabName !== 'discover';
      if (tabName === 'discover' && !extSearchResults.length) searchExtensions();
    }
  });

  menuPanel.addEventListener('click', function (e) {
    var item = e.target.closest('[data-action]');
    if (!item) return;
    var action = item.dataset.action;
    if (action === 'about') { showOverlay('about'); return; }
    if (action === 'bookmarks') { showOverlay('bookmarks'); return; }
    if (action === 'extensions') { showOverlay('extensions'); return; }
    if (action === 'bookmark-current') {
      closeOverlay();
      toggleCurrentBookmark();
      return;
    }
    if (action === 'new-tab') invoke('new_tab').catch(noop);
    else if (action === 'home') invoke('nav_home').catch(noop);
    else if (action === 'reopen') invoke('reopen_tab').catch(noop);
    else if (action === 'adblock') invoke('toggle_adblock').catch(noop);
    else if (action === 'repo') invoke('open_repo').catch(noop);
    closeOverlay();
  });

  tabMenuPanel.addEventListener('click', function (e) {
    var item = e.target.closest('[data-tab-action]');
    if (!item) return;
    var action = item.dataset.tabAction;
    var id = contextTabId;
    if (action === 'close' && id != null) invoke('close_tab', { id: id }).catch(noop);
    else if (action === 'close-others' && id != null) invoke('close_other_tabs', { id: id }).catch(noop);
    else if (action === 'close-right' && id != null) invoke('close_right_tabs', { id: id }).catch(noop);
    else if (action === 'new-tab') invoke('new_tab').catch(noop);
    closeOverlay();
  });

  $('aboutOkBtn').addEventListener('click', function () { closeOverlay(); });
  $('aboutRepoBtn').addEventListener('click', function () {
    invoke('open_repo').catch(noop);
    closeOverlay();
  });

  // 书签管理事件
  $('bmAddBtn').addEventListener('click', function () { openBookmarkEditor(null); });
  $('bmEditCancel').addEventListener('click', function () { showOverlay('bookmarks'); });
  $('bmEditSave').addEventListener('click', saveBookmarkEdit);
  $('bmEditPanel').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); saveBookmarkEdit(); }
  });
  $('bmSearch').addEventListener('input', renderBookmarks);
  $('bmFolderFilter').addEventListener('change', renderBookmarks);
  $('bmImportBtn').addEventListener('click', function () { $('bmImportFile').click(); });
  $('bmImportFile').addEventListener('change', function (e) {
    var file = e.target.files && e.target.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      invoke('import_bookmarks_html', { html: String(reader.result || '') }).then(function (res) {
        bookmarksData = res.items || [];
        renderBookmarks();
        refreshStar();
        notify('已导入 ' + (res.imported || 0) + ' 条书签（自动去重）');
      }).catch(function (err) { notify('导入失败：' + String(err), true); });
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  });
  $('bmExportBtn').addEventListener('click', function () {
    invoke('export_bookmarks_html').then(function (html) {
      downloadText('sousou-bookmarks.html', html);
      notify('已导出书签 HTML');
    }).catch(function (err) { notify(String(err), true); });
  });

  // 插件管理事件
  $('extInstallUrlBtn').addEventListener('click', function () {
    installExtension($('extUrlInput').value, true);
  });
  $('extUrlInput').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); installExtension($('extUrlInput').value, true); }
  });
  $('extInstallFileBtn').addEventListener('click', function () { $('extFileInput').click(); });
  $('extFileInput').addEventListener('change', function (e) {
    var file = e.target.files && e.target.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () { installExtension(String(reader.result || ''), false); };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  });
  $('extSearchBtn').addEventListener('click', searchExtensions);
  $('extSearchInput').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); searchExtensions(); }
  });

  // 窗口控制
  $('winMin').addEventListener('click', function () {
    if (appWindow) appWindow.minimize().catch(noop);
  });
  $('winMax').addEventListener('click', function () {
    if (appWindow) appWindow.toggleMaximize().catch(noop);
  });
  $('winClose').addEventListener('click', function () {
    if (appWindow) appWindow.close().catch(noop);
  });

  tabbar.addEventListener('dblclick', function (e) {
    if (!e.target.hasAttribute('data-tauri-drag-region')) return;
    if (appWindow) appWindow.toggleMaximize().catch(noop);
  });

  // 外壳内快捷键（内容区快捷键由内容脚本转发）
  document.addEventListener('keydown', function (e) {
    var ctrl = e.ctrlKey || e.metaKey;
    var key = e.key;
    var lower = key.length === 1 ? key.toLowerCase() : key;

    if (overlayKind) {
      if (key === 'Escape') {
        e.preventDefault();
        if (overlayKind === 'edit-bookmark') showOverlay('bookmarks');
        else closeOverlay();
      }
      return;
    }

    if (ctrl && !e.altKey) {
      if (lower === 't' && !e.shiftKey) {
        e.preventDefault();
        invoke('new_tab').catch(noop);
      } else if (lower === 'w' && !e.shiftKey) {
        e.preventDefault();
        if (state && state.activeId != null) invoke('close_tab', { id: state.activeId }).catch(noop);
      } else if (lower === 't' && e.shiftKey) {
        e.preventDefault();
        invoke('reopen_tab').catch(noop);
      } else if (lower === 'b' && e.shiftKey) {
        e.preventDefault();
        showOverlay('bookmarks');
      } else if (lower === 'd') {
        e.preventDefault();
        toggleCurrentBookmark();
      } else if (lower === 'l' || lower === 'k') {
        e.preventDefault();
        focusAddress();
      } else if (lower === 'r') {
        e.preventDefault();
        invoke('nav_reload').catch(noop);
      } else if (key === 'Tab') {
        e.preventDefault();
        invoke('cycle_tab', { delta: e.shiftKey ? -1 : 1 }).catch(noop);
      } else if (/^[1-9]$/.test(key)) {
        e.preventDefault();
        invoke('select_tab', { index: key === '9' ? -1 : Number(key) - 1 }).catch(noop);
      }
    } else if (e.altKey && !ctrl) {
      if (key === 'ArrowLeft') {
        e.preventDefault();
        invoke('nav_back').catch(noop);
      } else if (key === 'ArrowRight') {
        e.preventDefault();
        invoke('nav_forward').catch(noop);
      }
    } else if (key === 'F5') {
      e.preventDefault();
      invoke('nav_reload').catch(noop);
    } else if (key === 'F6') {
      e.preventDefault();
      focusAddress();
    }
  });

  document.addEventListener('contextmenu', function (e) {
    // 外壳区域禁用默认右键菜单（输入框除外）
    if (e.target !== address && e.target.tagName !== 'INPUT') e.preventDefault();
  });

  // ---------------------------------------------------------------- 启动

  syncTheme();
  loadExtensions();

  listen('state', function (event) {
    render(event.payload);
  }).catch(noop);

  listen('focus-omnibox', function () {
    focusAddress();
  }).catch(noop);

  invoke('get_state').then(render).catch(noop);

  // 轮询状态：同步单页应用（pushState）内的地址变化与导航页主题变化
  setInterval(function () {
    syncTheme();
    invoke('get_state')
      .then(function (next) {
        if (next && !overlayKind) render(next);
      })
      .catch(noop);
  }, 900);

  window.__sousouUI = {
    render: render,
    openMenu: function () {
      showOverlay('menu');
    },
  };
})();
