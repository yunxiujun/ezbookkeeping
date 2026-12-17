import test from 'node:test'
import assert from 'node:assert/strict'
import { summary, filterRows, date, byMonth, timelineGroups } from '../ledger.js'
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
test('amount sorting spans months and pages, preserves ties and puts refunds last', () => {
    const data = [
        ...Array(81).fill(rows[0]),
        { ...rows[0], day: '2026-01-02', sourceAmount: 57000 },
        { ...rows[0], day: '2026-01-01', sourceAmount: 57000 },
        { ...rows[1], sourceAmount: -63000 },
        { ...rows[0], day: '2025-12-31', sourceAmount: 79000 },
    ]
    const filtered = filterRows(data, { kind: '3', from: '2026-01-01', to: '2026-12-31' })
    const groups = timelineGroups(filtered, 'highest')
    assert.equal(groups.length, 1)
    assert.deepEqual(groups[0].items.slice(0, 2), data.slice(81, 83))
    assert.equal(groups[0].items.at(-1).sourceAmount, -63000)
    assert.equal(timelineGroups(filtered, 'lowest')[0].items[0].sourceAmount, 1234)
    assert.equal(filtered[0], rows[0])
    assert.deepEqual(
        timelineGroups(rows, 'oldest').flatMap((g) => g.items),
        [...rows].reverse(),
    )
    assert.deepEqual(timelineGroups([], 'highest'), [])
})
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
