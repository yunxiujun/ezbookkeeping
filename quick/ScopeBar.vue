<script setup>
import BookPicker from './BookPicker.vue'
import DateRange from './DateRange.vue'
import { allAccount, rangeLabel } from './explore'
import { X } from 'lucide-vue-next'

defineProps({ book: Object, books: Array, range: Object, earliest: String })
defineEmits(['account', 'period'])
</script>
<template>
    <div class="scope-bar">
        <slot name="prefix" />
        <BookPicker :books="[allAccount, ...books]" :book="book" @choose="$emit('account', $event)" />
        <div class="period-control">
            <DateRange :range="range" :earliest="earliest" @change="$emit('period', $event)" />
            <button
                v-if="range.from"
                class="clear-period"
                title="全部时间"
                aria-label="恢复全部时间"
                @click="$emit('period', { from: '', to: '' })"
            >
                <X :size="14" />
            </button>
        </div>
        <slot />
        <div v-if="rangeLabel(range).length > 8" class="full-period">
            {{ range.from }}{{ range.from === range.to ? '' : ' 至 ' + range.to }}
            <button @click="$emit('period', { from: '', to: '' })">全部时间</button>
        </div>
    </div>
</template>
