<script setup>
import { ref, nextTick, onMounted, watch, reactive } from 'vue'
import {
    ImagePlus,
    ArrowUp,
    X,
    Check,
    LoaderCircle,
    ReceiptText,
    Paperclip,
    AlertCircle,
    NotebookTabs,
    ChevronRight,
} from 'lucide-vue-next'
import { uuid, encode, fetchLocal, money } from './ledger'
const props = defineProps({ book: Object, active: Boolean, scope: String, recent: Array })
const emit = defineEmits(['update', 'detail', 'book', 'search'])
const messages = ref([]),
    draft = ref(''),
    files = ref([]),
    input = ref(),
    picker = ref(),
    thread = ref(),
    warning = ref(''),
    dragging = ref(false)
const queueKey = props.scope + ':jobs'
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const preview = (f) => ({ file: f, url: URL.createObjectURL(f) })
const save = () =>
    localStorage.setItem(
        queueKey,
        JSON.stringify(
            messages.value
                .filter((m) => !['failed', 'done'].includes(m.state))
                .map(({ id, book, name }) => ({ id, book, name })),
        ),
    )
function focus() {
    nextTick(() => input.value?.focus({ preventScroll: true }))
}
function scroll() {
    nextTick(() => {
        if (thread.value) thread.value.scrollTop = thread.value.scrollHeight
    })
}
watch(
    () => props.active,
    (v) => {
        if (v) {
            focus()
            scroll()
        }
    },
)
onMounted(() => {
    if (props.active) focus()
    for (const m of JSON.parse(localStorage.getItem(queueKey) || '[]')) {
        const msg = reactive({ ...m, files: [], state: 'busy' })
        messages.value.push(msg)
        poll(msg)
    }
})
function attach(list) {
    warning.value = ''
    for (const f of list) {
        if (
            !/^image\/(png|jpeg|gif|webp)$/.test(f.type) ||
            f.size > 10485760 ||
            files.value.length >= 3
        ) {
            warning.value = '最多 3 张图片，每张不超过 10 MB，支持 JPG、PNG、WebP、GIF。'
            continue
        }
        files.value.push(preview(f))
    }
    if (picker.value) picker.value.value = ''
    focus()
}
function paste(e) {
    if (!e.clipboardData.files.length) return
    e.preventDefault()
    attach(e.clipboardData.files)
}
function remove(i) {
    URL.revokeObjectURL(files.value[i].url)
    files.value.splice(i, 1)
    warning.value = ''
}
function finish(msg, data) {
    Object.assign(msg, data)
    if (msg.state === 'done') {
        emit('update')
        for (const p of msg.files) URL.revokeObjectURL(p.url)
        msg.files = []
    }
    save()
    scroll()
}
async function poll(msg) {
    let failures = 0
    while (true) {
        try {
            const r = await fetchLocal('/quick/jobs/' + msg.id)
            if (!r.ok) throw Error()
            const data = await r.json()
            if (!['busy', 'posting'].includes(data.state)) {
                finish(msg, data)
                return
            }
            failures = 0
            msg.state = data.state
        } catch {
            if (++failures >= 5) {
                finish(msg, { state: 'offline', message: '暂时查不到回执，请重新查询，勿重复发送。' })
                return
            }
        }
        await wait(1100)
    }
}
async function submit() {
    const text = draft.value.trim()
    if ((!text && !files.value.length) || !props.book || warning.value) return
    const msg = reactive({
        id: uuid(),
        state: 'busy',
        book: props.book.id,
        name: props.book.name,
        text,
        files: files.value,
    })
    messages.value.push(msg)
    draft.value = ''
    files.value = []
    save()
    focus()
    scroll()
    let body
    try {
        body = JSON.stringify({
            text,
            book: msg.book,
            files: await Promise.all(msg.files.map((p) => encode(p.file))),
        })
    } catch {
        finish(msg, { state: 'failed', message: '图片读取失败，未提交。' })
        return
    }
    try {
        const r = await fetchLocal('/quick/jobs/' + msg.id, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body,
            keepalive: body.length < 48000,
        })
        if ([400, 409, 413].includes(r.status)) {
            const d = await r.json().catch(() => ({}))
            finish(msg, { state: 'failed', message: d.message || '未提交，请检查附件大小。' })
            return
        }
    } catch {
        /* The previous POST may have reached the server. Only poll. */
    }
    await poll(msg)
}
function correct(m) {
    if (draft.value || files.value.length) {
        warning.value = '请先完成当前输入，再补充上一笔。'
        return
    }
    emit('book', m.book)
    draft.value = m.text || ''
    files.value = m.files.map((p) => preview(p.file))
    warning.value = ''
    focus()
}
function drop(e) {
    dragging.value = false
    attach(e.dataTransfer.files)
}
function retry(m) {
    m.state = 'busy'
    poll(m)
}
function enter(e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
        e.preventDefault()
        submit()
    }
}
defineExpose({ focus })
</script>
<template>
    <div
        class="composer"
        @dragover.prevent="dragging = true"
        @drop.prevent="drop"
        @paste="paste"
    >
        <div v-if="dragging" class="drop" @dragleave="dragging = false">松开添加票据</div>
        <div class="thread" ref="thread">
            <div v-if="!messages.length" class="intro">
                <span class="paper"><ReceiptText :size="34" /></span>
                <h2>记一笔</h2>
                <p>输入用途和金额，或直接发一张票据</p>
                <div v-if="recent.length" class="recent">
                    <button class="recentTitle" @click="emit('search')">
                        最近记账 <ChevronRight :size="14" />
                    </button>
                    <button
                        v-for="r in recent"
                        :key="r.id"
                        class="recentLine"
                        @click="emit('detail', r)"
                    >
                        <small>{{ r.day.slice(5) }}</small
                        ><span>{{ r.category }}</span
                        ><small class="preview">{{ r.comment }}</small>
                        <b :class="r.type === 3 && r.sourceAmount >= 0 ? 'out' : 'in'"
                            >{{ r.type === 3 ? (r.sourceAmount < 0 ? '退 +' : '−') : '+'
                            }}{{ money(Math.abs(r.sourceAmount)) }}</b
                        >
                    </button>
                </div>
            </div>
            <div class="exchange" v-for="m in messages" :key="m.id">
                <div class="user">
                    <div v-if="m.files.length">
                        <img v-for="p in m.files" :key="p.url" :src="p.url" alt="票据" />
                    </div>
                    {{ m.text || (m.pictures || m.files.length ? '图片记账' : '上次的提交') }}
                </div>
                <div class="reply">
                    <span class="mark" :class="{ success: m.state === 'done' }"
                        ><Check v-if="m.state === 'done'" /><LoaderCircle
                            v-else-if="['busy', 'posting'].includes(m.state)"
                            class="spin" /><AlertCircle v-else
                    /></span>
                    <div>
                        <small>{{ m.name }} <template v-if="m.provider"> · 备用 AI</template></small>
                        <div v-if="m.state === 'done'" class="saved">
                            已记入 {{ m.category }}　<b
                                :class="m.kind === 2 || m.amount < 0 ? 'in' : 'out'"
                                >{{ m.kind === 2 ? '收入' : m.amount < 0 ? '退款' : '支出' }} ¥{{
                                    money(Math.abs(m.amount))
                                }}</b
                            >
                            <small v-if="m.pictures"><Paperclip :size="13" />{{ m.pictures }} 张</small>
                        </div>
                        <div v-else-if="m.state === 'busy'">正在识别…</div>
                        <div v-else-if="m.state === 'posting'">正在核对交易…</div>
                        <div v-else>
                            {{ m.message }}
                            <button v-if="m.state === 'failed'" class="link" @click="correct(m)">
                                补充重发
                            </button>
                            <button
                                v-else-if="m.state === 'offline'"
                                class="link"
                                @click="retry(m)"
                            >
                                重新查询
                            </button>
                            <button v-else class="link" @click="emit('search')">查账</button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
        <div class="write">
            <button v-if="warning" class="warn" @click="warning = ''">
                {{ warning }} <X :size="14" />
            </button>
            <div class="box">
                <div v-if="files.length" class="photos">
                    <span v-for="(p, i) in files" :key="p.url"
                        ><img :src="p.url" alt="附件" /><button @click="remove(i)" aria-label="移除附件">
                            <X :size="14" /></button
                    ></span>
                </div>
                <textarea
                    v-model="draft"
                    ref="input"
                    @keydown="enter"
                    maxlength="255"
                    rows="2"
                    enterkeyhint="send"
                    :placeholder="book?.name === '旅行' ? '例如：昨天高铁 168 元' : '例如：午餐 26 元'"
                ></textarea>
                <div class="actions">
                    <input
                        hidden
                        ref="picker"
                        type="file"
                        multiple
                        accept="image/png,image/jpeg,image/gif,image/webp"
                        @change="attach($event.target.files)"
                    />
                    <button class="attach" aria-label="添加图片" @click="picker.click()">
                        <ImagePlus :size="22" />
                    </button>
                    <small class="hint">拖入或粘贴图片 · Enter 发送</small>
                    <small class="mobileHint">添加图片</small>
                    <button
                        class="send"
                        :disabled="(!draft.trim() && !files.length) || !book || !!warning"
                        @click="submit"
                        aria-label="发送"
                    >
                        <ArrowUp :size="22" />
                    </button>
                </div>
            </div>
            <small class="fine"
                ><NotebookTabs :size="13" /> {{ book?.name }} ·
                {{
                    files.length ? '图片随账保存，有金额时仅作附件' : '发送后自动记账，可继续输入下一笔'
                }}</small
            >
        </div>
    </div>
</template>
