<script setup>
import { ref, computed, onMounted, nextTick } from 'vue'
import {
    House,
    Search,
    Plus,
    RefreshCw,
    NotebookText,
    CalendarDays,
    SlidersHorizontal,
    ChartColumn,
    Wallet,
    Settings,
    Tags,
    ChevronLeft,
    ChevronRight,
    ChevronDown,
    ArrowLeft,
    ArrowDownWideNarrow,
    ArrowUpWideNarrow,
    X,
    Receipt,
    HandCoins,
    PiggyBank,
    Paperclip,
    BookOpen,
    Repeat2,
    PanelLeft,
    SquarePen,
} from 'lucide-vue-next'
import { currentToken, api, date, summary, money, filterRows, fetchLocal } from './ledger'
import { desktopEntry, refreshLegacyEntries } from './entry'
import Timeline from './Timeline.vue'
import Composer from './Composer.vue'
const panels = [
    ['home', '主页', House],
    ['search', '搜索', Search],
    ['add', '快速添加', Plus],
]
const tools = [
    ['account/list', '资产', Wallet],
    ['category/list', '分类', Tags],
    ['schedule/list', '周期', Repeat2],
    ['statistics/transaction', '统计', ChartColumn],
    ['settings/preferences', '设置', Settings],
]
const page = ref('home'),
    books = ref([]),
    bookId = ref(''),
    user = ref(''),
    scope = ref(''),
    busy = ref(true),
    error = ref(''),
    collapsed = ref(false),
    data = ref([]),
    composer = ref(),
    ready = ref(false),
    picked = ref(),
    photos = ref([]),
    dialog = ref(),
    about = ref()
const book = computed(() => books.value.find((x) => x.id === bookId.value))
const now = date(Date.now() / 1000)
const year = ref(+now.slice(0, 4)),
    kind = ref(3)
const years = computed(() =>
    Array.from(
        new Set([year.value, +now.slice(0, 4), ...data.value.map((t) => +t.day.slice(0, 4))]),
    ).sort((a, b) => b - a),
)
const defaults = () => ({
    q: '',
    kind: '',
    tag: '',
    pic: false,
    cat: '',
    from: '',
    to: '',
    min: '',
    max: '',
})
const f = ref(defaults()),
    showFilters = ref(false),
    reverse = ref(false),
    qbox = ref(),
    range = ref('all')
function reset() {
    f.value = defaults()
    range.value = 'all'
    reverse.value = false
}
function setPage() {
    const id = location.hash.slice(1)
    page.value = panels.some((p) => p[0] === id) ? id : 'home'
    document.title = panels.find((p) => p[0] === page.value)[1] + ' · 快捷记账'
    window.scrollTo(0, 0)
    if (page.value === 'search' && innerWidth > 720) nextTick(() => qbox.value?.focus())
}
window.addEventListener('hashchange', setPage)
function go(p) {
    if (page.value === p && p === 'add') composer.value?.focus()
    location.hash = p
    setPage()
}
function login() {
    sessionStorage.setItem('quick-target', page.value)
    location.replace(desktopEntry)
}
function retry() {
    if (ready.value) load()
    else window.location.reload()
}
function choose(id) {
    if (!books.value.some((a) => a.id === id)) return
    bookId.value = id
    localStorage.setItem(scope.value + ':book', id)
    reset()
    if (page.value === 'add') composer.value?.focus()
}
function openSummary(key) {
    drill(String(year.value))
    f.value.kind = key === 'out' ? '3' : key === 'income' ? '2' : ''
}
function allTransactions() {
    reset()
    go('search')
}
function focusMonth(s) {
    dates(s)
    range.value = 'custom'
    window.scrollTo(0, 0)
}
function routeOriginal(p) {
    location.href = desktopEntry + p
}
let serial = 0
async function load() {
    const version = ++serial
    busy.value = true
    try {
        const [a, c, t, items] = await Promise.all([
            api('accounts/list.json?visible_only=true'),
            api('transaction/categories/list.json'),
            api('transaction/tags/list.json'),
            api(
                'transactions/list/all.json?with_pictures=true&trim_category=true&trim_tag=true&trim_account=true&start_time=0&end_time=0',
            ),
        ])
        if (version !== serial) return
        const list = a
            .filter((x) => !x.hidden)
            .flatMap((x) => (x.subAccounts?.length ? x.subAccounts : [x]))
            .filter((x) => !x.hidden && x.type === 1 && x.currency === 'CNY')
        const cats = new Map(
            Object.values(c)
                .flat()
                .flatMap((p) =>
                    (p.subCategories || []).map((y) => [
                        y.id,
                        { category: y.name, parent: p.name, parentId: p.id },
                    ]),
                ),
        )
        const tags = new Map(t.map((x) => [x.id, x.name]))
        books.value = list
        const preferred = bookId.value || localStorage.getItem(scope.value + ':book')
        if (!list.length) throw Error('还没有可用的人民币账本')
        bookId.value = (
            list.find((x) => x.id === preferred) ||
            list.find((x) => x.name === '大额支出') ||
            list[0]
        ).id
        data.value = items
            .map((r) => ({
                ...r,
                ...(cats.get(r.categoryId) || {
                    category: r.type === 1 ? '余额调整' : r.type === 4 ? '转账' : '未分类',
                }),
                day: date(r.time),
                tags: (r.tagIds || []).map((x) => tags.get(x)).join(' '),
            }))
            .sort((a, b) => b.time - a.time || b.id.localeCompare(a.id))
        error.value = ''
        ready.value = true
    } catch (e) {
        error.value = e.message
    } finally {
        if (version === serial) busy.value = false
    }
}
function handleStorage(e) {
    if (!e.key || e.key === 'ebk_user_token' || e.key === 'ebk_app_settings') location.reload()
}
onMounted(async () => {
    setPage()
    if (!currentToken()) return login()
    void refreshLegacyEntries()
    window.addEventListener('storage', handleStorage)
    window.addEventListener('pageshow', (e) => {
        if (e.persisted) location.reload()
    })
    document.addEventListener('visibilitychange', () => {
        if (document.hidden && JSON.parse(localStorage.ebk_app_settings || '{}').applicationLock) {
            for (const k of [
                'ebk_user_session_token',
                'ebk_user_session_encrypted_token',
                'ebk_user_app_lock_state',
            ])
                sessionStorage.removeItem(k)
            login()
        } else if (!document.hidden && ready.value) load()
    })
    try {
        const u = await api('users/profile/get.json')
        user.value = u.nickname || u.username
        scope.value = 'ebq:' + u.username
        await load()
    } catch (e) {
        error.value = e.message
        busy.value = false
    }
})
const rows = computed(() =>
    data.value.filter((t) => [t.sourceAccountId, t.destinationAccountId].includes(bookId.value)),
)
const annual = computed(() => rows.value.filter((t) => t.day.startsWith(year.value + '-')))
const sum = computed(() => summary(annual.value))
const months = computed(() =>
    Array.from({ length: 12 }, (_, i) => {
        const key = year.value + '-' + String(i + 1).padStart(2, '0')
        return { key, n: i + 1, ...summary(annual.value.filter((t) => t.day.startsWith(key))) }
    }),
)
const peak = computed(() =>
    Math.max(1, ...months.value.flatMap((x) => [Math.abs(x.out), Math.abs(x.income)])),
)
const colors = ['#ff6741', '#ffa637', '#27bc8a', '#89d569', '#468bff', '#9265d7']
const distribution = computed(() => {
    const map = new Map()
    for (const t of annual.value.filter((t) => t.type === kind.value)) {
        const id = book.value?.name === '旅行' ? t.categoryId : t.parentId
        const item = map.get(id) || {
            id,
            name: book.value?.name === '旅行' ? t.category : t.parent,
            value: 0,
        }
        item.value += t.sourceAmount
        map.set(id, item)
    }
    const sorted = [...map.values()].filter((v) => v.value > 0).sort((a, b) => b.value - a.value)
    if (sorted.length > 5)
        sorted.push({ name: '其余分类', value: sorted.splice(5).reduce((a, b) => a + b.value, 0) })
    const total = sorted.reduce((a, b) => a + b.value, 0)
    let acc = 0
    const stops = sorted.map((x, i) => {
        x.color = colors[i]
        x.pct = (x.value * 100) / total
        const start = acc
        acc += x.pct
        return x.color + ' ' + start + '% ' + acc + '%'
    })
    return { sorted, total, fill: stops.length ? 'conic-gradient(' + stops.join(',') + ')' : '#e8edf3' }
})
const inTime = computed(() =>
    filterRows(rows.value, { ...defaults(), from: f.value.from, to: f.value.to }),
)
const cats = computed(
    () =>
        new Map(
            inTime.value.flatMap((t) =>
                t.parentId
                    ? [
                          [t.parentId, t.parent],
                          [t.categoryId, t.parent + ' / ' + t.category],
                      ]
                    : [],
            ),
        ),
)
const tags = computed(
    () =>
        new Map(
            inTime.value.flatMap((t) => (t.tagIds || []).map((id, i) => [id, t.tags.split(' ')[i]])),
        ),
)
const results = computed(() => filterRows(rows.value, f.value))
const stats = computed(() => summary(results.value))
const filterApplied = computed(() => ['tag', 'pic', 'cat', 'min', 'max'].some((k) => f.value[k]))
const summaryFields = computed(() => [
    ['支出', money(stats.value.out)],
    ['收入', money(stats.value.income)],
    ['结余', money(stats.value.net)],
    ['退款', money(stats.value.refund)],
    ['优惠券', '—'],
    ['图片', stats.value.pics + ' 张'],
])
function period(key) {
    range.value = key
    if (key === 'custom') return
    const base =
        key === 'today' ? now : key === 'year' ? now.slice(0, 4) : key === 'month' ? now.slice(0, 7) : ''
    dates(base)
}
function dates(s) {
    f.value.from = s.length === 4 ? s + '-01-01' : s.length === 7 ? s + '-01' : s
    f.value.to =
        s.length === 4
            ? s + '-12-31'
            : s.length === 7
              ? s + '-' + new Date(Date.UTC(+s.slice(0, 4), +s.slice(5), 0)).getUTCDate()
              : s
}
function drill(s, cat = '') {
    reset()
    dates(s)
    range.value = 'custom'
    f.value.cat = cat
    showFilters.value = !!cat
    if (cat) f.value.kind = String(kind.value)
    go('search')
}
function closePhotos() {
    photos.value.forEach((p) => URL.revokeObjectURL(p))
    photos.value = []
    picked.value = null
}
const photoError = ref(false)
async function detail(t) {
    picked.value = t
    photoError.value = false
    dialog.value.showModal()
    for (const p of t.pictures || []) {
        try {
            const url = new URL(p.originalUrl, location.origin)
            if (url.origin !== location.origin) throw Error()
            const r = await fetchLocal(url.pathname + url.search)
            if (!r.ok || !r.headers.get('content-type')?.startsWith('image/')) throw Error()
            const blob = await r.blob()
            if (picked.value?.id !== t.id) return
            photos.value.push(URL.createObjectURL(blob))
        } catch {
            photoError.value = true
        }
    }
}
function originalDay() {
    const start = Date.parse(picked.value.day + 'T00:00:00+08:00') / 1000
    routeOriginal(
        'transaction/list?pageType=0&dateType=255&minTime=' +
            start +
            '&maxTime=' +
            (start + 86399) +
            '&accountIds=' +
            bookId.value,
    )
}
</script>
<template>
    <div v-if="error" class="err">
        {{ error }} <button class="link" @click="retry">重试</button>
        <button class="link" @click="login">登录 / 解锁</button>
    </div>
    <div v-if="busy && !ready" class="blank">正在读取账本…</div>
    <div v-if="ready" :class="['app', page, { collapsed }]">
        <header>
            <button
                class="menu"
                v-if="page === 'home'"
                @click="collapsed = !collapsed"
                aria-label="切换侧栏"
            >
                <PanelLeft :size="18" />
            </button>
            <button v-else class="back" aria-label="返回主页" @click="go('home')">
                <ArrowLeft :size="20" />
            </button>
            <label class="book"
                ><BookOpen :size="18" /><select
                    :value="bookId"
                    @change="choose($event.target.value)"
                    aria-label="账本"
                >
                    <option v-for="a in books" :value="a.id" :key="a.id">{{ a.name }}</option></select
                ><ChevronDown :size="15"
            /></label>
            <strong v-if="page !== 'home'" class="title">{{
                page === 'search' ? '搜索账单' : '快速记账'
            }}</strong>
            <span class="space"></span>
            <button @click="load" title="刷新账单" aria-label="刷新账单">
                <RefreshCw :size="18" :class="{ spin: busy }" />
            </button>
            <nav class="tabs">
                <button
                    v-for="[id, label, icon] in panels"
                    :key="id"
                    :class="{ active: page === id, primary: id === 'add' }"
                    @click="go(id)"
                >
                    <component :is="icon" :size="17" />{{ label }}
                </button>
            </nav>
        </header>
        <aside v-if="page === 'home'">
            <button class="identity" @click="about.showModal()">
                <span class="avatar"><NotebookText :size="25" /></span><b>{{ user }}</b
                ><small>ezBookkeeping</small>
            </button>
            <button class="selected" @click="go('home')"><House />首页</button>
            <button v-for="[id, label, icon] in tools" :key="id" @click="routeOriginal(id)">
                <component :is="icon" />{{ label }}
            </button>
            <button @click="routeOriginal('transaction/list?pageType=0&dateType=0')">
                <SquarePen />手动记账
            </button>
            <button class="about" @click="about.showModal()">关于记账</button>
        </aside>
        <main v-if="page === 'home'" class="dashboard">
            <div class="left">
                <div class="totals">
                    <button
                        class="block"
                        v-for="[key, label, icon, tone] in [
                            ['out', '支出', Receipt, 'red'],
                            ['income', '收入', HandCoins, 'green'],
                            ['net', '结余', PiggyBank, 'sky'],
                        ]"
                        :key="key"
                        @click="openSummary(key)"
                    >
                        <span :class="['badge', tone]"><component :is="icon" :size="16" /></span
                        ><span
                            ><small>{{ label }}</small
                            ><b>{{ money(sum[key]) }}</b></span
                        >
                    </button>
                </div>
                <section class="block chart">
                    <strong>收支分布</strong>
                    <div class="bars">
                        <button
                            v-for="m in months"
                            :key="m.key"
                            @click="drill(m.key)"
                            :title="m.n + '月 · 支出 ' + money(m.out) + '　收入 ' + money(m.income)"
                        >
                            <i
                                v-for="k in ['out', 'income']"
                                :key="k"
                                :class="k === 'out' ? 'red' : 'green'"
                                :style="{
                                    height: m[k] ? Math.max(1, (Math.abs(m[k]) / peak) * 95) + '%' : '0',
                                }"
                            ></i
                            ><small>{{ m.n }}月</small>
                        </button>
                    </div>
                </section>
                <section class="block distribution">
                    <div class="ring" :style="{ background: distribution.fill }">
                        <div>
                            <small>{{ kind === 3 ? '支出' : '收入' }}分布</small
                            ><b>{{ money(distribution.total) }}</b>
                        </div>
                    </div>
                    <div class="legend">
                        <small>{{ distribution.sorted.length ? '前 5 项' : '暂无记录' }}</small>
                        <button
                            v-for="d in distribution.sorted"
                            :key="d.name"
                            @click="drill(String(year), d.id)"
                        >
                            <i :style="{ background: d.color }"></i><span>{{ d.name }}</span
                            ><b>{{ money(d.value) }}</b
                            ><small>{{ d.pct.toFixed(1) }}%</small>
                        </button>
                    </div>
                    <div class="toggle">
                        <button
                            v-for="[k, s] in [
                                [3, '支出'],
                                [2, '收入'],
                            ]"
                            :class="{ on: kind === k }"
                            @click="kind = k"
                        >
                            {{ s }}
                        </button>
                    </div>
                </section>
            </div>
            <div class="right">
                <section class="block calendar">
                    <div class="year">
                        <button aria-label="上一年" @click="year--"><ChevronLeft /></button>
                        <label
                            ><select v-model.number="year" aria-label="年份">
                                <option v-for="y in years" :value="y">{{ y }}年</option></select
                            ><ChevronDown :size="16"
                        /></label>
                        <button aria-label="下一年" @click="year++"><ChevronRight /></button>
                    </div>
                    <div class="months">
                        <button v-for="m in months" :key="m.key" @click="drill(m.key)">
                            <b>{{ m.n }}月</b><span class="out">{{ m.out / 100 }}</span
                            ><span class="in">{{ m.income / 100 }}</span>
                        </button>
                    </div>
                </section>
                <Timeline :rows="annual" @detail="detail" @month="drill" />
            </div>
        </main>
        <main v-if="page === 'search'" class="results">
            <div class="criteria">
                <label
                    ><select v-model="f.kind" aria-label="收支类型">
                        <option value="">全部</option>
                        <option value="3">支出</option>
                        <option value="2">收入</option>
                        <option value="refund">退款</option>
                        <option value="4">转账</option>
                        <option value="1">余额调整</option></select
                    ><ChevronDown
                /></label>
                <button
                    :class="{ link: filterApplied || showFilters }"
                    @click="showFilters = !showFilters"
                >
                    筛选{{ filterApplied ? ' ·' : '' }} <ChevronDown />
                </button>
                <label
                    ><CalendarDays /><select
                        aria-label="时间范围"
                        :value="range"
                        @change="period($event.target.value)"
                    >
                        <option value="all">全部时间</option>
                        <option value="today">今天</option>
                        <option value="month">本月</option>
                        <option value="year">今年</option>
                        <option value="custom">自定时间</option></select
                    ><ChevronDown
                /></label>
            </div>
            <div v-if="range === 'custom'" class="dates">
                <input type="date" aria-label="开始日期" v-model="f.from" />至<input
                    type="date"
                    aria-label="截止日期"
                    v-model="f.to"
                /><button class="link" @click="period('all')">清除</button>
            </div>
            <label class="query"
                ><Search :size="17" /><input
                    v-model="f.q"
                    ref="qbox"
                    placeholder="搜索：分类、备注、金额、标签"
                    type="search" /><button @click="showFilters = !showFilters" aria-label="展开筛选">
                    <SlidersHorizontal :size="17" /></button
            ></label>
            <div class="filters block" v-if="showFilters">
                <select aria-label="分类" v-model="f.cat">
                    <option value="">全部分类</option>
                    <option v-for="[id, n] in cats" :value="id" :key="id">{{ n }}</option>
                </select>
                <select aria-label="标签" v-model="f.tag">
                    <option value="">全部标签</option>
                    <option v-for="[id, n] in tags" :value="id" :key="id">{{ n }}</option>
                </select>
                <input type="number" min="0" placeholder="最低金额" v-model="f.min" /><input
                    type="number"
                    min="0"
                    placeholder="最高金额"
                    v-model="f.max"
                />
                <label><input type="checkbox" v-model="f.pic" />有图片</label
                ><button class="link" @click="reset">重置筛选</button>
            </div>
            <section class="block report">
                <div>
                    <strong>搜索汇总</strong
                    ><button @click="reverse = !reverse">
                        共 {{ results.length }} 笔
                        <component :is="reverse ? ArrowUpWideNarrow : ArrowDownWideNarrow" :size="17" />
                    </button>
                </div>
                <div>
                    <span
                        v-for="[key, v] in summaryFields"
                        :key="key"
                        :title="
                            key === '优惠券'
                                ? '原账本没有独立优惠券字段'
                                : key === '支出'
                                  ? '已冲减退款'
                                  : ''
                        "
                        ><small>{{ key }}</small
                        ><b>{{ v }}</b></span
                    >
                </div>
            </section>
            <Timeline
                :rows="results"
                :reverse="reverse"
                @detail="detail"
                @month="focusMonth"
            />
        </main>
        <Composer
            ref="composer"
            v-show="page === 'add'"
            :active="page === 'add'"
            :book="book"
            :scope="scope"
            :recent="rows.slice(0, 3)"
            @book="choose"
            @update="load"
            @detail="detail"
            @search="allTransactions"
        />
        <dialog ref="dialog" @close="closePhotos" @click.self="dialog.close()">
            <div v-if="picked" class="detail">
                <div>
                    <strong>交易详情</strong
                    ><button aria-label="关闭" @click="dialog.close()"><X /></button>
                </div>
                <h2>{{ picked.parent }} / {{ picked.category }}</h2>
                <b>¥ {{ money(picked.sourceAmount) }}</b>
                <p>
                    {{ book.name }} · {{ picked.day }}
                    {{ new Date((picked.time + 28800) * 1000).toISOString().slice(11, 16) }}　{{
                        picked.tags
                    }}
                </p>
                <p>{{ picked.comment }}</p>
                <small v-if="picked.pictures?.length"
                    ><Paperclip :size="15" /> {{ picked.pictures.length }} 张附件</small
                >
                <p v-if="photoError">部分图片读取失败，可在原版查看。</p>
                <img v-for="src in photos" :key="src" :src="src" alt="交易附件" />
                <button class="link" @click="originalDay">
                    在原版查看当天交易 <ChevronRight :size="14" />
                </button>
            </div>
        </dialog>
        <dialog ref="about">
            <div class="detail">
                <div>
                    <strong>快捷记账</strong><button @click="about.close()"><X /></button>
                </div>
                <p>ezBookkeeping · 个人版 1.0</p>
                <p>西文与数字使用 Inter Variable，中文优先使用小米 MiSans。</p>
                <p>文字和必要的票据识别结果会发送给配置的 AI。原图仅保存在当前记账服务。</p>
                <a href="/quick/fonts/Inter-OFL.txt">Inter 字体许可</a>
            </div>
        </dialog>
    </div>
</template>
