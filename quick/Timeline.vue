<script setup>
import { computed, ref, watch } from 'vue'
import {
    Image,
    Pencil,
    Trash2,
    Plane,
    HeartPulse,
    Wallet,
    ShoppingBag,
    Utensils,
    Gift,
    Home,
    Car,
    Film,
    GraduationCap,
    Plug,
    Radio,
    Coins,
    ChevronDown,
} from 'lucide-vue-next'
import { money, monthName, timelineGroups } from './ledger'
const props = defineProps({ rows: Array, order: String, showAccount: Boolean })
defineEmits(['detail', 'month'])
const icons = {
    旅游: Plane,
    医疗健康: HeartPulse,
    购物消费: ShoppingBag,
    食品饮料: Utensils,
    人情往来: Gift,
    居家生活: Home,
    交通出行: Car,
    休闲娱乐: Film,
    教育学习: GraduationCap,
    AI相关: Plug,
    通讯物流: Radio,
    投资与租赁: Coins,
}
const limit = ref(80)
watch([() => props.order, () => props.rows[0]?.id, () => props.rows.length], () => (limit.value = 80))
const list = computed(() => {
    let left = limit.value
    const groups = []
    for (const g of timelineGroups(props.rows, props.order)) {
        if (left <= 0) break
        const items = g.items.slice(0, left)
        left -= items.length
        groups.push({ ...g, items })
    }
    return groups
})
</script>
<template>
    <div class="timeline">
        <div v-for="g in list" :key="g.m" class="block monthGroup">
            <button v-if="g.m" class="monthTitle" @click="$emit('month', g.m)">
                <strong>{{ monthName(g.m) }}</strong
                ><span>{{ g.income ? '收 ' + money(g.income) : '' }}　支 {{ money(g.out) }}</span>
            </button>
            <div class="tx-row" v-for="t in g.items" :key="t.id">
                <button class="tx" @click="$emit('detail', t)">
                    <span
                        class="symbol"
                        :class="
                            t.type === 2 || t.sourceAmount < 0 ? 'in' : t.type === 3 ? 'out' : 'blue'
                        "
                        ><component :is="icons[t.parent] || Wallet" :size="16"
                    /></span>
                    <span class="desc"
                        ><span
                            >{{ t.parent && t.parent !== t.category ? t.parent + '-' : ''
                            }}{{ t.category }}</span
                        >
                        <small
                            >{{ t.day }}
                            <span v-if="showAccount" class="tx-account">{{ t.accountName }}</span>
                            <Image v-if="t.pictures?.length" :size="13" />
                            {{ t.comment || t.tags }}</small
                        >
                    </span>
                    <span :class="t.type === 2 || t.sourceAmount < 0 ? 'in' : t.type === 3 ? 'out' : ''"
                        >{{ t.type === 3 ? (t.sourceAmount < 0 ? '退 +' : '−') : t.type === 2 ? '+' : ''
                        }}{{ money(Math.abs(t.sourceAmount)) }}</span
                    >
                </button>
                <div class="tx-controls" v-if="t.editable">
                    <button aria-label="编辑交易" title="编辑" @click="$emit('detail', t, 'edit')">
                        <Pencil :size="15" />
                    </button>
                    <button aria-label="删除交易" title="删除" @click="$emit('detail', t, 'delete')">
                        <Trash2 :size="15" />
                    </button>
                </div>
            </div>
        </div>
        <button v-if="rows.length > limit" class="more" @click="limit += 100">
            加载更多 · 还剩 {{ rows.length - limit }} 笔 <ChevronDown :size="15" />
        </button>
        <div v-if="!rows.length" class="blank">没有符合条件的交易</div>
    </div>
</template>
