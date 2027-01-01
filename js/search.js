/*
 * 多引擎搜索
 * - 点击引擎按钮：输入为空时打开该引擎首页，否则用输入内容搜索
 * - 在搜索框内按回车：使用必应搜索（只监听 #search，不干扰页面上的其它输入框与按钮）
 */
(function () {
    'use strict';

    var input = document.getElementById('search');
    if (!input) {
        return;
    }

    var ENGINES = {
        google: { p: 'https://www.google.com/search?q=', n: '&gws_rd=cr&nfpr=1&newwindow=1&num=30', home: 'https://www.google.com/webhp?gws_rd=cr&nfpr=1&newwindow=1&num=30' },
        bing: { p: 'https://cn.bing.com/search?q=', n: '&ensearch=1&FORM=BESBTB', home: 'https://www4.bing.com/?scope=web&FORM=BESBTB' },
        baidu: { p: 'https://www.baidu.com/s?wd=', n: '', home: 'https://www.baidu.com/' },
        github: { p: 'https://github.com/search?q=', n: '', home: 'https://github.com' },
        gitee: { p: 'https://so.gitee.com/?q=', n: '', home: 'https://gitee.com/' },
        zhihu: { p: 'https://www.zhihu.com/search?q=', n: '&type=content&utm_content=search_hot', home: 'https://www.zhihu.com/' },
        jd: { p: 'https://search.jd.com/Search?enc=utf-8&keyword=', n: '', home: 'https://search.jd.com/' },
        taobao: { p: 'https://s.taobao.com/search?q=', n: '&taoke_type=1', home: 'https://s.taobao.com/' },
        '1688': { p: 'https://www.1688.com/zw/page.html?hpageId=old-sem-pc-list&keywords=', n: '', home: 'https://www.1688.com/' },
        youtube: { p: 'https://www.youtube.com/results?search_query=', n: '', home: 'https://www.youtube.com/' },
        bilibili: { p: 'https://search.bilibili.com/all?keyword=', n: '', home: 'https://search.bilibili.com/' },
        yingshi: { p: 'http://s.btwuji.com/plus/so.php?typeid=1&keyword=', n: '', home: 'https://dytt.dytt8.net/' },
        wangpan: { p: 'https://www.dashengpan.com/#/main/search?keyword=', n: '&restype=3', home: 'https://www.dashengpan.com/' },
        yuque: { p: 'https://www.yuque.com/search?q=', n: '&type=content&scope=%2F&tab=public&p=1&sence=modal', home: 'https://www.yuque.com/dashboard' },
        fanyi: { p: 'https://www.deepl.com/zh/translator#zh/en/', n: '', home: 'https://fanyi.qq.com/' },
        AI: { p: 'https://metaso.cn/?q=', n: '&', home: 'https://metaso.cn/' },
        bt: { p: 'https://sh.btlm.one/', n: '', home: 'https://so.btlm.pro/' }
    };

    function openUrl(url) {
        window.open(url, '_blank', 'noopener');
    }

    function searchWith(engine) {
        var q = input.value.trim();
        if (!q) {
            openUrl(engine.home);
            return;
        }
        openUrl(engine.p + encodeURIComponent(q) + engine.n);
    }

    Object.keys(ENGINES).forEach(function (key) {
        var btn = document.getElementById(key);
        if (!btn) {
            return;
        }
        btn.addEventListener('click', function () {
            searchWith(ENGINES[key]);
        });
    });

    input.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' || e.isComposing || e.defaultPrevented) {
            return;
        }
        e.preventDefault();
        searchWith(ENGINES.bing);
    });

    console.log('                                  ');
    console.log('   - 欢迎来到Sousou的个人导航 -     ');
    console.log('===============================');
    console.log('                          ');
    console.log('       Hallo，你好啊~      ');
    console.log('                          ');
    console.log('===============================');
})();
