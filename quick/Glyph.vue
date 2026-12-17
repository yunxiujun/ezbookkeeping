<script setup>
import { computed, ref } from 'vue'
const props = defineProps({
    name: String,
    icon: [Object, Function],
    size: { type: Number, default: 17 },
})
const failed = ref('')
const loaded = ref('')
const url = computed(() => {
    if (!props.name) return ''
    const ext = ['main', 'travel'].includes(props.name)
        ? 'webp'
        : ['stats', 'out', 'income', 'net', 'book'].includes(props.name)
          ? 'png'
          : 'svg'
    return '/quick/icons/' + props.name + '.' + ext
})
const tint = computed(() => url.value.endsWith('.svg') || props.name === 'stats')
</script>
<template>
    <span class="ebq-icon" aria-hidden="true" :style="{ width: size + 'px', height: size + 'px' }">
        <img
            v-if="url && failed !== url"
            :key="url"
            :src="url"
            alt=""
            :hidden="tint || loaded !== url"
            @load="loaded = url"
            @error="failed = url"
        />
        <span
            v-if="tint && loaded === url"
            :style="{ maskImage: 'url(' + url + ')', WebkitMaskImage: 'url(' + url + ')' }"
        ></span>
        <component v-else-if="!url || loaded !== url" :is="icon" :size="size" />
    </span>
</template>
