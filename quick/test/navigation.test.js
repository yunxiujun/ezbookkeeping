import assert from 'node:assert/strict'
import test from 'node:test'
import { desktopSection, isPage, tools } from '../navigation.js'

test('secondary pages use the same active entry as the personal sidebar', () => {
    const sections = tools.filter(([id]) => !isPage(id))
    assert.deepEqual(
        sections.map(([, label]) => label),
        ['分类', '周期', '设置', '手动记账'],
    )
    for (const [id, label] of sections) {
        const section = desktopSection('#/' + id)
        assert.equal(section.active, id)
        assert.equal(section.title, label)
    }
})

test('filters, nested settings and account management keep their own navigation context', () => {
    const manual = desktopSection('#/transaction/list?pageType=2&dateType=7')
    assert.equal(manual.active, desktopSection('#/transaction/list').active)
    assert.equal(manual.context, '视图与筛选')
    for (const child of [
        'tag/list',
        'template/list',
        'settings/user/basic',
        'settings/application_lock',
        'presets/import/list',
    ]) {
        assert.equal(desktopSection('#/' + child).active, 'settings/preferences')
    }
    assert.equal(desktopSection('#/account/list').active, 'accounts')
    assert.equal(desktopSection('#/account/list').context, '账户分组')
})
