# 生图错误原因记录修复与上线工单

工单 v1.0.0 / 2026-10-22 / ERR-LOG。项目 video-api-debugger；正式根 `/Volumes/Data/Projects/video-api-debugger`。
用户要求：“先把我们这边具体错误原因的记录补齐，按你建议的修好并上线；已有图片保留，结果待确认的任务不要重新生成或重复扣费。写工单”。

本轮交付工单，不改业务代码、不部署。工单执行目标已包含修复、聚焦提交推送和保护上线，不再要求对同一范围二次上线审批。项目功能仍由用户手动验收；供应商内部稳定性、历史缺失原因和最终费用不能由本单假称解决。

## 1. 本轮对账与实施清单

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| WO1 | 生图错误记录修复上线工单 | 明确修改点、数据保护、验证与上线回退要求，归入项目并登记 | 已完成工单；未实施 |

执行时沿以下固定编号回写，不以发布成功代替全部目标：

| 编号 | 交付项 | 完成标准 | 状态 |
|---|---|---|---|
| LOG01 | 具体错误采集与脱敏 | 首次请求、异步summary、结果读取错误均有安全且与原请求绑定的结构化记录 | 未开始 |
| LOG02 | 耐久保存与兼容读取 | 重启/发布后仍可查，旧数据可读，写失败不影响生成/结算/原号恢复 | 未开始 |
| LOG03 | 原任务诊断入口 | 管理员从现有图片审计按原号查看原因、阶段、时间和记录完整性，不泄漏私有输入 | 未开始 |
| LOG04 | 构建内置保护检查 | 新旧主路径、无重复POST/扣费、原图保留、脱敏与权限均有对应离线构建门证据 | 未开始 |
| LOG05 | 聚焦提交与保护上线 | 当时最新有效源交付，版本一致、服务健康、公网可达、相容回退点齐全 | 未开始 |

## 2. 已查明的落点与范围

2026-10-22再次只读确认Web/image均active，WorkingDirectory同为 `/data/video-api-debugger/managed-releases/4fb7f841ec05f38759bede3e3b4bea73e19c027f`，v0.102.2。这是当时观察，不固定为未来实施起点；正式根当前旧分支及脏源码不能直接作为发布输入。

具体缺口：`src/lib/image-studio/provider.ts` 207行首次非2xx直接丢弃响应正文；243行summary非2xx取消正文；251/252行failed/uncertain只生成通用异常；273行result读取失败同样丢弃正文。`StudioProviderError`和worker日志仅带阶段、代码、HTTP及poll摘要，缺少供应商安全原因。
已有 `response-diagnostics.ts` 是有界结构诊断；`response-evidence.ts`目前限定Gemini结果候选，不能直接把它扩成无限原响应存档。

本单范围为模板生图所用共享provider的上述错误链及其原任务诊断入口；保留Gemini/Seedream适配器原行为，不重构所有外部API，不启动/generate重复输入卡顿修复、历史回填、供应商切换或费率调整。

硬性不变量：已有图片保留；结果待确认的任务不重新生成、不重复扣费；不换原请求号，不新增或重复预留/结算，不追扣历史已退款任务。记录、读取和发布均不得改变这些约束。

已确认原图保留与“图片已返回 · 规格不符”呈现已存在（`dimension-mismatch.ts`、`dimension-rejection.ts`、`studio.tsx`、`batch-results.tsx`）。只保护并复用，不改尺寸判定或把failed批量改成succeeded。详见[本轮根因原单](2026-10-22-image-generation-failure-root-cause.md)。

## 3. 选定方案

### 3.1 只观察原调用，不增加业务调用

沿原provider增加可选错误观察回调/错误数据对象，worker把安全观察交给本地记录器。首次POST仍只按原协议发送；原号恢复只沿现有GET。不因记录错误、打开详情、刷新、升级、日志失败或未知状态增加任何POST、原号GET频率或扣费。

非2xx响应在既有超时/取消信号内做有界读取；新增错误正文读取上限64 KiB，超过上限只保留长度/截断标记，不保残缺正文。复用已有boundedJson的读取/解析观测思想，避免先读一次后再读同一个stream。正常成功返回与大图读取上限不受影响。

支持JSON的明确字段路径：`safe_error`、`error`下的code/type/message及已核实的同类规范字段，有限层级解析，不递归搜整棵响应、不JSON.stringify未知对象兜底。HTML、非法JSON、空体、超限、网络中断各记真实类别和解析结果；未知字段结构只能记“收到错误但未识别具体原因”，不能造原因。错误文本不用于决定任务终态、重试或退款。

### 3.2 数据合同与隐私

新增可选诊断schema（建议 `image.provider-error.v1`），与原taskId、ownerId、fingerprint、channelId/configRevision、localRequestId及存在时providerTaskId绑定；上游返回任务号不符时只记冲突，不替换原绑定。

每个事件记录：服务端observedAt准确时间、调用阶段（initial_request/summary/result/download或local_recording）、我方错误类别、HTTP状态或null、真实供应商状态、经过验证的请求号、供应商错误码和脱敏说明、解析/截断/脱敏标记。保首次原因、最后观察、去重次数及有限历史，后来的404不能覆盖最初失败原因。HTTP200+failed不能被显示为HTTP调用成功即生成成功。

安全规则：
- 只从白名单字段生成新对象，先脱敏再进入文件/异常/日志/API。默认不收集请求体和完整响应。
- 凭据、Authorization/Cookie/Token、签名URL、DataURI/Base64、提示词/参考图内容、账号邮箱和私有文件路径不得保存或输出；供应商名为safe_error也不等于已可信。
- 供应商原码最多128字符，脱敏说明最多512字符；移除控制字符和换行注入。已知凭据/输入回显、URL、疑似私密长串等先去除，无法可靠脱敏时省略说明并标记原因；不直接记录error.message/cause/stack原对象。
- 每事件不超过4 KiB，每任务记录不超过64 KiB、最多16个事件；同类事件合并计数，保首次与最近关键观察。仅存脱敏元数据，不新建永久原响应/媒体副本。
- 详细诊断仅原管理员权限可读，普通本人保现有简短状态和安全提示；共享模板、置顶结果、他人结果投影不带诊断。费用未知不能写免费/已退款，执行失败不能冒费用已确认。

### 3.3 耐久保存但不改变原回执

使用真实挂载数据盘上的现有 `storage/studio-billing/<taskId>/` 私有任务目录，新增独立 `provider-error.json`；不要将诊断混进参与冻结指纹的snapshot、request/async回执或账本。不新增数据库迁移，不修改旧任务usage_json或时间戳来补日志。

复用delivery.ts的私有目录/原子写经验，实现独立可复用记录器（建议新建 `src/lib/image-studio/provider-error-evidence.ts`，解析可放独立 `provider-error-diagnostics.ts`）；目录0700、文件0600，校验真实路径/非符号链接与原任务身份。同任务更新沿有效原租约及串行写/CAS防迟到旧写覆盖；reader重核schema与绑定。禁止改写原request.json、async.json及恢复binding。

诊断写失败必须与生成结果分开：保原业务异常、成功结果和后续结算；只输出固定安全告警及原任务编号，不把日志故障变成生成失败/重试。已存在记录不删；读取缺失、旧版无记录、损坏/权限失败与“已采集但供应商没给原因”分别表达，不能都说上游未提供。候选发布检查覆盖只读磁盘/写入失败的隔离行为。

新增文件纳入现有storage备份及程序回退保留范围，不随着delivery临时清理删除；本单不新增清理旧文件/定时任务。记录有界，旧writer忽略新增旁路文件，旧reader继续读取原回执。

### 3.4 入口与体验

沿 `/admin/image-studio` 现有原任务ID筛选进入，不新建页面/后台系统。在该行提供“错误详情”按需展开，用行内区域，不弹多层确认，不把技术字段常驻挤占图片与状态。

沿 `GET /api/admin/image-studio/tasks` 增加明确的单任务诊断读取分支（`task_id`单值+`diagnostics=1`），继续getAdminUser、参数校验及private/no-store；只读本地证据，不调用供应商。列表仍原分页，不给每页所有任务加载完整日志。不绕过此文件实际SQL路线去只改已非该路由调用的listAdminStudioTasks。

详情显示原因简述、发生阶段、首次/最近时间、记录是否完整；原任务号/供应商任务号及错误码可复制。只复制同一白名单投影，不复制整对象。默认有图优先显示图，尺寸差异仍走专门说明；未知仍叫“结果待确认”，不新增重新生成按钮。
时间复用 `RelativeTime`，点/轻点可看准确时间，导出/复制证据保准确UTC和时区。读取失败就地重试本地GET，不清筛选/图片/原任务。展开位置仅按账号保存任务ID，原显式链接优先，失效时关闭；不把诊断内容存localStorage。普通可恢复错误不使用红字，不新增正常流程弹窗。

## 4. 修改地图与顺序

| 路径/入口 | 工作 |
|---|---|
| src/lib/image-studio/provider.ts / StudioProviderError、requestStudioImages、boundedJson | 3处远端错误观察与安全结构传递，保原协议、状态和调用次数 |
| 新provider-error-diagnostics.ts / provider-error-evidence.ts | 有界解析脱敏、身份绑定、耐久原子写与读取、首次/最近去重；模块命名可沿现有同主题实现 |
| src/lib/image-studio/worker.ts / executeChannelStudioTask | 首次/原号恢复均接记录回调；写失败隔离，原catch/finish/recovery路径保持 |
| src/lib/image-studio/delivery.ts | 仅复用私有存储/回执读取能力，必要小范围导出；原回执schema和cleanup语义不改 |
| src/app/api/admin/image-studio/tasks/route.ts | 原管理员单任务只读诊断投影；无诊断字段透传到普通DTO/feed |
| src/app/admin/image-studio/AdminImageStudioClient.tsx | 行内详情、读取/缺失/失败状态、复制与时间，保持原分页/筛选/图片区 |
| scripts/image-studio-recovery-fairness-engineering.ts、image-async-recovery-engineering.ts、image-dimension-mismatch-engineering.ts | 复用既有原号、CAS、账本和原图反例夹具，补诊断不改行为的断言 |
| scripts/check-image-recovery.mjs、package.json已有prebuild | 新安全夹具接入真实构建门，登记受影响源；不加游离脚本冒保护已启用 |
| 既有版本/更新摘要入口、ops/sd2-release-prepare.mjs及profile | PATCH一次、实际更新提示和保护发布；不改发布门限 |

先冻结小型数据合同和安全分支；采集/存储与管理员投影/UI可按明确文件归属并行，避免共同改provider/worker。集成所有实现及配套后统一候选构建→检查问题汇总→同批修正→复测→同lead源码Review→发布；不逐项功能验收，不自动派独立审核。新工具/模型选择沿当时项目调度规则，不预设固定人数。

## 5. 必需保护与完成证据

项目默认用户手动功能验收继续有效。以下是部署必需的离线构建安全门（使用合成fixture/隔离临时目录及既有测试DB，严禁接真实供应商或生产DB）；不是授权收费生成、浏览器自动验收或生产造错。

- 错误样本：POST4xx/5xx JSON/HTML；summary200 failed/uncertain；summary404；result错误；空体/坏JSON/超限/中断。各有原号、阶段、真实状态和记录完整性；首次原因不会被后续404覆盖。
- 隐私反例：嵌套safe_error带凭据、URL、提示词回显、Base64、HTML/控制字符，输出文件/日志/管理员投影不泄漏；不把过滤结果写成真实上游原因。
- 新增诊断前后原transport调用次数相同；查看/刷新/复制详情=0供应商请求、0创建任务、0预留、0结算；未知恢复仅原号GET。
- 重启、并发过期租约、迟到写、原号冲突、旧记录缺字段及记录磁盘失败，不改变status/billing/asset/lease合同；新诊断文件不被旧cleanup删除。
- 原图/不符尺寸的已有资产仍可查看和使用；不裁改、清除、自动重生成、历史补扣。完整旧回执和冻结快照保持。
- 普通用户/匿名不可读管理员详情，猜他人taskId拒绝；共享feed没有新诊断字段。接口值安全渲染，错误消息不能执行HTML。
- 执行 `npm run build`，沿既有prebuild跑已接入检查；不跑 `test:api`。所有改动整批完成后统一验证，不降低现有门。
- 用户手验入口：`/admin/image-studio` 搜原任务→展开详情→复制→刷新仍可查；旧任务明确没旧记录，有图仍能使用、未知仍保留。没有自然发生的新错误时，如实写“新鲜供应商失败样本尚未出现”，不收费造错或伪造生产日志。

完成分别记录代码已写、构建检查通过、已部署、用户手验状态。日志有记录不能冒称上游故障已修复；本单只解决本站可观察与追溯缺口。

## 6. Git、发布与回退

执行时先鲜核实际运行源、远端及可合并候选，选最新安全工作树；正式根脏改和其他实施不覆盖。从有效源建立/复用隔离codex分支，聚焦提交推送origin（已配置seedance-api-debugger仓库），不把私有素材、回执、日志或root全部脏改加入提交。

复用 `ops/sd2-release-prepare.mjs`、当前 `ops/sd2-release-profile.json` 和 [现网发布文档](../../docs/ubuntu24-deployment.md#sd2-现网发布入口2026-10-21)；历史run不改，不能用本机旧app目录替换正在运行的managed-release。发布前确认真实/data挂载、空间、storage备份/链接、完整构建与当前相容guard；原writer自然排空，按现行成套服务合同切换，不杀未知任务、不临时绕fence/租约/启动门。

这属于兼容修复，应用按当时已发布版本升一次PATCH；若实施时仍v0.102.2且没有其他更新则v0.102.3，不预占版本或倒退。复用单一版本源和既有更新弹窗：标题≤8字且加粗放大，摘要“补充生图失败原因记录”，只有真实可用新版本才提醒；稍后去重/手动重查/保工作现场不退化，不强制刷新。

上线核真实服务cwd/BUILD/版本、健康与公网可达以及候选记录器实际被worker加载；部署检测不主动制造失败。程序回退到相容guard，保新增诊断文件、所有任务/配置/账本/媒体/原回执；不还原生产全库、不回退已处理结算、不重发请求。发布前后用原保护快照区分正常在途推进与发布引起的改写，不能因任务自然完成就回滚业务数据。

停止条件：构建门失败、源/版本漂移不能安全合并、原号/账本不变量被破坏、诊断泄漏、数据盘异常、不能安全排空或无相容回退点。保当前运行版并说明，不绕过。正式回执必须“已部署，待用户手动验收”，给版本/入口/Git及未验证项，不能只报日志功能“通过”。

## 7. 已有附件与可访问入口

沿用原件，不重生成或重编码，不公开媒体标识：

- [根因原单与原任务清单](2026-10-22-image-generation-failure-root-cause.md)，重点§2/3/6：确认根因、18条状态分组、原任务号、日志时间窗及完整附件路径；包含敏感精确标识，仅私有交接。
- [本轮私有证据目录](../../docs/materials/2026-10-22-image-generation-failure-root-cause/)：`task-query.private.txt`；原单§6列出的完整原名PNG（1536×2048返图、4840984字节、已核SHA与生产记录一致）。用于证明有图不符尺寸仍应保留，不当生成测试输入。目录还含1275×276反馈截图，为不同/generate问题，仅上下文、不纳入本单修复。
- [供应商原回复DOCX](../../docs/materials/2026-10-15-fluxport-image-support/FluxPort_Sunburst生图异常逐项回复_261016.docx)及[原支持单](2026-10-15-fluxport-image-duplicate-failure-support.md)：已有历史错误/查询合同来源，不能替代今天原号内部原因。原DOCX含嵌入图片，不另拆重复副本。
- [原两档研究记录](2026-10-19-image25-quality-routing-preflight.md)：仅参考既有provider接法，不切模型、档位或费率。
- 开源对照已读实际实现：[Pino redaction.js](https://github.com/pinojs/pino/blob/main/lib/redaction.js)按结构路径遮蔽/移除字段；可借鉴但不能保证自由文本安全，也不提供原任务耐久证据。推荐沿项目已有有界诊断及私有存储增加小型helper，不引入全局Pino/遥测或外部错误平台；本轮没有安装依赖/上传日志。

原单、PNG与DOCX入口已核可访问；图文件未变化复用上轮校验。不公开附件；异机执行若无私有目录先通过已授权私有途径提供同一资料，不拿Git空链接冒可读。没有新增用户附件或视频。

## 8. 交付边界

本轮守门员：planning + error-recording + release-protection；本轮L0文档，执行涉及日志隐私和L4发布保护，按项目特定手验约定不自动浏览器/收费回归/独立审核。误判记录：无。

供应商safe_error完整结构和历史内部原因仍可能未知；这不阻塞有界兼容采集和未知形态记录，但不能编造全供应商原因覆盖。现有权限制约、旧程序兼容与构建门需在实现时取得实际证据。本工单已就绪，LOG01–LOG05尚未执行。

<a id="image-feedback-20261219"></a>

## 13. 全站生图失败原因与待核对反馈（2026-12-19）

**现状与证据。** 本轮做线上排查和方案，功能待实施。2026-12-12 23:47 至 12-19 23:47，使用正式站 0.176.11 管理端的图片任务和错误详情接口只读核对。按全站单张任务分别查到成功 122、确认失败 11、结果待核 19。供应商截图按请求统计，145 笔中成功 123、确认失败 15、结果未确认 7。批次、通道和时间窗需按原号匹配，不能把两组数量直接对齐或据此计算站内故障率。

11 张失败图的普通错误文案全部为「原异步图片任务已明确失败，未重新生成；预留已按原合同处理。」逐张查看摘要阶段的末次相关诊断，查询 HTTP 均为 200，任务结果是失败。

| 数量 | 站内留下的证据 | 可对用户说明的程度 |
|---|---|---|
| 7 | 供应商标记 `cause_confirmed=true`，未知字段记有 code，标准化原因码为空 | 已确认失败，站内没有保留可识别的原因。按供应商原号查证，不能从计数反推审核拒绝 |
| 3 | `service_http_451`，`cause_confirmed=false` | 供应商此前将 451 解释为内容安全拦截，可标“供应商提示可能涉及内容审核”，具体触发项未知 |
| 1 | `service_http_400`，`cause_confirmed=false` | 上游拒绝请求，未指明哪个参数有问题 |

抽查最近 6 张待核图可见结果未知、连接中断、返回为空以及服务内部 404、504 等。保留“待核对”，不能仅由 404 判断模型不存在。线上 SSH 当次连接超时，按既有正式提交 `f16c26bae` 的干净工作区查实现，正式版本和上述样本由登录态 Web 核实。未额外下单。

### 信息在哪里丢失

- `src/lib/image-studio/provider.ts` 读取异步原号，识别失败后抛出 `async_failed`。同目录 `provider-error-diagnostics.ts` 的 `providerErrorReason` 只识别 `service_http_*`、`result_uncertain`、`INVALID_ARGUMENT`。其余部分代码仅保留字段存在和长度。原生响应另有 `response-diagnostics.ts` 记录安全枚举，须按对应协议接入。
- `src/lib/image-studio/worker.ts` 的异步失败分支写死同一句话，提交异常、下载、保存和核对另有分支。管理员能按任务查已有诊断，普通任务读取 `task.error`，外部用户还会被 `external-task-projection.ts` 统一改写。
- `src/lib/customer-api/images.ts` 的 `projectImageRequest` 将待核子项表示为 `running + review_required`，失败子项只给 `error` 字符串。只读顶层状态的接入方会漏掉原因和混合批次中的待核图。Youdooart 结果接口、工作流节点又各自重写了错误。

### 建议的最小改动

```mermaid
flowchart LR
  A[提交校验与供应商回包] --> B[服务端按证据识别原因]
  B --> C[每张图保存安全原因和阶段]
  C --> D[网站和 API 显示原因与下一步]
  C --> E[管理员按原号看诊断]
```

复用原单诊断、任务记录和账务。已有任务把短原因码和阶段随原任务的结果一起保存，旧文字继续可读；复用既有诊断记录保存受限信息。普通列表一次读出所需的安全信息，不逐张查供应商或重读整份诊断。原任务不存在时由提交校验直接返回同一类错误。成功后清除前台失败提示，过往事件留在管理员详情。后续下载或轮询错误不能覆盖首次明确的生成拒绝。查询暂时中断只提示“状态更新中断”，不改原任务结论。

| 有实际证据时的原因 | 用户直接看到的文案示例 | 下一步 |
|---|---|---|
| 内容审核明确拒绝 | 内容审核未通过。请检查提示词和参考图。 | 返回编辑。仅在上游明确指出对象时指明文字或哪张图 |
| 参考图过多、单文件或总大小超限 | 当前规格最多支持 N 张参考图，已选 M 张。或第 N 张文件超过大小限制 | 按当前模型、规格和真实限制提交前提示，定位对应输入，不擅自删图 |
| 缺少原图、上游无法读取参考图 | 缺少原图，请重新上传。或参考图读取失败，请重新选择 | 区分未传、读取失败和站内传参错误。若站内原件已齐，提示联系平台并保留原号 |
| 模型不存在或当前通道不可用 | 当前模型暂不可用，请选择其他可用模型 | 明确模型错误才建议换模型。管理员核通道配置 |
| 认证、额度、限流、服务故障 | 按证据区分“生成服务配置异常”“服务繁忙”“可用点数不足” | 区分供应商和用户余额。用户能处理的给动作，配置故障给反馈入口 |
| 结果未确认、超时、断连 | 结果待核对，请保留原单，避免重复提交 | 查询原单或查看核对进度，费用按账务独立显示 |
| 已出图但交付中断 | 图片已生成，正在恢复保存 | 仅确有成图和恢复证据时这样显示，优先恢复原图 |
| 明确失败、原因未知 | 生成失败，暂未取得具体原因。请复制编号反馈 | 有阶段则注明阶段，提供复制编号与反馈入口 |

供应商字段按协议识别。现有 FluxPort 文档中的 `content_policy_violation`、`model_not_found`、`image_download_error` 可作为明确映射候选。异步 `safe_error.reason_code`、同步 `error.code`、原生拦截字段分别对照真实回包。请供应商提供截图中四类确认失败和待核各一份脱敏回包，包含字段路径、枚举、是否明确终态、能否按原号查询。无法恢复的旧值只显示已知事实。禁止直接透传上游原文、私有提示词、Key、签名链接、堆栈和内部账号。展示逻辑不决定扣款、退款或重发。

### 网站与 API 的具体落点

| 入口 | 反馈位置与改动 |
|---|---|
| 生图工作台、模板生图、共享模板、批量、结果历史、手机 | `/api/image-studio/tasks`、`batches`、`requests` 和报价接口共用原因。提交前在对应字段显示；失败时在原结果占位内显示短原因和动作，详情可复制原号。保留已成功图片，刷新与历史可见，成功图下方不加常驻行 |
| 故事工作台、头像、角色实验室、UI 设计、Youdooart 生图及改图 | 在原分镜、候选图、设计结果、编辑结果显示单图原因。核对各自任务读取器，尤其 `src/app/youdooart/api/[action]/route.ts` 的 result 分支，避免只让用户跳回 SD2 |
| 画布图片节点、风格节点、角色媒体及素材生成 | `/api/assets/generate` 同步和入队分支、`ultimate-canvas/images/generate`、`styles/generate` 和 `styles/results` 都保留分图序号和错误，节点预览展示失败项；有成功产物仍展示部分失败 |
| 工具工作流、FormLab | `toolflow-runtime.ts` 保留节点与分图原因。FormLab 的 `view-sheet`、`part-image` 独立调用在 `src/lib/tools/formlab/api.mjs` 适配相同公开说明。只改生图部分 |
| 客户 API、外部工具和接入文档 | 报价、创建、按请求号查询、按任务查询都提供一致信息。同步 OpenAPI 和示例，旧客户端继续读字符串；独立客户端需消费新增字段 |
| 任务反馈、管理员图片任务 | 摘要显示失败和待核数量，点开定位对应图。管理员复用 `/admin/image-studio` 的错误详情，支持从公开原号定位批次与单图，按原因筛选，核对阶段、时间、模型、供应商号和账务。普通用户只复制可公开的编号和说明 |

### 对外接口增量示例（拟议）

未受理时沿 `POST /api/v1/images/quotes` 和 `POST /api/v1/images/tasks` 的原 HTTP 与 `error.code/message`，可补 `error.issue` 指明字段、动作、实际数量和限额。已受理时创建回执、`GET /api/v1/images/requests/{request_id}`、`GET /api/v1/images/tasks/{id}` 共用 `projectImageRequest`。保留 `images[].error` 字符串、状态、计费和原号链接，新增分图 `issue` 与批次 `summary`。以下为字段节选，举例为一张成功、一张明确失败、一张待核。

```json
{
  "request_id": "example-001",
  "status": "running",
  "review_required": true,
  "resubmit_allowed": false,
  "fee_status": "reserved",
  "summary": {"succeeded": 1, "failed": 1, "review_required": 1},
  "images": [
    {"index": 0, "status": "succeeded", "review_required": false, "error": null, "issue": null},
    {"index": 1, "status": "failed", "review_required": false,
     "error": "内容审核未通过，请检查提示词和参考图。",
     "issue": {"code": "CONTENT_POLICY_REJECTED", "stage": "generation", "action": "edit_input"}},
    {"index": 2, "status": "running", "review_required": true,
     "error": "结果待核对，请查询原单，避免重复提交。",
     "issue": {"code": "RESULT_UNCONFIRMED", "stage": "query", "action": "check_original"}}
  ]
}
```

客户端按单图 `review_required` 优先于 `running` 展示，序号按 `index + 1`。批次仍有图执行时顶层待核标志可能为 false，已待核的单图仍要可见。费用取现有 `fee_status`、`reserved_points`、`charged_points` 和站内账务，部分成功不显示整批退款。反馈详情带用户有权查看的原号与序号。

**验收。** 用脱敏样本覆盖明确审核拒绝、参考图超限、缺原图、模型不可用、未识别码、HTTP 200 内含失败、待核、晚到成功和保存中断。对照提交前拦截、一组混合批次和一条旧记录，确认页面、刷新、历史、原号查询及外部客户端示例一致。已成功的图仍可下载，未知任务只查原号，显示和复制不触发生成或结算。
