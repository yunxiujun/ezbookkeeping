<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { ArrowLeft, ChevronDown, LayoutGrid } from 'lucide-vue-next'
import { desktopTools, routes, isPage } from './navigation'
import Glyph from './Glyph.vue'
const props = defineProps({ route: String })
const menu = ref()
const origin = new URLSearchParams(location.search).get('from')
const back = routes.find(([id]) => id === origin) || routes[0]
const current = computed(
    () =>
        desktopTools.find(([path]) => props.route.startsWith('#/' + path.split('/')[0] + '/')) || [
            '',
            '更多功能',
            LayoutGrid,
        ],
)
function update() {
    menu.value.open = false
}
function outside(e) {
    if (!menu.value.contains(e.target)) menu.value.open = false
}
onMounted(() => {
    window.addEventListener('hashchange', update)
    document.addEventListener('pointerdown', outside)
    window.addEventListener('popstate', update)
})
onUnmounted(() => {
    window.removeEventListener('hashchange', update)
    document.removeEventListener('pointerdown', outside)
    window.removeEventListener('popstate', update)
})
</script>
<template>
    <a
        class="ebq-back"
        :href="'/quick/#' + back[0]"
        :aria-label="'返回' + back[1]"
        :title="'返回' + back[1]"
    >
        <ArrowLeft :size="20" />
    </a>
    <details ref="menu" @keydown.esc="menu.open = false">
        <summary>
            <Glyph :name="current[3]" :icon="current[2]" />{{ current[1] }}<ChevronDown :size="15" />
        </summary>
        <div class="ebq-tools">
            <a
                v-for="[path, label, icon, name] in desktopTools"
                :key="path"
                :href="isPage(path) ? '/quick/#' + path : '#/' + path"
                :aria-current="current[0] === path ? 'page' : undefined"
                @click="menu.open = false"
            >
                <Glyph :name="name" :icon="icon" />{{ label }}
            </a>
        </div>
    </details>
</template>
