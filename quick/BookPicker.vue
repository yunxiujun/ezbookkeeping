<script setup>
import { computed, ref, watch, nextTick, onMounted, onUnmounted } from 'vue'
import { Check, ChevronDown, BookOpen, Plane } from 'lucide-vue-next'
import Glyph from './Glyph.vue'
const props = defineProps({ books: Array, book: Object, above: Boolean })
const emit = defineEmits(['choose'])
const root = ref()
const trigger = ref()
const open = ref(false)
const index = ref(0)
const selected = computed(() => props.books.findIndex((b) => b.id === props.book?.id))
const cover = (b) => (b.name === '旅行' ? 'travel' : b.name === '大额支出' ? 'main' : 'book')
function show() {
    open.value = true
    index.value = Math.max(0, selected.value)
    focus()
}
function focus() {
    nextTick(() => root.value?.querySelectorAll('[role="option"]')[index.value]?.focus())
}
function key(e) {
    if (e.key === 'Escape') {
        e.preventDefault()
        open.value = false
        trigger.value.focus()
    } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
        e.preventDefault()
        const count = props.books.length
        index.value =
            e.key === 'Home'
                ? 0
                : e.key === 'End'
                  ? count - 1
                  : (index.value + (e.key === 'ArrowDown' ? 1 : -1) + count) % count
        focus()
    }
}
function choose(id) {
    open.value = false
    if (!props.above) trigger.value.focus()
    emit('choose', id)
}
function outside(e) {
    if (!root.value?.contains(e.target)) open.value = false
}
watch(
    () => props.book?.id,
    () => {
        open.value = false
    },
)
onMounted(() => document.addEventListener('pointerdown', outside))
onUnmounted(() => document.removeEventListener('pointerdown', outside))
</script>
<template>
    <div
        ref="root"
        class="book-picker"
        :class="{ above }"
        @focusout="
            (e) => {
                if (e.relatedTarget && !root.contains(e.relatedTarget)) open = false
            }
        "
    >
        <button
            class="book-trigger"
            type="button"
            ref="trigger"
            aria-haspopup="listbox"
            :aria-expanded="open"
            :aria-label="'切换账本，当前' + book.name"
            @click="open ? (open = false) : show()"
            @keydown.down.prevent="show"
            @keydown.up.prevent="show"
        >
            <Glyph :name="cover(book)" :icon="book.name === '旅行' ? Plane : BookOpen" :size="23" />
            <span>{{ book.name }}</span
            ><ChevronDown :size="15" />
        </button>
        <div v-if="open" class="book-list" role="listbox" aria-label="账本" @keydown="key">
            <button
                type="button"
                v-for="(b, i) in books"
                :key="b.id"
                role="option"
                :aria-selected="book.id === b.id"
                :tabindex="i === index ? 0 : -1"
                @click="choose(b.id)"
            >
                <Glyph :name="cover(b)" :icon="b.name === '旅行' ? Plane : BookOpen" :size="26" />
                <span>{{ b.name }}</span
                ><Check v-if="book.id === b.id" :size="16" />
            </button>
        </div>
    </div>
</template>
