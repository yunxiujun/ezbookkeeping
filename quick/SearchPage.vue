<script setup>
import { computed, ref, watch, nextTick } from 'vue'
import {
    Search,
    SlidersHorizontal,
    ArrowUpNarrowWide,
    ArrowDownWideNarrow,
    X,
    Image,
    Undo2,
    ArrowLeft,
    Check,
    ChevronDown,
} from 'lucide-vue-next'
import { filterRows, money, summary } from './ledger'
import { queryDefaults, kinds, bounds, facets } from './explore'
import ScopeBar from './ScopeBar.vue'
import Timeline from './Timeline.vue'

const props = defineProps({ rows: Array, book: Object, books: Array, tags: Array, origin: String })
const f = defineModel({ required: true })
const emit = defineEmits(['account', 'detail', 'back'])
const order = defineModel('order', { default: 'newest' })
const modal = ref(),
    input = ref()
const draft = ref(queryDefaults())
const within = computed(() => filterRows(props.rows, { from: f.value.from, to: f.value.to }))
const choices = computed(() => facets(within.value, props.tags))
const results = computed(() => filterRows(within.value, f.value))
const totals = computed(() => summary(results.value))
const draftCount = computed(() => filterRows(within.value, draft.value).length)
const amountError = computed(() => {
    const { min, max } = draft.value
    if ([min, max].some((v) => v !== '' && !/^\d{1,9}(\.\d{1,2})?$/.test(v)))
        return '请输入非负金额，最多保留两位小数'
    if (max !== '' && Number(max) < Number(min)) return '最高金额不能低于最低金额'
    return ''
})
watch(
    choices,
    ({ categories, tags }) => {
        f.value.cats = f.value.cats.filter((id) => categories.has(id))
        f.value.tags = f.value.tags.filter((id) => tags.has(id))
    },
    { immediate: true },
)
const conditions = computed(() => {
    const { cats, tags, image, min, max } = f.value
    const items = [
        ...cats.map((id) => ['cats', id, choices.value.categories.get(id)]),
        ...tags.map((id) => ['tags', id, '# ' + choices.value.tags.get(id)]),
    ]
    if (min !== '' || max !== '')
        items.push([
            'amount',
            '',
            min !== '' && max !== '' ? '¥' + min + ' – ' + max : min !== '' ? '≥ ¥' + min : '≤ ¥' + max,
        ])
    if (image) items.push(['image', '', image === 'yes' ? '有图片' : '无图片'])
    if (f.value.weekday != null) items.push(['weekday', '', '周' + '一二三四五六日'[f.value.weekday]])
    return items
})
const kindName = computed(() => kinds.find(([id]) => id === f.value.kind)?.[1])
function remove(key, id) {
    if (key === 'weekday') f.value.weekday = null
    else if (key === 'amount') f.value.min = f.value.max = ''
    else if (key === 'image') f.value.image = ''
    else f.value[key] = f.value[key].filter((v) => v !== id)
}
function resetDraft() {
    const { q, from, to } = f.value
    draft.value = { ...queryDefaults(), q, from, to }
}
function open() {
    draft.value = { ...f.value, cats: [...f.value.cats], tags: [...f.value.tags] }
    modal.value.showModal()
    modal.value.querySelector('.sheet-content').scrollTop = 0
}
function submit() {
    if (amountError.value) return
    f.value = draft.value
    modal.value.close()
}
function toggle(key, id, excluded = []) {
    const list = draft.value[key]
    draft.value[key] = list.includes(id)
        ? list.filter((v) => v !== id)
        : [...list.filter((v) => !excluded.includes(v)), id]
}
function setPeriod(range) {
    Object.assign(f.value, range)
    window.scrollTo(0, 0)
}
function reset() {
    f.value = queryDefaults()
    order.value = 'newest'
    window.scrollTo(0, 0)
}
function focus() {
    nextTick(() => input.value?.focus({ preventScroll: true }))
}
function clearQuery() {
    f.value.q = ''
    focus()
}
defineExpose({ focus })
</script>
<template>
    <main class="workspace search-page">
        <button v-if="origin" class="origin-link" @click="emit('back')">
            <ArrowLeft :size="15" />返回{{ origin }}
        </button>
        <section class="query-panel">
            <ScopeBar
                :book="book"
                :books="books"
                :range="f"
                :earliest="rows.at(-1)?.day"
                @period="setPeriod"
                @account="emit('account', $event)"
            >
                <template #prefix>
                    <div class="search-input">
                        <Search :size="18" />
                        <input
                            ref="input"
                            type="search"
                            aria-label="搜索账单"
                            v-model="f.q"
                            placeholder="搜索分类、备注、金额、标签"
                            enterkeyhint="search"
                            @keydown.enter="$event.target.blur()"
                        />
                        <button v-if="f.q" aria-label="清除关键词" @click="clearQuery">
                            <X :size="16" />
                        </button>
                    </div>
                </template>
                <button
                    class="filter-trigger"
                    @click="open"
                    :class="{ applied: conditions.length }"
                    aria-haspopup="dialog"
                >
                    <SlidersHorizontal :size="16" />筛选
                    <b v-if="conditions.length">{{ conditions.length }}</b>
                </button>
            </ScopeBar>
            <div class="chips" v-if="conditions.length || ['4', '1'].includes(f.kind)">
                <button v-if="f.kind" @click="f.kind = ''">{{ kindName }} <X :size="13" /></button>
                <button v-for="[key, id, label] in conditions" :key="key + id" @click="remove(key, id)">
                    {{ label }} <X :size="13" />
                </button>
                <button class="reset-link" @click="reset">清空条件</button>
            </div>
            <div class="search-sums">
                <div
                    v-for="[key, label] in [
                        ['out', '支出'],
                        ['income', '收入'],
                        ['net', '结余'],
                    ]"
                    :key="key"
                >
                    <small>{{ label }}</small
                    ><b :class="{ out: key === 'out', in: key === 'income' }">{{
                        money(totals[key])
                    }}</b>
                </div>
                <div class="minor-stats">
                    <span><Undo2 :size="14" />退款 {{ money(totals.refund) }}</span>
                    <span><Image :size="14" />图片 {{ totals.pics }} 张</span>
                </div>
            </div>
        </section>
        <div class="list-heading">
            <div class="kind-tabs">
                <button
                    v-for="[id, label] in kinds.slice(0, 4)"
                    :key="id"
                    :aria-pressed="id === f.kind"
                    @click="f.kind = id"
                >
                    {{ label }}
                </button>
            </div>
            <div class="sort-toggle">
                <span>共 {{ results.length }} 笔</span>
                <label>
                    <component
                        :is="
                            ['oldest', 'lowest'].includes(order)
                                ? ArrowUpNarrowWide
                                : ArrowDownWideNarrow
                        "
                        :size="16"
                    />
                    <select aria-label="账单排序" v-model="order">
                        <option value="newest">时间从新到旧</option>
                        <option value="oldest">时间从旧到新</option>
                        <option value="highest">金额从高到低</option>
                        <option value="lowest">金额从低到高</option>
                    </select>
                    <ChevronDown :size="14" />
                </label>
            </div>
        </div>
        <Timeline
            :rows="results"
            :show-account="book.id === '*'"
            :order="order"
            @detail="(t, a) => emit('detail', t, a)"
            @month="setPeriod(bounds($event))"
        />
        <button v-if="!results.length" class="no-results-reset" @click="reset">重置搜索</button>
        <dialog ref="modal" class="sheet filter-sheet" @click.self="modal.close()" aria-label="筛选账单">
            <form class="sheet-inner" @submit.prevent="submit">
                <header>
                    <strong>筛选账单</strong
                    ><button type="button" aria-label="关闭" @click="modal.close()">
                        <X :size="19" />
                    </button>
                </header>
                <div class="sheet-content">
                    <strong>收支类型</strong>
                    <div class="picks kind-options">
                        <button
                            type="button"
                            v-for="[id, label] in kinds"
                            :key="id"
                            @click="draft.kind = id"
                            :aria-pressed="draft.kind === id"
                        >
                            {{ label }}
                        </button>
                    </div>
                    <strong>金额范围</strong>
                    <div class="amount-pair">
                        <label
                            >¥<input
                                v-model.trim="draft.min"
                                aria-label="最低金额"
                                placeholder="最低金额"
                                inputmode="decimal"
                        /></label>
                        至
                        <label
                            >¥<input
                                v-model.trim="draft.max"
                                aria-label="最高金额"
                                placeholder="最高金额"
                                inputmode="decimal"
                        /></label>
                    </div>
                    <p class="out" role="alert" v-if="amountError">{{ amountError }}</p>
                    <strong>图片附件</strong>
                    <div class="picks">
                        <button
                            type="button"
                            v-for="[id, label] in [
                                ['', '不限'],
                                ['yes', '有图片'],
                                ['no', '无图片'],
                            ]"
                            :key="id"
                            @click="draft.image = id"
                            :aria-pressed="draft.image === id"
                        >
                            {{ label }}
                        </button>
                    </div>
                    <template v-if="choices.groups.size">
                        <strong>交易分类 <small>可多选</small></strong>
                        <div class="category-options">
                            <details
                                v-for="[parent, children] in choices.groups"
                                :key="parent"
                                :open="draft.cats.some((id) => children.has(id))"
                            >
                                <summary>
                                    <span>{{ choices.categories.get(parent) }}</span>
                                    <small>{{
                                        draft.cats.includes(parent)
                                            ? '全部已选'
                                            : draft.cats.filter((id) => children.has(id)).length +
                                              ' / ' +
                                              children.size
                                    }}</small>
                                    <ChevronDown :size="15" />
                                </summary>
                                <div class="picks">
                                    <button
                                        type="button"
                                        :aria-pressed="draft.cats.includes(parent)"
                                        @click="toggle('cats', parent, [...children.keys()])"
                                    >
                                        全部{{ choices.categories.get(parent) }}
                                    </button>
                                    <button
                                        v-for="[id, name] in children"
                                        type="button"
                                        :key="id"
                                        @click="toggle('cats', id, [parent])"
                                        :aria-pressed="draft.cats.includes(id)"
                                    >
                                        {{ name }}
                                    </button>
                                </div>
                            </details>
                        </div>
                    </template>
                    <template v-if="choices.tags.size">
                        <strong>标签 <small>可多选</small></strong>
                        <div class="picks">
                            <button
                                v-for="[id, name] in choices.tags"
                                :key="id"
                                type="button"
                                :aria-pressed="draft.tags.includes(id)"
                                @click="toggle('tags', id)"
                            >
                                {{ name }}
                            </button>
                        </div>
                    </template>
                </div>
                <div class="sheet-actions">
                    <button type="button" @click="resetDraft">重置筛选</button>
                    <button type="submit" class="confirm" :disabled="!!amountError">
                        <Check :size="16" />查看 {{ draftCount }} 笔
                    </button>
                </div>
            </form>
        </dialog>
    </main>
</template>
