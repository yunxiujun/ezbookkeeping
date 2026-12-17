<script setup>
import { computed, ref } from 'vue'
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, X, Check } from 'lucide-vue-next'
import { bounds, monthStep, offsetDay, rangeLabel, shortcuts, today } from './explore'
import { mondayIndex } from './ledger'

const props = defineProps({ range: Object, earliest: String })
const emit = defineEmits(['change'])
const modal = ref()
const now = ref(today())
const cursor = ref(now.value.slice(0, 7))
const from = ref(''),
    to = ref('')
const years = computed(() => {
    const year = Number(now.value.slice(0, 4))
    const first = Math.min(
        year - 15,
        Number(props.earliest?.slice(0, 4) || year),
        Number(cursor.value.slice(0, 4)),
    )
    const last = Math.max(year + 1, Number(cursor.value.slice(0, 4)))
    return Array.from({ length: last - first + 1 }, (_, i) => last - i)
})
const draft = computed(() => ({ from: from.value, to: to.value || from.value }))
const label = computed(() => rangeLabel(props.range, now.value))
const custom = computed(() => label.value.length > 8)
function show() {
    now.value = today()
    from.value = props.range.from
    to.value = props.range.to
    cursor.value = (from.value || now.value).slice(0, 7)
    modal.value.showModal()
    modal.value.querySelector('.sheet-content').scrollTop = 0
}
function apply(value) {
    emit('change', value)
    modal.value.close()
}
function pick(day) {
    if (!from.value || to.value) {
        from.value = day
        to.value = ''
    } else {
        ;[from.value, to.value] = [from.value, day].sort()
    }
}
function monthDays(month) {
    const start = month + '-01'
    const offset = mondayIndex(start)
    return Array.from({ length: 42 }, (_, i) => {
        const day = offsetDay(start, i - offset)
        return day.startsWith(month) ? day : ''
    })
}
const months = computed(() => [cursor.value, monthStep(cursor.value, 1)])
function changeMonth(e, year) {
    cursor.value = year
        ? e.target.value + cursor.value.slice(4)
        : cursor.value.slice(0, 5) + e.target.value
}
</script>
<template>
    <button
        class="range-trigger"
        aria-haspopup="dialog"
        :aria-label="'时间范围，' + label"
        :title="range.from ? range.from + ' 至 ' + range.to : label"
        @click="show"
    >
        <CalendarDays :size="17" /><span :class="{ long: custom }">{{ label }}</span
        ><span v-if="custom" class="short-date">自选日期</span><ChevronDown :size="14" />
    </button>
    <dialog class="sheet date-sheet" ref="modal" aria-label="选择时间" @click.self="modal.close()">
        <div class="sheet-inner">
            <header>
                <strong>选择时间</strong
                ><button aria-label="关闭" @click="modal.close()"><X :size="19" /></button>
            </header>
            <div class="sheet-content">
                <div class="shortcuts">
                    <button
                        v-for="[name, period] in shortcuts(now)"
                        :key="name"
                        @click="apply(period)"
                        :aria-pressed="range.from === period.from && range.to === period.to"
                    >
                        {{ name }}
                    </button>
                </div>
                <div class="date-caption">
                    <strong>自选日期</strong>
                    <small>{{
                        from && !to ? '再点结束日，或直接确定单日' : '依次点选开始日和结束日'
                    }}</small>
                </div>
                <div class="date-navigation">
                    <button aria-label="上个月" @click="cursor = monthStep(cursor, -1)">
                        <ChevronLeft :size="19" />
                    </button>
                    <div>
                        <label
                            ><select
                                :value="cursor.slice(0, 4)"
                                aria-label="选择年份"
                                @change="changeMonth($event, true)"
                            >
                                <option v-for="y in years" :key="y" :value="String(y)">
                                    {{ y }}年
                                </option></select
                            ><ChevronDown :size="14"
                        /></label>
                        <label
                            ><select
                                :value="cursor.slice(5)"
                                aria-label="选择月份"
                                @change="changeMonth($event, false)"
                            >
                                <option v-for="i in 12" :key="i" :value="String(i).padStart(2, '0')">
                                    {{ i }}月
                                </option></select
                            ><ChevronDown :size="14"
                        /></label>
                    </div>
                    <span class="next-title"
                        >{{ months[1].slice(0, 4) }}年{{ Number(months[1].slice(5)) }}月</span
                    >
                    <button aria-label="下个月" @click="cursor = monthStep(cursor, 1)">
                        <ChevronRight :size="19" />
                    </button>
                </div>
                <div class="date-grids">
                    <div v-for="month in months" :key="month" class="date-grid">
                        <small v-for="name in '一二三四五六日'" :key="name">{{ name }}</small>
                        <template v-for="(day, i) in monthDays(month)" :key="i">
                            <button
                                v-if="day"
                                :aria-label="day"
                                :aria-pressed="day >= from && day <= draft.to"
                                :class="{
                                    endpoint: day === from || day === to,
                                    today: day === now,
                                    start: day === from,
                                    end: day === to || (!to && day === from),
                                }"
                                @click="pick(day)"
                            >
                                <span>{{ Number(day.slice(-2)) }}</span>
                            </button>
                            <span v-else></span>
                        </template>
                        <button class="whole-month" @click="apply(bounds(month))">选整月</button>
                    </div>
                </div>
            </div>
            <footer>
                <span class="date-preview" aria-live="polite">{{
                    !from ? '未选日期' : from + (to && to !== from ? ' 至 ' + to : '')
                }}</span>
                <button class="confirm" :disabled="!from" @click="apply(draft)">
                    <Check :size="16" />确定
                </button>
            </footer>
        </div>
    </dialog>
</template>
