import { createApp, h, ref } from 'vue'
import DesktopMenu from './DesktopMenu.vue'
import { isPage, mcpPage } from './navigation'

const embedded =
    window.top !== window &&
    new URLSearchParams(location.search).get('embed') === '1' &&
    (() => {
        try {
            return (
                parent === top &&
                parent.location.origin === location.origin &&
                parent.location.pathname === '/quick/'
            )
        } catch {
            return false
        }
    })()
if (window.top === window || embedded) {
    if (
        !embedded &&
        window.chrome?.webview &&
        location.hash.startsWith('#/transaction/list?pageType=0&dateType=7')
    )
        sessionStorage.setItem('quick-target', 'add')

    let host,
        menu,
        mount,
        navigating = false
    let accountList
    const route = ref(location.hash)
    const command = ref()
    if (embedded) {
        document.documentElement.classList.add('ebq-embedded')
        window.addEventListener('message', (event) => {
            if (
                event.origin === location.origin &&
                event.source === parent &&
                event.data?.type === 'ebq-menu'
            )
                command.value = event.data
        })
    }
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
        if (embedded && /^#\/(login|unlock)(?:\?|$)/.test(location.hash)) {
            navigating = true
            parent.postMessage({ type: 'ebq-login' }, location.origin)
            return
        }
        const bar = document.querySelector('.navbar-content .app-top-toolbar')
        if (host && host !== bar) {
            menu.unmount()
            mount.remove()
            host = null
            document.documentElement.classList.remove('ebq-desktop')
        }
        // Only the authenticated layout has this toolbar. Never replace a visible editor.
        if (!bar || !bar.querySelector('a[href*="/transaction/list"]')) return
        const target =
            sessionStorage.getItem('quick-target') ||
            (location.hash.split('?')[0] === '#/' ? 'home' : '')
        if (!embedded && (isPage(target) || target === mcpPage)) {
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
        if (embedded && (!host || route.value !== location.hash)) {
            parent.postMessage({ type: 'ebq-section', hash: location.hash }, location.origin)
        }
        route.value = location.hash
        selectBookGroup()
        if (host === bar) return
        // Keep the native settings and filter controls mounted so their state, menu
        // activators and dialogs survive opening and closing the secondary drawer.
        const layout = bar.closest('.layout-wrapper')
        if (!layout) return
        mount = document.createElement('div')
        layout.append(mount)
        menu = createApp({
            render: () =>
                h(DesktopMenu, {
                    embedded,
                    command: command.value,
                    route: route.value,
                    hasSide: !!layout.querySelector('.layout-vertical-nav'),
                }),
        })
        menu.mount(mount)
        host = bar
        document.documentElement.classList.add('ebq-desktop')
    }
    new MutationObserver(attach).observe(document.body, { childList: true, subtree: true })
    window.addEventListener('hashchange', attach)
    window.addEventListener('pageshow', attach)
    attach()
}
