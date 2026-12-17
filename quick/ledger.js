export const money = (cents) => (cents / 100).toFixed(2)
export const date = (sec) => new Date((sec + 28800) * 1000).toISOString().slice(0, 10)
export const mondayIndex = (day) => (new Date(day).getUTCDay() + 6) % 7
export const monthName = (str) => str.slice(0, 4) + '年' + Number(str.slice(5, 7)) + '月'
export function summary(rows) {
    const s = { income: 0, out: 0, refund: 0, pics: 0 }
    for (const r of rows) {
        if (r.type === 3) {
            s.out += r.sourceAmount
            if (r.sourceAmount < 0) s.refund -= r.sourceAmount
        }
        if (r.type === 2) s.income += r.sourceAmount
        s.pics += r.pictures?.length || 0
    }
    s.net = s.income - s.out
    return s
}
export function filterRows(rows, f) {
    const q = (f.q || '').normalize('NFKC').trim().toLowerCase()
    const min = f.min === '' || f.min == null ? 0 : Math.round(Number(f.min) * 100)
    const max = f.max === '' || f.max == null ? Infinity : Math.round(Number(f.max) * 100)
    return rows.filter(
        (r) =>
            (!f.from || r.day >= f.from) &&
            (!f.to || r.day <= f.to) &&
            (f.weekday == null || mondayIndex(r.day) === f.weekday) &&
            (!f.cat || r.categoryId === f.cat || r.parentId === f.cat) &&
            (!f.cats?.length || f.cats.includes(r.categoryId) || f.cats.includes(r.parentId)) &&
            (!f.kind ||
                (f.kind === 'refund'
                    ? r.type === 3 && r.sourceAmount < 0
                    : r.type === Number(f.kind))) &&
            (!f.pic || r.pictures?.length) &&
            (!f.tag || r.tagIds?.includes(f.tag)) &&
            (!f.tags?.length || f.tags.some((id) => r.tagIds?.includes(id))) &&
            (!f.image || Boolean(r.pictures?.length) === (f.image === 'yes')) &&
            Math.abs(r.sourceAmount) >= min &&
            Math.abs(r.sourceAmount) <= max &&
            (!q ||
                [r.parent, r.category, r.comment, r.tags, r.day, money(r.sourceAmount)]
                    .join(' ')
                    .normalize('NFKC')
                    .toLowerCase()
                    .includes(q)),
    )
}
export function byMonth(rows, reverse = false) {
    const map = new Map()
    for (const t of rows) {
        const m = t.day.slice(0, 7)
        if (!map.has(m)) map.set(m, [])
        map.get(m).push(t)
    }
    const list = Array.from(map, ([m, items]) => ({ m, items, ...summary(items) }))
    return reverse ? list.reverse() : list
}
// Input is newest first. Sort the entire filtered range before the timeline paginates it.
export function timelineGroups(rows, order) {
    if (order === 'highest' || order === 'lowest') {
        const sign = order === 'highest' ? -1 : 1
        const refund = (t) => Number(t.type === 3 && t.sourceAmount < 0)
        const items = [...rows].sort(
            (a, b) =>
                refund(a) - refund(b) || sign * (Math.abs(a.sourceAmount) - Math.abs(b.sourceAmount)),
        )
        return items.length ? [{ m: '', items }] : []
    }
    return byMonth(order === 'oldest' ? [...rows].reverse() : rows)
}
export function currentToken() {
    const token = localStorage.ebk_user_token
    if (!token) return null
    if (JSON.parse(localStorage.ebk_app_settings || '{}').applicationLock) {
        if (
            !sessionStorage.ebk_user_app_lock_state ||
            sessionStorage.ebk_user_session_encrypted_token !== token
        )
            return null
        return sessionStorage.ebk_user_session_token
    }
    return token
}
export async function fetchLocal(path, options = {}) {
    const token = currentToken()
    if (!token) throw Error('请先登录并解锁')
    const res = await fetch(path, {
        ...options,
        cache: 'no-store',
        redirect: 'error',
        headers: {
            Authorization: 'Bearer ' + token,
            'X-Timezone-Name': 'Asia/Shanghai',
            'X-Timezone-Offset': '480',
            ...options.headers,
        },
    })
    if (res.status === 401) throw Error('请先登录并解锁')
    return res
}
export async function api(path) {
    const res = await fetchLocal('/api/v1/' + path)
    const data = await res.json()
    if ([202001, 202002, 202003, 202004, 202005, 202012].includes(Number(data.errorCode)))
        throw Error('请先登录并解锁')
    if (!res.ok || !data.success) throw Error('未能读取账本，请重试')
    return data.result
}
export function uuid() {
    const b = crypto.getRandomValues(new Uint8Array(16))
    b[6] = (b[6] & 15) | 64
    b[8] = (b[8] & 63) | 128
    return [...b]
        .map((x, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') + x.toString(16).padStart(2, '0'))
        .join('')
}
export const encode = (file) =>
    new Promise((resolve, reject) => {
        const r = new FileReader()
        r.onerror = reject
        r.onload = () => resolve(r.result.split(',')[1])
        r.readAsDataURL(file)
    })
