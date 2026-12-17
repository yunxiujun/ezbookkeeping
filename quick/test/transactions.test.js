import assert from 'node:assert/strict'
import test from 'node:test'
import { formFor, availableCategories, modification, commitTransaction } from '../transactions.js'

const row = {
    id: '9007199254740993',
    editable: true,
    type: 3,
    categoryId: '7',
    time: 1708003167,
    utcOffset: 480,
    sourceAccountId: '12',
    sourceAmount: 1265,
    hideAmount: true,
    comment: '午餐',
    pictures: [{ pictureId: '1001' }],
    tagIds: ['3'],
    geoLocation: { latitude: 23.1, longitude: 45.2 },
}
const tree = {
    2: [
        { name: '餐饮', subCategories: [{ id: '7', name: '午餐' }] },
        { name: '旅游', subCategories: [{ id: '8', name: '餐饮' }] },
    ],
}
const categories = availableCategories(tree, row, { id: '12', name: '日常' })
const changes = () => modification(row, { ...formFor(row), amount: '35.99' }, categories)

test('preserves non-target fields and integer cents', () => {
    const data = changes()
    assert.equal(data.sourceAmount, 3599)
    for (const k of [
        'time',
        'utcOffset',
        'id',
        'hideAmount',
        'geoLocation',
        'tagIds',
        'categoryId',
        'sourceAccountId',
    ])
        assert.deepEqual(data[k], row[k])
    assert.deepEqual(data.pictureIds, ['1001'])
    for (const amount of ['1.234', '1e2', '0', '', 'NaN'])
        assert.throws(() => modification(row, { ...formFor(row), amount }, categories))
})
test('separates travel categories while retaining historical exceptions in place', () => {
    const trip = { id: '13', name: '旅行' }
    assert.deepEqual(
        categories.map((c) => c.id),
        ['7'],
    )
    const choices = availableCategories(tree, row, trip)
    assert.deepEqual(
        choices.map((c) => c.id),
        ['8'],
    )
    assert.throws(() => modification(row, { ...formFor(row), book: '13' }, choices))
    assert.deepEqual(
        availableCategories(tree, { ...row, sourceAccountId: '13' }, trip).map((c) => c.id),
        ['7', '8'],
    )
})
function fixture(t, responses) {
    Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: { ebk_user_token: 'test' },
    })
    t.after(() => delete globalThis.localStorage)
    const calls = []
    t.mock.method(globalThis, 'fetch', async (url, options) => {
        calls.push([url, options])
        const result = responses.shift()
        if (result instanceof Error) throw result
        return Response.json(
            result === null ? { success: false, errorCode: 205001 } : { success: true, result },
        )
    })
    return calls
}
test('stale transaction aborts before delete', async (t) => {
    const calls = fixture(t, [{ ...row, comment: '已变更' }])
    assert.equal(await commitTransaction(row, null), 'conflict')
    assert.equal(calls.length, 1)
    assert.equal(calls[0][1].method, undefined)
})
test('lost delete response gets a single readback, never a second write', async (t) => {
    const calls = fixture(t, [row, new Error(), null])
    assert.equal(await commitTransaction(row, null), 'verified')
    assert.equal(calls.length, 3)
    assert.deepEqual(JSON.parse(calls[1][1].body), { id: row.id })
    assert.equal(calls.filter(([, v]) => v.method === 'POST').length, 1)
})
test('unverified edit stops after one request', async (t) => {
    const calls = fixture(t, [row, new Error(), new Error()])
    assert.equal(await commitTransaction(row, changes()), 'unknown')
    assert.equal(calls.filter(([, v]) => v.method === 'POST').length, 1)
})
