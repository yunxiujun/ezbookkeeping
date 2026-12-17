<script setup>
import { ref, computed, onMounted, nextTick } from 'vue'
import {
    RefreshCw,
    ChevronLeft,
    ChevronRight,
    ChevronDown,
    Receipt,
    HandCoins,
    PiggyBank,
    SlidersHorizontal,
    ArrowLeft,
} from 'lucide-vue-next'
import { currentToken, api, date, summary, money } from './ledger'
import { desktopEntry, refreshLegacyEntries } from './entry'
import Distribution from './Distribution.vue'
import Timeline from './Timeline.vue'
import Composer from './Composer.vue'
import {
    routes,
    isPage,
    insights,
    isWorkspace,
    desktopSection,
    mcpPage,
    settingsTabs,
} from './navigation'
import McpSettings from './McpSettings.vue'
import NativeWorkspace from './NativeWorkspace.vue'
import { queryDefaults, scopedRows, bounds, allAccount } from './explore'
import SearchPage from './SearchPage.vue'
import Insights from './Insights.vue'
import Accounts from './Accounts.vue'
import AppFrame from './AppFrame.vue'
import Glyph from './Glyph.vue'
import BookPicker from './BookPicker.vue'
import TransactionDialog from './TransactionDialog.vue'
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
    categoryTree = ref({}),
    allTags = ref([]),
    toast = ref(''),
    dialog = ref()
const book = computed(() => books.value.find((x) => x.id === bookId.value))
const now = date(Date.now() / 1000)
const year = ref(+now.slice(0, 4)),
    kind = ref(3)
const years = computed(() =>
    Array.from(
        new Set([year.value, +now.slice(0, 4), ...data.value.map((t) => +t.day.slice(0, 4))]),
    ).sort((a, b) => b - a),
)
// Browsing all accounts must never change the posting target of the composer.
const browseId = ref(null)
const browseBook = computed(() =>
    browseId.value === '*' ? allAccount : books.value.find((b) => b.id === browseId.value) || book.value,
)
const f = ref(queryDefaults())
const order = ref('newest')
const workspace = ref()
const section = ref(null)
const returnPage = ref('home')
const embedded = computed(() => isWorkspace(page.value))
const settings = computed(() => section.value?.active === 'settings/preferences')
let returnScroll = 0
const search = ref()
const origin = ref('')
const chartRange = ref(bounds(String(year.value)))
const chartKind = ref('3')
const pageTitle = (id) => routes.find(([key]) => key === id)?.[1]
function explore(id) {
    if (id === '*' || books.value.some((b) => b.id === id)) browseId.value = id
}
function openSearch(filters = {}, account = browseBook.value.id) {
    origin.value = page.value
    explore(account)
    f.value = { ...queryDefaults(), ...filters }
    go('search')
}
function navigate(id) {
    if (isPage(id) && !embedded.value) origin.value = ''
    if (isPage(id)) go(id)
    else routeOriginal(id)
}
function showChart(id) {
    chartRange.value = bounds(String(year.value))
    chartKind.value = String(kind.value)
    go(id)
}
function setPage() {
    // WebView shortcuts and browser Back can also change the outer fragment.
    if (workspace.value?.editing()) {
        history.replaceState(history.state, '', '#' + page.value)
        notify('请先完成或关闭当前对话框')
        return
    }
    const id = location.hash.slice(1)
    const next = isPage(id) || isWorkspace(id) ? id : 'home'
    const leaving = embedded.value && isPage(next)
    if (!embedded.value && isWorkspace(next)) {
        returnPage.value = page.value
        returnScroll = window.scrollY
    }
    page.value = next
    section.value = embedded.value ? desktopSection('#/' + next) : null
    if (innerWidth <= 1000) collapsed.value = false
    document.title = (section.value?.title || pageTitle(page.value)) + ' · 快捷记账'
    nextTick(() => window.scrollTo(0, leaving && returnPage.value === next ? returnScroll : 0))
    if (leaving) void load()
    if (page.value === 'search' && innerWidth > 720) nextTick(() => search.value?.focus())
}
window.addEventListener('hashchange', setPage)
function go(p) {
    if (workspace.value?.editing()) return notify('请先完成或关闭当前对话框')
    if (page.value === p && p === 'add') composer.value?.focus()
    if (page.value === p && embedded.value) workspace.value?.reset()
    location.hash = p
}
function login() {
    sessionStorage.setItem(
        'quick-target',
        embedded.value && page.value !== mcpPage ? returnPage.value : page.value,
    )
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
    browseId.value = null
    if (page.value === 'add') composer.value?.focus()
}
function openSummary(key) {
    openSearch({
        ...bounds(String(year.value)),
        kind: key === 'out' ? '3' : key === 'income' ? '2' : '',
    })
}
function drill(key, category) {
    openSearch({ ...bounds(key), ...(category ? { cats: [category], kind: String(kind.value) } : {}) })
}
function routeOriginal(p) {
    if (isWorkspace(p)) go(p)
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
            .flatMap((x) =>
                x.subAccounts?.length ? x.subAccounts.map((b) => ({ ...b, category: x.category })) : [x],
            )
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
        categoryTree.value = c
        allTags.value = t
        books.value = list
        const preferred = bookId.value || localStorage.getItem(scope.value + ':book')
        if (!list.length) throw Error('还没有可用的人民币账本')
        bookId.value = (
            list.find((x) => x.id === preferred) ||
            list.find((x) => x.name === '大额支出') ||
            list[0]
        ).id
        const names = new Map(list.map((b) => [b.id, b.name]))
        if (browseId.value && browseId.value !== '*' && !names.has(browseId.value)) browseId.value = null
        data.value = items
            .map((r) => ({
                ...r,
                ...(cats.get(r.categoryId) || {
                    category: r.type === 1 ? '余额调整' : r.type === 4 ? '转账' : '未分类',
                }),
                accountName: [names.get(r.sourceAccountId), names.get(r.destinationAccountId)]
                    .filter(Boolean)
                    .join(' → '),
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
    if (!e.key || e.key === 'ebk_user_token' || (e.key === 'ebk_app_settings' && !currentToken()))
        location.reload()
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
const rows = computed(() => scopedRows(data.value, browseBook.value.id, books.value))
const recent = computed(() => scopedRows(data.value, bookId.value, books.value).slice(0, 3))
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
let toastTimer
function notify(text) {
    clearTimeout(toastTimer)
    toast.value = text
    toastTimer = setTimeout(() => (toast.value = ''), 2800)
}
function detail(t, action) {
    dialog.value.open(t, action)
}
async function receipt(id) {
    let t = data.value.find((r) => r.id === id)
    if (!t) {
        await load()
        t = data.value.find((r) => r.id === id)
    }
    if (t) detail(t)
    else notify('未找到这笔记录，请刷新后核对')
}
async function updated(id, action) {
    if (id) notify(action === 'deleted' ? '交易已删除' : '修改已保存')
    await load()
    if (id) {
        const current = data.value.find((r) => r.id === id)
        composer.value?.syncReceipt(
            id,
            action,
            current,
            books.value.find((b) => b.id === current?.sourceAccountId),
        )
    }
}
function originalDay(t) {
    const start = Date.parse(t.day + 'T00:00:00+08:00') / 1000
    routeOriginal(
        'transaction/list?pageType=0&dateType=255&minTime=' +
            start +
            '&maxTime=' +
            (start + 86399) +
            '&accountIds=' +
            t.sourceAccountId,
    )
}
</script>
<template>
    <div v-if="toast" class="toast" :class="{ 'mc-toast': page === mcpPage }" role="status">
        {{ toast }}
    </div>
    <div v-if="error" class="err">
        {{ error }} <button class="link" @click="retry">重试</button>
        <button class="link" @click="login">登录 / 解锁</button>
    </div>
    <div v-if="busy && !ready" class="blank">正在读取账本…</div>
    <div v-if="ready" :class="['app', embedded ? 'native-page' : page, { collapsed, settings }]">
        <AppFrame
            v-model:collapsed="collapsed"
            :active="section?.active || page"
            :user="user"
            @go="navigate"
            @toggle="workspace?.close()"
        >
            <template #title>
                <BookPicker
                    v-if="page === 'home'"
                    :book="browseBook"
                    :books="[allAccount, ...books]"
                    @choose="explore"
                />
                <strong v-else-if="page === 'add'" class="title">快速记账</strong>
                <strong v-else class="ebq-heading">{{
                    section?.title || (page === 'search' ? '搜索账单' : pageTitle(page))
                }}</strong>
            </template>
            <template v-if="embedded">
                <button
                    class="ebq-back"
                    :aria-label="'返回' + pageTitle(returnPage)"
                    @click="go(returnPage)"
                >
                    <ArrowLeft :size="18" /><span>返回{{ pageTitle(returnPage) }}</span>
                </button>
                <button
                    v-if="page !== mcpPage"
                    class="ebq-options"
                    :aria-label="section.context"
                    :aria-expanded="workspace?.open"
                    @click="workspace?.toggle()"
                >
                    <SlidersHorizontal :size="17" /><span>{{ section.context }}</span>
                </button>
            </template>
            <button v-else @click="load" title="刷新账单" aria-label="刷新账单">
                <RefreshCw :size="18" :class="{ spin: busy }" />
            </button>
        </AppFrame>
        <nav v-if="settings" class="settings-tabs" aria-label="设置导航">
            <button
                v-for="[id, label] in settingsTabs"
                :key="id"
                @click="go(id)"
                :aria-current="section.path === id ? 'page' : undefined"
            >
                {{ label }}
            </button>
        </nav>
        <McpSettings v-if="page === mcpPage" @notify="notify" />
        <NativeWorkspace
            v-else-if="embedded"
            ref="workspace"
            :route="page"
            :title="section.title"
            @section="section = $event"
            @login="login"
            @home="go('home')"
        />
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
                        <span :class="['badge', tone]"
                            ><Glyph :icon="icon" :name="key" :size="26" /></span
                        ><span
                            ><small>{{ label }}</small
                            ><b>{{ money(sum[key]) }}</b></span
                        >
                    </button>
                </div>
                <div class="mobile-insights">
                    <button v-for="[id, label, icon] in insights" :key="id" @click="showChart(id)">
                        <component :is="icon" :size="17" />{{ label }}<ChevronRight :size="14" />
                    </button>
                </div>
                <section class="block chart">
                    <button class="chart-link" @click="showChart('trends')">
                        <strong>收支分布</strong><ChevronRight :size="15" />
                    </button>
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
                <Distribution
                    v-model:kind="kind"
                    :rows="annual"
                    :level="browseBook.name === '旅行' ? 'leaf' : 'group'"
                    @analysis="showChart('breakdown')"
                    @drill="(cats) => openSearch({ ...bounds(String(year)), kind: String(kind), cats })"
                />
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
                <Timeline
                    :rows="annual"
                    :show-account="browseBook.id === '*'"
                    @detail="detail"
                    @month="drill"
                />
            </div>
        </main>
        <SearchPage
            v-show="page === 'search'"
            v-if="page === 'search' || (embedded && returnPage === 'search')"
            ref="search"
            v-model="f"
            v-model:order="order"
            :book="browseBook"
            :books="books"
            :rows="rows"
            :tags="allTags"
            :origin="pageTitle(origin)"
            @account="explore"
            @detail="detail"
            @back="go(origin)"
        />
        <KeepAlive>
            <Insights
                v-if="page === 'trends' || page === 'breakdown'"
                :page="page"
                :book="browseBook"
                :books="books"
                :rows="rows"
                v-model:range="chartRange"
                v-model:kind="chartKind"
                @go="go"
                @account="explore"
                @detail="detail"
                @drill="openSearch"
            />
        </KeepAlive>
        <Accounts
            v-if="page === 'accounts'"
            :books="books"
            :rows="data"
            @search="openSearch({}, $event)"
            @manage="routeOriginal('account/list')"
        />
        <Composer
            ref="composer"
            v-show="page === 'add'"
            :active="page === 'add'"
            :book="book"
            :books="books"
            @receipt="receipt"
            :scope="scope"
            :recent="recent"
            @book="choose"
            @update="load"
            @detail="detail"
            @search="openSearch({}, bookId)"
        />
        <TransactionDialog
            ref="dialog"
            :books="books"
            :categories="categoryTree"
            :tags="allTags"
            @refresh="updated"
            @original="originalDay"
        />
    </div>
</template>
