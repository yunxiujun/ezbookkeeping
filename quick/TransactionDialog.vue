<script setup>
import { computed, nextTick, ref } from 'vue'
import { X, Trash2, Pencil, ChevronRight, Check, Paperclip } from 'lucide-vue-next'
import { money, fetchLocal } from './ledger'
import { availableCategories, commitTransaction, formFor, localTime, modification } from './transactions'
const props = defineProps({ books: Array, categories: Object, tags: Array })
const emit = defineEmits(['refresh', 'original'])
const dialog = ref(),
    row = ref(),
    form = ref(),
    amount = ref(),
    mode = ref('view')
const saving = ref(false),
    warning = ref(''),
    photos = ref([]),
    photoError = ref(false)
const regular = computed(() => [2, 3].includes(row.value?.type))
const bookName = (id) => props.books.find((b) => b.id === id)?.name || '其他账户'
const choices = computed(() =>
    availableCategories(
        props.categories,
        row.value,
        props.books.find((b) => b.id === form.value.book),
    ),
)
const title = computed(
    () =>
        ({ view: '交易详情', edit: '编辑交易', delete: '确认删除这笔交易？', check: '请核对账目' })[
            mode.value
        ],
)
const kind = computed(
    () => ['', '余额调整', '收入', row.value.sourceAmount < 0 ? '退款' : '支出', '转账'][row.value.type],
)
function clear() {
    for (const src of photos.value) URL.revokeObjectURL(src)
    photos.value = []
    row.value = null
}
async function open(t, action = 'view') {
    if (saving.value) return
    clear()
    row.value = t
    photoError.value = false
    setMode(t.editable ? action : 'view')
    dialog.value.showModal()
    for (const p of t.pictures || []) {
        try {
            const url = new URL(p.originalUrl, location.origin)
            if (url.origin !== location.origin) throw Error()
            const r = await fetchLocal(url.pathname + url.search)
            if (!r.ok || !r.headers.get('content-type')?.startsWith('image/')) throw Error()
            const blob = await r.blob()
            if (row.value !== t) return
            photos.value.push(URL.createObjectURL(blob))
        } catch {
            if (row.value === t) photoError.value = true
        }
    }
}
function setMode(action) {
    mode.value = action
    warning.value = ''
    form.value = formFor(row.value)
    nextTick(() => {
        dialog.value.scrollTop = 0
        if (action === 'edit') amount.value?.select()
        if (action === 'delete') dialog.value.querySelector('.cancel')?.focus()
    })
}
function close() {
    if (!saving.value) dialog.value.close()
}
async function submit() {
    if (saving.value || !['edit', 'delete'].includes(mode.value)) return
    saving.value = true
    warning.value = ''
    try {
        const change =
            mode.value === 'delete' ? null : modification(row.value, form.value, choices.value)
        const result = await commitTransaction(row.value, change)
        if (result === 'rejected') {
            warning.value = '保存未成功，账目没有变更。请检查账本、金额和分类。'
            return
        }
        if (result === 'unchanged') return setMode('view')
        if (result !== 'verified') {
            mode.value = 'check'
            warning.value =
                result === 'conflict'
                    ? '这笔交易已变更或删除，未提交操作。请重新打开最新记录。'
                    : '操作结果待核对，请刷新后检查这笔账，勿重复操作。'
            emit('refresh')
            return
        }
        emit('refresh', row.value.id, change ? 'edited' : 'deleted')
        dialog.value.close()
    } catch (e) {
        warning.value = e.message
    } finally {
        saving.value = false
    }
}
defineExpose({ open })
</script>
<template>
    <dialog
        ref="dialog"
        class="tx-dialog"
        aria-labelledby="tx-title"
        @close="clear"
        @click.self="close"
        @cancel="
            (e) => {
                if (saving) e.preventDefault()
            }
        "
    >
        <section v-if="row" class="tx-sheet">
            <header class="tx-head">
                <strong id="tx-title">{{ title }}</strong>
                <button aria-label="关闭" :disabled="saving" @click="close"><X :size="19" /></button>
            </header>
            <form v-if="mode === 'edit'" id="edit-transaction" @submit.prevent="submit">
                <label v-if="regular" class="wide"
                    ><span>{{ row.type === 3 ? '支出金额（退款填负数）' : '收入金额' }}</span>
                    <input
                        ref="amount"
                        aria-label="金额"
                        v-model="form.amount"
                        required
                        inputmode="decimal"
                        autocomplete="off"
                    />
                </label>
                <template v-if="regular">
                    <label
                        >账本<select
                            v-model="form.book"
                            @change="
                                form.category = choices.some((c) => c.id === form.category)
                                    ? form.category
                                    : ''
                            "
                        >
                            <option v-for="b in books" :value="b.id" :key="b.id">{{ b.name }}</option>
                        </select></label
                    >
                    <label
                        >分类<select v-model="form.category" required>
                            <option value="" disabled>选择分类</option>
                            <option v-for="c in choices" :value="c.id" :key="c.id">{{ c.name }}</option>
                        </select></label
                    >
                </template>
                <p class="wide" v-else>
                    {{ kind }} · ¥{{ money(row.sourceAmount) }}　金额和账户请在手动记账中调整。
                </p>
                <label class="wide"
                    >时间<input type="datetime-local" v-model="form.when" step="1" required
                /></label>
                <label class="wide"
                    >备注<textarea v-model="form.comment" rows="2" maxlength="255"></textarea>
                </label>
                <div class="tag-picks wide" v-if="tags.length">
                    <span>标签</span>
                    <label
                        v-for="tag in tags.filter((t) => !t.hidden || row.tagIds?.includes(t.id))"
                        :key="tag.id"
                    >
                        <input type="checkbox" :value="tag.id" v-model="form.tags" />{{ tag.name }}
                    </label>
                </div>
                <small class="wide" v-if="row.pictures?.length"
                    ><Paperclip :size="14" /> 保留 {{ row.pictures.length }} 张附件</small
                >
            </form>
            <div v-else class="tx-summary">
                <div>{{ [row.parent, row.category].filter(Boolean).join(' / ') }}</div>
                <b :class="row.type === 3 && row.sourceAmount > 0 ? 'out' : 'in'"
                    >{{ kind }} ¥{{ money(Math.abs(row.sourceAmount)) }}</b
                >
                <p>
                    {{ bookName(row.sourceAccountId)
                    }}<template v-if="row.destinationAccountId">
                        → {{ bookName(row.destinationAccountId) }}</template
                    >
                    · {{ localTime(row.time).replace('T', ' ').slice(0, 16) }}
                </p>
                <p v-if="row.comment">{{ row.comment }}</p>
                <small v-if="row.tags">{{ row.tags }}</small>
                <small v-if="row.pictures?.length"
                    ><Paperclip :size="14" /> {{ row.pictures.length }} 张附件</small
                >
                <p v-if="mode === 'delete'" class="danger">
                    删除后这笔交易将从账本移除，余额和汇总会随之更新。
                </p>
            </div>
            <p v-if="warning" role="alert" class="warn">{{ warning }}</p>
            <footer>
                <template v-if="mode === 'view'">
                    <button class="danger" v-if="row.editable" @click="setMode('delete')">
                        <Trash2 :size="16" />删除
                    </button>
                    <button class="link" @click="emit('original', row)">
                        当天流水<ChevronRight :size="14" />
                    </button>
                    <button class="confirm" v-if="row.editable" @click="setMode('edit')">
                        <Pencil :size="15" />编辑
                    </button>
                    <small v-else>此交易只读</small>
                </template>
                <button v-else-if="mode === 'check'" @click="close">关闭</button>
                <template v-else>
                    <button class="cancel" :disabled="saving" @click="setMode('view')">取消</button>
                    <button v-if="mode === 'delete'" class="remove" :disabled="saving" @click="submit">
                        {{ saving ? '核对中…' : '确认删除' }}
                    </button>
                    <button
                        v-else
                        type="submit"
                        form="edit-transaction"
                        class="confirm"
                        :disabled="saving"
                    >
                        <Check :size="16" />{{ saving ? '核对中…' : '保存' }}
                    </button>
                </template>
            </footer>
            <template v-if="mode === 'view'">
                <small v-if="photoError">部分图片读取失败，可在当天流水查看。</small>
                <img v-for="src in photos" :key="src" :src="src" alt="交易附件" />
            </template>
        </section>
    </dialog>
</template>
