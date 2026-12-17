// The upstream UI still owns authentication, application lock and manual editing.
;(() => {
    if (window.top !== window) return
    const entry =
        !!window.chrome?.webview && location.hash.startsWith('#/transaction/list?pageType=0&dateType=7')
    if (entry) sessionStorage.setItem('quick-target', 'add')
    let navigating = false
    function attach() {
        if (navigating) return
        const bar = document.querySelector('.app-top-toolbar')
        if (
            !bar ||
            !bar.querySelector('a[href*="/transaction/list"]') ||
            document.querySelector(
                '.transaction-edit-amount,.v-dialog.v-overlay--active,[role="dialog"]',
            )
        )
            return
        const target = sessionStorage.getItem('quick-target') || (location.hash === '#/' ? 'home' : '')
        if (['add', 'search', 'home'].includes(target)) {
            navigating = true
            sessionStorage.removeItem('quick-target')
            location.replace('/quick/#' + target)
            return
        }
        if (bar.querySelector('.quick-pages')) return
        const nav = document.createElement('nav')
        nav.className = 'quick-pages'
        nav.style.cssText = 'display:flex;align-items:center;gap:4px'
        for (const [id, label] of [
            ['home', '主页'],
            ['search', '搜索'],
            ['add', '＋ 快速添加'],
        ]) {
            const link = document.createElement('a')
            link.href = '/quick/#' + id
            link.textContent = label
            link.style.cssText =
                'white-space:nowrap;font:500 14px system-ui;text-decoration:none;padding:7px 11px;border-radius:7px;' +
                (id === 'add' ? 'background:#286ee9;color:white' : 'color:inherit')
            nav.appendChild(link)
        }
        const css = document.createElement('style')
        css.textContent =
            '.app-top-toolbar:has(.quick-pages)>a{display:none!important}@media(max-width:650px){.quick-pages a{padding:6px!important;font-size:12px!important}}'
        nav.appendChild(css)
        bar.prepend(nav)
    }
    new MutationObserver(attach).observe(document.body, { childList: true, subtree: true })
    attach()
})()
