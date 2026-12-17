import assert from 'node:assert/strict'
import test from 'node:test'
import { amountReply, waitingForAmount } from '../followup.js'

const m = { state: 'failed', needsAmount: true, book: '7', imageMode: 'scan', files: [{}] }

test('only a reply to the latest price question reuses its photo', () => {
    for (const text of ['40', '￥４０.９０', '实付 38元', '付了 33.1'])
        assert.equal(amountReply(m, text, '7', 'scan', 0), true, text)
    for (const text of ['午饭 40', '40 50', '明天40', '退款40', '40美元', '-25', ''])
        assert.equal(amountReply(m, text, '7', 'scan', 0), false, text)
    assert.equal(amountReply(m, '40', '7', 'scan', 1), false)
    assert.equal(waitingForAmount(m, '8', 'scan'), false)
    assert.equal(waitingForAmount(m, '7', 'attach'), false)
    assert.equal(waitingForAmount(undefined, '7', 'scan'), false)
    for (const patch of [{ answered: true }, { detached: true }, { files: [] },
        { state: 'check' }, { state: 'offline' }, { state: 'done' }, { needsAmount: false }])
        assert.equal(waitingForAmount({ ...m, ...patch }, '7', 'scan'), false)
})
