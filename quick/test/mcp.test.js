import assert from 'node:assert/strict'
import test from 'node:test'
import {
    readOnly,
    permissions,
    tools,
    instructions,
    clientJSON,
    checkConnection,
    version,
} from '../mcp.js'
import { settingsTabs, desktopSection, isWorkspace } from '../navigation.js'

const url = 'https://ledger.invalid/mcp'

test('settings tabs keep the same sidebar item and reject credential parameters', () => {
    for (const [path] of settingsTabs) {
        assert.ok(isWorkspace(path))
        assert.equal(desktopSection('#/' + path).active, 'settings/preferences')
        assert.equal(isWorkspace(path + '?token=example'), false)
    }
})

test('only the six queries are checked by default, no unknown or duplicate grants', () => {
    assert.equal(readOnly.length, 6)
    assert.ok(readOnly.every((v) => v.startsWith('query_')))
    for (const ids of [undefined, [], ['query_unknown'], [...readOnly, readOnly[0]]])
        assert.throws(() => permissions(ids))
})

test('copy template lists only granted tools, guards preview and single-record writes', () => {
    const template = instructions(url, readOnly)
    assert.ok(template.includes('<单独提供的 MCP 令牌>'))
    assert.ok(!template.includes('add_transaction') && !template.includes('delete_transaction'))
    const add = instructions(url, [...readOnly, 'add_transaction'], 'sample')
    assert.match(add, /dry_run=true/)
    assert.match(add, /明确确认/)
    assert.ok(!add.includes('delete_transaction'))
    const all = instructions(
        url,
        tools.map(([id]) => id),
        'sample',
    )
    assert.match(all, /Authorization: Bearer sample\n/)
    assert.match(all, /response_fields 包含 id/)
    assert.match(all, /禁止批量删除/)
    assert.match(instructions(url, ['delete_transaction']), /不执行删除/)
    assert.deepEqual(JSON.parse(clientJSON(url, 'sample')).mcpServers.ezbookkeeping, {
        url,
        type: 'http',
        headers: { Authorization: 'Bearer sample' },
    })
})

test('verify with the scoped credential only, in JSON-RPC order, without calling any tools', async (t) => {
    const methods = []
    t.mock.method(globalThis, 'fetch', async (path, o) => {
        assert.equal(path, '/mcp')
        assert.equal(o.method, 'POST')
        assert.equal(o.redirect, 'error')
        assert.equal(o.credentials, 'omit')
        assert.equal(o.headers.Authorization, 'Bearer sample')
        assert.equal(o.headers['MCP-Protocol-Version'], methods.length ? version : undefined)
        const { jsonrpc, method, id } = JSON.parse(o.body)
        assert.equal(jsonrpc, '2.0')
        methods.push(method)
        if (method === 'notifications/initialized') {
            assert.equal(id, undefined)
            return new Response(null, { status: 202 })
        }
        return Response.json({
            jsonrpc,
            id,
            result:
                method === 'initialize'
                    ? { protocolVersion: version }
                    : { tools: [{ name: readOnly[0] }] },
        })
    })
    assert.deepEqual(await checkConnection('sample'), { protocol: version, ids: [readOnly[0]] })
    assert.deepEqual(methods, ['initialize', 'notifications/initialized', 'tools/list'])
})

test('refuse unauthorized, incomplete or unfamiliar capabilities without echoing credentials', async (t) => {
    const bad = 'fake-secret'
    const fetcher = t.mock.method(globalThis, 'fetch', async () => new Response(bad, { status: 403 }))
    await assert.rejects(checkConnection(bad), (e) => !e.message.includes(bad))
    for (const result of [
        { tools: [] },
        { tools: [{ name: 'unknown' }] },
        { tools: [{ name: readOnly[0] }], nextCursor: 'next' },
    ]) {
        fetcher.mock.mockImplementation(async (_, o) => {
            const { id } = JSON.parse(o.body)
            return Response.json({ id, result: id === 1 ? { protocolVersion: version } : result })
        })
        await assert.rejects(checkConnection(bad))
    }
})
