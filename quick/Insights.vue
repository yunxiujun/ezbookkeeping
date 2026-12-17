<script setup>
import { computed, ref, watch } from 'vue'
import { ArrowUpRight, ChevronRight, ChevronDown, ChartNoAxesCombined, ChartPie } from 'lucide-vue-next'
import { money, filterRows, mondayIndex } from './ledger'
import { categoryTotals, series, daysBetween, elapsedDays, rangeLabel } from './explore'
import ScopeBar from './ScopeBar.vue'
const props = defineProps({ page: String, rows: Array, books: Array, book: Object })
const emit = defineEmits(['account', 'detail', 'drill', 'go'])
const range = defineModel('range', { required: true })
const kind = defineModel('kind', { required: true })
const category = computed(() => props.page === 'breakdown')
const level = ref(props.book.name === '旅行' ? 'leaf' : 'group'),
    selected = ref(''),
    expanded = ref(''),
    preference = ref('')
const type = computed(() => (kind.value === '3' ? '支出' : '收入'))
const rows = computed(() => filterRows(props.rows, { ...range.value, kind: kind.value }))
const sorted = computed(() =>
    rows.value.filter((t) => t.sourceAmount > 0).sort((a, b) => b.sourceAmount - a.sourceAmount),
)
const total = computed(() => rows.value.reduce((s, t) => s + t.sourceAmount, 0))
const average = computed(() => Math.round(total.value / elapsedDays(rows.value, range.value)))
const days = computed(() =>
    range.value.from
        ? daysBetween(range.value.from, range.value.to)
        : rows.value.length
          ? daysBetween(rows.value.at(-1).day, rows.value[0].day)
          : 1,
)
const units = computed(() =>
    [
        ['day', '日', 93],
        ['week', '周', 550],
        ['month', '月', 2922],
        ['year', '年', Infinity],
    ].filter((u) => days.value <= u[2] && (u[0] !== 'year' || days.value > 366)),
)
const unit = computed(() =>
    units.value.some(([key]) => key === preference.value)
        ? preference.value
        : days.value <= 31
          ? 'day'
          : days.value <= 93
            ? 'week'
            : days.value <= 1096
              ? 'month'
              : 'year',
)
const points = computed(() => series(rows.value, range.value, unit.value))
const weekdays = computed(() => {
    const list = Array.from('一二三四五六日', (d) => ({ label: '周' + d, value: 0, count: 0 }))
    for (const row of rows.value) {
        const d = list[mondayIndex(row.day)]
        d.value += row.sourceAmount
        d.count++
    }
    return list
})
const weekPeak = computed(() => Math.max(1, ...weekdays.value.map((g) => Math.abs(g.value))))
const groups = computed(() => categoryTotals(rows.value, level.value))
const parts = computed(() =>
    categoryTotals(
        rows.value.filter((t) => t.parentId === expanded.value),
        'leaf',
    ),
)
const palette = [
    '#397feb',
    '#f4a340',
    '#16b295',
    '#8b72df',
    '#ee7075',
    '#58b9dc',
    '#ec8c51',
    '#90be51',
    '#b379bf',
    '#4e88aa',
]
const segments = computed(() => {
    let start = 0
    return groups.value.map((g, i) => {
        const arc = { ...g, start, color: palette[i % palette.length] }
        start += g.pct
        return arc
    })
})
const active = computed(() => segments.value.find((g) => g.id === selected.value))
const context = computed(() => points.value.find((p) => p.from === selected.value))
const axis = computed(() => {
    const values = points.value.map((p) => p.value)
    const max = Math.max(0, ...values),
        min = Math.min(0, ...values)
    const rough = Math.max(1, (max - min) / 4)
    const base = 10 ** Math.floor(Math.log10(rough))
    const step = [1, 2, 2.5, 5, 10].map((x) => Math.ceil(x * base)).find((x) => x >= rough)
    const high = Math.ceil(max / step) * step || (min ? 0 : step * 4),
        low = Math.floor(min / step) * step
    const lines = Array.from({ length: Math.round((high - low) / step) + 1 }, (_, i) => high - step * i)
    return { lines, height: high - low, zero: (high / (high - low)) * 100 }
})
function tick(value) {
    const yuan = value / 100
    return Math.abs(yuan) >= 10000 ? Number((yuan / 10000).toFixed(2)) + '万' : String(yuan)
}
function drill(span = range.value, id) {
    emit('drill', { from: span.from, to: span.to, kind: kind.value, cats: id ? [id] : [] })
}
function changePeriod(next) {
    range.value = next
    preference.value = ''
}
watch([() => props.page, () => props.book.id, level, kind, range, unit], () => {
    selected.value = expanded.value = ''
})
</script>
<template>
    <main class="workspace insights" :class="{ earnings: kind === '2' }">
        <ScopeBar
            :book="book"
            :books="books"
            :range="range"
            :earliest="props.rows.at(-1)?.day"
            @period="changePeriod"
            @account="emit('account', $event)"
        >
            <div class="switcher">
                <button
                    v-for="[id, name] in [
                        ['3', '支出'],
                        ['2', '收入'],
                    ]"
                    :key="id"
                    :aria-pressed="kind === id"
                    @click="kind = id"
                >
                    {{ name }}
                </button>
            </div>
        </ScopeBar>
        <div class="analysis-grid">
            <section class="spread">
                <div class="chart-heading">
                    <button class="amount-head" @click="drill()">
                        <small>总{{ type }} · {{ rows.length }} 笔 <ArrowUpRight :size="14" /></small>
                        <b>¥{{ money(total) }}</b>
                    </button>
                    <div v-if="category" class="switcher">
                        <button
                            v-for="[id, name] in [
                                ['group', '一级'],
                                ['leaf', '二级'],
                            ]"
                            :key="id"
                            :aria-pressed="level === id"
                            @click="level = id"
                        >
                            {{ name }}
                        </button>
                    </div>
                    <div v-else class="switcher">
                        <button
                            v-for="[id, name] in units"
                            :key="id"
                            :aria-pressed="unit === id"
                            @click="preference = id"
                        >
                            {{ name }}
                        </button>
                    </div>
                </div>
                <div class="empty-chart" v-if="!rows.length">这段时间没有{{ type }}记录</div>
                <template v-else-if="!category">
                    <div class="point-summary" aria-live="polite">
                        <template v-if="context"
                            >{{ rangeLabel(context) }} · {{ context.count }} 笔 · ¥{{
                                money(context.value)
                            }}</template
                        >
                        <template v-else
                            >日均 ¥{{ money(average) }}
                            <span v-if="sorted.length"
                                >单笔最高 ¥{{ money(sorted[0].sourceAmount) }}</span
                            ></template
                        >
                    </div>
                    <div class="plot">
                        <div class="ticks">
                            <span v-for="v in axis.lines" :key="v">{{ tick(v) }}</span>
                        </div>
                        <div class="plot-window" :key="unit + range.from + range.to">
                            <div
                                class="plot-canvas"
                                :style="{ minWidth: points.length * (unit === 'day' ? 15 : 26) + 'px' }"
                            >
                                <div class="grid-lines">
                                    <i v-for="v in axis.lines" :key="v" :class="{ zero: !v }"></i>
                                </div>
                                <button
                                    class="period-bar"
                                    v-for="(p, i) in points"
                                    :key="p.from"
                                    :disabled="!p.count"
                                    :aria-label="
                                        rangeLabel(p) + '，' + p.count + '笔，' + money(p.value) + '元'
                                    "
                                    @mouseenter="selected = p.from"
                                    @mouseleave="selected = ''"
                                    @focus="selected = p.from"
                                    @blur="selected = ''"
                                    @click="drill(p)"
                                >
                                    <i
                                        :class="{ negative: p.value < 0 }"
                                        :style="{
                                            top:
                                                axis.zero -
                                                (Math.max(0, p.value) / axis.height) * 100 +
                                                '%',
                                            height: (Math.abs(p.value) / axis.height) * 100 + '%',
                                            minHeight: p.count ? '2px' : '0',
                                        }"
                                    ></i>
                                    <small
                                        v-if="
                                            i % Math.ceil(points.length / 9) === 0 || points.length <= 12
                                        "
                                        >{{ p.label }}</small
                                    >
                                </button>
                            </div>
                        </div>
                    </div>
                </template>
                <template v-else>
                    <div class="donut-view">
                        <div class="donut">
                            <svg viewBox="0 0 120 120" aria-label="分类占比">
                                <circle
                                    cx="60"
                                    cy="60"
                                    r="51"
                                    fill="none"
                                    stroke="#edf1f7"
                                    stroke-width="13"
                                />
                                <template v-for="g in segments" :key="g.id">
                                    <circle
                                        v-if="g.pct > 0"
                                        cx="60"
                                        cy="60"
                                        r="51"
                                        pathLength="100"
                                        fill="none"
                                        transform="rotate(-90 60 60)"
                                        :stroke="g.color"
                                        :stroke-dasharray="g.pct + ' ' + (100 - g.pct)"
                                        :stroke-dashoffset="-g.start"
                                        :class="{ faded: selected && g.id !== selected }"
                                        :stroke-width="g.id === selected ? 16 : 13"
                                        @mouseenter="selected = g.id"
                                        @mouseleave="selected = ''"
                                        @click="drill(range, g.id)"
                                    />
                                </template>
                            </svg>
                            <div>
                                <small>{{ active?.name || '全部分类' }}</small>
                                <b>{{ active ? active.pct.toFixed(1) + '%' : groups.length + ' 类' }}</b>
                            </div>
                        </div>
                        <div class="donut-key">
                            <small>占比前五</small>
                            <button
                                v-for="g in segments.filter((g) => g.pct > 0).slice(0, 5)"
                                :key="g.id"
                                @click="drill(range, g.id)"
                                @mouseenter="selected = g.id"
                                @mouseleave="selected = ''"
                            >
                                <i :style="{ background: g.color }"></i><span>{{ g.name }}</span
                                ><b>{{ g.pct.toFixed(1) }}%</b>
                            </button>
                            <small v-if="!segments.some((g) => g.pct)">暂无正额分类</small>
                        </div>
                    </div>
                    <small v-if="segments.some((g) => g.value < 0)"
                        >退款已冲减支出。占比按净额为正的分类计算。</small
                    >
                </template>
                <button class="related" @click="emit('go', category ? 'trends' : 'breakdown')">
                    <component :is="category ? ChartNoAxesCombined : ChartPie" :size="16" />
                    {{ category ? '消费趋势' : '分类分析' }}<ChevronRight :size="15" />
                </button>
            </section>
            <section class="analysis-list" v-if="!category">
                <strong>星期分布</strong>
                <button
                    v-for="(d, weekday) in weekdays"
                    :key="d.label"
                    class="weekday"
                    :disabled="!d.count"
                    :title="d.label + ' · ' + d.count + ' 笔'"
                    @click="emit('drill', { ...range, kind, weekday })"
                >
                    <span>{{ d.label }}</span>
                    <div>
                        <i
                            :class="{ negative: d.value < 0 }"
                            :style="{ width: (Math.abs(d.value) / weekPeak) * 100 + '%' }"
                        ></i>
                    </div>
                    <b>{{ money(d.value) }}</b>
                </button>
            </section>
            <section class="analysis-list category-list" v-else>
                <strong
                    >分类排行 <small>{{ groups.length }} 类</small></strong
                >
                <div v-for="g in segments" :key="g.id" class="rank">
                    <div class="rank-heading">
                        <button
                            class="rank-main"
                            @click="drill(range, g.id)"
                            @mouseenter="selected = g.id"
                            @mouseleave="selected = ''"
                        >
                            <span
                                >{{ g.name }}
                                <small
                                    >{{ g.parent ? g.parent + ' · ' : '' }}{{ g.count }} 笔</small
                                ></span
                            >
                            <b>{{ money(g.value) }}</b>
                            <div class="track">
                                <i :style="{ width: g.pct + '%', background: g.color }"></i>
                            </div>
                            <small>{{ g.pct.toFixed(1) }}%</small>
                        </button>
                        <button
                            v-if="level === 'group'"
                            class="expand"
                            :aria-label="'展开' + g.name"
                            :aria-expanded="expanded === g.id"
                            @click="expanded = expanded === g.id ? '' : g.id"
                        >
                            <ChevronDown :size="16" />
                        </button>
                    </div>
                    <div v-if="expanded === g.id" class="subrank">
                        <button v-for="child in parts" :key="child.id" @click="drill(range, child.id)">
                            {{ child.name }}<small>{{ child.count }} 笔</small
                            ><b>{{ money(child.value) }}</b
                            ><ChevronRight :size="14" />
                        </button>
                    </div>
                </div>
            </section>
            <section v-if="sorted.length" class="analysis-list largest">
                <strong
                    >大额{{ type }} <small>前 {{ Math.min(sorted.length, 5) }} 笔</small></strong
                >
                <button v-for="(t, i) in sorted.slice(0, 5)" :key="t.id" @click="emit('detail', t)">
                    <em>{{ i + 1 }}</em>
                    <span
                        >{{ t.category
                        }}<small>{{ t.day }} · {{ t.accountName }} {{ t.comment }}</small></span
                    >
                    <b>{{ money(t.sourceAmount) }}</b
                    ><ChevronRight :size="15" />
                </button>
            </section>
        </div>
    </main>
</template>
