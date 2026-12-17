# Quick Entry · 快捷记账

本分支基于 ezBookkeeping v2.2.0。个性化功能集中在 `quick/`，保留上游数据库结构、迁移过程、登录和原版编辑器。服务使用中文、人民币、上海时间。界面中的“账本”对应一个可见的单一账户。

## 页面

- `/quick/#home` 显示当前账本的年度收支、分类分布、月历和逐笔流水。点击月份、分类或总额查看对应交易。
- `/quick/#search` 默认显示全时段流水，可搜索分类、备注、金额、标签并叠加日期、收支类型、金额区间和附件条件。退款按负支出冲减，转账与余额调整排除在收支汇总外。上游无独立优惠券字段，汇总中用“—”表示。分类图只展示净额为正的分类。
- `/quick/#add` 输入框左上方选择账本，旁边切换图片处理方式，按账号在本机记住选择。按 Enter 发起单笔记账，Shift+Enter 换行。发送后可直接输入下一笔，切换选项不会影响已发任务。支持拖放、粘贴、相册和拍照。图片限 JPG、PNG、WebP、GIF，每张最多 10 MiB、3200 万像素。
- “识别图片”在服务器本地识别一张商品图或票据。只填金额或“购物”时，备注优先使用品牌、品名、规格或商户。自写用途会保留，原图作为附件。
- 手填金额优先。明确的单笔实付可直接记账。只有标价时，点“按 ¥… 记账”或在同一账本直接回复实付。切换账本、图片模式或输入下一笔后，单独发数字不会再关联上一张图片。也可以点原消息的“补充实付”继续编辑。刷新会丢失未入账的图片。
- “仅作附件”允许一次附 1 至 3 张图片，必须填写用途和金额，服务端跳过 OCR。旧版未传模式的请求保留原规则。
- 点击主页、搜索、最近记账中的流水或成功回执可查看、编辑或删除单笔。桌面悬停流水可直接操作。普通收支可调整金额、日期时间、账本、分类、标签和备注。转账和余额调整的金额及账户请用手动记账。删除需要确认。修改前按 ID 重新获取交易，比对字段和附件，发现变化停止。写入后核对同一 ID，不自动重发。
- `/desktop` 保留原版功能。资产、分类、周期、统计、设置、手动记账共用新版主导航。左上角可返回或切换功能，窄屏使用底部导航。登录、解锁和编辑弹窗继续由原版管理。

从官方版升级后，浏览器可能直接使用以前缓存的首页。如果仍停在旧首页，首次请直接访问 `/quick/#home` 或在原版首页强制刷新一次。1.0.2 登录后会在后台重新请求旧的两个入口，保留登录信息和账本偏好。网关会为原版桌面页返回包含导航脚本的完整 HTML。

## 部署结构

保留原有数据库和官方应用服务。官方服务在 Compose 内的名称应为 `ezbookkeeping`，端口 8080。将原应用的宿主机端口映射移至 quick 服务，外部地址和官方 root_url 维持不变。quick 的 nginx 反向代理原网页、API、MCP 和附件。新增服务的本机进程只监听回环地址。建议在可信网络中使用，公网接入应先配置 HTTPS 等访问保护。

```yaml
services:
  quick:
    image: yunxiujun/ezbookkeeping-quick:latest
    restart: unless-stopped
    depends_on: [ezbookkeeping]
    ports: ["8080:8080"]
    volumes:
      - quick-receipts:/state
      - ./providers.private.json:/run/quick/providers.json:ro
      - ./MiSans-Regular.ttf:/app/quick/fonts/MiSans-Regular.ttf:ro
volumes:
  quick-receipts: {}
```

按需挂载已获授权的 MiSans 字体。Inter Latin 随包附带许可。可将可公开展示的本地图标目录只读挂载至 `/app/quick/icons`，仅放置图标和通用封面，不要放个人资料、凭据或票据。仅将通用构建产物放入镜像，模型配置单独挂载。提供方按 JSON 数组顺序调用，使用 OpenAI 兼容的 chat/completions、JSON 输出和非思考模式。重启 quick 服务后读取新配置。请将文件权限限定给运维人员与服务进程。

```json
[
  {"url":"https://example.invalid/v1","model":"deepseek-v4.1-flash","key":"REPLACE_ME"},
  {"url":"https://api.deepseek.com/v1","model":"deepseek-flash","key":"REPLACE_ME"}
]
```

## 自动记账边界

1. 服务器从官方 API 校验登录和账户，按接收时间固定账本和图片模式。账户、分类 ID、金额、时间、图片和标签都由服务端处理。AI 不能拆分多笔、转账、删账、改账或创建分类和标签。手动编辑和删除单独使用官方接口。
2. 只把本次文字、必要的本地 OCR 文本和可选分类名传给模型。[RapidOCR](https://github.com/RapidAI/RapidOCR) 在服务器 CPU 上离线识图，模型随镜像提供。程序尝试去掉订单号和联系方式等敏感行。可识别文字仍可能含个人信息。原图通过官方图片接口保存，按 SHA-256 验证。无文字时以提交日记账，旧票据请明确写日期和金额。
3. 模型只能选现有分类或返回空值。有图片时可额外选出至多 4 段原文作分类依据，服务器逐段核对后组装备注。无效响应、超时或不可用时尝试下一提供方。语义不清时停止。用户明确写了完整分类名的已到账退款，如“门票退款 50.20”，可在本地命中唯一分类，直接按负支出冲减。未到账或退款用途不清时暂停。提示词和校验见 [rules.py](rules.py)。旅行账户的支出候选仅取旅游组，其余账户排除该组，可用 TRAVEL_BOOK 和 TRAVEL_GROUP 配置。历史搜索仍按实际账目展示。
4. 单实例后台队列最多同时处理 3 笔，串行提交交易。任务 UUID 和同用户短时间相同输入的指纹防止连击。SQLite 保存状态和回执，不保存授权令牌、原图、OCR、原始输入。已提交但无法核对的任务只提示查账。服务中断时未提交的任务需重输。请勿在大图上传完成前关闭页面。
5. 询问实付金额时不向账本上传图片或写入交易。服务进程在内存暂存最多 100 条摘要。10 分钟内直接回复金额，若用户、账本、原文、图片和模式匹配，可复用刚核验的品名和分类。过期或重启后重新识别。识别结果仍可能出错，点回执可查看详情、编辑或删除。

## 构建与升级

在 quick 目录用 Node 22、Python 3.13 和 Docker 构建。公开镜像不包含本地中文字体、密钥或账本。

```sh
npm ci
npm test
npm run build
python -m pip install -r requirements.txt
python -m unittest discover -s test
docker buildx build --platform linux/amd64 --provenance=false --sbom=false --load -t ebk-quick:verify .
```

Android 使用系统 WebView，在 Windows 用 JDK 17、Android SDK Platform 35、Build Tools 36.0.0 构建。先设置 ANDROID_HOME，再执行 `python android/build.py http://127.0.0.1:8080 quick.apk`，将示例地址替换成手机可达的固定 IPv4 地址和端口。签名保存在本机 LOCALAPPDATA 下的 EBK-Quick-Signing，请妥善保管以便后续覆盖安装。

保留 origin/main 为上游镜像，个人分支为 personal/quick-entry。升级时先 fetch upstream --tags，在个人分支新建测试分支，合并目标稳定标签，联测对应版本官方容器的登录、解锁、顶栏、账户、流水、附件、MCP 和快速记账。测试通过后合入个人分支，分别更新 Compose 引用的官方与 quick 版本。上游的 Dockerfile 仍只会构建官方部分。无需向上游发 PR。
