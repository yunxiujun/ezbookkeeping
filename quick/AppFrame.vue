<script setup>
import { ref, onMounted, onUnmounted } from 'vue'
import { ArrowLeft, NotebookText, PanelLeft, X } from 'lucide-vue-next'
import { tools } from './navigation'
import Glyph from './Glyph.vue'
import QuickNav from './QuickNav.vue'

defineProps({ active: String, user: String, title: String })
const emit = defineEmits(['go', 'toggle'])
const collapsed = defineModel('collapsed', { type: Boolean })
const about = ref()
const trigger = ref()
const compact = matchMedia('(max-width: 1000px)')
const preference = 'ebq:fold-sidebar'
function restore() {
    collapsed.value = !compact.matches && sessionStorage.getItem(preference) === '1'
}
function toggle() {
    emit('toggle')
    collapsed.value = !collapsed.value
    if (!compact.matches) sessionStorage.setItem(preference, collapsed.value ? '1' : '0')
}
function close() {
    if (compact.matches && collapsed.value) {
        collapsed.value = false
        trigger.value?.focus()
    }
}
function navigate(id) {
    close()
    emit('go', id)
}
function escape(e) {
    if (e.key === 'Escape' && !about.value?.open) close()
}
onMounted(() => {
    restore()
    compact.addEventListener('change', restore)
    window.addEventListener('keydown', escape)
})
onUnmounted(() => {
    compact.removeEventListener('change', restore)
    window.removeEventListener('keydown', escape)
})
</script>
<template>
    <div class="ebq-frame" :class="{ 'ebq-fold': collapsed }">
        <header class="ebq-top">
            <button
                v-if="active !== 'add'"
                ref="trigger"
                class="ebq-toggle"
                @click="toggle"
                aria-label="切换侧栏"
                aria-controls="ebq-sidebar"
            >
                <PanelLeft :size="19" />
            </button>
            <button v-else aria-label="返回主页" @click="navigate('home')">
                <ArrowLeft :size="20" />
            </button>
            <slot name="title"
                ><strong class="ebq-heading">{{ title }}</strong></slot
            >
            <span class="ebq-spacer"></span>
            <slot />
            <QuickNav :active="active" @go="navigate" />
        </header>
        <template v-if="active !== 'add'">
            <button v-if="collapsed" class="ebq-mask" aria-label="关闭侧栏" @click="close"></button>
            <aside id="ebq-sidebar" aria-label="功能导航">
                <button class="ebq-identity" @click="about.showModal()">
                    <span class="ebq-avatar"><Glyph name="book" :icon="NotebookText" :size="42" /></span>
                    <b>{{ user }}</b
                    ><small>ezBookkeeping</small>
                </button>
                <button
                    v-for="[id, label, icon, name] in tools"
                    :key="id"
                    @click="navigate(id)"
                    :aria-current="active === id ? 'page' : undefined"
                >
                    <Glyph :icon="icon" :name="name" />{{ label }}
                </button>
                <button class="ebq-info" @click="about.showModal()">关于记账</button>
            </aside>
        </template>
        <dialog ref="about" class="ebq-about">
            <div>
                <strong>快捷记账</strong
                ><button aria-label="关闭" @click="about.close()"><X :size="20" /></button>
            </div>
            <p>ezBookkeeping · 个人版 1.5.0</p>
            <p>西文与数字使用 Inter Variable，中文优先使用小米 MiSans。</p>
            <p>文字和必要的票据识别结果会发送给配置的 AI。原图仅保存在当前记账服务。</p>
            <a href="/quick/fonts/Inter-OFL.txt">Inter 字体许可</a>
        </dialog>
    </div>
</template>
