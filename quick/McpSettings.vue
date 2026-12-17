<script setup>
import { computed, ref, nextTick, onMounted, onBeforeUnmount } from 'vue'
import {
    Plug,
    Copy,
    KeyRound,
    ShieldCheck,
    Check,
    ChevronDown,
    RefreshCw,
    X,
    CircleAlert,
    LockKeyhole,
} from 'lucide-vue-next'
import {
    tools,
    readOnly,
    permissions,
    version,
    instructions,
    clientJSON,
    checkConnection,
    tokenRequest,
    copyText,
} from './mcp'
import './mcp.css'

const emit = defineEmits(['notify'])
const url = location.origin + '/mcp'
const ids = ref([...readOnly])
const validity = ref(604800)
const verified = ref(false),
    busy = ref(false),
    protocol = ref(version)
const mode = ref(''),
    modal = ref(),
    error = ref(''),
    listError = ref(''),
    sessions = ref([])
const field = ref(),
    target = ref(),
    generated = ref(false)
const grants = ref(),
    connect = ref()
const controller = new AbortController()
const signal = controller.signal
// Never serialize either credential in Vue state, URL, storage, logs or preview.
let token = ''
const writeActions = computed(() =>
    tools
        .filter(([id, , , type]) => type && ids.value.includes(id))
        .map(([, name]) => name)
        .join('、'),
)
const writing = computed(() => !!writeActions.value)
const preview = computed(() =>
    ids.value.length ? instructions(url, ids.value, undefined, protocol.value) : '请先选择工具',
)
const presets = [
    ['只读', readOnly],
    ['查账和记账', [...readOnly, 'add_transaction']],
]
const activePreset = computed(
    () =>
        presets.find(
            ([, list]) => list.length === ids.value.length && list.every((id) => ids.value.includes(id)),
        )?.[0],
)
const actions = [
    ['full', '复制给 AI', '含授权令牌'],
    ['template', '只复制说明', '不含令牌'],
    ['json', '客户端 JSON', '含授权令牌'],
    ['key', '单独复制令牌', '仅供私密配置'],
]
function date(sec) {
    return sec
        ? new Date(sec * 1000).toLocaleString('zh-CN', { hour12: false, timeZone: 'Asia/Shanghai' })
        : '尚未使用'
}
async function refresh() {
    listError.value = ''
    try {
        const list = await tokenRequest('list', null, signal)
        sessions.value = list
            .filter((t) => t.tokenType === 5 && !t.isCurrent)
            .map((t) => ({
                id: t.tokenId,
                suffix: t.tokenId.slice(-6),
                born: date(Number(t.tokenId.split(':')[1])),
                seen: date(t.lastSeen),
            }))
    } catch {
        listError.value = '无法读取授权列表，请重试或重新登录'
    }
}
function edit() {
    token = ''
    generated.value = false
    protocol.value = version
    verified.value = false
    ids.value = [...readOnly]
    error.value = ''
}
async function show(action, session) {
    error.value = ''
    target.value = session
    mode.value = action
    await nextTick()
    modal.value?.showModal()
}
function clearField() {
    if (field.value) field.value.value = ''
    error.value = ''
}
function close() {
    if (busy.value) return
    clearField()
    modal.value.close()
}
function failure(e) {
    return e instanceof TypeError || e instanceof SyntaxError || e.name === 'AbortError'
        ? '连接中断，请检查服务和授权列表，避免重复生成'
        : e.message
}
async function verify(secret, operation, created = false) {
    const result = await checkConnection(secret, operation)
    if (operation.aborted) return
    if (
        created &&
        (result.ids.length !== ids.value.length || result.ids.some((id) => !ids.value.includes(id)))
    )
        throw Error('实际权限与申请不符，请撤销新令牌后重试')
    ids.value = result.ids
    protocol.value = result.protocol
    token = secret
    verified.value = true
    generated.value = created
}
async function submit() {
    if (busy.value) return
    busy.value = true
    error.value = ''
    let issued = false
    const request = new AbortController()
    const cancel = () => request.abort()
    const timeout = setTimeout(cancel, 20000)
    signal.addEventListener('abort', cancel, { once: true })
    try {
        if (mode.value === 'revoke') {
            const id = target.value.id
            if (
                !sessions.value.some((t) => t.id === id) ||
                !(await tokenRequest('revoke', { tokenId: id }, request.signal))
            )
                throw Error('未撤销，请刷新后再核对')
            // Upstream never returns raw secrets from the session list. Recheck any held credential.
            if (token) {
                try {
                    await verify(token, request.signal, generated.value)
                } catch {
                    edit()
                }
            }
            emit('notify', '该 MCP 令牌已撤销')
        } else if (mode.value === 'use') {
            await verify(field.value.value.trim().replace(/^Bearer\s+/i, ''), request.signal)
        } else if (mode.value === 'create') {
            const result = await tokenRequest(
                'generate/mcp',
                {
                    password: field.value.value,
                    expiresInSeconds: validity.value,
                    enabledTools: permissions(ids.value).map(([id]) => id),
                },
                request.signal,
            )
            issued = true
            clearField()
            await verify(result.token, request.signal, true)
        }
        if (signal.aborted) return
        modal.value.close()
        if (verified.value && mode.value !== 'revoke') {
            connect.value.scrollIntoView({ block: 'start' })
            emit('notify', '已验证 ' + ids.value.length + ' 项权限，可复制给 AI')
        }
    } catch (e) {
        if (!signal.aborted)
            error.value = (issued ? '已生成但未通过验证，请在列表核对并撤销。' : '') + failure(e)
    } finally {
        clearTimeout(timeout)
        signal.removeEventListener('abort', cancel)
        if (field.value) field.value.value = ''
        busy.value = false
        if (!signal.aborted) void refresh()
    }
}
async function copy(what) {
    if (!ids.value.length || (what !== 'template' && (!verified.value || !token))) return
    const text =
        what === 'template'
            ? preview.value
            : what === 'full'
              ? instructions(url, ids.value, token, protocol.value)
              : what === 'json'
                ? clientJSON(url, token)
                : token
    try {
        await copyText(text)
        emit(
            'notify',
            what === 'template' ? '已复制说明，未包含令牌' : '已复制，内含令牌，请仅粘贴到可信客户端',
        )
    } catch {
        emit('notify', '复制失败，请检查剪贴板权限后重试')
    }
}
function forget() {
    token = ''
    verified.value = false
    clearField()
}
onMounted(() => {
    void refresh()
    window.addEventListener('pagehide', forget)
})
onBeforeUnmount(() => {
    controller.abort()
    window.removeEventListener('pagehide', forget)
    forget()
})
</script>
<template>
    <main class="workspace mcp">
        <div class="mcp-layout">
            <section ref="grants" class="mc-card mc-grants">
                <header>
                    <h2><ShieldCheck :size="19" />工具权限</h2>
                    <span class="mc-count">{{ ids.length }} / {{ tools.length }} 项</span>
                </header>
                <p>权限适用于当前用户的全部账本，切换账本不会缩小授权范围。</p>
                <div v-if="!verified" class="mc-presets">
                    <button
                        type="button"
                        v-for="[label, list] in presets"
                        :key="label"
                        :aria-pressed="activePreset === label"
                        @click="ids = [...list]"
                    >
                        {{ label }}
                    </button>
                    <span v-if="!activePreset">自选权限</span>
                </div>
                <div
                    v-for="(group, index) in [tools.filter((t) => !t[3]), tools.filter((t) => t[3])]"
                    :key="index"
                    class="mc-group"
                >
                    <h3>{{ index ? '写入权限' : '查询权限' }}</h3>
                    <div class="mc-options">
                        <label
                            v-for="[id, label, note, type] in group"
                            :key="id"
                            :class="{ danger: type === 'delete', locked: verified }"
                            :title="id"
                        >
                            <input
                                type="checkbox"
                                :value="id"
                                v-model="ids"
                                :disabled="verified || busy"
                                :aria-label="label"
                            />
                            <span
                                >{{ label }}<small>{{ note }}</small></span
                            >
                        </label>
                    </div>
                </div>
                <p v-if="writing" class="mc-notice">
                    <CircleAlert :size="16" />写入前确认依赖 AI
                    遵守说明。持有令牌的客户端可直接执行已勾选的操作。
                </p>
                <p v-else-if="ids.length" class="mc-safe">
                    <LockKeyhole :size="15" />仅启用查询时，服务器会拒绝新增和删除。
                </p>
                <button class="mc-jump" @click="connect.scrollIntoView()">
                    {{ verified ? '返回复制说明' : '返回设置有效期和生成令牌' }}
                </button>
            </section>
            <section ref="connect" class="mc-card mc-connect">
                <header>
                    <h2><Plug :size="19" />连接其他 AI</h2>
                    <span class="mc-status" :class="{ ok: verified }"
                        ><Check v-if="verified" :size="14" />{{ verified ? '已验证' : '待授权' }}</span
                    >
                </header>
                <p>请确保 AI 客户端支持 HTTP MCP，且能访问下方地址。</p>
                <div class="mc-url">
                    <code>{{ url }}</code
                    ><button
                        aria-label="复制服务地址"
                        title="复制服务地址"
                        @click="
                            copyText(url).then(
                                () => emit('notify', '已复制服务地址'),
                                () => emit('notify', '复制失败'),
                            )
                        "
                    >
                        <Copy :size="16" />
                    </button>
                </div>
                <button class="mc-jump" @click="grants.scrollIntoView()">
                    <span
                        >{{ ids.length }} 项权限 ·
                        {{ writeActions || (ids.length ? '只读' : '未选择') }}</span
                    >
                    <span>{{ verified ? '查看' : '选择' }}权限 <ChevronDown :size="14" /></span>
                </button>
                <template v-if="!verified">
                    <label class="mc-life"
                        >令牌有效期
                        <select v-model.number="validity" aria-label="令牌有效期">
                            <option
                                v-for="[duration, name] in [
                                    [3600, '1 小时'],
                                    [86400, '1 天'],
                                    [604800, '7 天'],
                                    [2592000, '30 天'],
                                    [7776000, '90 天'],
                                    [31536000, '1 年'],
                                    [0, '长期有效'],
                                ]"
                                :key="duration"
                                :value="duration"
                            >
                                {{ name }}
                            </option>
                        </select>
                    </label>
                    <button class="mc-primary" :disabled="!ids.length" @click="show('create')">
                        <KeyRound :size="16" />生成专用令牌
                    </button>
                    <div class="mc-alt">
                        <button @click="show('use')">使用已有令牌</button
                        ><button :disabled="!ids.length" @click="copy('template')">只复制说明</button>
                    </div>
                    <p>授权后可一键复制地址、令牌、权限和使用约定。每个客户端建议单独授权。</p>
                </template>
                <template v-else>
                    <p class="mc-confirmed">
                        {{ generated ? '已生成并验证' : '已验证已有令牌' }} ·
                        {{ writing ? '含写入权限' : '只读' }} · {{ protocol }}
                    </p>
                    <button class="mc-primary" @click="copy('full')">
                        <Copy :size="17" />复制给 AI（含令牌）
                    </button>
                    <div class="mc-alt">
                        <button
                            v-for="[id, label, hint] in actions.slice(1)"
                            :key="id"
                            @click="copy(id)"
                            :title="hint"
                        >
                            {{ label }}{{ id === 'json' ? '（含令牌）' : '' }}
                        </button>
                    </div>
                    <p>
                        仅粘贴到可信的私密会话。离开此页后无法找回令牌，已授权的客户端仍可使用。请在下方撤销不再需要的令牌。
                    </p>
                    <button class="mc-fresh" @click="edit">
                        <RefreshCw :size="14" />清除本页令牌，重新配置
                    </button>
                </template>
                <details class="mc-preview">
                    <summary>查看给 AI 的说明（已隐藏令牌）<ChevronDown :size="16" /></summary>
                    <pre>{{ preview }}</pre>
                    <p>
                        客户端 JSON 为通用示例，具体字段以客户端为准。MCP
                        不支持直接修改交易、上传附件或管理分类。
                    </p>
                </details>
            </section>
            <section class="mc-card mc-list">
                <header>
                    <h2><KeyRound :size="18" />有效的 MCP 令牌</h2>
                    <button aria-label="刷新授权" @click="refresh"><RefreshCw :size="16" /></button>
                </header>
                <p v-if="listError">{{ listError }}</p>
                <p v-else-if="!sessions.length">暂无有效令牌</p>
                <p v-else>编号用于区分授权，不能用于连接。撤销会立即断开使用该令牌的客户端。</p>
                <div class="mc-session" v-for="t in sessions" :key="t.id">
                    <b>编号 · {{ t.suffix }}</b
                    ><small>创建于 {{ t.born }}</small
                    ><small>上次连接 {{ t.seen }}</small>
                    <button @click="show('revoke', t)">撤销</button>
                </div>
            </section>
        </div>
        <dialog
            ref="modal"
            class="mc-modal"
            @cancel="busy && $event.preventDefault()"
            @close="clearField"
            aria-labelledby="mc-heading"
        >
            <form @submit.prevent="submit" autocomplete="off">
                <header>
                    <h2 id="mc-heading">
                        {{
                            mode === 'create'
                                ? '生成 MCP 令牌'
                                : mode === 'use'
                                  ? '验证已有令牌'
                                  : '撤销 MCP 令牌'
                        }}
                    </h2>
                    <button type="button" :disabled="busy" @click="close" aria-label="关闭">
                        <X :size="18" />
                    </button>
                </header>
                <template v-if="mode === 'revoke'">
                    <p>
                        撤销编号尾号 {{ target?.suffix }} 的授权？创建时间为
                        {{ target?.born }}。使用它的客户端需要重新授权。
                    </p>
                </template>
                <template v-else>
                    <p v-if="mode === 'use'">
                        只输入本记账服务的 MCP 令牌。验证仅执行握手和工具清单查询，以服务返回的权限为准。
                    </p>
                    <template v-else>
                        <p>授权范围为当前用户的全部账本。令牌只在本页临时保留，请在离开前复制。</p>
                        <div class="mc-chips">
                            <span
                                v-for="[id, label] in tools.filter((t) => ids.includes(t[0]))"
                                :key="id"
                                :class="{ write: !readOnly.includes(id) }"
                                >{{ label }}</span
                            >
                        </div>
                        <p v-if="writing" class="mc-notice">
                            客户端可直接执行{{ writeActions }}，无需再次输入密码。
                        </p>
                    </template>
                    <label
                        >{{ mode === 'create' ? '记账登录密码' : 'MCP 令牌' }}
                        <input
                            ref="field"
                            type="password"
                            autocomplete="off"
                            required
                            :disabled="busy"
                            :maxlength="mode === 'create' ? 128 : 8192"
                            autofocus
                        />
                    </label>
                    <small v-if="url.startsWith('http:')"
                        >当前连接使用 HTTP，请只在可信网络中操作。</small
                    >
                </template>
                <p v-if="error" role="alert">{{ error }}</p>
                <footer>
                    <button type="button" :disabled="busy" @click="close">取消</button>
                    <button
                        type="submit"
                        :disabled="busy"
                        class="mc-primary"
                        :class="{ revoke: mode === 'revoke' }"
                    >
                        {{
                            busy
                                ? '处理中…'
                                : mode === 'create'
                                  ? '生成并验证'
                                  : mode === 'use'
                                    ? '验证权限'
                                    : '确认撤销'
                        }}
                    </button>
                </footer>
            </form>
        </dialog>
    </main>
</template>
