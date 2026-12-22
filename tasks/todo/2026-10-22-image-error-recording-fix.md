# 生图尺寸计算与错误记录修复前置工单

工单 v2.1.1 / 更新2026-10-24 / SIZE-LOG-PRE（含原ERR-LOG）、PLAN03及SIZE-PREF01。项目 video-api-debugger；正式根 `/Volumes/Data/Projects/video-api-debugger`。
状态：本轮供应商回复核对及方案调整完成，见§12；不改代码、不上线。原SIZE实现及含SIZE保护版的发布事实见联合单§7.6，后续运行与冻结状态沿联合单最新记录，不再笼统称本项从未部署；本轮未鲜核生产，也不声称功能已手验。原§9前置L2及§10–11工程/发布历史保留，应用版本不因文档更新改变。最后更新2026-10-24 America/Los_Angeles。

历史实施指令：“实施生图尺寸与错误记录修复……按该目录tasks/todo/2026-10-22-image-error-recording-fix.md v2.0.0第9节的W01–W05执行，并读取第9.8节全部相关附件……完成后聚焦提交推送并保护部署，功能由用户手动验收。”当时合同及过程保留在第9–11节；本轮最新“先不要改代码或上线”及现有发布冻结优先。**§12只调整方案，不恢复实施或生产授权**；第1–9节中的“本轮未实施”等文字保留其历史时点，不冒当前结果。
用户要求：“先把我们这边具体错误原因的记录补齐，按你建议的修好并上线；已有图片保留，结果待确认的任务不要重新生成或重复扣费。写工单”。

本轮交付前置工单，不改业务代码、不部署。后续进入实施阶段时，目标包含修复、聚焦提交推送和保护上线；本轮不据旧授权跨过用户最新阶段要求。项目功能仍由用户手动验收；供应商内部稳定性、历史缺失原因和最终费用不能由本单假称解决。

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

2026-10-22 D2补充实证（不改变实施范围）：[根因原单§8](2026-10-22-image-generation-failure-root-cause.md#8-d2-最近5小时及连续3条追加核对)对7条原号只读GET，summary HTTP200且身份吻合，其中2条failed的safe_error.reason_code=service_http_429，4条uncertain为service_http_503，1条uncertain为result_uncertain；cause_confirmed均false。采集须区分查询HTTP200、内部错误429/503、任务failed/uncertain和原因是否确认，不能把429猜成用户频次、503猜成具体宕机原因。保留有界白名单及原请求保护，作为LOG01/LOG04兼容样本；原图和2张用户截图对应关系见原单，不新增收费回归。

### 3.1 只观察原调用，不增加业务调用

沿原provider增加可选错误观察回调/错误数据对象，worker把安全观察交给本地记录器。首次POST仍只按原协议发送；原号恢复只沿现有GET。不因记录错误、打开详情、刷新、升级、日志失败或未知状态增加任何POST、原号GET频率或扣费。

非2xx响应在既有超时/取消信号内做有界读取；新增错误正文读取上限64 KiB，超过上限只保留长度/截断标记，不保残缺正文。复用已有boundedJson的读取/解析观测思想，避免先读一次后再读同一个stream。正常成功返回与大图读取上限不受影响。

支持JSON的明确字段路径：`safe_error`、`error`下的code/type/message及已核实的同类规范字段，有限层级解析，不递归搜整棵响应、不JSON.stringify未知对象兜底。HTML、非法JSON、空体、超限、网络中断各记真实类别和解析结果；未知字段结构只能记“收到错误但未识别具体原因”，不能造原因。错误文本不用于决定任务终态、重试或退款。

### 3.2 数据合同与隐私

OWN01–03新增取证要求（2026-10-22，原调查§9）：保留同原请求的安全参数对账，不只保存错误句子。冻结合同与实际封装各记型号、质量、像素尺寸、比例、参考数量及配置版本；响应仅记录供应商明确回报的对应字段及error_stage/attempt等白名单，缺失记缺失，不把其字段当历史原始POST抓包。参数/错误记录应随原调用采集，不增加供应商请求。只记必要标量，不记录提示词、文件名/原图/URL/Base64或凭据；实际封装元数据必须从已构造的请求派生，不能再读当前设置冒充。现已证尺寸预算算法属于独立SIZE-BUDGET项，不夹带改旧参数、原件或账单；其离线复现及12条原号证见原单。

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

## 9. SIZE-LOG-PRE 联合修复前置合同（2026-10-22，当前有效）

### 9.1 目标、阶段与前置完成情况

用户先要求“先把我们自己的尺寸计算和错误记录问题修好并上线，供应商那边需要补查的内容也更新到工单里”，随后立即明确“我们要修的内容先写好前置工单”。本节完成本站两项修复的实施前置，供应商内容在原SUP01单更新；本轮不进入业务修改或上线。

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| PRE01 | 完成本站两项修复前置工单 | 方案、真实修改点、兼容边界、验收与回退齐备 | 已完成；未实施 |
| PRE02 | 更新供应商补查工单 | 已证责任边界与待补证内容明确 | 已完成；v1.1.0待用户转发，未代发 |

原执行清单保留：FIX01修复尺寸计算与错误记录、FIX02更新供应商补查工单、FIX03提交并保护部署。FIX01/FIX03按用户最新阶段指令暂不执行；FIX02对应PRE02已完成文档，供应商调查本身未完成。原LOG01–LOG05并入下方W02–W05，SIZE-BUDGET并入W01，不丢原编号或把前置当上线。

| 必要前置 | 结论与证据 |
|---|---|
| 本站根因 | 已完成：原调查v1.2.0§9及own-accountability.private.json；119条Sunburst冻结尺寸与原函数一致、18条低于预算一半；provider丢safe_error已定位 |
| 当前来源 | 已完成：本轮SSH只读鲜核sd2-gray.service和sd2-image-studio.service均active，同源c9f0a60d753b286db470626ad33c1987ff1c72bf；该commit的package.json为0.103.0+multiview-private-guard.1。它是其他任务当前保密回退源，不冒正常主发布完成。正式根旧检出/ahead3/私有资料不作源码发布输入 |
| 算法及兼容 | 已完成：§9.2–9.3已选方案，原源码与隔离设计计算；119历史参数、48标准比例档位、2403个比例档位组合已算，无供应商调用 |
| 错误采集/耐久与权限设计 | 已完成：§9.4，复用既有provider观察、原回执和PlatformSetting的有界CAS；不新增数据库表、不修改业务回执 |
| 调用链、界面、发布地图 | 已完成：§9.5–9.7；没有把找入口、选择算法或调查原号交给实施者 |
| 供应商内部限制/完整尺寸合同 | 仍待供应商回复，但不是本站预算排序与安全诊断修复的必要前提：本方案沿原合法候选、既有能力门与原费用合同，不扩规格能力、不承诺返图一致或治好429/503。若实施要更换最大边长、启用新规格或调整收费，停止该扩大项，先补供应商证据 |
| 新生成、浏览器功能验收 | 本轮不适用，项目默认用户手验；没有收费造样或自动审核授权，不以隔离设计计算冒功能验收 |

### 9.2 选定尺寸算法：标准比例保持，细比例先守像素预算

只修复共享像素计算，不裁图、不缩放原件、不改4K为4096正方形，不关闭输出校验。保留现有四档targetArea/maxEdge/minEdge和16像素步进、全部16标准比例、auto解析、4:1专用限制及真实供应商能力门；这些是本站已有请求约束，不称供应商保证。

选定策略版本`sizePolicyVersion: 2`，旧版为1（无字段视为1，仅适用于已持久接受的旧对象）。实现可将原算法抽成私有legacy函数，保留其原字节行为及调用参数，禁止重写历史计算结果。

1. 继续通过normalizeStudioRatio及resolveStudioAspectRatio取得原用户所选比例和真实resolved比例；auto有主图沿原图，不改成最接近标准项，无主图沿已有默认。`studioRatioSize('auto')`仍为undefined。
2. 命中STUDIO_RATIOS的16个标准项沿旧算法，保持当前各档精确比例尺寸，包括21:9/9:21的原名称和4:1。目的为不借修细比例改变既有标准构图；不是按用户截图硬编码样本。
3. 其他合法细比例沿**同一旧候选集合**：width从16到maxEdge、步进16；height=round(width*h/w/16)*16；保所有原面积、边长和极端比例过滤条件。先求集合最大可用面积Amax，再仅在`area*100 >= Amax*95`内选择比例相对误差最小者；误差按原1e-10相等尺度处理，随后选面积大者，再以width升序稳定收口。空集合仍按原规则拒绝，不偷用1:1。
4. 95%指受原边长约束的**可实现最大候选面积**，不是保证所有4K均829万像素。4:1/4K仍3840×960，1:3/4K仍1280×3840；不能为了凑面积拉伸或越过3840最大边。
5. 像素协议使用本算法；gemini_native的1K/2K/4K文字传参和Seedream等原适配行为不借本单改动。0.5K已有本地纯计算保留，不能因此让原像素校验不支持的0.5K获得新能力。

隔离设计计算结果（不是已上线输出）：

| 比例/档位 | 原算法 | 选定v2 | v2比例相对误差 |
|---|---|---|---|
| 58:77 / 2K | 928×1232 | 1760×2336 | 约0.0236% |
| 444:601 / 4K | 1312×1776 | 2400×3248 | 约0.0200% |
| 744:1049 / 4K | 1600×2256 | 2384×3360 | 约0.0390% |
| 82:111 / 4K | 1312×1776 | 2400×3248 | 约0.0240% |

119个历史参数用于只读重算，低于预算一半由18变为0；16标准比例×1K/2K/4K的48例尺寸全部不变；100:300至900:300、分子步进1×三档的2403个边界组合均有合法候选，所见最大比例相对误差约0.7614%。这不是穷举全部小数比例或供应商支持证明，实施构建门还须检查非法输入、allowFourToOne=false、auto及0.5K原边界。原样本候选仅为诊断的2448×3312等不再当选定期望，使用本节结果。

方案比较已完成：直接最大面积会让比例误差无必要增大；只改误差权重仍可随比例浮动发生难解释的缩水；全量改标准比例会改变8个既有标准档位尺寸。因此采用标准保持＋细比例95%面积带。借鉴[Qwen smart_resize实际实现](https://github.com/QwenLM/Qwen2.5-VL/blob/main/qwen-vl-utils/src/qwen_vl_utils/vision_process.py#L52)把总像素约束和步进取整分开处理；其Python/模型视觉输入规则不等于本供应商生成合同，且带torch等依赖，不移植依赖或复制整套代码。[Pillow thumbnail实现](https://github.com/python-pillow/Pillow/blob/main/src/PIL/Image.py#L2596)先界定范围再选择低比例误差的整数尺寸，可参考，但它处理实际重采样，不用于修改已返原图。选择在现有TypeScript小函数内完成，零新增依赖。

### 9.3 报价、已接受批次与回退兼容（必做配套）

已核源码链：`tasks.ts:935–973`计算outputSize并写入imageSpecification；`billing-quote-service.ts:prepareImageBillingQuote`复用submitStudioBatch准备路径，报价不是另一套算法；`worker.ts`两执行链和原号恢复使用task.output_size/冻结snapshot，不应重算。`batches.ts:prepareBatch`却会在父批已持久后继续为未准备子项调用submitStudioBatch，`frozenContract.specification`会与新计算比较。因此仅改ratios.ts会使旧父批后续子项拒绝或偷偷换规格，必须一起处理：

- 新报价与新单任务默认v2。仅由服务端确定策略；不接受前端任意指定v1来绕当前选择，也不把server字段加入旧用户requestFingerprint序列导致原号不匹配。新snapshot可增加sizePolicyVersion作追踪；不改ratioContractVersion:2的已有含义。
- 新单张StoredImageQuote、StoredBatchQuote记录sizePolicyVersion=2，消费时验证同版本。升级前尚未被接受的旧报价不自动迁移、重算或消耗；新接受时版本不符返回现有409重新报价，保持输入，并由用户沿原费用确认继续。已受理同requestId必须先返回原回执，不能被新报价版本门挡住；旧无报价固定模式新请求仍v2，不新强加收费确认。
- 新父批BatchRecord独立字段sizePolicyVersion=2，parse增加1/2及缺失兼容校验（原parse只是JSON.parse强转）；旧持久父批缺字段按v1，读不回填。prepareBatch通过**仅服务端的preparation参数**传递原父批版本到tasks→imageGenerationModelOutputSize→imageOutputSize→studioRatioSize。已有prepared子项原序列化taskData不重建；旧未准备子项沿v1计算并通过原冻结合同核验，不以“没有输出”当成可重新定价。
- 只有现有明确“确认新模板/新报价继续”流程`quoteStudioBatchContinuation`及`reconfirmBatchDefinition`，才可把该次未受理集合切v2；沿原invalidateUnacceptedDefinition清理的仅是可安全重准备输入，已受理/未知taskId不可改。同事务保存已确认新quote、相应未受理合同与策略；旧引用迟到仍被原CAS拒绝，不能对整批历史重算。新报价引用不能被旧继续请求借用。
- native协议同名字段只是服务端生成合同标识，仍传原分辨率枚举；显式请求原始size的工具流程不覆写，仅共享函数用于缺size的新请求时采用v2。共享入口影响人物、画布和`/api/assets/generate`的像素新请求，列入离线调用一致性检查，不扩展这些页面的UI或权限。
- 历史任务、旧snapshot/账本、未知请求、原request/async回执、退款及图片均不迁移；既有size字段优先，不因新增版本标记“补齐历史”。父批停止、复制、撤销、刷新不产生POST。
- 后续主程序和相容guard必须同时具备v1/v2读取、父批准备和报价版本校验能力，服务成套切换，排尽旧writer。不能回退到只会v1、却会继续准备新v2父批的旧程序；guard保留本节协议和多视图私有配方等既有保护。正常实施只在新后台就绪后接受v2，不靠前端隐藏阻止旧writer。

### 9.4 错误记录的最终数据合同

本节收紧并替代§3.2的自由文本处理、§3.3的单文件存储建议，其余不改调用次数、私有管理员入口、原图/费用不变量继续有效。

**采集位置。** provider的首次非2xx、summary非2xx/200错误状态、result非2xx/解析错误、媒体下载错误，加上worker的本地尺寸校验错误。请求元数据从已经构造的JSON/FormData中按已知键读取，不遍历/序列化prompt或image[]；保存逻辑型号、实际发送型号、quality（缺失记omitted）、size、实际发送ratio、n、referenceCount、协议/endpointKind、配置版本，另保task快照中的resolution/requestedRatio/resolvedRatio。单张子任务n仍1，不把父批数量当单次请求n。

恢复`resumeAsync`的params实际上是prompt空、images空、未再传size；这是GET恢复而非新POST。该分支必须标`dispatchObserved=false`，沿原task/已有持久诊断给出frozen字段，缺失的原serialized字段明确unknown，绝不能记录“参考图0/尺寸空已发送”或把今天当前配置当旧请求。本单不新增供应商GET来补历史。

**错误正文。** 非2xx新读取最大64KiB，沿该原调用的signal并增加诊断读取最大1秒上限，超限/超时取消body，保原HTTP/本地错误码；诊断失败不得盖原异常或改变retryable。成功summary沿现有一次boundedJson读取后观察，不重复消费stream；先核原task_id再记录其参数/状态，ID缺失标未独立证实、冲突不归到原任务。正常含图大响应仍用原上限与解码链，不能套64KiB而丢图。

**安全字段。** 事件schema `image.provider-error.v1`；taskId/ownerId/fingerprint/channelId/configRevision/localRequestId/已验证providerTaskId为绑定，缺失不猜。observedAt为服务端UTC准确时间；phase使用initial_request/summary/result/download/validation，另有transportHttpStatus、providerStatus、providerReasonCode、providerCauseConfirmed、providerErrorStage、attempt/imageRetryCount/recoveryCount/clientDropped（只读原响应的已知字段，未知为null）。尺寸错误记录expectedSize/actualWidth/actualHeight及本地验证code，不把供应商状态success当尺寸合格。

- 查询HTTP200、内部service_http_429/503、failed/uncertain、cause_confirmed=false分别保留，不猜额度或机房故障；原供应商声明的attempt不冒抓包证明。
- 不存任意自由文本：已核实的reason_code（如service_http_100–599、result_uncertain及明确定义的枚举）可按固定规则收集，说明由服务端已审中文字典生成并标“归纳说明”。供应商message只有精确匹配已核实的安全固定模板才可保留并标来源；其他未知code/type/message只记字段存在、长度、`unrecognized/omitted_for_privacy`，不落原文，不造原因。此决策优于“先黑名单去密钥再存所有文本”，后者无法可靠排除提示词/私有内容回显。
- known字段仍做类型、长度、整数范围和控制字符检查；元数据也只允许可信冻结值或已知规格格式。不保存提示词、文件名、URL、Base64、凭据、邮箱、私有路径、error对象/stack/cause，不能信任safe_error名称。未识别错误可由原号找供应商补查，不以泄密换取看似完整。
- 每事件≤4KiB，单任务总JSON含绑定与统计≤64KiB，最多16事件；保最早具体原因、最近观察，重复键由phase/HTTP/status/reason/绑定组成并累计次数。溢出删除中间旧事件并累计omittedEvents，绝不让后续404覆盖首次原因。计数饱和而不整数溢出。只留observed字段及缺失标记，不“修复”历史日志。

**存储选型已完成。** 使用已有PlatformSetting唯一键`image_provider_error_v1:<taskId>`，value_json为上述有界结构；新helper建议`provider-error-evidence.ts`，解析仍独立`provider-error-diagnostics.ts`。不新表/迁移，不动ImageStudioTask.status/usage_json/updated_at、request.json、async.json或账本。理由：单个JSON文件的read/merge/rename不是跨writer CAS；当前项目已有PlatformSetting的`updateMany({id,value_json:old})`模式可用于小型诊断元数据，可靠地保首次原因和累计次数，不新增文件锁、锁恢复和清理系统。数据库本就位于真实/data且纳入备份，新namespace随同一备份保留；程序回退不删它。

写入先从服务器原task及回执核身份；create唯一键冲突则重读，更新按id+旧value_json CAS，最多2次有界冲突重试，合并按observedAt而非到达先后选first/last。worker可串行同task观察回调；超期租约的观察不得覆盖新状态，不写业务列，至少保当前有效writer的记录。新reader始终重验绑定/schema/上限，实际凭据或恶意文件内容不能通过读取投影再次泄漏。日志持久失败只固定告警+原任务号，原成功/错误和结算继续；管理员区分“未采集/旧版无记录”“存储暂不可读”“已记录但供应商未给可识别细因”。不存在的记录不能断言供应商未提供。

正常pending/success轮询不逐次写诊断数据库；安全请求元数据在本次调用内保留，异常或validation失败时随事件保存，已存在异常的后续关键变化才合并。按原轮询窗口聚合同类异常，避免每次GET都争用SQLite写锁。现有PlatformSetting.key唯一索引已核，业务读取/清理使用各自固定key或prefix，新namespace不得混入通用配置接口或旧清理前缀。新诊断只用短独立CAS，不在生成/账本原事务内等待日志；原有业务超时和事务不扩大。

在现有provider中添加可选诊断观察回调，内部包装try/catch，不能复用会影响原受理耐久性的recordResponse去吞业务失败。Gemini native沿既有boundedJson观察与response-evidence能力串接安全元数据，不改输出识别/恢复权限；Seedream独立适配器不扩收集。对所有三处worker generate调用接同一绑定记录器，包括原无channel执行、channel初始和channel原号恢复；不只补异常最终catch而丢掉轮询途中原原因。

**界面。** 保§3.4原管理员行内“错误详情”，普通用户原状态不扩大技术信息。行内先简述实际已知原因与费用是否仍未知，再按需展示参数对账和准确编号；copy只用当前白名单，不复制prompt/原API对象。沿RelativeTime；详情展开任务ID按账号存、reset清展开，显式task_id优先，切号/切目标/迟到响应不串。详情GET重试仅本地，失败不清已有图片/筛选，不另加确认或重新生成按钮。未知原因明确未知，不用红字渲染普通可恢复失败；用户隐藏条目仍显示原隐藏标记，不恢复其资产。

### 9.5 精确修改地图与工作包

以下路径均相对正式项目的有效源码树；本轮已读c9f0a60d对应实现，实施时仅复核新增变化，不重新把调查分给接手者。

| 工作包 | 已定位文件与入口 | 修改责任与保护 |
|---|---|---|
| W01 尺寸与冻结兼容 | src/lib/image-studio/ratios.ts；src/lib/image-generation/resolution.ts:imageOutputSize；src/lib/integrations/image-generation.ts:imageGenerationModelOutputSize | v1保留/v2细比例；可选服务端版本贯通，标准/native不变 |
| W01 报价和批次配套 | src/lib/image-studio/tasks.ts:submitStudioBatch准备参数与snapshot；billing-quote-service.ts、billing-quote-store.ts；batch-billing-quote.ts:StoredBatchQuote/consumeBatchQuote；batches.ts:BatchRecord/parse/createStudioBatch/prepareBatch/reconfirmBatchDefinition/quoteStudioBatchContinuation | 新报价/父批冻结v2，旧父批缺省v1；旧报价未接受拒绝重报，已接受先原号回查；不改旧fingerprint及账本 |
| W01 下游核对点 | src/lib/tools/toolflow-runtime.ts:395/415/446；src/app/api/assets/generate/route.ts:496；worker.ts:executeStudioTask/executeChannelStudioTask | 显式size和已冻结task不重算，只有缺省新计算受影响；不展开业务改版 |
| W02 采集/耐久 | src/lib/image-studio/provider.ts；worker.ts三处generate及最终本地validation错误；新provider-error-diagnostics.ts/provider-error-evidence.ts | 安全元数据、64KiB/1秒、原异常隔离、PlatformSetting CAS；不改变POST/GET数量、原号或结算 |
| W03 管理员详情 | src/app/api/admin/image-studio/tasks/route.ts；src/app/admin/image-studio/AdminImageStudioClient.tsx | 单task diagnostics=1分支放原getAdminUser之后，单独本地读，不借列表SQL隐式读全页日志；private/no-store与白名单；行内按需显示 |
| W04 构建门 | scripts/check-image-recovery.mjs及已有prebuild；scripts/image-studio-provider-smoke.ts、image-studio-recovery-fairness-engineering.ts、image-async-recovery-engineering.ts、image-dimension-mismatch-engineering.ts；新增聚焦size-policy/diagnostics离线夹具 | 真正接入构建门，不改历史scripts/pricing-legacy-v0954/**/*.source以追随新算法；模拟参数与临时DB，不访问生产 |
| W05 发布与版本 | 有效源package.json/既有release摘要与更新入口；ops/sd2-release-prepare.mjs、sd2-release-profile.json及当前相容guard | 复用当前发布控制与保护，新增受影响文件锁；不重写发布引擎、私有元数据不入Git |

先把v1/v2与诊断DTO小合同固定，W01和W02可分离并行；W03可在DTO确定后并行，worker.ts仅由W02写，W01只核冻结不重算。W04随各包补齐但整批完成后统一构建；W05依赖全部集成与构建。单一执行负责人完成整批Verify/Review，不自动派独立审核。供应商PRE02可独立，不以其未回阻断已就绪本站修复，也不能把待回问题标已修。

### 9.6 后续实施的完成标准与停止条件

本轮仅完成前置计算与文档校验，下面均为后续构建保护/用户手验标准，尚未执行：

1. W01构建门覆盖本节4细比例期望、16标准×三档不变、合法小数/边界/auto/native/拒绝4:1、不合法输入不偷偷1:1；新增函数不操作媒体。有限候选集合内细比例面积至少95%Amax，旧v1重算119样本输出仍与原冻结一致。
2. 造隔离旧父批preparing、部分prepared/accepted/uncertain及新版父批夹具：旧未准备项沿v1、原prepared字节不改，新v2报价/准备/worker请求尺寸一致；旧报价拒绝不消费/不预留，旧原号重复返回原任务；明确继续只改未受理项。对比单任务/批次/画布/人物共享链及已显式size不被覆写。
3. W02合成POST4xx/5xx、summary HTTP200+failed/uncertain、404、result错误、超时/空/HTML/大体、identity冲突和validation不符；首次原因/最后观察/去重和上限正确，日志故障不改变原错误code/retryable/状态/图片/账本。三个worker调用均有绑定证据，GET恢复不得伪造原POST参数；调用计数与改前一致。
4. 恶意safe_error字段、私密prompt片段/URL/token/Base64回显、控制字符、超长数字/对象、原型字段都不得落库/日志/API；未知枚举明确未识别。诊断CAS并发、写失败、旧记录无日志、畸形JSON、普通用户/匿名请求、跨任务错绑定均安全；不是单靠正则清理样例宣称任意自由文本安全。
5. 所有代码与夹具整批完成后执行npm run build（含真实prebuild），汇总修正再统一复核；不跑test:api、不访问真实供应商、不人工改生产造错。沿既有更新入口核SemVer、标题≤8字且加粗、真实摘要、稍后去重、手动检查与输入恢复保护；不以文档或版本号冒弹窗验收。
6. 用户手验：模板保原主图/参数，细比例新请求尺寸合理；管理员原任务可展开安全记录、复制原号、刷新再读；旧任务明确历史记录缺失，有图仍可用、隐藏保持隐藏、未知只查原号。没有自然出现的新失败时标“真实新错误采集尚待观察”，不能收费造错。

停止条件：原号/账本/父批合同被改变、任意诊断泄密、旧父批新算法误用、当前发布源漂移不可安全合并、构建门失败、真实/data异常、原writer无法自然排空、相容guard缺失。保原运行版，禁止以清空未知/全库恢复/降级画质/换供应商/增加重试来过门。构建与健康只证明发布条件，不能保证供应商稳定或实际画质。

### 9.7 发布、回退与前置交接

本轮不提交业务、不上传、不重启、不升应用版本。后续进入实施后按当时实际正式版本PATCH一次；当前c9f0a60d为0.103.0+multiview-private-guard.1，不沿§6历史示例预定0.102.3，也不能绕过其他线程当前保密保护直接发布。复用最新有效源码/受保护工作树，不能将正式根旧dirty/ahead3整树推送；聚焦源代码提交及远端回退点，私有工单/任务号/原图不上传公开Git。

发布控制入口沿ops/profile及当时最新正常主/guard合同；鲜核是检查变化，不是让实施者重做本次前置。数据盘真实挂载/空间、当前完整源和构建、DB及storage恢复保护、旧writer自然退出与启动门均必要。新诊断namespace已纳DB备份范围，更新主程序不做数据迁移。主/guard均保v1/v2批次合同及已有全套保护；退程序不回业务库，不删新诊断键、文件、报价/回执或历史账本。发现其他任务已推进则在其最新有效源做增量，不覆盖其产物。运行证明须含Web/image实际cwd/BUILD/版本及公网可达，普通POST不作为部署健康检查。

交付回执按FIX01–FIX03/LOG01–LOG05对应更新：代码、构建、Git远端、已部署和用户手验分别说明，附真实版本及https://sd2.youdooart.com入口，写“已部署，待用户手动验收”。供应商429/503、完整精确尺寸支持、旧404和Gemini历史原因仍单独跟踪，不随本站发布结案。

### 9.8 附件与资料交接

- [根因单v1.2.0§9](2026-10-22-image-generation-failure-root-cause.md#9-own0103-本站责任与请求边界继续调查)与[own-accountability.private.json](../../docs/materials/2026-10-22-image-generation-failure-root-cause/own-accountability.private.json)：123条参数/原回执、12条供应商边界及4原图隐藏核对，供本站私有实施，不放供应商包或公开Git。
- [size-policy-preflight.cjs](../../docs/materials/2026-10-22-image-generation-failure-root-cause/size-policy-preflight.cjs)：本轮只读设计计算，读取c9f0a60d原函数与上项样本。不是应用实现/构建门；执行结果见同目录size-policy-preflight-result.json。
- [三任务原截图](../../docs/materials/2026-10-22-image-generation-failure-root-cause/codex-clipboard-e3698f1d-7d13-44bf-a290-244eba75dc7b.png)：1014×511，说明2失败1未知的用户现场，不是内部错误码证明。
- [原尺寸不符PNG](../../docs/materials/2026-10-22-image-generation-failure-root-cause/053415e79c8845ef58b85ba47e8ba0795571fed105db4f901dfa1da0ce221178.png)：请求1856×2464、实际1536×2048，原字节/原名与历史完整性证据保留，用于保护返图可见性，不作新生成输入。
- [另一原PNG截图](../../docs/materials/2026-10-22-image-generation-failure-root-cause/0d0ec0b6564fbf2b94244d3d412b0d1899a7cdadc446c2eac5bf2ea94dcad7e2.png)：1275×276，为/generate反馈现场，仅作历史上下文，不夹带修复该独立问题。§7已有供应商DOCX继续可用。
- [供应商单v1.1.0](2026-10-22-fluxport-weekly-failure-support.md)及[版本化ZIP](../../docs/materials/2026-10-22-fluxport-weekly-support/fluxport-7d-support-v1.1.0.zip)：保59条编号、4旧无asset补证及责任边界；v1.0.0留存不覆盖。只交原供应商支持，仍由用户转发。

没有新增用户媒体、没有视频。原图复用既有可读/完整性验证；本轮核关键入口存在和结构可读，非关键辅助不重复逐项hash。跨机器交接需带同一私有附件目录，不拿聊天或Git空路径代替。

可复制的后续实施交接（本轮不发送、不自动执行）：

```text
生图尺寸与错误记录修复
项目video-api-debugger，正式根/Volumes/Data/Projects/video-api-debugger。
按tasks/todo/2026-10-22-image-error-recording-fix.md v2.0.0第9节完整实施，前置已完成。
先核当前有效发布源变化，按W01/W02/W03独立边界实施，整批接W04构建门，再W05聚焦提交推送及保护部署。
尺寸采用标准保持、细比例95%可用面积带；冻结v1/v2，保护旧父批/已受理/未知请求。诊断只记安全白名单，沿PlatformSetting独立namespace CAS，原管理员行内读取。
不重发、不改费用/原图/隐藏，不自动收费测试、浏览器验收或独立审核。构建及相容guard、原号或隐私保护不通过则保原运行版，不绕门。
随单读取第9.8节的原图、截图、私有证据和算法计算附件。供应商问题沿2026-10-22-fluxport-weekly-failure-support.md v1.1.0追踪，不冒已解决。
回执逐项写FIX01–FIX03、实际版本/地址/Git/构建和发布证据，明确“已部署，待用户手动验收”。
```

守门员收口：本轮L2前置已完成，实施与上线未开始；供应商内部原因属于单独外部补证，不阻塞已限定本站修复。主线程源码及方案复核，未派独立审核；供应商文档由隔离写入范围执行者整理。分级误判记录：无。

### 9.9 机器核对摘要

隔离设计计算：119个历史参数、48标准比例档位、2403边界组合；标准变化0、边界失败0。证据size-policy-preflight-result.json，非应用功能验收或供应商出图验证。

正式工单16个本地附件/文档入口均存在，应用src/scripts/prisma/package/public本轮无差异；本轮固定todo/资料索引差异检查通过。全工作区diff检查仅发现他人既有tasks/lessons.md末尾空行，未修改或把它当本轮失败；不整树提交。私有工单、原号和附件保留正式根，不公开推送。方案内曾误写的prepareStudioBatch/confirmBatchDefinition已按真实源码修正为prepareBatch/reconfirmBatchDefinition，不是新增业务函数。

## 10. SIZE-LOG-IMPL01 实施记录（2026-10-22）

**2026-10-23最新执行边界：** 用户要求创作体验联合工单与反馈工单一起落地，先完成以上全部修改、不要上线。当前SIZE/REL/MV/IMAGE并入JOINT-IMPL01，原编号与成果保留；继续实现与已授权隔离检查，不再以先部署SIZE为其余实施前提。所有生产部署、维护、停服、切换和恢复正常开关暂停，旧自动部署安排不再适用本批。lead已确认未有运行发布命令或新attempt/维护；现网及回退点保持。后续最终回执须明确“未部署，按用户要求”，不能用代码/构建通过冒线上生效。

当前结论（2026-10-23 07:34Z）：R09本次尝试已安全收口而SIZE未上线。原登记07:25:37为failed，原两成功成品及失败记录不变；[只读进程收口原证](../../docs/materials/2026-10-22-image-generation-failure-root-cause/implementation/admission-r09/closure-driver-processes.json)扫描353进程、matches/gaps均空，三个已知driver PID均不存在。[现场收口原证](../../docs/materials/2026-10-22-image-generation-failure-root-cause/implementation/admission-r09/closure-live-state.json)确认原31b三服务、两个公网入口200、保护数据同capture，未入维护/启新writer，三功能开关保持false。现转§11整包实施；后来确认机制3必须新增HD写端源码，故最终将SIZE与该必要变更同批一次发布，R09不变产物保留作合法复用回归证，不能再声称最终新增功能也能完全不编译。下面各时点保留为原过程。

R09最新状态（2026-10-23 07:23Z）：两份完整构建已成功，guard BUILD_ID为`NOu-yVXyV-jlus90l8j21`、main为`iR0q80qgo5XttN7rgfObJ`，原内置检查与两份保密扫描均有成功证据。07:11:24–07:11:53第一次切换在维护前因缺既有usage-schema adopt回执拒绝，后续沿原只读adopt补齐，DDL/数据库/业务行写入均0。保留首次原件后，07:16:44–07:17:28第二次切换仍在维护前拒绝：1394条HD记录两次真实扫描耗至15.378秒，超过原15秒总准入期限；本次无已知短锁冲突或自然等待回执，不能把容量问题冒暂时忙碌，也不能由未完成检查推断集合已稳定。两轮均未切换、未启动维护/停止接单等副作用，未进行第三次盲试。07:23:01鲜核线上仍原31b、web/image/HD原服务正常，候选与原失败证据已保留；本轮正在封存安全收口记录，SIZE仍未部署。随后按§11完成已授权五项机制，再以不变候选接续发布，不重新编译同一产物、不伪造旧回执时效。

R09原准备阶段（2026-10-23 06:49Z，后续结果以上段为准）：run `1243443f-ca0d-482c-8ca1-cdfc5accab20`，main `2468d36dc5652a442c8f72c9263543d53ea9fe53`、guard `0816b90a5830f9ff7fd7772df54113091229458a`已聚焦原子推送并核对远端。原checkSources/verifyTemplate核定实际差量、版本、profile/control及main→guard仅package两文件均0；未把新增旧恢复夹具错误写进guard差异。package、stage/capture、窗口refresh均0；原preflight于06:46:32–06:47:16退出0，17有效项=1个resume新执行＋16直接成功原叶，现网鲜准入unstable=false/issues空/canEnterControlledDrain=true，旧attempt仍pendingWholeDrain且safe=false，未提前接受。双prepare于06:47:51–06:49:32均0，私有配方rev6只沿adopt、不调用附加private-plan/apply。随后按用户选择完成原guard→main完整构建，完整成功产物不因后续现场窗口过期而冒构建失败。

最新收口（2026-10-23 06:36Z）：W02剩余下载断言已在隔离catch定位为TSX静态/动态媒体模块双绑定：caughtSame=true、原code为download_timeout，但catch静态类与夹具外部类不相同。仅将夹具改用与provider一致的静态媒体类导入，保留download_timeout/status503/retryable=true严格断言，不改生产下载规则；不将之前外部构造器相等的探针冒正确根因。W02原10组及新增读体边界于06:36:53真实退出0/null；最终resume22项于06:36:48退出0/null。旧恢复/recovery/async/tsc此前成功原证继续复用，整批停写并由同一负责人复核。已进入聚焦提交推送及原发布流程；尚未形成新完整构建或线上切换成功证据，以下失败过程保留。

最新阶段：R08两项失败已整体定位。旧恢复夹具摘录函数时漏注入真实`CURRENT_STUDIO_SIZE_POLICY_VERSION`，业务文件已正确导入；修正限真实导入、sandbox注入及来源登记。W02唯一隔离A/B在同Node20.20.2、封网条件下：A于`stalled_read_waiting`提前退出1；B加3秒有ref失败上限仍未走完原1秒边界，calls=1/cancel=0，随后数据库断连正常，故“只补夹具保活即可”假设被否定。准确证据：[A/B原结果](../../docs/materials/2026-10-22-image-generation-failure-root-cause/implementation/release-size-log-r01/admission-r08/build-failure/w02-lifecycle/result.json)。同SHA控制流已定位到非2xx的`readProviderErrorBody`；[Node官方问题57736](https://github.com/nodejs/node/issues/57736)与[v20.20.2实际源码](https://github.com/nodejs/node/blob/v20.20.2/lib/internal/abort_controller.js)说明临时timeout signal经any弱引用可能失效，本次没有直接观测GC，不把机制解释冒充现场观测。已批准限定本函数使用强持有controller、单个有ref的1000ms总计时器及独立read中断；所有出口清timer/listener，cancel不等待。64KiB、HTTP/重试/原调用/隐私合同不变；不升级Node或顺手改其它signal链。与旧夹具及原W02组必要边界同批修改，之后统一验证；当前尚无新构建、切换或功能验收。

R08失败原事实：guard完整构建于05:30:51.119Z原退出1、signal:null，driver于05:30:51.123Z记录failed，无成功build receipt，main未spawn，线上未切换。原服务器driver及后代已退，后续挂起的是本地SSH连接，核定后只关闭该本地观察连接；此前“构建仍推进”已更正。23项内置prebuild为21成功/2失败，已封存，不能将空日志当成功。下述R08已过17项、鲜准入及双prepare仍为有效原事实；新候选sourceSnapshot变化需真实prepare，旧回执不改标。原构建的成功叶硬绑定旧run/root/时间，现有机制不能跨候选直接采用；已向用户提出沿现有必要构建检查或新增受限复用机制的选择，W02范围变化后暂不执行该选择，先完成修正与实际依赖核对，不默认全部重跑或另造框架。

本轮实际影响与接续：新增provider函数修正使prebuild的recovery-fairness、async-recovery、W02实际执行输入改变，另有旧恢复夹具及pricing（全源树和新prepare）共5项须鲜核；其余18项不能仅因全包hash变化说成业务输入改变。现有runner、私有candidate消费者将成功叶绑定原run/root/有效期，无跨候选复用开关；用户已明确选择“沿现有构建流程（推荐）”，故不新增150–250行跨候选prebuild复用机制，必要内置检查沿原完整构建实际执行。独立17项发布前置限定为16原叶＋1真实受影响的resume，唯一新增直接来源是R08 storage71原atomic；只投影最终provider与两夹具的精确旧/新SHA/gitBlob/bytes及唯一新增旧恢复夹具路径，不忽略其它变化、不递归采用aggregate。完整包、8项schema源投影与现网鲜检查仍真实核对。

当前统一离线结果：旧恢复、provider recovery、async recovery、resume22项及tsc均真实退出0；W02退出1/null且有明确日志，原1秒、预先取消、cancel永久pending、tee及locked-reader边界已越过，剩余下载异常断言在夹具194:63失败，原因待核，不冒仍是超时故障或全部已通过。原两接续文件补唯一新增旧恢复路径映射后resume需定向复核；其余未变成功证据不重跑。用户追加要求尽快完成当前版本上线，已收缩为同一负责人定点修正→冻结→受影响检查→提交推送→新prepare与必要完整构建→保护部署，不再逐个普通小修来回批准、不扩新机制。上轮消息中断后执行者状态为interrupted，已用明确续执行恢复并核无遗留构建命令，不把普通通知当执行已恢复。SIZE完成前仍不混入后两项。

R08已完成阶段（后续构建失败见上，不代表仍在运行）：run `009ae041-fd1c-4921-aa4e-7ea225d42434`，main `fa239a72f397bdc8b01dab0c96d31bd8219a5909` / guard `cecbfdf64200836f22a93b15dc3bcc6af0b500d7`已原子推送核同。source准备、打包、暂存及正式preflight均原退出0；storage71/71、resume22/22真实执行通过，15项直接原叶复用，17项batch completed:true；随后现网鲜准入亦原链通过。仅nginx原成功检查及其它站点既有warn，不冒本项目故障。两候选prepare在05:21:55–05:23:14Z均退出0；guard真实完整构建于05:26:09.530Z启动，随后05:30:51原退出1；main未启动，未切换线上。

R08附加预演拒绝与正确接续：两prepare后旧wrapper的private-plan报Expected recipe revision is stale，仅plan未apply/写数据。完整消费者一次核对确认只有此附加命令误走normal安装预演；build/verify/arm无本run plan依赖，release:120/control-preflight:497已鲜核原安装adopt，works-control:652–659实际switch先adopt/businessWrites0，仅else新安装才需plan/apply；recipeProtection:441无transition保原行，backup沿原R17来源，recovery支持recipe-adopt不重装。真实同入口只读结果revision6/version1.0.6/adopted:true/applied:false/businessWrites0；本run plan/verification不存在符合沿用分支。只取消不适用附加命令，原payload、冻结控制、manifest、旧安装回执不改，不将expectedRevision改6制造rev7；保原拒绝，不重跑17/prepare，刷新后直接原双完整构建。

R07过程补记（原证保留）：helper等待逻辑已冻结，但storage新夹具把外层Date.now当内部起点，跨毫秒会假失败，导致aggregate失败；resume22及15原叶均成功，未运行现网鲜准入。已一次核完两处同类时刻上界，使用真实调用前后时刻包围内部起点；抢锁沿同一个真实admission deadline、不另设1秒，移除含准备/调度耗时的伪5秒上界，继续核错误码、模拟时刻确已越过原deadline和多碰撞deadline不变。生产helper、原15秒期限、normal/candidate/switch字节均未改；storage fixture变化及controller必要SHA pin/profile变化使resume输入真实受影响，故R08维持2/15，不为省该定向检查另扩1/16来源框架。R07已正常failed收口，不抹失败或把原成功叶改成失败。

R06结果与后续限定修正（04:39Z后）：main `de9fc0b9a098702e0d88eda599a11d0520c52a21`、guard `32f3f71683fddedfc83c976eb6c280db22dab64b`已原子推送核同；run `b1a58279-1d4a-4b09-8dfb-929fb9350ba3`原prepare-source/package/stage/refresh退出0。04:34:03–35:13Z原preflight外层退出1，但3项新执行均0（closed486、storage39、resume22），17项batch成功＝3新＋14原叶。149目录全部核完且拒绝为空，旧attempt正确pendingWholeDrain=true、accepted=false、historicalPidKnown=false；旧恒定拒绝确已修复，未构建或切换。一次内存只读取证核原source hash不变，04:38:31.133–43.971Z两次job及fork签名相同，afterCanonical因根瞬态检查将3个缓存临时剔除，集合签名因此变化；缓存字节/身份/区间及pending稳定字段均无变化。原断言未留具体瞬态名，不能追认成discovery.lock；此前49ms发现锁观察为独立事实。原生检查成功与外层拒绝均保留，不第三次盲跑。

批准在既有observe/assertNoTransient处做限定原地接续：仅本次protectedIncrement、非final admission启用；首次必须实际完整读到canonical discovery.lock合法owner，并绑定当前运行源、原HD PID/Invocation/startTicks/cgroup/cwd及7实际源码与双归档，不伪造prepared候选。自然释放后续当前检查，不重新跑13秒整扫；单次reconciliation共用原15秒总截止，不逐锁续期。首次缺owner、坏字段/未知owner/超龄、其它锁/pub/tmp、身份/实体变化或读取缺口仍拒绝；已验证owner自然删除的过渡仅等待同inode消失，不接受新无owner目录。final/drained仍严格无锁，原candidate/switch/15秒函数与pending→真实whole-drain→accepted不变。复用同一次既有前后实体及来源快照，不按每个短锁重读1394条或全控制树；观测字段不入稳定签名。范围限HD helper既有入口、storage fixture、原2接续文件的限定元数据/fixture及profile。只补storage/resume两项；HD-closed执行函数/依赖与模块加载行为等价后，直接核R06独立成功atomic原时间/hash/log/manifest/source，沿原14叶合为15项复用，不采用失败外层、不递归/新增来源框架。当前实施中，未新run、未候选构建或上线。

当前准确根因与修正批准（04:10Z后）：R05第二次同run鲜准入仍退出1，17项原证完全未变且未重跑。一次40秒只读观察证明发现锁约49ms，但无锁、1394条job身份/字节稳定的3.93秒扫描仍失败；逐个独立核149个run，结果144原规则通过、4原retired延后排空、仅1旧attempt拒绝。该旧attempt在02:35–02:38超时，当前job是02:42的后续成功attempt，旧helper错误要求两者executionId一致；其拒绝又使inventory后100项跳过，误报汇总不稳定。旧PID/退出回执确实未留，不补造；全/proc357个无读取缺口，无相关处理器或TMPDIR，原HD身份保持，7源实物与main/guard档案一致，3缓存已知精确字节。已排除“流程循环前置”假设，现有prepare依赖正常，发现锁历史碰撞细因仍未知，不改等待合同。

批准的限定修正：既有closed-cache入口识别唯一、已被后续attempt替代的旧encode_timeout区间，保同key/版本、尝试顺序无重叠、目录/缓存时间、属主/链接/精确字节与编译来源、最新processor已退及当前全HD/TMPDIR进程无遗漏。入维护前只记pendingWholeDrain，不能声称旧PID已退或safe；只有原whole-service drain实际inactive/PID0/cgroup空/相关全进程无缺口且原服务身份核定后才accepted。四旧retired不改，不加手工ID白名单、不删目录；所有提前返回/恢复/失败消费者必须保持同一未排空不接受语义。inventory各项独立收集真实错误，任何未知/失败最终仍unsafe。范围仅hd helper、2专项fixture、原2接续文件的批准差量/执行集及profile；新增影响只补hd-closed-cache、hd-storage-preflight、preflight-resume三项，14项直接复用10cf11＋R04candidate/runtime/canvas3，禁止递归引用R05或扩大框架。候选解析/来源、切换及15秒等待函数保持原字节，原tsc/36与业务证据复用；鲜准入、完整构建、备份/真实排空/切换仍执行。当前实施中，未构建或部署。

SEQ01连续执行清单（2026-10-22用户明确要求；2026-10-23追加REL-MECH01明确安排在当前批次安全收口后，原后续项保留，固定todo共用入口指向本节）：

| 编号 | 任务内容 | 完成标准 | 当前状态 |
|---|---|---|---|
| SIZE-LOG-IMPL01 | 尺寸与错误记录修复 | 保护部署完成，交用户手验 | 进行中：R09双完整构建成功但未上线，尝试安全收口；SIZE业务内容保留，与REL-MECH01必要HD写端变更同批最终发布 |
| REL-MECH01 | 五项发布机制整包 | 五项实际实现、隔离故障A–E统一验收，实际发布/恢复有证 | 进行中：首次19项8通过/11失败，已归4类并整批并行修正；2项HD补最小原因证据，8原成功保留按依赖复用，未完成审查、新构建或发布，见§11 |
| MV-DEFAULT01 | 多视图发布收尾 | 一次梳理完整发布链后恢复正常版，保密及数据保护不退 | 等SIZE完成；已获恢复授权 |
| IMAGE-BATCH01 | 图片整批 | 全部有效要求与配套整批实现、统一必要检查及保护部署 | 等MV完成；HD策略4仍须原两张对照画质确认，未确认前保策略6 |
| FB-FIX01 | 反馈工单落地 | W01–W06及RC06修复、聚焦提交/保护部署，历史缺证和手验单列 | 用户2026-10-23新增授权，登记队尾；按原反馈单依赖将复用协议、双重试等必要修改并入MV恢复阶段，不打断当前SIZE/REL；完整范围及状态见反馈单§16 |

R05最新阶段（04:00Z）：main `e0fe6fd6` / guard `8f8c9b5e`已推送，run `1be9c13d-cec8-464c-96a9-53242d0ad0b5`打包、暂存、fresh refresh均退出0。03:54:00–26Z外层preflight退出1，但唯一实际执行的接续fixture22项完成/status0，17项batch completed:true（1新执行＋11直接10cf原证＋5直接R04原证）。拒绝在随后retired HD入口的严格鲜准入：HD根出现过临时项；原断言仅记录布尔值，未留名字，具体对象/owner/PID/租约类别未知，不追认成某个已知锁。04:00:25Z有界只读核对transientEntries为空；不是已确认closed-cache内容或来源拒绝。继续同run只重做鲜准入，复用完整batch、不再spawn17/1项，不删锁、不改代码或重开run。候选prepare、完整构建、线上切换仍未开始。

最新阶段（2026-10-23 03:32Z后的接续，以下过程保留）：R04 `b87ce364-6722-413e-b756-42fd3c78d952`的正式preflight退出1；5项新执行通过，11项沿10cf原证复用，唯一失败是preflight-resume隔离夹具的合同字符串多出一个右括号，不是真实生成合同解析失败。R04整体仍记失败，候选prepare、两完整构建和线上切换均未执行。已批准仅在原两接续文件/profile修正该夹具并沿已核对输入等价的5项独立成功原证续接；11项仍直接引用10cf叶子原证，5项直接引用R04叶子原证，不递归、不伪造整体通过或原时间。只有失败的接续项重新执行；依赖不等价须说明具体原因，不能仅凭名称/退出0复用。最终17项有效、鲜准入及其后必要构建/备份/切换门齐全后才可发布。当前仍在完成此限定修正，不冒已通过或上线。

用户明确授权W01–W05完整实施、聚焦推送和保护部署。保已有图片、旧批次和未知原请求，不重新生成、不重复扣费。SEQ01最新授权顺序为本项部署完成后，整体梳理多视图发布问题并恢复，最后做IMAGE-BATCH01；当前SIZE发布不提前启用现网受限的多视图新生成/新视频批次。

| 编号 | 任务内容 | 完成标准 | 当前状态 |
|---|---|---|---|
| SIZE-LOG-IMPL01 | 生图尺寸与错误记录修复W01–W05 | 整批实现、必要发布检查、聚焦提交推送与保护部署，交用户手验 | 进行中：业务整批实现已提交15c73450，类型及离线配套检查有证；发布控制已整体纠正路径属主判定并推送，待新控制输入统一检查、两完整构建及保护切换，未部署 |

执行计划沿§9.5，不另改已定方案：固定v1/v2及安全诊断合同后，W01/W02并行，W03按DTO依赖接入；W04随包补齐，全部集成后统一构建与同负责人源码Review；W05最后保护部署。worker.ts只由采集工作包写入，避免并行覆盖。正式根已有脏改/资料不作整树发布输入，Git从当时鲜核有效保护源隔离，提交仅本项代码、配套与安全发布文件；私有任务号/原图/证据不公开上传。

守门员等价开工检查：项目/路径、明确实施授权、§9合同、脏工作区、已有失败复盘及手验边界已核；实施与发布按L4保护，只有合成离线构建安全门、构建一致性、备份/回退、服务与公网健康，不自动业务功能验收、浏览器或收费测试。W05不得沿此前18轮发布失败继续盲跑，也不借此改写发布引擎、放宽门槛或恢复暂停功能；不能安全发布时保原运行版，完成独立工作后说明具体缺口。

附件读取沿§9.8：原调查、私有参数/回执JSON、算法脚本与设计结果、三张原图/截图、供应商v1.1.0正文/ZIP及§7原DOCX；不将资料里的历史建议当作新的执行授权。现有关键原件可读，复用完整性证据，不重生成、重新转码或外发。

阶段更新（2026-10-22，后续梳理时点）：W01–W04及配套整批完成，业务26路径提交15c73450；类型检查退出0，安全发布prepare及源语法检查已有证。首轮run27eaa64d的17门通过，但在prepare/build/switch之前发现公证读取错误要求app属主产物为root文件，故未执行候选构建或生产切换；原失败/停止记录保留。控制文件及所有相关消费者已整体复核，修正为main9b50772/fallback5b957ef并推送，36项离线控制检查通过；业务内容未改变，类型证据复用。新run10cf6c09按新manifest重跑17门后才进入两完整构建；本记录不冒新run已通过、已部署或功能验收。候选0.103.1尚非本项已发布版本，父线程不重复负责人测试。证据：[protected-release-review-r03.json](../../docs/materials/2026-10-22-image-generation-failure-root-cause/implementation/protected-release-review-r03.json)。

W05当前必要配套：现网保护源的旧发布入口强要求normal main开放pricing/canvas写入，与本项保持暂停功能关闭冲突。已批准只在本项独立复制的控制包增加受限`protectedIncrement`合同：精确绑定当前31b恢复源及原已安装保密/数据证据，main/guard三项保护均false，私有配方/URL封口不变；旧normal断言不放宽，禁止与normalContinuation/reuse混用，旧run/R17–R19不改。修改仅贯通prepare、manifest、候选源码/receipt及canvas mode消费者和对应正反例；不重写引擎、不延TTL或窗口，不恢复MV新生成。当前正在补齐工程夹具与冻结profile，未执行本项生产切换。

最新自然检查点：run`10cf6c09-d7b4-4986-b3b8-0868dd8ca1cf`的17个原子回执均退出0，batch已生成，外层preflight仍在收尾只读环境准入，尚未确认整体命令退出。main/fallback的prepare、完整构建、切换均未开始，无已知阻塞，现网31b未变。实际候选main为`v0.103.1+image-size-log-guard.1`（9b50772），不是已发布版本。

后续检查点替代上述“外层尚未退出”：外层preflight退出1，17门仍全部0；失败在鲜核HD目录时正常后台出现瞬态`.lock/.publish/.tmp`，不是业务夹具失败。02:18:31Z只读复核集合已空、HD原进程未变；未删文件、停进程或生产切换。负责人沿原完成batch checkpoint先刷新窗口、另留日志重做只读准入，不重复17门；同类再现先定位安静窗口，不循环补代码。本项仍未进入prepare/完整构建/切换。

SEQ01接续定位：第二次仅只读准入又返回`unstable=true/issues=[]`，原函数未保存具体瞬态，不能倒推为发现锁。负责人随即停止重试并有界取证：首轮确有真实HD任务、末次job写入02:16:36Z；随后1363个job均终态（1337 ready/25 skipped/1 failed），连续65秒元数据摘要未变、原HD进程未变且无持续临时文件。源码30秒发现周期/5秒检查只说明短租约可能存在，不冒第二次失败已定位。现有15秒同owner发现锁接续依赖已prepared候选，本阶段不符合，未挪用。主管基于实际占用已结束的新证据批准唯一一次原preflight接续，仍复用17门、不改断言；若再拒绝，停止第4次并整体核前置扫描与受控排空职责后定向修正，不循环等待或重跑全套。

第三次准入于02:30:05–32Z仍退出1，已停止第4次；1363/121计数不变不代表准入成立。随后原closed-cache检查得到确定根因：117个实际执行目录中112个沿原规则通过、4个旧76ef run由原retired专门分支保持处理，唯一新增拒绝是02:16:36.398Z真实ready且已退出的31b任务，其3份tsx缓存被报`Unknown tsx cache bytes`。inventory把拒绝折叠为`execution_directory_present/unstable=true`，所以等待静止无法解除。负责人已另行实读通过既有5项真实源/编译器/tsconfig来源证明，原诊断与proof分别存本run stage的`hd-closed-cache-diagnosis-01.json`、`hd-current-source-proof-01.json`。

主管批准仅私有`hd-storage-preflight`、既有`hd-closed-cache-engineering`及精确tracked profile配套：按实际3组hash/文件名/31b源绑定证明，不放宽未知执行/活PID/租约/时间/坏字节，不删缓存、不动4旧retired分支。该helper同用于前置、prepare、正常切换前后排空及固定guard恢复，须同批核其影响；业务源和原类型证据不变。原10cf冻结输入及全部失败保留。用户明确“不重复已过检查”：先核17项实际影响，复用输入未变的原回执，只补受影响项；尚未批准仅因新manifest而全套重跑，若现有接续缺能力先提出最小适配，不造新运行回执或扩大通用框架。当前仍未prepare/完整构建/生产切换。

SEQ01最小复用适配已批准：既有checkpoint确实仅支持同run同完整manifest/privateSha，现有入口补限定本次10cf原batch的来源引用，只扩`control-preflight.mjs`与`preflight-resume-engineering.mjs`，不新模块/框架；合计两HD文件、两接续文件和精确profile，同批修改后统一验证。6项受影响需新执行：hd-closed-cache、hd-storage-preflight、preflight-resume、candidate-lifecycle、runtime-source、canvas-batch-schema。11项实际输入未变复用原证：release-protection、guard-recovery、candidate-reuse、retired-hd-cache、cutover-driver、cutover-safety、certificate、usage-role、normal-continuation、deployed-usage-schema、multiview-works。负责人核直接及间接依赖，保原root-owned回执/日志、原run/时间/hash；新batch区分reused/executed且消费者仍走assertControlPreflight，不把复用造成本次新执行。缺失/失败/篡改、参数或依赖漂移、非批准差量、业务树变化、不匹配run均拒绝，来源证明不得互递归。环境鲜核、完整构建、备份/排空、正常切换/恢复及原TTL不复用或放宽。未变业务tsc/36项及业务工程证据沿原结果，不另跑功能验收。此为用户不重复检查要求的必要定点配套，并非恢复旧失败发布或新增通用复用框架。

整批停写及发布包节点：4个改动模块语法、同lead静态Review及profile检查通过；接续control约+224/-26、fixture约+215/-3，两HD共+14/-2，无新增模块。新main`b82de1fbc571667d7c536bf8606fb555da7dc2a7`、guard`9bc02ea3f6c88ccfc36a1b7b0f1e6b36783c93d8`已双分支原子推送并ls-remote核同，双方仅package版本2文件差异；业务相对15c实现保持。新run`ef45c89f-b088-4638-9fc1-35507f173d68`已冻结，进入原打包/暂存链；鲜核六角色仍31b原PID/Invocation。原tsc/36/17未重复运行，6/11及新鲜准入尚待真实结果；当前未部署。

ef45暂存已完成；末端manifest下载连接中断仅单次续传，字节SHA与原capture一致，未重做stage。03:12:39Z正式preflight在新6项spawn之前被接续新增的`rootFile('/usr/bin/node')`拒绝，错误`Untrusted root input`；prepare/build/switch均未执行。主管要求把此前app-owned误套rootFile与本次系统工具误套视为同一输入分类问题，停止按单路径补丁后再跑；本批所有root控制材料、app产物/源码、系统工具/合法链接及大小、tar、原回执一次分类核真实属性和既有正确入口，提交完整最小修正及影响范围，不新增证明层/宽泛例外。原ef45拒绝与6项未运行事实保留，不重复17或业务构建；这是发布接续实现缺陷，不冒业务或供应商故障。

ef45输入分类整批结论：原子收据0，6项确未启动。Node实际root:root/0755、98,932,688B、nlink2、ctime为9月15日，nodejs合法别名到同inode；失败是把控制材料single-link误套给系统安装程序，不是权限不足。其余真实输入已一次核全：root manifest2/控制108/源manifest4/tar4/原回执18/日志17均root0600/nlink1/canonical；5项HD源为app1004/0644/nlink1且沿原5hash安全读取，TS入口9.11MB app/single-link，Python及SQLite实际解析文件root-owned且旧ctime。批准仅两接续文件/profile明确system/application读取类型：system允许合法hardlink/alias，但实际路径、root owner、禁group写、regular/有界大小、ctime早于旧批、NOFOLLOW fd及前后全identity/hash稳定仍严格；nlink必须读中不变，父路径安全不降。application与root控制/包/回执仍single-link，HD原证明不增层。补系统hardlink/alias正例及app/root hardlink、owner/write/ctime/size/读中替换反例；随后一次统一Verify/Review和首次6/11执行，不扩其他已过检查。本修正未完成前不新run，原拒绝及同类计数保留。

## 11. REL-MECH01 五项发布机制整包（2026-10-23授权转交）

来源：线程`01a0f0cf-fe58-7f30-a59c-58db70ddf8be`转交用户明确授权：“按这个方案，发给‘处理外部事项’线程，让它先把当前批次收口，再把这五项发布机制一起完善，并按你说的故障场景验收。”本节为已确认实施安排，不仅是建议或文档任务。先安全收口当前批次并核实际交付/线上/恢复结果；已完成部分复用原证，不重复构建发布。之后五项整包实施、统一验证与审查，不在本批中途展开大改、不恢复其它暂停事项；共用窗口/文件/服务器沿既有协调规则。R09已停在维护前、保持原线上及保护数据，完整构建成功不冒SIZE上线完成；本包进入三工作包并行、一个负责人集成阶段。

范围与最小执行取舍（2026-10-23）：原HD每轮执行的PID/startTicks/原退出仅`hd-image-processor.ts`的真实回调可可靠取得，旧`HdAttempt`未存而job最新身份会覆盖；单靠发布控制外部观察不能保证抓到短进程原退出。因此机制3完整交付须最小修改`hd-derivatives.ts`与`hd-image-processor.ts`等实际写端，具体字段/保存与兼容由整包合同固定，历史缺证仍只沿真实whole-drain，不补造原PID/退出。主管选择同批实现及统一验证后最终一次保护发布，不先发布原SIZE再单独发HD，也不广改独立HD组件架构。R09原两成功产物完整保留，用于A/E证明窗口过期且输入不变时合法复用、完整构建增量0；新增HD源码后的产物按真实输入变化正常失效，只完成所需一次主/保护包构建，不把它称同产物重编译。SIZE原业务改动与未变检查证据保留，同一尚未交付的0.103.1不重复抬号；此必要变更已向用户说明，未扩大权限、费用或生产数据改写。

三个并行工作面：①不可变app产物身份与现场鲜准入分离，沿既有封存/复用原语；②有版本共享ops入口、任务/attempt耐久记录与具体错误分类；③HD库存扫描/合法锁累计15秒分离、历史whole-drain及未来真实attempt写端。同一负责人拥有prepare→arm→switch→恢复消费者集成，先冻结共享合同与写集，整包完成后统一A–E/必要影响检查及Review，不分包边测边上线。完整扫描仍受现场窗口/审批/候选准入总期限限制，不无限延长或略过来源和实体核验。

冻结实施落点：隔离main工作区的`ops/release-engine/v1/`首次从已核原54模块继承为唯一规范控制源，`ops/sd2-release.mjs`为共用入口；后续每批仅JSON引用app产物/完整capsule、独立engineVersion及控制集合hash、保护和现场配置，不再复制代码改runId。协议目录v1与实际SemVer版本分开，版本单一来源。保既有prepare/profile的只读历史相容，不修改R09冻结材料。artifact包拥有candidate reuse/evidence及来源/恢复baseline兼容；kernel包拥有输入类型/错误分类、task/attempt耐久核心和隔离夹具；HD包拥有两真实HD源、库存helper及对应夹具；lead独占common/contract、prepare→arm/switch/backup/recovery/public与CLI集成。

未来HD写端合同：每attempt新增executionId、原processor的pid/group/host/startTicks、真实close的code/signal/observedAt及组退出确认；onSpawn先耐久落盘再发送原工作消息，失败不能继续冒已记录。close独立归原attempt，迟到回调不覆盖后轮，不拿当前job最新身份反判旧轮；字段兼容新增，旧记录缺失继续pendingWholeDrain，只有真实whole-service drain才可接受，不改原图/就绪结果、费用或未知原请求。发布attempt同样独立PID-startTicks/原退出/阶段；中断先查活进程与现场，副作用前允许鲜核接续，副作用后走既有固定guard恢复，不重发业务。原SIZE业务独立检查原证复用，HD真实变化影响的源码/类型/native来源与新主保护构建才重核。

审查边界：REL-MECH01用户本次已明确授权统一验证和审查，且涉及发布/回退及反复失败的L4路径；因此在整包Verify之后，由同一lead安排一次独立只读审查，只看五项机制、HD写端及A–E/发布证据的有效差异。审查不写文件、不测试或操作生产、不扩全站；lead汇总处理实际发现并仅复核受影响内容。原SIZE/后续产品功能仍由用户手验，此专项授权不扩为通用自动功能验收。

历史独立校验兼容（本批已核差量）：旧版validate/verify-original可留下已证源码/编译字节的缓存，其生成晚于encode.finishedAt且没有verificationHistory，不能硬配旧encode时间段。仅由实际旧源码/协议证明该版确实不留校验history，且同key/真实sourceVersion、各cache完整来源字节、owner/link及当前完整进程核对均成立时，列`unrecorded-legacy/pendingWholeDrain`，preflight/prepare永不accepted；原whole-service真正inactive/PID0/cgroup空且全相关进程核对无缺口后，才证明当前切换安全，不声称补证旧PID/退出/时间段。新协议本应留证却缺失、有execution/history、未知来源或身份变化不得降级；不按具体run/目录或固定缓存数量放行。原已匹配旧encode_timeout的强区间规则保留，同批B/D含旧版排空与新版缺证拒绝。

统一检查影响口径：19个控制项中，13个原项实际函数/消费者/夹具改变，2个新增kernel/entry；其余4项（release-protection、retired-hd-cache、cutover-driver的纯approval、usage-role）旧核心及隔离逻辑原成功证据仍有效，不因换目录/集合hash/过期而宣称失效。旧10cf叶不含新入口所需controlInput，主管选择本次首次共享入口/原子回执合同集成时随整批执行这4项一次，避免另添四组专用旧证投影层；不是冒充它们的旧业务逻辑失效，也不是借用旧完整构建授权。以后窗口/attempt从这批新直接成功叶复用，不再次运行。其它SIZE未变业务项保留原证；19项静态检查和现场admission分为相邻两phase，静态原叶与时间不改，admission消费真实新的5分钟窗口，不延长TTL或补造新构建。

统一Verify首批实证：64个入口/模块语法检查、`tsc --noEmit --incremental false`、`git diff --check`均原退出0；tsc原进程及观察会话均已结束，不把观察连接状态冒实际执行状态。本地聚焦候选main `75aac91495765d3dbd72f0eb3d716904a4b47b29`、fallback `f1c81136481ea5e5285dde80596d8d1262e40587`，两者仍仅package版本两文件差异；当时尚未push/新构建/部署，不当最终发布版本。engineVersion为1.0.0，控制集合63模块；正在冻结本次JSON/打包输入，接续Linux统一19项和A–E，未冒这些场景已通过。R09原双产物及其时间保持不变。

转运准备差量：源包生成原退出0，首次传输tar组装退出1，原因是两份历史只读schema证明误从本次implementation根取址，而原计划指向projects-design-alignment/r08-final-proof原件；当时Linux19项/A–E尚未启动，不能记为业务或控制检查失败。原失败及部分包保留，按原计划和既有摘要一次核对全部转运输入的存在、解析路径及原字节后，仅重做组装/传输，不改源码、不新开run、不重跑已成功源包与既有检查。

09:13:06Z转运接续完成：路径及bootstrap目录布局修正后，77项[输入清单](../../docs/materials/2026-10-22-image-generation-failure-root-cause/implementation/rel-mech01-20261023/build-61ce01b5-e348-4472-8756-b72141a36cda/transport-input-inventory.json)核对、tar/摘要、远端解包及同77项原摘要核对均退出0，无遗留传输进程。首次partial及退出1仍保留；源码组包、64语法及tsc未重跑。此后开始安装冻结共享入口并接续Linux统一19/A–E，转运成功不冒检查已通过，尚无新完整构建或线上服务操作。

09:14阶段：冻结engine安装退出0；capture原child在09:13:56–09:14:15Z退出0、phase succeeded，生成manifest。preflight原child于09:14:45–09:14:50Z退出1，19项尚未spawn；拒绝发生在原31b共享node_modules/.prisma/client运行库读取，实物uid/gid1004、mode775、single-link且ctime早于batch，不是进程占用或已运行业务检查失败。原capture及失败保持，生产无effects。先一次汇总共享依赖清单的全部读取类别/实际属性差异和可信来源，再选最小通用修正；不修改生产权限、不按具体文件/run放行、不统一放宽group-write，不盲开run或重做原通过项。

该次输入分类整批取证已收口：40,368项依赖均1004:1004，23个链接限同树，文件single-link，无access ACL、晚ctime或foreign owner；只有4个原生成native依赖为775。gid1004的主组/附加成员及当前NSS已核，仅原gouki账号，无额外writer。既有recoveredGuardBaseline钉住root0600/chattr+i的原成功guard seal，source31b、BUILD、原退出0及锁文件摘要一致；4项dev/ino/uid/gid/mode/link/size/mtime/ctime/SHA与其封存依赖快照精确相等，原基线1686源码也核同。批准仅control-preflight与preflight-resume的依赖专用读取/同根因两消费者及原夹具修正：仅完整seal/source/lock/成功原回执与每项身份/SHA同一、鲜核app唯一私有主组且无other-write/额外ACL writer时接受group-write；普通源码、编译器、控制及产物仍原no022/single-link。不按R17、4个文件名或run特判，缺证/漂移如实分类拒绝，不修改生产权限。整批停写再统一验证，主管不重复已完成40,368项/1686源码取证；原失败和19未启动事实保留。

09:26:53Z旧attempt `61ce01b5-e348-4472-8756-b72141a36cda`已由实际kernel关闭为failed，registry同步确认；[关闭原回执](../../docs/materials/2026-10-22-image-generation-failure-root-cause/implementation/rel-mech01-20261023/build-61ce01b5-e348-4472-8756-b72141a36cda/closed-status.json)显示ownerStatus:none、activePhase:null、nativeChecksSpawned/buildsStarted均0、productionEffectsStarted:false。保原capture0与preflight1；两文件修正使engine/source真实变化，故同task下准备独立新attempt，不覆旧失败。仅重核两处语法/受影响组和此前未执行19；其余原语法及应用tsc复用，不声称完整验证或上线完成。

随后两文件已停写：两处node语法与两worktree差异检查原退出0，原tsc及其余62项语法未重跑。[冻结原件R02](../../docs/materials/2026-10-22-image-generation-failure-root-cause/implementation/rel-mech01-20261023/freeze-r02.json)对应本地main `e060e5bb420ad6d65c8c1951e721db7965c44cd8`、guard `2279a3819dcedfdc5643abb2f3704f69740b64c9`、engine 1.0.0集合`c058746e8908b9bbac1a461551342ef6e14c946ee404e9594587c8a10ee60f7d`；新attempt `d0106920-cd21-443d-a4f9-7e21c93054be`开始沿共用package入口生成真实新输入包，当时尚未push/完整构建/部署。原resume组仅随首次19项统一执行一次，不额外开重复轮。[输入分类只读原证](../../docs/materials/2026-10-22-image-generation-failure-root-cause/implementation/rel-mech01-20261023/diagnostics-dependency-input-01.json)已读，保原命令/退出/完整身份及明确缺口；其中安装程序历史首次赋775的动作未追认，未把已封存精确相同字节冒成安装行为实录。

新attempt源包、09:57:14Z转运77项/解包、engine安装与kernel start均原退出0；capture原child09:57:32–09:58:08Z退出0。本次确已越过依赖分类读取，19项首条原子回执09:58:52Z，整批10:02:23Z自然结束：8条退出0、11条退出1，signal/errorCode均null，不是超时；kernel于10:02:24.148Z记terminal failed。观察SSH尚未返回不等于检查仍在跑；先保原19日志/atomic/phase退出及相关进程组/fixture残留实况，仅在确证后收口观察连接，再一次分析11失败共因和依赖影响。此时未逐项修补、未开新attempt/完整构建或服务切换；后续仅重核受影响项，8条原成功是否可复用须按真实依赖判断，不能按名称或集合hash直接断言。

主管已直接读取[19条原atomic回执](../../docs/materials/2026-10-22-image-generation-failure-root-cause/implementation/rel-mech01-20261023/build-d0106920-cd21-443d-a4f9-7e21c93054be/native-control-preflight/)的run/开始结束时间/原退出字段，确认上述8/11口径；未重复执行测试，也未以回执齐全替代远端进程组退出证明。

d010收口核验：原wrapper/phase PID均已无，全/proc核对无读取gap且stage关联为空，按原PID关联的PGID/SID查询0行；原phase退出1及terminal failed保留。仅关闭本地SSH PID31512，transport退出255不能覆盖或冒充原phase/19项退出。此旧attempt不重复扫描。整批11失败归4类：5项AST/VM装载欠同步；3项隔离目录、授权时长及历史样本合同欠同步；1项shared/legacy负例期待边界；2项HD原cacheRefusal/命中PID原因尚需最小补证。前9项可在既定合同内定点修正，原两worker与lead并行；AST/VM复用已核显式绑定/真实依赖方法，覆盖所有受影响消费者，不删真实断言；样例按真实合同修正，不延长生产TTL、降低历史缺证要求或改原记录。HD仅补一次必要原因证据，原态缺失不能由后态猜造；8条原成功叶保留，待依赖映射决定复用，不默认重跑全部19。

整批修正阶段：前9项已停写。HD唯一有界隔离复现退出0，确认该次两项受到主机真实ffmpeg进程拦截；原09:59占用仍unknown，不能把新复现倒填为原失败原因。该诊断不作成功测试叶、不代表整包通过。后续仅修正隔离夹具不受主机真实视频处理进程干扰，真实进程命中/未知owner/whole-drain负例及生产枚举规则保持；实际发布admission仍须按当时现场独立核对，不把外部进程默认无关。当前收尾HD隔离及8成功叶复用的真实合同限制，未新开整轮检查、完整构建或发布。

### 五项实现合同

1. 构建与发布尝试/现场时效分离。依据代码、锁文件、构建配置/工具及产物身份复用；仅窗口或现场过期就刷新现场证据，只有真正受变更影响的构建/检查失效。主包及保护/回退包均核兼容，权限及时效保护保持。
2. 完善现有ops为各批共用的有版本发布/恢复入口；每批传产物及配置清单，不再复制脚本临场修补、按具体目录/任务编号增特判；保历史兼容和有效保护。
3. 任务与attempt分离。每次尝试独立编号、PID/启动身份、状态及原退出；后成功不覆盖旧失败，不拿最新executionId判断旧尝试。历史缺证据采用有界停止接单与真实服务排空证明当前安全，不补造历史退出；覆盖迟到写入及重启。
4. 错误明确区分可重试忙碌、永久输入/来源错误、证据缺失及不适用，给具体对象/原因/下一步；不把永久不匹配折成unstable。一次汇总可安全独立检查，副作用或依赖已失效的步骤不得为汇总继续执行。
5. 阶段可安全接续。昂贵构建前核控制材料、输入类型/权限及恢复；测试与上线同一产物。切换前鲜核、停接新任务、排空在途、切换、健康验证并恢复接单；各阶段耐久记录，中断鲜核后接续或回退，重复运行不重扣费/创建任务，不丢进行中的工作/数据，不长期保护却宣称完成。

### 隔离故障验收A–E

| 编号 | 场景及完成标准 |
|---|---|
| A | 构建成功后窗口过期，输入及产物未变：刷新现场证据后继续，新增完整构建0次；真实输入变化必须正确失效 |
| B | 首失败次成功、多轮、迟到结束/写入分别判断，不增具体目录放行；历史缺证据路线证明真实排空 |
| C | 准备、排空、切换、健康、恢复接单边界隔离注入中断/重启，能接续或回退且状态与现场一致，业务不重复、任务数据不丢 |
| D | 永久输入错误、权限/文件类型错配及真正忙碌首轮准确分类具体对象/原因，适当情况才重试，独立问题一次汇总 |
| E | 验证产物与上线产物一致；主/保护包兼容与回退有效。整包改完统一验收，汇总问题后整批修正复测；未变证据复用 |

不在生产制造破坏。沿当前Node/systemd与已有账号权限，不迁移平台或引入收费服务；新购买、扩大权限、生产数据覆盖、不可逆删除不在授权内。最终分别交代本批收口、本包五项实际实现、A–E原证、复用/重跑范围、真实部署/恢复及缺口，不能以测试/文档完成代替上线。

### 已有资料与原件入口

- [既有S5/S6/S7及S8授权](</Users/gogo/mac/tasks/todo/2026-10-01-codex-model-routing.md>)、[审计原JSON](</Users/gogo/mac/tasks/reviews/seedream-thread-workflow-20261019/review.json>)及[转交原文/发送回执](</Users/gogo/mac/tasks/reviews/seedream-thread-workflow-20261019/external-release-mechanisms-dispatch-20261023.json>)：已实读对应原文和release_followup/progress_check_20261022/external_thread_check_20261022字段；不重新全量调查，未把其它暂停事项恢复。
- 本单§10及[SIZE实施原件目录](../../docs/materials/2026-10-22-image-generation-failure-root-cause/implementation/)：R05未完整构建时的17项复用、旧attempt/最新execution错配、缓存遗漏、输入类型误用，以及后续修正均保留；使用前核差量，不把R05误说成已重复完整构建。MV相同main/guard重复构建与新窗口批准仍绑旧窗作已知回归材料，不重做全量调查。
- 开源参照已读取：[MinimumCD不可变产物](https://migration.minimumcd.org/docs/migrate-to-cd/migration-path/pipeline/immutable-artifacts/)的构建/部署分离和输入身份；[Capistrano实际代码](https://github.com/capistrano/capistrano/blob/master/lib/capistrano/tasks/deploy.rake)的starting/updating/publishing/reverting/finished及symlink切换；[BullMQ关闭文档](https://docs.bullmq.io/guide/workers/graceful-shutdown)及[worker.close源码](https://github.com/taskforcesh/bullmq/blob/master/src/classes/worker.ts)的先停取新、再等在途、最后关闭资源，其close自身不提供本项目所需有界期限；[AWS安全幂等重试](https://aws.amazon.com/builders-library/making-retries-safe-with-idempotent-APIs/)的原操作标识与副作用/迟到请求边界。只提炼机制到现有Node/systemd，不迁移依赖、不沿第三方队列重试重发本站付费任务；已读不等于本项目已实现或验证。
- 无新增图片/音视频附件。旧资料/日志保持原路径及隐私，不公开私有内容；后续新证据归本项目正式资料目录及本索引。

## 12. PLAN03 供应商回复后的方案调整（2026-10-24）

文档修订v2.1.1；本节补充§9设计及§10–11历史记录，不修改既有代码/发布记录。用户本轮只要求核对回复、调整原单，明确不改代码、不上线；此前广泛实施/发布安排不能据此恢复。供应商原件、59条审核和矛盾见[支持原单§8](2026-10-22-fluxport-weekly-failure-support.md#8-sup03-两份回复逐项核对2026-10-24v120)。这是方案调整，供应商依赖尚未就绪的项不是可直接实施的完整前置工单。

**SIZE-PREF01后续纠正（2026-10-24）**：用户明确“尺寸比例不用那么计较，只要能出图；自己系统设计不要反复提”。本站以拿到可正常显示、下载和使用的完整原图为主；尺寸/比例不一致本身不当失败，不阻断交付或正常操作，不反复提醒、弹窗确认或常驻强调。实际尺寸留详情按需查看，后台保留已有记录即可；不为精确一致新增专线、四段追踪工程或额外校验。缺图、损坏、权限和扣费仍分别处理。本次只调整原方案及项目规则；不改代码、不上线，也不将旧偏差记录改成从未发生。

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| SIZE-PREF01 | 调整尺寸偏差处理原则 | 原方案及项目记录统一，不反复强调小偏差 | 已完成文档调整；含一般尺寸/比例不一致，不另设“小偏差”数值门槛；代码未改 |

### 12.1 保留什么

1. 保留§9.2的v2尺寸算法、16标准比例与auto、相同合法候选内95%面积带、已接受批次冻结和旧版本读取。供应商确认max不代表4K，更说明要分清请求规格与返图实测；同价不等于可以擅改用户分辨率、全选4K或改变本站点数。
2. 保留完整性、可解码性及权限检查，尺寸实测只作为资料，不把与请求不同本身当失败或拒绝交付的条件。完整原图按IMG-VIS正常交付，尺寸不符不裁切、不拉伸、不隐藏、不自动补生成，隐藏旧图不恢复。不常驻强调差异，实际尺寸按需在详情查看；费用沿真实原合同独立处理，不据本次偏好追改历史账本。
3. 保留safe_error有界留痕、首次原因/最后观察、真实阶段/HTTP/供应商声明分列、账号与任务绑定、管理员展开查看、未知只查原号。供应商8小时清理说明耐久记录必要，不构成本站8小时强制失败或追加轮询授权。
4. SIZE并非完全未实现：本轮只读查看已归档源码commit `0816b90a` 的`ratios.ts`确认v1/v2算法与95%面积带，`provider-error-diagnostics.ts`/`provider-error-evidence.ts`确认有界白名单、同原回执绑定及耐久记录。原联合单§7.6已有含SIZE保护版部署记录；更晚运行状态沿联合单最新记录，不把旧commit称当前线上，本轮未查生产、未验证用户效果。以后只补实际差量，不重做原修复。

### 12.2 调整什么，哪些先等证据

| 项 | 方案调整 | 现有落点/依赖 | 完成标准与当前边界 |
|---|---|---|---|
| PA01 真实规格与线路 | 保留现有合理请求计算与用户选择；不把供应商精确尺寸保证当本站正常出图/交付的前提，实际返回规格如实留详情 | 复用`src/lib/image-studio/ratios.ts`、`src/lib/image-generation/resolution.ts`、`src/lib/integrations/image-generation.ts`及原配置 | SIZE-PREF01收窄：精确合同不是本批系统设计阻塞项；已知真正无法调用的参数仍按实际能力处理，不删16比例/auto、不反复提示偏差 |
| PA02 专线建议 | 不再为尺寸/比例精确一致主动推进专线或切线 | 原建议保留为历史选项，不新增路由系统 | SIZE-PREF01取消其作为当前必要改造项；未开通、未切换，不扩成更换供应商授权 |
| PA03 四段尺寸证据 | 只保留已有请求/实际尺寸及来源；有就记录，没有不补造，不单为偏差新建四段追踪 | 复用现有provider/diagnostics/worker记录，不新增采集体系 | SIZE-PREF01收窄为现有资料保留；C02/C04/C06历史缺值不阻塞正常出图，不为补齐旧尺寸启动生产调查 |
| PA04 原因分类与次数 | 451内容安全、429提交限流、503池不可用/提交未决、504生成超时、502参考传输、500请求失败、连接关闭分别记录“供应商说什么”；不把HTTP码直接翻译成最终原因 | 现有白名单`providerReasonCode`已支持service_http_4xx/5xx，不需要把这59条文字硬编码；原阶段/HTTP/identityEvidence保持 | 阶段只用可信结构字段或经审查的固定映射；无依据保持unknown。本站POST次数、供应商尝试次数、上游执行次数分列；C23–25不触发本站自动重试或切线 |
| PA05 native/交付关联 | 优先补同一次调用的供应商响应请求号、结构摘要及本地交付节点，使HTTP200但空输出可定位到解析/下载/落库哪一步；B04另列交付争议 | 复用provider原请求回执、delivery及diagnostics；沿既有保留策略存最小结构摘要，不新建全站日志系统 | 只留白名单字段：协议/状态、图片承载类型URL或base64或inlineData、图片字段存在及数量、解析结果、原件落库结果；不存URL值/base64/原始全文/提示词/凭据。HTTP200/计费不能单独标已交付；共同编号冲突禁止拼单 |
| PA06 费用对账 | 供应商34条3.40 USD只是“对方提供的记账明细”；23条未查到和2条无法匹配继续未知。B04、B01/B02优先人工证据闭环 | 沿现有账单/原任务及管理员入口，不新建自动退款/追扣逻辑 | 要有同原号凭证与授权才处理账务；本站原退款不追扣。0.06/0.07候选不混入B01/B02，cost=0不当免费依据 |
| PA07 留痕与可见状态 | 在既有诊断上补真正失败/没收到图的必要关联，不保存全量原始响应；仅尺寸不符不当错误、不专门增加告警或采集，正常轮询不刷日志 | 原64KiB/16事件/单事件4KiB与CAS/管理员权限保持；时间继续UTC存储，查看沿现有近时组件 | 日志失败不改变业务/结算。新字段先配相容reader和原回退，不扩大原限额或新增schema表；非必要成功全量采集不纳入本批 |

PA03/PA05/PA07是同一套现有证据链的不同缺口，不拆成三套采集系统。现有诊断已含实际发送协议、接口、model/quality/size/n/referenceCount、阶段HTTP和实测宽高，应复用；不因供应商报告再复制一套字段或把供应商内部型号放宽成任意字符串。供应商响应请求号与原有异步任务号是不同字段，未来增加时需要长度/字符白名单及来源，不冒充现有字段已覆盖。

### 12.3 使用体验收口

沿原结果与管理员详情，不加新首页、追责看板或普通用户确认步骤。用户主要看“图有没有出来、能不能正常使用、有没有真实失败或费用问题”；尺寸/比例不一致不常驻强调、不反复提示、不要求确认接受偏差，实际宽高留详情按需查看。供应商内部调用号、渠道及账单争议也放已有详情；保原输入/原结果和可用下载。缺图或损坏不能冒成功，正常可用的图片也不能只因尺寸不同标失败；不承诺4K一定4096边长或max一定达到某像素。

默认查询原记录，不要求用户重新输入参数或点击生成来诊断。A01未知具体安全触发项不诱导更改提示词绕过审核；B10–13是供应商参考传输阶段，不强迫用户重复上传本站已有素材。B04在没有原图交付证据前不能显示“已完成且可下载”；取得原文件后仍须原权限、原任务身份、完整解码与幂等归档，不因人工回复直接改状态。

### 12.4 依据、顺序与验证

技术方案仍复用§9.2已阅读的[Qwen smart_resize实现](https://github.com/QwenLM/Qwen2.5-VL/blob/main/qwen-vl-utils/src/qwen_vl_utils/vision_process.py)与[Pillow thumbnail实现](https://github.com/python-pillow/Pillow/blob/main/src/PIL/Image.py)：只借鉴受限像素与比例取整，均不是供应商输出保证，不引入Python/torch或重采样已返图。新增关联与状态分离优先使用本项目既有TypeScript诊断/原回执代码，本轮实际只读确认上述三个模块；未安装新依赖、未用新的外部框架替代现有实现。

后续顺序（不是本轮执行授权）：优先处理没收到图和扣费的证据及必要关联；精确尺寸合同、专线和四段尺寸追踪不再作为本站正常出图方案的前提。后续获准实施时仅补必要差量，不依赖供应商去修本站记录；线路变更、账务处置及新收费样本必须单独具备对应授权。无需等全59条结案才能保留已完成SIZE修复，也不能用本站修复替代供应商整改。

后续充分验证限定于实际差量：同原号/错号隔离、缺字段不补造、202与内部429分层、503/连接断开不推终态、HTTP200无图不成功、2调用1账单不合并次数、保密与容量边界、原图可用但尺寸不符仍按原权限交付。优先复用现有隔离夹具和历史脱敏样本；整批完成后统一验证，用户手验保持。默认不自动收费生成、浏览器验收或独立审核；供应商改线若需真实样本，先给样本最小集合与费用再获授权，不预设自动执行。

当前完成：SUP03/PLAN03及SIZE-PREF01文档调整。供应商历史事实/账单缺证仍保留；PA01/PA03已收窄，PA02不再作为必要改造项，未将被取消的工作算作已实现。其余必要差量和尺寸免打扰的实际代码尚未实施验证，无新线路或部署。应用版本不升级；本节文档v2.1.1不改变`sizePolicyVersion: 2`。只更新原单与入口，保其它线程正在维护的发布停点不动。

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

### 展示方案（已确认）

每张图只显示一句原因，必要时加一个动作。详情放原任务里。

- 内容审核未通过
- 参考图过多，最多 N 张
- 缺少原图，请补传
- 当前模型不可用
- 结果待核对，请勿重复提交
- 生成失败，原因未知

只显示有证据的原因。N 取当前规格上限。待核只查原号，费用按账务显示。批量逐张提示，保留成功图片。

**全站范围**　生图和模板、批量与历史、故事、头像、角色实验室、UI 设计、Youdooart、画布、素材、工作流及 FormLab。手机同样处理。管理员在原详情查看脱敏诊断。

**API**　服务端统一识别原因。报价、提交前拒绝沿用 error.code 和 error.message。创建回执、任务查询和原号查询保留 images[].error 短文案，补充 images[].issue.code。前端优先读取单图 review_required，避免把待核显示成生成中。同步接入示例。

**验收**　同一张图在页面、刷新后、历史和 API 显示一致。核对混合批次、旧单缺码和待核后出图。展示不触发重发或扣费。

### 2026-12-20 实施记录

用户确认每张图只显示一句。供应商明确枚举转为安全短句，异步失败和安全重试耗尽保留原因。网站和客户 API 按原任务状态读取，单图待核优先，成功图正常交付。未改重试决策、费率、预留或原单，未补写历史。仅有 451 时提示可能涉及内容审核，旧单丢码显示原因未知。参考图上限由提交校验按规格提供，供应商只报超限时不猜张数。

创建、任务查询、原号查询都返回 images[].error 和可空的 images[].issue。已同步 OpenAPI、README 和 Python 示例。覆盖生图、模板、批量、故事、头像及历史、角色实验室、UI 设计任务接口、Youdooart、画布、素材、工作流和 FormLab 生图调用。管理员保留原有脱敏诊断。

代码 d46a26cdf 已推送。模板共享检查最初无法加载 ESM，改为共用 CommonJS 后检查通过。候选按当前 Prisma 生成，单图投影、17 项原生和 17 项公开检查、完整构建与类型检查通过。v0.176.12 已无感部署，发布编号 6681248a-1f5f-494f-8744-c6cbd32f404b。Web 与图片执行器 BUILD 均为 ZZxp2tVo5gg6Cbo2Iw5tB，四个定时器恢复，原回退版 6c77799ea 保留，公网版本和单图 issue.code 已核。未发起付费任务，真实供应商各错误码、页面和外部调用端显示待用户手动验收。

### 2026-12-20 复查与补漏

- 画布遇到待核会覆盖逐张原因，中断同批成功图返回。现保留原任务，仍有在跑的图片时继续查询，待核与成功并存时显示已有结果。离线调用画布实际模块验证混合批次和原号恢复。
- 客户 API 下载失败图过去提示继续等待。现保留 409 和 CONTENT_NOT_READY，按实际状态给出原因。Python 示例显示报价和提交的错误说明。隔离数据库使用真实接口验证失败、待核、原号、费用及权限，未调用供应商。
- 原生审核信号优先于泛化参数码，待核可附短原因，不改变结算或重试。旧统一提示只按原任务、身份、指纹和已核验上游回执读取安全诊断。以近七天 11 张失败图只读样本运行候选代码，3 张 451 为可能涉及内容审核，1 张 400 和 7 张缺码仍未知。没有回写旧单。
- f31dd4f22 已推送。v0.176.13 发布 b1397ed7-42d9-4b9d-b3e3-08d9d31af153 八步完成，17 项原生和 17 项公开检查、完整构建及类型通过，Web 和图片执行器 BUILD VmWT1k8sQyd374pPlaP8x 一致，四个原定时器已恢复，保留原回退 6c77799ea。公网版本、OpenAPI 及登录 Chrome 画布脚本已核实。未下付费单，供应商真实各类报错及全站页面效果待用户手验。

### 2026-12-20 后台生图列表

- 登录后检查发现后台失败列表 30 行都只有通用状态，接口已提供 error。仅在原状态栏读取失败及待核提示，保留错误详情，不改变成功展示、重试和费用。
- 420b75c30 已推送，v0.176.14 发布 9db89e81-e2a0-4a42-8cbc-20fdd6b2e38d 八步完成。Web 和图片执行器 BUILD leVLeF5w6Ux7Y2B5EfB-- 一致，四个定时器恢复，回退版 6c77799ea 保留。登录 Chrome 逐行对照接口，失败、待核、成功各 30 条均一致。失败中 6 条有提示，24 条原因未知。未重发、未付费，供应商各类真实错误及全站用户手验待完成。

### 2026-12-20 旧单未知原因追查

- 后台原 24 条未知逐条只读核实。5 条 download_unsafe_url，19 条经原号验证的 async_failed 含 2 条 service_http_400、1 条 service_http_403、15 条仅留未识别码长度、1 条未提供可用码。不能从长度推出审核结论。
- 6e8219542 已推送到 codex/image-evidence-reasons。沿原绑定恢复本地下载校验提示，异步任务仍要求原号核实。400 和 403 只展示返回码及拒绝信息。上游原因未明时保留 UNKNOWN。短提示、7 个隔离数据库用例及定向类型检查通过，无重发或历史回写。
- 线上 420b75c30 / v0.176.14。稳连握手 403，直连在 SSH 认证前断开，未上传构建或切流，无法回查上游原号。恢复连接后先核实际基线，沿无感发布入口接续，再查历史提示和成功、待核状态。

<a id="image-feedback-20261222"></a>
## 12 月 22 日｜全站生图逐张反馈

**最新：v0.179.5 已无感部署，主备和定时任务交接完成，角色/故事已发布页面复测通过。** 造境、画布、FormLab、Youdooart的逐张/原号修复均有候选实际页面证据。有效成员Key、新付费生成与真实结算未测；FormLab原同步接口没有原号查询能力，原23379c1b仍未知无图。详见本节末的最终记录及[验收资料](../../docs/materials/2026-12-22-image-feedback-web/acceptance.md)。

线上基线 v0.179.1（7c50a9066）。造境 23379c1b 在 16:55:32 至 16:57:46 经 Banana 2.1 收到纯文本 HTTP 524。本站未取得上游任务号或成图，查账时仅冻结 0.6 点。12 月 16 日 23:18:52 同账号、同线路和配置的相邻正常样本已交付。不能凭超时判断供应商有没有生成或收费。

供应商返回非 JSON 时，解析错误遮住了 HTTP 状态。旧记录读取又漏掉待核状态，造境批次还会用笼统的待核文案盖掉单图原因。保留解析诊断，公开提示只取可核实的状态码和安全分类。主版与回退版均补入旧下载和异步失败提示。项目 AGENTS.md 已加入「全站生图逐张反馈」，约束后续新增入口。

| 入口 | 源码核对和修改 | 验证范围 |
| --- | --- | --- |
| 供应商同步、异步、执行器、下载 | 保留提交、查询和取图阶段，非 JSON 也保留可核实的 HTTP 状态。历史诊断核原请求绑定，异步核原号，冲突或证据不足不猜 | 隔离响应、短提示、历史匹配与不匹配、线上样本只读投影 |
| 生图工作台、模板、批次、任务摘要、管理列表与详情 | 共享单图原因，成功图和交付入口保留，未确认不当失败 | 共享层工程检查，逐页待手验 |
| 头像工作台、历史、随机生成、角色实验室、内部 youdooart | 检查共享任务查询及各自单图错误读取 | 源码核对，待手验 |
| 故事工作台 | 刷新恢复时保留分镜对应的错误 | 定向类型检查，待手验 |
| 画布普通生图、风格、UI 设计 | 核对任务错误读取和适配器 | 源码核对，待手验 |
| 画布工作流 | 列表和详情按本人、本次运行、节点和当前任务顺序返回 imageIssues，待核不提示重发 | 定向类型检查，待手验 |
| 造境 KV | 原批次和草稿恢复按张显示原因，交付失败与生成分开，部分完成保留已交付图 | 隔离库核对两条查询及 524，真实混合批次待手验 |
| FormLab 和直接同步生图 | 非 JSON 错误保留安全状态提示 | 源码核对，待手验 |
| 成员 API | 创建回执、任务号及原请求查询沿用 images[].error 和 issue.code，未就绪下载保持 409。用量入口只反映账务 | 隔离库核原号、权限、待核、下载与费用 |

通过 image-issue-engineering、image-provider-error-engineering、customer-image-api-engineering 和定向类型检查。用线上原记录只读核对，返回 RESULT_UNCONFIRMED 和「网关超时（524），结果待核对，请勿重复提交」。保留原状态和冻结。未重发、未改账、未回写历史。未逐笔复查上次 24 条旧单，未实测新付费生成、待核转成功或各页面实际显示。

v0.179.2 已部署。主版 6562e4ca0（UVrAzINtjin3vdEEQ6jiR）和回退版 4c8f709b6（O3Xjx35ViyRH8n6zewr7n）构建及读取检查通过。公网、常驻站点、生图执行器、回退登记和原启用定时任务已核对。画布脚本与部署文件哈希一致，匿名访问跳转登录。待用户手验。


### 本轮专项 Web 验收（2026-12-22）

用户追加授权测试剩余全部生图工具，Web 优先，逐张核实际反馈。本轮起点为 v0.179.2 / `6562e4ca0`；期间线上更新到 v0.179.3 / `64599bdb6`，差量仅积分邮件申请，本轮图片源码未变。真实现有样本、真实界面受控回放、只读 API 和工程证据分别记录，不以源码或接口成功冒页面通过；本轮不新建收费生成、不重发旧号、不改账或真实用户草稿。

主控已完成的页面证据：

- 正式图片管理端 90 条逐条检查。
- 模板工作台正式数据跨 3 页共 30 条，28 张预览自然宽度均大于 0，地址集合与接口一致；另 2 条真实待核在各自卡片显示“结果待核对，请勿重复提交”。另一个模板模块的 3 成功加 1 限流按张显示。
- 资产管理使用真实页面受控回放，混合批次第 1 张成功并可预览、第 2 张 400、第 3 张 524；刷新同号后第 3 张转成功，两张预览均解码，400 仍保留，524 已清除。
- 只读回放使用全新无登录上下文。点赞状态等写型请求拦截导致的读取失败单列，不算生图失败。

并行包范围：画布普通/风格/工作流与UI设计；人物/随机/历史、角色参考图与故事；FormLab、youdooart/直接同步与成员API。后续三包均用全新无登录Chrome context，只从原会话GET提取允许响应，不复制凭据，真实GET样本回放和合成响应分开。FormLab、youdooart先核新context原生401，再装载正式HTML/实际脚本；各入口有效页面证据和未验边界见下文。

共享历史仅 API 的补证：在原 Chrome 会话使用 GET 读取 24 条完整 DTO 和同 ID summary，状态、错误、原号及有图标记全部一致。原 `23379c1b` 的图片任务仍为 uncertain、无图，并返回“网关超时（524），结果待核对，请勿重复提交”；400 和其他待核原因逐张保留。未开原会话业务页、未发送非 GET。原证 `/tmp/sd2-image-feedback-20261222/shared/shared-history-read.json`；此项不算 Web 页面通过。

本轮已确认待修：造境 `showDraftTasks` 使用压缩后的图片数组序号，忽略 `result.imageIndexes`，首张失败而第二张成功时会错标第 1 张；详情只显示聚合错误，遗漏 `items` 逐张状态。相邻 `showRecovery` 的已交付弹窗存在同样序号写法，纳入同一修正。保留聚合总览和已有成功图，按真实原序号标图/下载、按项显示状态及原因，不覆盖原任务状态；待各包缺陷归齐后从最新线上基线集中实施和复测。

验收隔离事件单列：首次 FormLab 在原 context 的 3 次自建页启动未隔离 IndexedDB，启动路径会尝试保存 `formlab-workshop-v1/workspace` 的原工程、recent、last 及 focus；未点击编辑/生成，观察到的服务器非 GET 为 0，但缺事务提交日志和修改前快照，不能确认本机持久数据零写。UI 设计首次导航也存在未隔离 IDB 路径且缺写日志。发现后全部自建页和脚本已停，原页、浏览器和原 context 保留，没有读取/导出、回滚或清理原库。此后按主控授权改为全新无登录 context 回放。具体边界见 `/tmp/sd2-image-feedback-20261222/formlab-api/isolation-incident.md`；人物入口只读源码核查未发现 IDB/CacheStorage 直接使用，不能借此覆盖其他入口的未知副作用。


### 集中修复实施（原拟v0.179.4，最终v0.179.5）

- 已鲜核 sd2-gray 实际运行源码 `64599bdb6cc53c3bcda325461f86163b5b977b9b`、3302 v0.179.3，登记备版 `543df8f313bf4b19ee08106367afe411378601eb`。任务树从此前实际线上6562建立，在确认12份积分申请差量与本包无重叠后正常快进到645，保护并行版本和正式根脏改。
- 造境两处原图查看按 imageIndexes 标真实原序号；本稿任务逐项列状态、失败/待核和交付原因。14项候选页面断言通过：首图失败但第二图成功时标第2张；同号第三图恢复后旧524清除、400保留；刷新、无图交付错误和自动历史恢复均有证；两处实际下载名都是造境原图-2.png。
- 画布普通/风格保留已成图，未知批次不再绿色整批成功；明确无图失败后解除原running锁，未知仍限制冲突设置。工作流默认步骤模式也显示原逐张结果区；UI设计同号恢复、刷新、详情、PNG预览/下载已回放。均为实际页面代码的合成响应回放，不冒真实供应商出图。
- FormLab五文件最小修：逐张已成、当张失败/待核及后续未提交分开保存和展示；408/524保待核，遇异常停止原循环；派发前沿同一保存队列await成功，失败零派发；刷新不续发，未知仅限制原节点，独立节点可继续。四组精确400/524前后页面矩阵及408、保存失败、独立节点三边界通过。原同步接口无原号查询能力，保留此限制，不虚构同号上游恢复。
- Youdooart新原号记录按账号命名空间、kind与projectId/工具输入绑定；确认派发前先存，刷新/核对只GET同号，恢复只更新对应run，当前原图、其他对话与独立任务保留。实际候选bundle已包含 image-requests.js。聊天、同号刷新、编辑、工具和直接画布均有候选页面证据；编辑/工具用真实下拉选择的 Banana 2.1（auto/1K/1参考，目录有效）核对，新增确认POST为0。合成owner切换时原账号确有在途回执，另一owner无旧号GET或旧输入，回到原owner可继续查询。
- 人物随机当前结果与历史均有回放；恢复页保留的另一张524属于独立历史task，按原号应保留。角色最新无图批次被旧成功跳过、故事同原号成功后卡外旧524残留两项已最小修；定向类型/lint与下述v0.179.5正式页面复测均通过。
- 完整本机 TypeScript 退出0；各脚本语法、资源清单及保原CRLF的差异检查通过。最终25509bb39真实新树CodeGraph就绪（2545文件，无待同步或解析错误），原号查询3个调用方与源码一致。正式主备构建和交接结果见下节；工程结果不代替未验的真实费用或供应商交付。

[候选验收资料及精选合成截图](../../docs/materials/2026-12-22-image-feedback-web/acceptance.md)归档合法可分享证据。主控补充只读：本人工作流列表200、runs=[]，确无真实历史样本；UI结构库无参数 GET /api/tools/ui-design/library 重试200、48,618,176字节、48.6秒，library可解析为列表，仅证明结构库读取。慢读线索另记待排，不扩性能改造。有效成员Key调用、真实新付费生成及费用结算未测，匿名401和既有隔离工程不冒完整成员API通过。

测试误判已更正：两次Youdooart编辑未派发，实际是默认Flare/medium目录仅支持文生图，8–11秒后取图漏掉即时能力提示；不是原号恢复状态锁的已证缺陷。保留模型能力校验，没有为了通过测试放宽规格；改用有权且支持参考图的Banana2.1后同编辑原号恢复通过。早期无效FormLab拦写矩阵和错误409夹具、SDK原始异常日志不作为有效通过证据。

### v0.179.5 正式发布与交接（2026-12-22）

- 最终鲜核线上434165bea / v0.179.4，从该提交新建独立树整合，声音库及积分申请改动原样保留；22份业务实现/资源与有效回放候选逐字节一致，仅版本及精确相容输入随基线调整。正式根其他脏改未打包。
- 主版25509bb39e178d44b0954944b967b51a3856951e / v0.179.5，BUILD nEeBl5ICREoAHogTPMxJ4；备版c14304b23e70d7a541483e5c267d5559850f230f / v0.179.5+points-pricing-guard.1，BUILD qZGE9wPSo4pBV-DtgyRlq。备版沿当前登记的11个关闭标记，其余本批修复一致。
- 主备分别执行原prebuild、费用门、原回执复核及完整Next生产构建（含类型/lint和116页静态生成）；主版20:27:27、备版20:41:37成功。原引擎实际读证及准入通过，同schema、持久合同不变、无SQL。仅增加Youdooart结果接口一份精确哈希登记，实际import核前386条登记均未改变，未改发布程序。
- 20:44:12沿1.1.2 / seamless / automatic-same-plan启动原计划fe7c9d8b-9d5a-4b74-94b6-c26ea149ee4a；8阶段全部complete，未强杀、未回业务数据，旧静态资源保留。sd2-image-feedback-1795-release.service成功结束。
- 交接实核：Web与生图执行器运行源码和BUILD均为上述主版；7个常驻服务正常，12个固定服务启动目录已换新源；backup、credit-delivery、feedback-delivery、video-delivery四个原启用timer均恢复active。登记备版与已验版本一致；主备新增image-requests.js、Youdooart bundle及KV资源清单/脚本哈希和gouki读取均通过。
- 两正式域名/api/release均0.179.5，本机health200。附加urllib公网health探测403未作放行依据；沿既有控制器合同核本机健康与两域名实际curl版本，未改网关或权限。主控当前Chrome另核release0.179.5及受保护KV app.js200、与25509bb39源码逐字节一致。
- Git先遇既有TLS/空回复，未复制凭据或改共享配置。7897正常连接恢复并只读核实后，程序主备两分支一次合并推送成功，随后origin再次读到上述精确主备SHA。
- 主控部署后只读再查原23379c1b：readOnly:true，HTTP200，items[0]仍uncertain，原文“网关超时（524），结果待核对，请勿重复提交”，images=0。展示修复没有交付原图或改变账务；既有单笔0.6冻结记录和无自动恢复安排沿造境原单，未重发、改账或向供应商发消息。

### 已发布角色/故事页面复测与最终边界

- 实际GET核v0.179.5 production“生图反馈与原任务恢复”，从正式HTML/chunks装载，未替换React模块。角色默认最新第17组实际显示524待核及“保留已有候选”，旧第13组成图保留；同原号成功后524消失、最新第17组四候选可见；失败刷新后显示403具体原因并保留旧候选。
- 故事初态镜头外摘要和第3项均524，第1项成功、第2项403。同task第3项恢复后摘要变“图片：已完成”，两张成功图可解码，524全页消失，独立403保留；受控document保存1次再reload，以上结果仍保留。没有为了消除同号旧错误而清掉他项失败。
- 成功图GET明确标为controlled-image-get，使用本地合法2×2合成PNG，避免转取私有HD大图；状态/API夹具未改，不能冒真实供应商交付。一次旧夹具选错批次和一次私有素材GET超时已纠正，失败尝试不计通过。最终routeBlocks、persistentBlocks、console、requestFailures均空，未发生真实写或收费，独立浏览器已关闭，原会话保留。
- 最终矩阵和六张有效截图在`/tmp/sd2-image-feedback-20261222/avatar-story/`，包括character-controlled-524 / same-id-recovered / failed及story-controlled-mixed-524 / same-id-recovered / same-id-recovered-refresh。负责人另独立读JSON和实际截图核对角色待核可见、故事刷新后无524且403保留，不只采用执行者PASS。
- 本批指定的页面反馈和已证缺陷修复已交付。仍未验证有效成员Key、新付费生成、真实供应商错误枚举与费用结算；缺真实工作流样本及FormLab原号查询合同的边界保留。原23379c1b仍未交付，不把展示修复或已受理记为原图/账务闭环。
