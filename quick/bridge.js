import { createApp, h, ref } from 'vue'
import QuickNav from './QuickNav.vue'
import DesktopMenu from './DesktopMenu.vue'
import { panels } from './navigation'

if (window.top === window) {
    if (window.chrome?.webview && location.hash.startsWith('#/transaction/list?pageType=0&dateType=7'))
        sessionStorage.setItem('quick-target', 'add')

    let host,
        menu,
        nav,
        navigating = false
    let accountList
    const route = ref(location.hash)
    function selectBookGroup() {
        if (!location.hash.startsWith('#/account/list')) {
            accountList = null
            return
        }
        if (new URLSearchParams(location.search).get('group') !== 'virtual') return
        const list = document.querySelector('.layout-vertical-nav .nav-items')
        if (!list || list === accountList) return
        const group = [...list.querySelectorAll('.nav-link > a:not(.disabled):not([href])')].find((a) =>
            /^(虚拟账户|虛擬帳戶|Virtual Account)$/.test(
                a.querySelector('.nav-item-title span')?.textContent.trim(),
            ),
        )
        if (!group) return
        accountList = list
        if (!group.classList.contains('router-link-active')) group.click()
    }
    function attach() {
        if (navigating) return
        const bar = document.querySelector('.navbar-content .app-top-toolbar')
        if (host && host !== bar) {
            menu.unmount()
            nav.unmount()
            host = null
            document.documentElement.classList.remove('ebq-desktop')
        }
        // Only the authenticated layout has this toolbar. Never replace a visible editor.
        if (!bar || !bar.querySelector('a[href*="/transaction/list"]')) return
        const target =
            sessionStorage.getItem('quick-target') ||
            (location.hash.split('?')[0] === '#/' ? 'home' : '')
        if (panels.some(([id]) => id === target)) {
            const blocked = [
                ...document.querySelectorAll(
                    'dialog[open],.transaction-edit-amount,.v-dialog.v-overlay--active,[role="dialog"]',
                ),
            ].some((el) => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden')
            if (!blocked) {
                navigating = true
                sessionStorage.removeItem('quick-target')
                location.replace('/quick/#' + target)
                return
            }
        }
        // Router pushState does not emit hashchange.
        route.value = location.hash
        selectBookGroup()
        if (host === bar) return
        const left = document.createElement('div')
        const right = document.createElement('div')
        left.className = 'ebq-menu'
        right.className = 'ebq-tabs'
        bar.prepend(left)
        bar.parentElement.append(right)
        menu = createApp({ render: () => h(DesktopMenu, { route: route.value }) })
        nav = createApp({
            render: () => h(QuickNav, { onGo: (id) => location.assign('/quick/#' + id) }),
        })
        menu.mount(left)
        nav.mount(right)
        host = bar
        document.documentElement.classList.add('ebq-desktop')
    }
    new MutationObserver(attach).observe(document.body, { childList: true, subtree: true })
    window.addEventListener('hashchange', attach)
    window.addEventListener('pageshow', attach)
    attach()
}
