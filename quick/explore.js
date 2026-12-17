import { date, mondayIndex } from './ledger.js'

// Ledger days are already in Shanghai time. Calendar arithmetic uses date-only
// UTC days, so clients in other time zones see identical inclusive ranges.
const dayMs = 86400000
const iso = (ms) => new Date(ms).toISOString().slice(0, 10)
export const today = () => date(Date.now() / 1000)
export const offsetDay = (day, n) => iso(Date.parse(day) + n * dayMs)
export const daysBetween = (start, end) => (Date.parse(end) - Date.parse(start)) / dayMs + 1
export function elapsedDays(rows, range, day = today()) {
    if (!rows.length) return 1
    const from = range.from || rows.at(-1).day
    const end = range.to || rows[0].day
    return daysBetween(from, end > day && rows[0].day <= day ? day : end)
}
export function monthStep(month, n) {
    return iso(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + n, 1)).slice(0, 7)
}
export function bounds(key = '') {
    if (!key) return { from: '', to: '' }
    if (key.length === 4) return { from: key + '-01-01', to: key + '-12-31' }
    if (key.length === 7) return { from: key + '-01', to: offsetDay(monthStep(key, 1) + '-01', -1) }
    return { from: key, to: key }
}
export function shortcuts(day) {
    const month = day.slice(0, 7)
    const year = day.slice(0, 4)
    return [
        ['全部时间', bounds()],
        ['今天', bounds(day)],
        ['昨天', bounds(offsetDay(day, -1))],
        ['近7天', { from: offsetDay(day, -6), to: day }],
        ['近30天', { from: offsetDay(day, -29), to: day }],
        ['本月', bounds(month)],
        ['上月', bounds(monthStep(month, -1))],
        ['今年', bounds(year)],
        ['去年', bounds(String(Number(year) - 1))],
    ]
}
export function rangeLabel({ from, to }, day = today()) {
    const shortcut = shortcuts(day).find(([, r]) => from === r.from && to === r.to)
    if (shortcut) return shortcut[0]
    const year = from.slice(0, 4)
    const month = from.slice(0, 7)
    if (from === year + '-01-01' && to === year + '-12-31') return year + '年'
    if (from === month + '-01' && to === bounds(month).to)
        return year + '年' + Number(month.slice(5)) + '月'
    const start = year === day.slice(0, 4) ? from.slice(5) : from
    const end = year === to.slice(0, 4) ? to.slice(5) : to
    return (from === to ? start : start + ' 至 ' + end).replaceAll('-', '/')
}

export const allAccount = { id: '*', name: '全部账户' }
export function scopedRows(rows, account, books) {
    const ids = new Set(account === '*' ? books.map((b) => b.id) : [account])
    return rows.filter(
        (r) => ids.has(r.sourceAccountId) || (r.type === 4 && ids.has(r.destinationAccountId)),
    )
}
export const queryDefaults = () => ({
    ...bounds(),
    q: '',
    kind: '',
    cats: [],
    tags: [],
    image: '',
    min: '',
    max: '',
    weekday: null,
})
export const kinds = [
    ['', '全部'],
    ['3', '支出'],
    ['2', '收入'],
    ['refund', '退款'],
    ['4', '转账'],
    ['1', '余额调整'],
]
export function facets(rows, tags) {
    const categories = new Map(),
        groups = new Map(),
        used = new Set()
    for (const row of rows) {
        for (const id of row.tagIds || []) used.add(id)
        if (!row.parentId) continue
        if (!groups.has(row.parentId)) groups.set(row.parentId, new Map())
        groups.get(row.parentId).set(row.categoryId, row.category)
        categories.set(row.parentId, row.parent)
        categories.set(row.categoryId, row.parent + ' / ' + row.category)
    }
    return {
        categories,
        groups,
        tags: new Map(tags.filter((t) => used.has(t.id)).map((t) => [t.id, t.name])),
    }
}

export function categoryTotals(rows, level) {
    const buckets = new Map()
    for (const t of rows) {
        const parent = level === 'group' && t.parentId
        const id = parent || t.categoryId
        const name = parent ? t.parent : t.category
        const item = buckets.get(id) || { id, name, parent: parent ? '' : t.parent, value: 0, count: 0 }
        item.value += t.sourceAmount
        item.count++
        buckets.set(id, item)
    }
    const list = [...buckets.values()].sort((a, b) => b.value - a.value)
    const base = list.reduce((s, g) => s + Math.max(0, g.value), 0)
    return list.map((g) => ({ ...g, pct: base ? (100 * Math.max(0, g.value)) / base : 0 }))
}
export function series(rows, range, unit) {
    if (!rows.length) return []
    const start = range.from || rows.at(-1).day
    const end = range.to || rows[0].day
    const points = []
    const chronological = [...rows].reverse()
    let i = 0
    for (let from = start; from <= end; ) {
        let to = from
        if (unit === 'week') to = offsetDay(from, 6 - mondayIndex(from))
        if (unit === 'month') to = bounds(from.slice(0, 7)).to
        if (unit === 'year') to = bounds(from.slice(0, 4)).to
        if (to > end) to = end
        let value = 0,
            count = 0
        while (i < chronological.length && chronological[i].day <= to) {
            value += chronological[i++].sourceAmount
            count++
        }
        const label =
            unit === 'year'
                ? from.slice(0, 4)
                : unit === 'month'
                  ? start.slice(0, 4) === end.slice(0, 4)
                      ? Number(from.slice(5, 7)) + '月'
                      : from.slice(2, 7).replace('-', '/')
                  : from.slice(5).replace('-', '/')
        points.push({ from, to, label, value, count })
        from = offsetDay(to, 1)
    }
    return points
}
