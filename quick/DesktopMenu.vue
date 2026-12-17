<script setup>
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { ArrowLeft, SlidersHorizontal, X } from 'lucide-vue-next'
import { desktopSection, moreTools, routes, isPage, mcpPage } from './navigation'
import AppFrame from './AppFrame.vue'
import Glyph from './Glyph.vue'

const props = defineProps({ route: String, hasSide: Boolean, embedded: Boolean, command: Object })
const root = document.documentElement
const origin = new URLSearchParams(location.search).get('from')
const back = routes.find(([id]) => id === origin) || routes[0]
const current = computed(() => desktopSection(props.route))
const open = ref(false)
const folded = ref(false)
const trigger = ref()
const dismiss = ref()
const user = ref('')
function sync() {
    open.value = false
    root.dataset.ebqSection = props.route.split('?')[0].split('/')[1] || ''
    document.title = current.value.title + ' · 快捷记账'
    // Only read the public display name from the authenticated app.
    try {
        const profile = JSON.parse(localStorage.getItem('ebk_user_info') || '{}')
        user.value = profile.nickname || profile.username || '我的账本'
    } catch {
        user.value = '我的账本'
    }
}
function go(id) {
    open.value = false
    if (isPage(id) || id === mcpPage) location.assign('/quick/#' + id)
    else location.hash = '/' + id
}
function close() {
    open.value = false
}
function toggle() {
    if (matchMedia('(max-width: 1000px)').matches) folded.value = false
    open.value = !open.value
}
function escape(event) {
    if (
        event.key === 'Escape' &&
        open.value &&
        !document.querySelector('.v-overlay--active:not(.v-tooltip)')
    )
        close()
}
watch(() => props.route, sync, { immediate: true })
watch(
    () => props.command,
    (cmd) => (cmd?.action === 'toggle' ? toggle() : close()),
)
watch(folded, (value) => root.classList.toggle('ebq-reduced', value))
watch(
    open,
    (value, _, onCleanup) => {
        root.classList.toggle('ebq-panel', value)
        if (props.embedded) parent.postMessage({ type: 'ebq-panel', open: value }, location.origin)
        if (value) {
            // The native navigation and toolbar remain interactive in the drawer.
            const background = document.querySelectorAll(
                '.layout-wrapper .layout-page-content:not([inert]), .ebq-frame:not([inert])',
            )
            for (const node of background) node.inert = true
            onCleanup(() => {
                for (const node of background) node.inert = false
            })
            nextTick(() => dismiss.value?.focus())
        } else nextTick(() => trigger.value?.focus({ preventScroll: true }))
    },
    { flush: 'sync' },
)
onMounted(() => window.addEventListener('keydown', escape, true))
onUnmounted(() => {
    window.removeEventListener('keydown', escape, true)
    root.classList.remove('ebq-panel', 'ebq-reduced')
    delete root.dataset.ebqSection
})
</script>
<template>
    <AppFrame
        v-if="!embedded"
        v-model:collapsed="folded"
        :active="current.active"
        :title="current.title"
        :user="user"
        @go="go"
        @toggle="open = false"
    >
        <button
            v-if="current.active === 'settings/preferences'"
            class="ebq-options"
            @click="go(mcpPage)"
        >
            MCP
        </button>
        <button
            class="ebq-back"
            :aria-label="'返回' + back[1]"
            :title="'返回' + back[1]"
            @click="go(back[0])"
        >
            <ArrowLeft :size="18" /><span>返回{{ back[1] }}</span>
        </button>
        <button
            ref="trigger"
            class="ebq-options"
            :aria-expanded="open"
            :aria-label="current.context"
            :title="current.context"
            @click="toggle"
        >
            <SlidersHorizontal :size="17" /><span>{{ current.context }}</span>
        </button>
    </AppFrame>
    <div v-if="open" class="ebq-context">
        <button class="ebq-scrim" tabindex="-1" aria-label="收起菜单" @click="close"></button>
        <div class="ebq-caption">
            <strong>{{ hasSide ? current.context : '更多功能' }}</strong>
            <button ref="dismiss" aria-label="关闭菜单" @click="close"><X :size="19" /></button>
        </div>
        <div class="ebq-extra">
            <button v-for="[id, label, icon, name] in moreTools" :key="id" @click="go(id)">
                <Glyph :icon="icon" :name="name" />{{ label }}
            </button>
        </div>
    </div>
</template>
