import test from 'node:test'
import assert from 'node:assert/strict'
import { filterRows, summary, mondayIndex } from '../ledger.js'
import {
    bounds,
    categoryTotals,
    daysBetween,
    facets,
    elapsedDays,
    monthStep,
    queryDefaults,
    rangeLabel,
    scopedRows,
    series,
    shortcuts,
} from '../explore.js'
import { tools, isPage } from '../navigation.js'
const books = [{ id: '1' }, { id: '2' }]
const rows = [
    { day: '2026-01-06', sourceAccountId: '1', type: 2, sourceAmount: 5100, tagIds: ['b'] },
    { day: '2026-01-05', sourceAccountId: '1', destinationAccountId: '2', type: 4, sourceAmount: 1200 },
    {
        day: '2026-01-04',
        sourceAccountId: '2',
        type: 3,
        sourceAmount: -250,
        categoryId: 'A',
        parentId: 'p',
        parent: '餐饮',
        category: '早餐',
        tagIds: ['a'],
    },
    {
        day: '2026-01-02',
        sourceAccountId: '1',
        type: 3,
        sourceAmount: 350,
        categoryId: 'B',
        parentId: 'p',
        parent: '餐饮',
        category: '午餐',
        tagIds: ['b'],
        pictures: [{}],
    },
    {
        day: '2025-12-31',
        sourceAccountId: '2',
        type: 3,
        sourceAmount: 500,
        categoryId: 'C',
        parentId: 'q',
        parent: '旅游',
        category: '交通',
        tagIds: ['c'],
    },
    { day: '2025-12-01', sourceAccountId: 'other', type: 3, sourceAmount: 510000 },
]
test('the first four sidebar entries share real page routes, accounts is last', () => {
    assert.deepEqual(
        tools.slice(0, 4).map((t) => t[0]),
        ['home', 'trends', 'breakdown', 'search'],
    )
    assert.equal(tools.at(-1)[0], 'accounts')
    assert.equal(isPage('accounts'), true)
    assert.equal(isPage('account/list'), false)
})
test('all visible accounts include each transfer once; each end can find it', () => {
    assert.deepEqual(scopedRows(rows, '*', books), rows.slice(0, 5))
    assert.equal(scopedRows(rows, '2', books).length, 3)
    assert.equal(scopedRows(rows, '1', books).length, 3)
    assert.equal(summary(scopedRows(rows, '*', books)).out, 600)
})
test('presets and calendar cover leap day, reverse month step and year boundaries', () => {
    const options = new Map(shortcuts('2026-01-01'))
    assert.deepEqual(options.get('上月'), { from: '2025-12-01', to: '2025-12-31' })
    assert.deepEqual(options.get('近7天'), { from: '2025-12-26', to: '2026-01-01' })
    assert.equal(rangeLabel(options.get('去年'), '2026-01-01'), '去年')
    assert.equal(rangeLabel(bounds()), '全部时间')
    assert.equal(monthStep('2025-12', 1), '2026-01')
    assert.equal(bounds('2024-02').to, '2024-02-29')
    assert.equal(daysBetween('2024-02-28', '2024-03-01'), 3)
    assert.equal(mondayIndex('2026-01-05'), 0)
    assert.deepEqual(filterRows(rows, { weekday: 0, from: '2026-01-01' }), [rows[1]])
    assert.equal(elapsedDays(rows.slice(0, 3), bounds('2026'), '2026-01-10'), 10)
    assert.equal(filterRows(rows, bounds('2026-01-04')).length, 1)
})
test('multi-select filters, zero maximum and available tags retain exact semantics', () => {
    const f = {
        ...queryDefaults(),
        from: '2026-01-02',
        to: '2026-01-04',
        cats: ['p', 'q'],
        tags: ['a', 'b'],
        min: '2.50',
        max: '3.50',
    }
    assert.deepEqual(filterRows(rows, f), [rows[2], rows[3]])
    assert.deepEqual(filterRows(rows, { ...f, image: 'yes' }), [rows[3]])
    assert.deepEqual(filterRows(rows, { ...f, image: 'no', q: '２．５０' }), [rows[2]])
    assert.deepEqual(filterRows(rows, { ...f, max: 0 }), [])
    const { categories, tags } = facets(filterRows(rows, f), [
        { id: 'a', name: '含 空格' },
        { id: 'c', name: '其他' },
    ])
    assert.equal(tags.get('a'), '含 空格')
    assert.equal(tags.size, 1)
    assert.equal(categories.has('C'), false)
})
test('drilling any day, week, month or year yields its signed sum and count', () => {
    const range = { from: '2025-12-30', to: '2026-01-06' }
    const entries = filterRows(rows, { ...range, kind: '3' })
    for (const unit of ['day', 'week', 'month', 'year']) {
        const buckets = series(entries, range, unit)
        assert.equal(
            buckets.reduce((s, v) => s + v.value, 0),
            600,
        )
        for (const p of buckets) {
            const drill = filterRows(rows, { ...p, kind: '3' })
            assert.equal(p.value, summary(drill).out)
            assert.equal(drill.length, p.count)
        }
    }
    assert.equal(series(entries, range, 'day').length, 8)
    assert.deepEqual(
        series(entries, range, 'week').map((p) => p.to),
        ['2026-01-04', '2026-01-06'],
    )
    const groups = categoryTotals(entries, 'group')
    assert.deepEqual(
        groups.map((x) => x.value),
        [500, 100],
    )
    const leaves = categoryTotals(entries, 'leaf')
    assert.equal(leaves.at(-1).pct, 0)
    assert.equal(leaves.at(-1).value, -250)
})
