<script setup>
import { computed, ref } from 'vue'
import { ChevronRight } from 'lucide-vue-next'
import { money } from './ledger'
import { categoryTotals } from './explore'

const props = defineProps({ rows: Array, level: String })
const kind = defineModel('kind', { required: true })
defineEmits(['drill', 'analysis'])
const label = computed(() => (kind.value === 3 ? '支出' : '收入'))
const selected = ref('')
const colors = ['#ff6741', '#ffa637', '#27bc8a', '#89d569', '#468bff', '#9265d7']
const categories = computed(() =>
    categoryTotals(
        props.rows.filter((t) => t.type === kind.value),
        props.level,
    ),
)
const net = computed(() => categories.value.reduce((n, g) => n + g.value, 0))
const segments = computed(() => {
    const list = categories.value.filter((g) => g.value > 0)
    const parts = list.slice(0, 5).map((g) => ({ ...g, ids: [g.id] }))
    const rest = list.slice(5)
    if (rest.length)
        parts.push({
            id: 'rest',
            ids: rest.map((g) => g.id),
            name: '其余分类',
            value: rest.reduce((n, g) => n + g.value, 0),
            pct: rest.reduce((n, g) => n + g.pct, 0),
        })
    let start = 0
    return parts.map((g, i) => {
        const part = { ...g, start, color: colors[i] }
        start += g.pct
        return part
    })
})
const active = computed(() => segments.value.find((g) => g.id === selected.value))
</script>
<template>
    <section class="block distribution" :aria-label="label + '分布'">
        <div class="ring">
            <svg viewBox="0 0 100 100" aria-hidden="true" @mouseleave="selected = ''">
                <circle cx="50" cy="50" r="42" stroke="#edf1f6" />
                <circle
                    v-for="d in segments"
                    :key="d.id"
                    cx="50"
                    cy="50"
                    r="42"
                    transform="rotate(-90 50 50)"
                    pathLength="100"
                    :stroke="d.color"
                    :stroke-dasharray="d.pct + ' 100'"
                    :stroke-dashoffset="-d.start"
                    :class="{ muted: active && active.id !== d.id }"
                    @mouseenter="selected = d.id"
                    @click="$emit('drill', d.ids)"
                >
                    <title>{{ d.name }} · {{ money(d.value) }} · {{ d.pct.toFixed(1) }}%</title>
                </circle>
            </svg>
            <button
                class="ring-center"
                @click="$emit('drill', [])"
                @mouseenter="selected = ''"
                :aria-label="'查看全年' + label + '流水 ' + money(net)"
            >
                <small>{{ active?.name || '全年' + label }}</small>
                <b>{{ money(active?.value ?? net) }}</b>
                <small>{{ active ? active.pct.toFixed(1) + '%' : '查看流水' }}</small>
            </button>
        </div>
        <div class="legend">
            <button class="legend-title" @click="$emit('analysis')">
                {{ label }}分类占比 <ChevronRight :size="14" />
            </button>
            <small v-if="!segments.length">暂无正额分类</small>
            <button
                v-for="d in segments"
                :key="d.id"
                class="legend-row"
                :class="{ highlighted: active?.id === d.id }"
                @mouseenter="selected = d.id"
                @mouseleave="selected = ''"
                @focus="selected = d.id"
                @blur="selected = ''"
                @click="$emit('drill', d.ids)"
            >
                <i :style="{ background: d.color }"></i><span>{{ d.name }}</span>
                <b>{{ money(d.value) }}</b
                ><small>{{ d.pct.toFixed(1) }}%</small>
            </button>
            <small v-if="categories.some((g) => g.value < 0)">占比仅计正额分类，合计含冲减</small>
        </div>
        <div class="toggle">
            <button
                v-for="[k, s] in [
                    [3, '支出'],
                    [2, '收入'],
                ]"
                :key="k"
                :class="{ on: kind === k }"
                :aria-pressed="kind === k"
                @click="kind = k"
            >
                {{ s }}
            </button>
        </div>
    </section>
</template>
