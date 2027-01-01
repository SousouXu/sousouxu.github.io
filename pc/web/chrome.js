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
  var overlayEl = $('overlay');
  var menuPanel = $('menuPanel');
  var tabMenuPanel = $('tabMenuPanel');
  var aboutPanel = $('aboutPanel');
  var adblockCheck = $('adblockCheck');
  var adblockLabel = $('adblockLabel');
  var aboutVersion = $('aboutVersion');
  var tabbar = $('tabbar');

  var START_FAVICON = 'site/img/brand-mark.svg';
  var REPO_URL = 'https://github.com/SousouXu/sousouxu.github.io';

  var state = null;
  var userEditing = false;
  var lastActiveId = null;
  var overlayKind = null;
  var contextTabId = null;
  var tabEls = new Map();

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

  // ---------------------------------------------------------------- 状态渲染

  function render(next) {
    if (!next) return;
    state = next;

    renderTabs(next.tabs || []);

    var tab = activeTab();
    if (next.activeId !== lastActiveId) {
      lastActiveId = next.activeId;
      userEditing = false;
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
    aboutVersion.textContent = 'v' + (next.version || '0.1.0');
  }

  // ---------------------------------------------------------------- 浮层

  function hidePanels() {
    menuPanel.hidden = true;
    tabMenuPanel.hidden = true;
    aboutPanel.hidden = true;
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

  menuPanel.addEventListener('click', function (e) {
    var item = e.target.closest('[data-action]');
    if (!item) return;
    var action = item.dataset.action;
    if (action === 'about') {
      showOverlay('about');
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

  $('aboutOkBtn').addEventListener('click', function () {
    closeOverlay();
  });
  $('aboutRepoBtn').addEventListener('click', function () {
    invoke('open_repo').catch(noop);
    closeOverlay();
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
        closeOverlay();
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
    if (e.target !== address) e.preventDefault();
  });

  function noop() {}

  // ---------------------------------------------------------------- 启动

  listen('state', function (event) {
    render(event.payload);
  }).catch(noop);

  listen('focus-omnibox', function () {
    focusAddress();
  }).catch(noop);

  invoke('get_state').then(render).catch(noop);

  // 轮询状态：同步单页应用（pushState）内的地址变化
  setInterval(function () {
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
