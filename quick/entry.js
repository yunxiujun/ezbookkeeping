// A fragment alone cannot bypass the cached pre-upgrade desktop document.
export const desktopEntry = '/desktop?quick=1#/'

// A browser may reuse both old HTML documents without contacting the gateway.
// Refresh just those two cache keys once, without blocking the first screen.
export async function refreshLegacyEntries() {
    const key = 'ebq:entry-cache-v1'
    try {
        if (localStorage.getItem(key)) return
        const options = { cache: 'reload', redirect: 'manual' }
        const [root, desktop] = await Promise.all([fetch('/', options), fetch('/desktop', options)])
        if (
            root.type === 'opaqueredirect' &&
            desktop.ok &&
            (await desktop.text()).includes('src="/quick/bridge.js"')
        ) {
            localStorage.setItem(key, '1')
        }
    } catch {
        // Retry on a later visit if the network or storage is unavailable.
    }
}
