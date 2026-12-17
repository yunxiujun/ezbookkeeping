<script setup>
import { ref, onMounted, onUnmounted, watch } from 'vue'
import { desktopSection } from './navigation'

const props = defineProps({ route: String, title: String })
const emit = defineEmits(['section', 'login', 'home'])
const frame = ref()
const ready = ref(false)
const open = ref(false)
const failed = ref(false)
// Keep the document URL stable while the official hash router changes views.
const entry = '/desktop?embed=1&group=virtual#/'
const initialRoute = props.route
const src = entry + initialRoute
let timer
function arm() {
    failed.value = false
    timer = setTimeout(() => (failed.value = !ready.value), 12000)
}
function menu(action) {
    frame.value?.contentWindow.postMessage({ type: 'ebq-menu', action }, location.origin)
}
function editing() {
    return !!frame.value?.contentDocument?.querySelector('dialog[open], .v-dialog.v-overlay--active')
}
function reset() {
    if (editing()) return
    menu('close')
    if (ready.value) frame.value.contentWindow.location.replace(entry + props.route)
}
function retry() {
    frame.value.src = entry + props.route
    arm()
}
function receive(event) {
    if (event.origin !== location.origin || event.source !== frame.value?.contentWindow) return
    const data = event.data
    if (data?.type === 'ebq-login') emit('login')
    if (data?.type === 'ebq-panel') open.value = data.open === true
    if (data?.type !== 'ebq-section' || typeof data.hash !== 'string') return
    clearTimeout(timer)
    failed.value = false
    const initial = !ready.value
    ready.value = true
    if (initial && props.route !== initialRoute) return reset()
    if (data.hash === '#/') return emit('home')
    const section = desktopSection(data.hash)
    document.title = section.title + ' · 快捷记账'
    emit('section', section)
}
watch(() => props.route, reset)
onMounted(() => {
    window.addEventListener('message', receive)
    arm()
})
onUnmounted(() => {
    clearTimeout(timer)
    window.removeEventListener('message', receive)
})
defineExpose({ reset, editing, open, toggle: () => menu('toggle'), close: () => menu('close') })
</script>
<template>
    <main class="native-workspace">
        <div v-if="!ready" role="status" class="blank">
            <button v-if="failed" class="link" @click="retry">加载超时，点击重试</button>
            <template v-else>正在加载{{ title }}…</template>
        </div>
        <iframe
            ref="frame"
            :src="src"
            :title="title"
            :style="{ visibility: ready ? 'visible' : 'hidden' }"
        />
    </main>
</template>
<style>
.native-workspace {
    position: fixed;
    inset: var(--head) 0 var(--bottom) var(--rail);
}
.native-workspace iframe {
    display: block;
    width: 100%;
    height: 100%;
    border: 0;
}
.native-page.collapsed .native-workspace {
    left: 0;
}
</style>
