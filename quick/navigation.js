import {
    House,
    Search,
    Plus,
    Wallet,
    Tags,
    Repeat2,
    ChartColumn,
    Settings,
    SquarePen,
    Compass,
} from 'lucide-vue-next'

export const panels = [
    ['home', '主页', House],
    ['search', '搜索', Search],
    ['add', '快速添加', Plus],
]
export const tools = [
    ['account/list', '资产', Wallet, 'asset'],
    ['category/list', '分类', Tags, 'category'],
    ['schedule/list', '周期', Repeat2, 'cycle'],
    ['statistics/transaction', '统计', ChartColumn, 'stats'],
    ['settings/preferences', '设置', Settings, 'settings'],
    ['transaction/list?pageType=0&dateType=0', '手动记账', SquarePen],
]
export const desktopTools = [...tools, ['insights/explorer', '探索', Compass]]
