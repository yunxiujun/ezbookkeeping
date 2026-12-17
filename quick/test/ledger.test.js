import test from 'node:test'
import assert from 'node:assert/strict'
import { summary, filterRows, date, byMonth } from '../ledger.js'
const rows = [
    {
        day: '2026-12-02',
        category: '餐饮',
        type: 3,
        sourceAmount: 1234,
        categoryId: 'a',
        tagIds: ['A'],
        pictures: [{}, {}],
    },
    { day: '2026-12-01', category: '餐饮', type: 3, sourceAmount: -200, categoryId: 'a' },
    { day: '2026-11-01', type: 2, sourceAmount: 900, comment: '奖品' },
    { day: '2026-11-01', type: 4, sourceAmount: 400 },
]
test('refund offsets expense, transfer omitted, counts pictures', () => {
    assert.deepEqual(summary(rows), { income: 900, out: 1034, refund: 200, pics: 2, net: -134 })
})
test('Shanghai date, end date inclusive, search, filters and monthly groups', () => {
    assert.equal(date(Date.parse('2026-01-01T16:01Z') / 1000), '2026-01-02')
    for (const q of ['12.34', '餐饮', '奖品']) assert.ok(filterRows(rows, { q }).length)
    assert.equal(filterRows(rows, { q: '', kind: 'refund' })[0].sourceAmount, -200)
    assert.equal(
        filterRows(rows, { q: '', cat: 'a', min: 10, pic: true, tag: 'A', to: '2026-12-02' }).length,
        1,
    )
    assert.equal(byMonth(rows, true)[0].income, 900)
})
