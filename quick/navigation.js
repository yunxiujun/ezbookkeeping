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
export const desktopTools = [
    ...tools,
    ['statistics/transaction', '更多统计', ChartColumn, 'stats'],
    ['insights/explorer', '探索', Compass],
    ['account/list', '管理账户', Wallet, 'asset'],
]
export const isPage = (path) => routes.some(([id]) => id === path)
