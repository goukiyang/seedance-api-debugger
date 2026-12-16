> 0.159.0 release preparation: baseline ec7a46f0 / retained guard fd8e9886. Callback secret was rotated in 0.157.0 and must remain unchanged this time. Prepare packages only; no publish, deploy, production data write or Tripo spending. This supersedes earlier rotation instructions below.

# MODEL3D-API01 成员 3D 生成接口（Tripo 代跑）

- 日期：2026-12-10
- 来源：用户在 sd2 项目对话里确认，3D 能力接进 sd2 当 API 用，只开放给内部成员和他们的 agent；项目协调会话整理成要点后转来。原设计稿在云端项目文件 `notes/2026-12-10-sd2-3D接口设计与工单.md`，本机还没有同步，以本单为准。
- 执行：本机 Codex（项目对话），Claude 规划和验收。
- 状态：B 方案已实施；八项及 Mac 演练联调通过；未发布

## 背景

Mac 上的 tripo-runner（`/Volumes/Data/Projects/tripo-runner`）用团队 Tripo 会员积分，通过一个专用 Chrome 生成 3D 模型。它有一个常驻调度进程 tripo-runnerd：所有任务进同一条串行队列，并统一计数（30 秒间隔、每日次数上限、单次积分上限）。

本单让 sd2 成为这个调度进程的任务来源：

1. 成员（及其 agent）用自己的 3D API Key 调 sd2；
2. sd2 冻结站内积分并排队；
3. Mac 上的调度进程来领任务，执行后回传 GLB 和实际花费；
4. sd2 按实际花费结算。

## 开工前

- 按 AGENTS.md「开工先对齐线上代码」：查服务器 `sd2-gray` 运行目录的 `.deployed-commit` 和 3302 `/api/release`（预期 0.156.13），从该提交新开分支 `codex/model3d-member-api-20261210`，不接旧分支。
- 动用户界面（个人页 API 接入、作品库）前，先按项目规则使用 `page-logic-ux`、`radical-simplicity-design`、`product-design-philosophy` 出方案，再实现。

## 范围

### 1. 权限与 Key

- `ApiKey.product` 增加 `model3d`，Key 前缀 `sd2_3d_`。
- 新审批类型 `member_3d_api_access`，走现有成员审批与飞书投递，只限成员，非成员一律拒绝。
- 一个成员的 3D Key 只能看和操作自己的任务（Key 隔离）。

### 2. 对外接口（Key 认证）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/v1/3d/models` | 可选的生成类型和参数枚举（与 tripo-runner 工具一致：model_type hd/smart_mesh、ai_model、texture_quality 2K/4K/8K 等） |
| POST | `/api/v1/3d/quotes` | 报价：按当前换算估算站内积分，返回 quoteId，有效期 10 分钟 |
| POST | `/api/v1/3d/tasks` | 用 quoteId 创建任务，带 `Idempotency-Key`；冻结积分；返回 requestId/taskId |
| GET | `/api/v1/3d/requests/{id}` | 按请求号查（含幂等重放） |
| GET | `/api/v1/3d/tasks/{id}` | queued / running / generating / succeeded / failed / canceled，含实际花费 |
| GET | `/api/v1/3d/tasks/{id}/files/{format}` | 下载产物，默认只有 `glb` |
| POST | `/api/v1/3d/tasks/{id}/cancel` | 只能取消还没被领走的任务，全额退回 |

图片输入沿用统一上传模块（ResourceLibraryPicker 后端 / 现有上传接口），任务里存素材 ID，领任务时给调度进程有时效的读取地址。

### 3. 调度进程用的内部接口（runner token 认证，不对成员开放）

这份约定和调度进程现有实现（`tripo-runner/src/sd2-source.mjs`）一一对应，改约定要两边一起改：

- `POST /api/internal/model3d-runner/claim` `{ runnerId }`
  - 无任务时返回 `{ task: null }`。
  - 有任务时返回 `{ task: { id, leaseToken, tool, args, maxTripoCredits, dryRun } }`。
  - 租约 10 分钟；同一任务同时只能有一个有效租约。
  - `tool` 用 tripo-runner 的工具名，例如 `tripo_text_to_3d`、`tripo_image_to_3d`。
  - `args` 字段名与工具一致；图片输入改为 `image_url` / `image_urls` / `view_urls`（front/left/right/back），地址要带同一 runner token 才能读。
- `POST /api/internal/model3d-runner/heartbeat` `{ taskId, leaseToken, stage }`：续租，stage 为 queued/running/generating/uploading。
- `POST /api/internal/model3d-runner/complete`：multipart 请求。
  - 字段 `meta` 是 JSON：`{ taskId, leaseToken, tripoTaskId, tripoCredits, dryRun, quote? }`。
  - 字段 `file` 是 GLB；演练时不传 `file`。
  - 处理：按 `tripoCredits` × 换算率结算；多冻结的退回。
- `POST /api/internal/model3d-runner/fail` `{ taskId, leaseToken, reason, submitted, tripoTaskId, tripoCredits }`：
  - `submitted=false`：全额退回。
  - `submitted=true`（调度进程中途重启，不确定是否已经提交）：任务标为「待核对」，不自动退，也不重派。
- 租约过期且没有回报的任务重新派发。调度进程本地按 sd2 任务号防重复提交，重派不会扣两次。
- 离线超时：任务排队超过 24 小时没被领走，自动失败并全额退回。
- runner token 存在服务器配置里，不进 Git；只认 Bearer。

### 4. 计费

- 复用 CreditLedger：创建时冻结，按实际结算，失败全退。原有冻结、结算、退款的保护不变。
- `/admin/pricing` 积分价目加一项「1 Tripo 积分 = N 站内积分」，管理员显式保存后才生效。
- 每个成员每天的 Tripo 积分上限默认 300，可在后台改。
- 报价按 tripo-runner 已核实的现价表估算，见 `video-api-debugger/docs/materials/2026-12-09-tripo-runner/plan.md`；结算以实际回报为准。

### 5. 数据

- 新表 `Model3DTask`（任务、参数、状态、冻结/结算、租约、Tripo 任务号）、`Model3DVersion`（产物文件、格式、大小、hash、来源任务）。
- 只加表、加列，按无感发布写相容 guard（seamless bridge），程序回退不回数据。

### 6. 界面

- 作品库增加 3D 类型，带 GLB 预览。优先复用现有媒体预览；没有就用 `<model-viewer>` 一类成熟组件，先核许可和体积。
- 个人页「API 接入」加一行 3D（申请、Key 管理、用量），复用现有 Key 管理组件。

### 7. 测试（只用演练模式，不花 Tripo 积分）

- Key 隔离（A 的 Key 查不到 B 的任务）。
- 非成员拒绝。
- 幂等（同一个 Idempotency-Key 重放，返回原结果，不重复冻结）。
- 报价过期。
- 冻结、结算、退款（多冻结退回差额）。
- 租约过期重派。
- 离线超时全退。
- `fail` 时 `submitted=true` 进入待核对、不退款。

## 联调

- Mac 调度进程已经实现领任务一方，并用本地假 sd2 演练通过：领任务 → 进共享队列 → 演练读价 → complete 回报价格。
- sd2 做好后，在本机起测试服务，由 Claude 配置调度进程指向它，用 `dryRun: true` 任务联调，不花积分。

## 不做

- 不对非成员或外部开放。
- 不做 Tripo 官方 API 接入。
- 不做「部件拆分 / 纹理」等后处理的对外接口（后续单）。
- 不自动发布：发布前先告诉 Claude。发布要先轮换 `VIDEO_DELIVERY_CALLBACK_SECRET`，由用户确认。

## 完成标准

- 代码在新分支，推送到远端。
- 上面 8 项测试全部通过。
- 和 Mac 调度进程的演练联调通过。
- 回报：改动统计、测试输出、未做项。


## 本次实施记录：B 方案

- 从只读核对的正式源 `9821d6fa943a7b87a7c251939838721019e33d15` / 0.156.15 开始，未照用预期的 0.156.13。
- 分支：`codex/model3d-member-api-20261210`。独立 worktree，保护正式根原有未提交修改。
- 用户选择 B：个人页复用 API 产品页签和同账号唯一 Key；作品库 3D 筛选显示左列表、右预览，手机改为上下排列。成熟预览组件为 Apache-2.0 的 @google/model-viewer 4.4.0，动态加载；发布包约 1.07 MB minified 原始组件，应用构建按实际 chunk 压缩。
- 已实现独立 3D 审批与原飞书投递、内部成员资格、同账号一 Key 跨获批能力、本人原请求/任务/文件隔离，外部账号拒绝。
- 报价 10 分钟、原请求幂等冻结、费率快照、每天积分上限、实际结算差额退回、未领取消全退、租约换代、已提交待核对保留冻结、GLB 私有存储/作品登记/下载均已实现。
- 24 小时未领超时接现有周期额度 worker，3D 失败不阻断原额度任务；输入失效按是否已领取退款或待核对，不阻塞后续独立任务。
- 迁移只新增两表与六索引；现有发布引擎登记 staged migration 和精确源码/依赖兼容桥。未迁移数据库仍可读取旧图片/视频作品；程序回退不回数据。

### 第 7 节验证

| 项目 | 结果与证据 |
|---|---|
| 1 Key 隔离 | PASS，A/B 身份实际鉴权，跨账号任务 404 |
| 2 非成员拒绝 | PASS，外部申请与既有 Key 转外部后均拒绝 |
| 3 幂等 | PASS，同原请求返回原任务，仅一条冻结账本 |
| 4 报价过期 | PASS，过期原报价拒绝，未新增任务/冻结 |
| 5 冻结、结算、退款 | PASS，隔离库合成 120 冻结、80 结算、退 40；重复结算一次；取消全退 |
| 6 租约过期重派 | PASS，同任务新租约、旧租约失效，已领取不允许取消 |
| 7 离线超时全退 | PASS，超过 24 小时未领取，失败并全退 |
| 8 已提交待核对 | PASS，submitted=true 保留冻结、不再派发 |

脚本 `scripts/model3d-engineering.ts` 调真实业务实现、真实隔离 SQLite，provider_calls=0。另通过演练 complete 重放、同账号一 Key 跨获批能力、图片失效后的原单保护及后续独立任务接续。

补充证据：HTTP models/quotes/create/本人查询成功，其他成员 404，成员 Key 调内部领取 401；浏览器个人页 3D 页签可用，B 作品页面显示 3D/API/演练/实扣 0，合成三角形 GLB 可交互预览、下载，下载大小与 SHA256 匹配；390px 手机无横向溢出。这里是本机合成 GLB，不是 Tripo 生成品。

类型检查通过；候选 Next 构建通过。完整 npm build 的 prebuild 在 Mac 被 pricing_fixture_environment 的 Linux 前提阻止，当前没有运行的 Docker daemon，未伪造 Linux 条件，不记整套发布检查通过。

### 定向依赖核对

1. 新表 → 原作品读取/媒体鉴权/旧库：缺表时用空投影，旧作品读取和周期 worker 通过；新增私有 3D 只给本人及内部管理员。
2. 账号 Key 与新审批 → 原图/视频产品和飞书队列：同账号不发第二把 Key；测试新增批准能力可用旧 Key，重复领 Key 拒绝。飞书沿原队列与审批服务，没有外发测试卡。
3. 新超时 → 已有额度进程/在途任务：只处理从未领取的排队任务；已领取/待核对不自动退款，异常独立捕获。
4. 新迁移/组件依赖 → 发布与回退：精确 hash 放行，新增迁移有一致性备份、原有 schema/账本不变及重复执行检查。仅在合成库执行。

### 联调与发布边界

本机服务 `http://127.0.0.1:3337`，只监听 loopback，MODEL3D_DRY_RUN_ONLY=1。
Runner token 位于 worktree 同级 `local-test/environment.json`，权限 0600；不在 Git 或聊天中给出值。Mac 来源配置位于同目录 `runner-source/sd2.json`，未覆盖调度器正式配置，未启动第二个 daemon。

Mac 演练联调已通过。先复用专用 Chrome 的悦动 Google 登录与团队空间，未改调度器目录或启用真实生成。原 sd2-source.mjs → 已有 runnerd 共享队列 → 本机 complete 回写成功：原任务 95c72b62-9690-46d5-9649-65f054589c20，按钮价 60，dryRun=true，实扣 0，退回预留 120；团队余额前后均为 85580。首轮未登录的失败单保留原记录并已全退，没有重发旧单。正式常驻来源配置尚未覆盖；本轮是隔离来源客户端联调。

对方只读源码另有待修缺口：`src/sd2-source.mjs` 的外层 catch 在上游已受理后的查询/下载异常也发送 submitted=false，且不带已知 taskId；60 秒 heartbeat 前的异常可能让服务器拿不到受理证据。服务器已对 provider id、正花费或 generating/uploading 阶段保留待核对，但不能还原对方没发送的信息。实际付费启用前须由对方修正并补异常回报演练。本轮没有修改 tripo-runner。

未发布、未部署、未执行生产迁移、未改正式权限或业务数据、未消费 Tripo 积分。后续发布前先通知，并按用户要求轮换 VIDEO_DELIVERY_CALLBACK_SECRET；Linux 发布检查、正式换算率/存储空间和回退产物另按实际发布入口核验。

补充合同核对：对方每单只回传一个 taskId/GLB，批量生成可能丢失其余成品。API 已在报价与创建前拒绝批量多图和 quantity=2/4，仅开放单成品及一个模型的四视图；未放宽内部协议。

参数消费核对：部件关闭时不发送 part_precision；旧 H3.0/H2.5 不发送不存在的超清几何开关。否则对方会点击隐藏/不存在控件而失败。已将这两条默认路径接入隔离验证。

共享用量入口已追加本人 model3d_records，保原图/视频响应字段语义；新表未迁移时返回空 3D 记录。CodeGraph 准备入口未能初始化且本机 init 命令缺失，本轮以定向源码和实际调用验证，未声称索引已同步。


### 最终补充证据

- 成员 B 不能读取 A 的 GLB；内部管理员可查看 A 的 3D 作品。实际 /usage 返回本人 model3d_records，Key 可读 /api/v1/openapi.json 的 3D 协议，无需网页登录。
- 本机服务改用已编译候选运行，地址仍为 http://127.0.0.1:3337，明确 dry-run-only。相关配置、测试 Key、会话和所有产物留私有 local-test 目录，不进 Git。
- 正式申请没有外发卡片，正式成员权限/费率/额度没有变动；仅新增申请路由与回写实现，实际飞书外部验收未执行（本工单没有生产写入授权）。
- 发布前剩余：真实 Linux 发布检查、对方已受理异常的 submitted/原号保留修复、正式 runner 凭据/费率/私有存储与实际回退产物核验。按用户要求先轮换 VIDEO_DELIVERY_CALLBACK_SECRET，再等后续发布通知。

最终图片链路核对：领任务时若经过公开域名代理，素材 URL 沿既有 resolveSitePublicBaseUrl 生成，避免把内部 localhost 交给 Mac；本机 Host 仍保留本机地址。两种身份/入口都以真实 claim route、图片素材原号和签名租约验证，未发供应商图片或生成。

接入协议已列出图片/四视图素材 ID、参数和 dryRun 的默认计费含义，Agent 可用 Key 直接读取完整字段，无需网页登录或猜字段。费用来源待核：对方普通生成 r.cost 取按钮价（非 unpriced 路径的余额差）；试用/折扣下是否等于实际扣除尚未做收费验证，正式收费前须核实，不能将本轮演练当成真实账单核对通过。

## 续修交付：原号保护与凭证结算

本轮沿用创想悦动 Google 账号（youdooplay@gmail.com），只演练、不花 Tripo 积分、不改生产数据、部署前停止。实际线上基线 0.157.0 / 1abfecdc82a51e458dd196de48a638f285bc5da6；新分支 codex/model3d-member-api-closure-20261210 接回原两笔功能提交，保留 FormLab 和当前版本，不改写原分支。

### 修复与依赖

- 原调度目录只读。ops/model3d-runner/sd2-source.mjs 是待部署候选：受理后立即发送带原号 heartbeat，查询、下载、wait、complete 异常保留已知受理证据；执行结果不明进入待核对，确定未提交才允许全退。
- 本站保存并保护 heartbeat 原号，false 标记不能清掉已受理记录；完成事务再次核对待核对状态，迟到回写不能越过保护。
- 不再用 result.cost 的按钮报价结算。costEvidence 须绑定上游原号和实际扣款；缺证/错证保留冻结，匹配凭证存入原账本 metadata_json，重放仅结算一次，换凭证拒绝。不新增数据库字段。
- 默认只开放演练。后续凭证采集核实后才允许显式设置 MODEL3D_DRY_RUN_ONLY=0；新收费入口关闭不阻断旧原单查询/幂等恢复、已受理回写及独立演练。
- 实际依赖检查限于来源异常→heartbeat/fail 的原号与冻结、凭证→complete/CreditLedger、新基线→package/兼容清单。没有改图/视频生成或全站界面。

### 验证结果

1. 候选来源故障模拟 PASS：已受理查询/下载/wait/complete 出错、队列中断、持久原单重派不重提、明确拒绝及入队前取图失败。providerCalls=0。
2. 隔离 SQLite 真正业务实现 PASS：无凭证/错原号不结算；heartbeat 原号保存及换号拒绝；合成凭证 40 Tripo→80 站内、退40，账本及作品版本仅一次，换凭证重放拒绝。只是合成账务，不是 Tripo 实扣。
3. 默认演练入口 PASS：缺配置时拒绝收费报价/创建，旧合成收费原单 requestId 可恢复；余额、冻结及任务数不变。
4. 本机 sd2v Linux VM PASS：0.157 实际基线准入、错源码 hash/旧 guard 拒绝；隔离库一致性备份、追加迁移、重复执行及原合成账本保护。最后开关改动仅补正常准入，不重跑未变的迁移和负例。
5. 类型检查及最终默认演练候选 Next 构建 PASS。Mac Prisma db push 的空库初始化失败，未去生产补跑；用已验证且 schema.prisma 字节相同的本地隔离库导出建表语句初始化空库，复制业务行数0。
6. 真实 Mac 队列及网页演练 PASS：候选来源原单 160442ad-9108-4bc4-a312-fd526ad83ee0，dryRun=true，实扣0，预留120全退；团队余额前后85580。没有点击实际生成或新建收费任务。

原八项基础测试、B界面及合成 GLB 网页预览下载沿前节复用，未重跑。服务 http://127.0.0.1:3338 仅监听 loopback，私有 token 为本 worktree 同级 local-test/environment.json（0600），来源配置 local-test/runner-source/sd2.json。未覆盖正式来源、未新建 daemon。

### 未闭环与停止点

**真实收费尚未全部闭环：尚未取得能自动绑定具体上游原号的实际扣款凭证。** 可见团队账单有时间、类型、数量和退款状态，但没有取得具体原号对应证据；不按分钟时间、按钮价或共享余额猜配。现有 SDK 未提供 costEvidence，候选因此进入待核对，默认收费入口关闭。不得把合成凭证或零扣费演练说成真实扣款闭环。

正式飞书外发卡片、实际收费生成、正式主备发布产物及生产迁移未执行。未部署；后续发布先轮换 VIDEO_DELIVERY_CALLBACK_SECRET，再按用户通知推进。


## 0.159.0 测试入口续修

用户要求继续原计划后，只修改三份测试脚手架：先等待真实连接就绪，再开始测试账号写入；空库 DDL 由锁定 Prisma 生成并一次事务初始化。实际 npm test 退出 0，原八项和费用/原号/默认演练/runner 故障检查通过，供应商调用为 0；原失败记录保留。

运行源码、schema、正式迁移 SQL、依赖锁和事务限制均未修改，已有 Linux 构建和迁移证据按摘要复用；最终提交、准入重放和更新源包结果见任务 worktree 同级 delivery/revision-2/。本轮仍只准备 0.159.0 源包、不部署、不动生产数据和 callback secret、不花 Tripo 积分，真实收费保持关闭。

## 2026-12-16 Tripo 自动核对

针织帽 211f4929 在点击前因未登录退出。原队列仅凭已入队将无结果判为提交不明。改为在付费点击前落盘，只有明确未提交才沿原冻结快照全退。登录异常暂停并核团队，原号恢复不得调用生成。失租后仅允许支持恢复协议的原执行端接续，保留原号和扣款证据，缺失或冲突保留冻结。后台有限核对后通过站内通知提醒管理员。只读核历史，不批量改账或生成。检查点为提交前失败、已点击中断、回执丢失、原号恢复、管理员通知与账本幂等。

### OFFICE 专用执行端切换计划

**目标**　FormLab 和公开 3D API 都由 OFFICE（CX 登记 `office01`）执行新生成。MAC 和「搬砖」退出生产接单。OFFICE 离线时，两个入口都显示相同的不可用状态，新请求在冻结前失败，已有任务仍可按原号查询。计划阶段为 L0，实施验收按共享主流程 L3。

**实施顺序**

1. [ ] 核准 OFFICE 真机。对照 SD2 的 `ops/model3d-runner/sd2-source.mjs`、Windows 安装/运行脚本和 OFFICE 实际启动目录，登记真实版本或产物哈希，确认启动任务使用正确的用户、Chrome 独立配置和 Tripo 团队。用隔离地址和隔离凭证跑到生成前一步，核 H3.5 超清四槽、100 万面、关闭贴图；用已有合法测试模型核导出路径，或将真实导出留给正式手验。验证 OFFICE 执行器空闲重启后恢复。生产凭证只向 OFFICE 配置，复用 DPAPI，安装时通过现有安全入口提供凭证，避免明文参数、日志和文件。生产队列开放前只做不领单的就绪核对。
2. [ ] 在服务端落实身份和接单状态。`src/lib/model3d/runner.ts` 及内部入口从凭证得出 OFFICE 身份，新单不接受请求体自报的机器名或兼容回退。分别检查 OFFICE 是否可接新单、旧任务能否续租和旧阶段有无进展。OFFICE 启动和从异常恢复时先核团队会话。登录失效时停止报告可接单；通信中断时按现有 3 分钟新鲜度上限失效，期间已受理未领取的任务仍可查、取消或按原超时归还。正常串行生成时，只用近期有效的团队会话与接单状态判定能否排队，旧进度心跳不能覆盖停收状态。
3. [ ] 收紧新建并补 FormLab 恢复路径。FormLab 和公开 API 都在 `createModel3DTask` 的冻结事务内先返回原号已受理结果，再判断接单开关及 OFFICE 在线状态。离线明确返回 `503 RUNNER_OFFLINE`。在 `public/tools/formlab/member-3d.mjs` 区分应用明确拒绝和网络中断、代理 503 等未知回执。明确离线时保留输入和原请求号，恢复后由用户提交；报价过期可刷新报价，沿原号幂等核对，发生冲突查原单。批次只处理未获受理的条目，已受理条目继续查询。未知回执仍查询原号，空查询不自动触发新请求。
4. [ ] 先停新建与新领取，再收尾旧单。沿无感发布将可停收的兼容代码落到实际主版、候选和 guard，核对旧连接排尽后才启用 3D 停收。同一项服务端持久状态同时约束创建事务和领取事务。停收期间，旧素材签名、续租和回报仍沿原凭证及租约可用。清点用数据库 `status` 加 `stage` 与租约字段，并核执行端本地点击阶段、结果下载、上传和服务端终态。已生成或本地写完还要确认服务端文件和账本回执；丢回执按原号核对，重复回报仍幂等。若租约在停收期间失效，不打开普通领单口，先走已验证的指定原号恢复，否则保持停收并保留待核原号和冻结。切换无在途也须登记快照。余额差依赖同团队串行执行，交接避免两个执行器重叠提交。存在已知并行消费且实扣归属不清时，沿原待核对流程，不能只按余额差确认结算。
5. [ ] 切到 OFFICE 并验证主备。旧任务可安全交接之后，在停收状态轮换生产执行端凭证，核对实际启动配置、OFFICE 就绪、旧凭证的拒绝证据和旧版本不存在可达的领取入口，再开放 OFFICE 的新建和领取。永久移除 MAC、搬砖的生产轮询配置并验证重启后仍无法领取。实际 guard 和 watchdog 自动回退都必须维持相同停收约束、OFFICE 权限和未知原号保护，回退不能恢复旧共享凭证。无法证明相容恢复时保持 3D 停收，已有查询、下载、取消和周期性超时归还可用。

**验证与停止条件**

| 阶段 | 必须看到的证据 |
|---|---|
| OFFICE 切换前 | 确认 OFFICE 上实际运行的版本、团队可用会话、隔离预检结果、空闲重启恢复和生产就绪。若仅有 CX 在线或生产轮询记录，停在此步骤。 |
| 隔离验证 | OFFICE 可领新单，旧凭证和自报 OFFICE 均不能领取或伪造在线。停收与切流并发下两入口不能新增任务或冻结积分；同号读回已受理任务。验证离线后恢复、报价过期、批次部分受理和回执丢失；验旧任务上传跨切换、签名有效期、丢回执重复回报和租约失效后的原号保护。复用 `scripts/model3d-npm-test.mjs` 和实际 Runner 隔离用例。 |
| 生产放行 | 核对仅 OFFICE 接受新单、旧凭证失效、旧网页入口已排空，`sd2-credit-delivery.timer` 和 watchdog 已恢复。核原单只读查询与 GLB 鉴权下载。若生产没有在途样本，登记未观察到，使用隔离演练证据。真实付费首单凭用户原授权与手验边界另行执行。 |
| 故障恢复 | 验实际运行 guard 的版本与配置，模拟回退后验证 OFFICE 或停收政策仍生效，旧凭证继续拒绝，原任务和账本保持可读。 |

**审查时的生产快照**　2026-12-16 17:03 仍是 0.171.2，最近联系的是 MAC。未结项为 3 笔 MAC 待核对，未看到排队或运行中的任务；这只是当时的快照。OFFICE 只核到 CX 在线，真实执行器、团队会话和正式链路仍待查。现有 3 笔按各自原号及原费用证据保留。


**执行与回执**　正式根为 `/Volumes/Data/Projects/video-api-debugger`。开工时重查线上 `.deployed-commit` 和 `/api/release`，自实际运行提交开独立 `codex/model3d-office-only` 工作树，分别聚焦服务侧权限改动和执行端改动，保护原工作区的未提交内容。推送各自已配置的正确远端。发布沿 `ops/sd2-release.mjs` 和真实 guard，相应检查 `ops/release-engine/v1/seamless-bridges.mjs` 的相容映射。回执记录新领单机器、离线时的两入口结果、旧任务保护、上线版本和手验状态。OFFICE 真机预检、旧在途交接或相容回退任一缺少证据时，对应切换保持待办。
