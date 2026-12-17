<script setup>
import { panels } from './navigation'
import Glyph from './Glyph.vue'
defineProps({ active: String })
defineEmits(['go'])
</script>
<template>
    <nav class="quick-pages" aria-label="主要导航">
        <button
            type="button"
            v-for="[id, label, icon] in panels"
            :key="id"
            :aria-current="active === id ? 'page' : undefined"
            :class="{ primary: id === 'add' }"
            @click="$emit('go', id)"
        >
            <Glyph :name="id === 'add' ? '' : id" :icon="icon" />{{ label }}
        </button>
    </nav>
</template>
