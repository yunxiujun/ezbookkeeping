<script setup>
import { computed } from 'vue'
import { ChevronRight, BookOpen, Plane, Settings2 } from 'lucide-vue-next'
import { summary, money } from './ledger'
import { scopedRows } from './explore'
import Glyph from './Glyph.vue'
const props = defineProps({ rows: Array, books: Array })
defineEmits(['search', 'manage'])
const accounts = computed(() =>
    props.books.map((b) => {
        const entries = scopedRows(props.rows, b.id, props.books)
        return { ...b, ...summary(entries), count: entries.length, last: entries[0]?.day }
    }),
)
</script>
<template>
    <main class="workspace accounts-page">
        <div class="account-controls">
            <span>共 {{ accounts.length }} 个账户</span>
            <button @click="$emit('manage')"><Settings2 :size="16" />管理账户</button>
        </div>
        <div class="accounts-list">
            <button
                v-for="a in accounts"
                :key="a.id"
                @click="$emit('search', a.id)"
                :aria-label="'查看' + a.name + '流水'"
            >
                <span class="account-name">
                    <Glyph
                        :name="a.name === '旅行' ? 'travel' : a.name === '大额支出' ? 'main' : 'book'"
                        :icon="a.name === '旅行' ? Plane : BookOpen"
                        :size="40"
                    />
                    <span
                        ><strong>{{ a.name }}</strong
                        ><small>{{ a.count }} 笔{{ a.last ? ' · 最近 ' + a.last : '' }}</small></span
                    >
                </span>
                <span
                    class="account-numbers"
                    v-for="[key, label] in [
                        ['out', '累计支出'],
                        ['income', '累计收入'],
                        ['net', '结余'],
                    ]"
                    :key="key"
                >
                    <small>{{ label }}</small
                    ><b>{{ money(a[key]) }}</b>
                </span>
                <ChevronRight :size="18" />
            </button>
        </div>
        <button class="all-entries" @click="$emit('search', '*')">
            查看全部账户流水 <ChevronRight :size="16" />
        </button>
    </main>
</template>
