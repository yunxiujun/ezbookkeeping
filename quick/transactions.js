import { fetchLocal, money } from './ledger.js'

export const localTime = (seconds) => new Date((seconds + 28800) * 1000).toISOString().slice(0, 19)
export function formFor(row) {
    return {
        amount: money(row.sourceAmount),
        when: localTime(row.time),
        book: row.sourceAccountId,
        category: row.categoryId,
        comment: row.comment,
        tags: [...(row.tagIds || [])],
    }
}

export function availableCategories(tree, row, book) {
    const choices = []
    for (const parent of tree[row.type - 1] || []) {
        const enabled =
            !parent.hidden && (row.type !== 3 || (book?.name === '旅行') === (parent.name === '旅游'))
        for (const c of parent.subCategories || []) {
            const existing = row.sourceAccountId === book?.id && c.id === row.categoryId
            if (existing || (enabled && !c.hidden))
                choices.push({ id: c.id, name: parent.name + ' / ' + c.name })
        }
    }
    return choices
}

// Mirror TransactionModifyRequest. Never submit expanded account or picture objects.
function snapshot(row) {
    return {
        id: row.id,
        type: row.type,
        categoryId: row.categoryId,
        time: row.time,
        utcOffset: row.utcOffset,
        sourceAccountId: row.sourceAccountId,
        sourceAmount: row.sourceAmount,
        destinationAccountId: row.destinationAccountId,
        destinationAmount: row.destinationAmount,
        hideAmount: row.hideAmount,
        tagIds: [...(row.tagIds || [])],
        pictureIds: (row.pictures || []).map((p) => p.pictureId),
        comment: row.comment,
        geoLocation: row.geoLocation,
    }
}
export function modification(row, form, choices) {
    const payload = snapshot(row)
    const seconds = Date.parse(form.when + '+08:00') / 1000
    if (!Number.isSafeInteger(seconds) || seconds <= 0) throw Error('请填写正确的日期和时间')
    payload.time = seconds
    payload.comment = form.comment
    payload.tagIds = [...form.tags]
    if (row.type === 2 || row.type === 3) {
        const match = /^(-?)(\d{1,13})(?:\.(\d{1,2}))?$/.exec(form.amount.trim())
        if (!match) throw Error('金额最多保留两位小数')
        const cents = Number(match[2] + (match[3] || '').padEnd(2, '0')) * (match[1] ? -1 : 1)
        if (!cents && row.sourceAmount !== 0) throw Error('请输入非零金额')
        if (!choices.some((c) => c.id === form.category)) throw Error('请选择这个账本中的分类')
        payload.sourceAmount = cents
        payload.sourceAccountId = form.book
        payload.categoryId = form.category
    }
    return payload
}
function same(a, b) {
    const normalize = (t) =>
        JSON.stringify({ ...t, tagIds: [...t.tagIds].sort(), pictureIds: [...t.pictureIds].sort() })
    return normalize(a) === normalize(b)
}
async function read(id) {
    const res = await fetchLocal(
        '/api/v1/transactions/get.json?id=' +
            encodeURIComponent(id) +
            '&with_pictures=true&trim_account=true&trim_category=true&trim_tag=true',
    )
    const d = await res.json()
    if (!d.success && Number(d.errorCode) === 205001) return null
    if (!res.ok || !d.success || d.result?.id !== id) throw Error('未能核对这笔交易，请刷新')
    return d.result
}
export async function commitTransaction(row, change) {
    if (!row.editable || !/^\d+$/.test(row.id) || (change && change.id !== row.id))
        throw Error('交易无法修改')
    const before = await read(row.id)
    if (!before?.editable || !same(snapshot(before), snapshot(row))) return 'conflict'
    if (change && same(snapshot(before), change)) return 'unchanged'
    const action = change ? 'modify' : 'delete'
    // A lost response is not a reason to repeat a write. Re-read the same ID.
    let rejected = false
    try {
        const res = await fetchLocal('/api/v1/transactions/' + action + '.json', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(change || { id: row.id }),
        })
        rejected = (await res.json()).success === false
    } catch {
        /* verify below */
    }
    try {
        const after = await read(row.id)
        if (change ? after && same(snapshot(after), change) : after === null) return 'verified'
        if (rejected && after && same(snapshot(after), snapshot(before))) return 'rejected'
    } catch {
        /* an unknown result must be checked manually */
    }
    return 'unknown'
}
