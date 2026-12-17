import {
    House,
    Search,
    Plus,
    Wallet,
    Tags,
    Repeat2,
    ChartColumn,
    ChartNoAxesCombined,
    ChartPie,
    Settings,
    SquarePen,
    Compass,
} from 'lucide-vue-next'

export const panels = [
    ['home', '主页', House],
    ['search', '搜索', Search],
    ['add', '快速添加', Plus],
]
export const insights = [
    ['trends', '消费趋势', ChartNoAxesCombined],
    ['breakdown', '分类分析', ChartPie],
]
const accounts = ['accounts', '账户列表', Wallet, 'asset']
export const routes = [...panels, ...insights, accounts]
const original = [
    ['category/list', '分类', Tags, 'category'],
    ['schedule/list', '周期', Repeat2, 'cycle'],
    ['settings/preferences', '设置', Settings, 'settings'],
    ['transaction/list?pageType=0&dateType=0', '手动记账', SquarePen],
]
export const tools = [
    [...panels[0], 'home'],
    ...insights,
    [...panels[1], 'search'],
    ...original,
    accounts,
]
export const moreTools = [
    ['statistics/transaction', '更多统计', ChartColumn, 'stats'],
    ['insights/explorer', '探索', Compass],
    ['account/list', '管理账户', Wallet, 'asset'],
]
export const isPage = (path) => routes.some(([id]) => id === path)
export const mcpPage = 'settings/mcp'
export const settingsTabs = [
    ['settings/preferences', '偏好设置'],
    [mcpPage, 'MCP 连接'],
    ['settings/user/security', '账号安全'],
]
// Only the known list pages and the generated single-day transaction query
// can be loaded from an outer address. Never accept an arbitrary frame URL.
export function isWorkspace(path) {
    return (
        [...original, ...moreTools].some(([id]) => id === path) ||
        settingsTabs.some(([id]) => id === path) ||
        /^transaction\/list\?pageType=0&dateType=255&minTime=\d+&maxTime=\d+&accountIds=\d+$/.test(path)
    )
}

export function desktopSection(hash) {
    const group = hash.split('?')[0].split('/')[1]
    const item = [...original, ...moreTools].find(([url]) => url.split('/')[0] === group)
    const [id, label] = item || original[2]
    const context = {
        transaction: '视图与筛选',
        account: '账户分组',
        statistics: '统计选项',
        insights: '探索选项',
    }
    return {
        path: hash.split('?')[0].slice(2),
        active: group === 'account' ? 'accounts' : id,
        title: label,
        context: context[group] || '更多设置',
    }
}
