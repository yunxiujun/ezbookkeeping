import assert from 'node:assert/strict'
import test from 'node:test'
import { desktopEntry, refreshLegacyEntries } from '../entry.js'

test('login bypasses old desktop HTML and refreshes only legacy entry URLs once', async (t) => {
    const entry = new URL(desktopEntry, 'http://localhost')
    assert.equal(entry.pathname, '/desktop')
    assert.ok(entry.search)
    assert.equal(entry.hash, '#/')
    const values = new Map()
    Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: { getItem: values.get.bind(values), setItem: values.set.bind(values) },
    })
    t.after(() => delete globalThis.localStorage)
    let upgraded = false
    const calls = []
    t.mock.method(globalThis, 'fetch', async (url, options) => {
        calls.push([url, options])
        if (url === '/') return { type: 'opaqueredirect' }
        return new Response(upgraded ? '<script src="/quick/bridge.js"></script>' : '<html></html>')
    })
    await refreshLegacyEntries()
    assert.equal(values.size, 0)
    upgraded = true
    await refreshLegacyEntries()
    await refreshLegacyEntries()
    assert.deepEqual(calls.map(([url]) => url), ['/', '/desktop', '/', '/desktop'])
    for (const [, options] of calls) {
        assert.deepEqual(options, { cache: 'reload', redirect: 'manual' })
    }
})

// Set this to the local gateway's mapped port when testing the built container.
const port = process.env.QUICK_TEST_PORT
test('old HTML validators cannot suppress the desktop bridge', { skip: !port }, async () => {
    const base = 'http://127.0.0.1:' + Number(port)
    const root = await fetch(base + '/', { redirect: 'manual' })
    assert.equal(root.status, 302)
    assert.equal(root.headers.get('location'), '/quick/')
    assert.equal(root.headers.get('cache-control'), 'no-store')
    const desktop = await fetch(base + '/desktop', {
        headers: { 'If-Modified-Since': 'Thu, 31 Dec 2099 00:00:00 GMT' },
    })
    assert.equal(desktop.status, 200)
    assert.equal(desktop.headers.get('cache-control'), 'no-store')
    assert.ok((await desktop.text()).includes('src="/quick/bridge.js"'))
})
