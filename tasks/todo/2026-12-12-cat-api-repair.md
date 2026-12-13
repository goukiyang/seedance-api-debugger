# 我家小猫 API：3D 提交待核与图片 Key 失效

用户授权：查 runner/服务端、修复部署；逐单核实 Tripo 受理后退款或交付；恢复 gouki 图片权限；修后一个 dryRun:false 最小任务到可下载 GLB；补 smart_mesh 文档。

## 事实与保护

线上基线 0.169.0 / 27725f24740056761c805bd2e7f4907ad1fb391e。正式目录有大量未提交资料，本轮使用独立任务工作树。

| 原任务 | 预留点数 | 实际状态 |
| --- | ---: | --- |
| 8af28651-8bb4-4ae8-aa8a-ea29b6e779ec | 150 | banzhuan 已领，review_required，无上游号 |
| ecc2a477-b486-42e3-b6ac-4c0655021b11 | 80 | 同上 |
| 09ac9dc7-b80f-4a8b-8029-fd72fbd0eaf6 | 70 | 同上 |
| 055b98d5-02d0-4f4a-995e-383a7456bdf8 | 70 | 同上 |

四单共 370 点，账号当时总冻结 630.8，不能全部归这四单。未重发、退款或改账。

## 图片根因与修法

gouki 图片审批 approved/applied；ON1E… Key 活跃，MG1v…已停用，保持停用。统一鉴权支持成员共用 Key，但 headless-source 仍要求发行产品 image。导出并复用相同 loadApiContext，保有效期、账号续期、scope、审批、归属和素材校验；未修改账号审批或 Key 数据。

改变前提→消费者→证据：图片来源复用统一鉴权→报价和提交→customer-image-api-engineering.cjs 真实使用视频前缀 Key 走图片报价、创建、worker和下载；停用、过期、缺scope、审批未生效均拒绝，退出0，供应商调用0。旧 guard 保原严格拒绝，数据/账本协议不变。

smart_mesh 文档与 OpenAPI 描述已列实际支持字段：model_type/ai_model/topology/face_limit，P2.0 quantity=1，文字另需prompt。texture（包括false）及全部hd专属项均不传。

## 3D 阻塞与接续

搬砖原接单会话已受理只读取证请求并要求原路回执，但CX仅显示bridge-app-server running、未有执行输出；原生引导connect-error。已核真实路径和原会话并请求用户在搬砖打开「接入CX手机工作台」处理连接/模型/权限提示。

仍缺本机 jobs.json、逐单错误和提交/扣款证据；无上游号不能证明未提交。取得证据后修3D根因并逐单结算，再只创建一个收费最小自测。当前未做该自测。

CodeGraph 初始化有界等待未返回，转定向源码核查，不以索引就绪冒查询成功。

## 发布

图片/API文档修复已无感部署 0.169.1。实际源 0cd499d69fe46fcc17b3bdbd312afd81b5ca6bd3，BUILD -p3ofCiC9Qd1cP2SKJZXl。分支 codex/cat-api-repair-20261212 已推送并核远端。完整候选 Next 构建含类型/lint、内置检查和相容 guard 检查通过，只执行一轮。

发布 run 7b3fd356-e085-4bb8-aaec-d8c4e0d59055 八阶段 complete，无强杀，保静态资源，没有恢复数据库。七常驻角色实际工作目录均为新源，四原 active timer 已恢复。现有 guard 99bc0acbd30d400f7de7c4ddc7e70c7fd13821d8 保留。3302 与公网 /api/release 均返回 0.169.1。

用调用方项目 .env 内当前 ON1E… Key（只在进程内使用，未打印/持久转存）经过公网 HTTPS 调用，两个 1K、1:1、count=1 无参考图报价均 HTTP200：

| 型号 | 报价点数 | 原报价号 |
| --- | ---: | --- |
| gemini-3-pro-image-preview | 0.7 | cmxkoan3e000gj512rqgpmdzf |
| gemini-nano-banana-2.1 | 0.6 | cmxkoao47000mj512slq3mwjv |

报价未创建图片任务，没有为验证花图片生成点数；真实供应商出图不冒已验。最初本机公网 TLS 握手失败，改在现有服务器调用同一公网入口成功，不把前次握手失败写作业务失败。

发布产物与回执 /data/video-api-debugger/release-staging/cat-api-repair-01691-0cd499d6，正式发布状态在上述 run 目录。发布后读库，四单仍为 review_required / actual_cost=null / refund_amount=null / tripo_task_id=null，共370点原预留保持。**3D根因、四单退款/交付及一个收费GLB自测未完成，待搬砖控制连接恢复取得本机逐单证据。** 原接单会话已要求完成后原路回执；用户行动请求已发，不以受理冒执行。

图片/API修复已部署；页面效果待用户手动验收。原单其他未完成项继续保留。

## 模型交接后的接续核查

模型对话 `01a26b5b-d962-7103-bc2c-935c86d77c0a` 请求沿原单回传 GLB 与四笔旧单结论，或明确阻点；本次不另开收费任务，不修改模型项目。复查搬砖在线，原接单对话仍没有执行输出，控制状态与公开记录不一致。按既有路由尝试新建只读取证对话，返回 503「桌面未能准备新对话，首句未发送」，未创建第二个执行任务。没有取到 jobs.json 或提交/扣款证据，不能将缺失原号当作未提交。已将此阻点单次回传模型原对话；不夹带新派工，不改变原修复范围和费用保护。

本轮再次从正式服务器读取：仍运行 0.169.1 / 0cd499d69；四单状态、无上游号及 150/80/70/70 原预留均未变。模型原对话回执返回 submitted=true、confirmed=true、delivery_state=received，仅证明已收到，不冒充已处理。

## 2026-12-13 后续只读核账

实际 `sd2-gray.service` 工作目录为 `/data/video-api-debugger/managed-releases/0cd499d69fe46fcc17b3bdbd312afd81b5ca6bd3`，其中 `.deployed-commit` 与目录提交一致；3302 `/api/release` 返回 0.169.1。只读查询正式库 `/var/lib/video-api-debugger/dev.db`：

| 原单 | 当前SD2状态 | 原冻结 | 实扣/退款/Tripo号 | CreditLedger |
| --- | --- | ---: | --- | --- |
| 8af28651-8bb4-4ae8-aa8a-ea29b6e779ec | review_required / running，待核 | 150 | 均为空 | 仅 task_freeze -150 |
| ecc2a477-b486-42e3-b6ac-4c0655021b11 | review_required / running，待核 | 80 | 均为空 | 仅 task_freeze -80 |
| 09ac9dc7-b80f-4a8b-8029-fd72fbd0eaf6 | review_required / running，待核 | 70 | 均为空 | 仅 task_freeze -70 |
| 055b98d5-02d0-4f4a-995e-383a7456bdf8 | review_required / running，待核 | 70 | 均为空 | 仅 task_freeze -70 |
| 2f54a51b-2cc8-416c-8b44-8029b37f1507（cat-19016fc6dad845e4be47023c4f75f750） | review_required / running，待核 | 70 | 均为空 | 仅 task_freeze -70 |

上述五单都没有 Model3DVersion 成品记录；四旧单仍冻结370点，独立尾巴单仍冻结70点。未发现失败退款、成功扣点或交付凭证，因此没有重做退款/结算或改账。新单 c603fe68 未查询、不触碰。

尾巴单关联本机执行器记录 `job_mxlghpoyvrwg`：2026-12-13 14:21:57至14:22:57，`tripo_image_to_3d` 在连接 `127.0.0.1:9333` 时超时失败；SD2任务随后在14:22:59更新为 `SUBMISSION_UNCONFIRMED`。该记录没有 Tripo 任务号或下载结果，但不能单独证明上游未受理。当前 runner Chrome 的 Tripo 资产页要求重新登录；登录按钮在跨域 Google iframe 中，现有受控页面工具只能读取，不能完成该登录，所以 Tripo 上游记录尚未核到。未重试、重发、新下单或下载无原号文件。

接续条件：用户在现有 runner Chrome 完成 Tripo 登录后，只查询原单上游任务与资产记录；若存在结果，沿原任务号恢复下载；只有取得上游无提交证据后，才按原单继续核实并释放预留。四笔旧单同样维持待核，避免重复退款。

## 2026-12-13 16:54 后续只读接续

runner 队列复查为 running/queued 均空、今日提交数 0；原 `job_mxlghpoyvrwg` 仍是连接 `127.0.0.1:9333` 超时失败。按 SD2 任务号查询和只读列出 Tripo 资产均因 runner Chrome 不可连接而失败，没有取得 Tripo 上游任务号或成品证据；因此不能把失败记录当作上游未受理。小波 Chrome 当前未暴露可接管的 DevTools 端口，未改浏览器设置或启动新登录环境。

沿原工单已验证的 root SSH 只读路径再次读取正式机：`sd2-gray.service` 仍运行源 `0cd499d69fe46fcc17b3bdbd312afd81b5ca6bd3`、版本 `0.169.1`。`/var/lib/video-api-debugger/dev.db` 与实际数据库 `/data/video-api-debugger/var-lib/dev.db` 解析到同一文件。五笔原单均为 `review_required / running / SUBMISSION_UNCONFIRMED`，`tripo_task_id`、`actual_cost`、`refund_amount` 均为空；冻结仍为 150/80/70/70/70 点。每单 `CreditLedger` 仅有一条 `task_freeze`，`Model3DVersion` 仍为 0。正式账本已于本次刷新确认没有退款、实扣或交付凭证。

未执行退款、重发、收费提交或下载；新单 `c603fe68` 未触碰。后续仍须取得上游原单证据，才能沿原任务号恢复下载，或在确证未提交后核实释放。

## 五原单只读接续：提交边界证据补充

补证阶段先只查原单，不新建收费单、不重发，不操作 c603fe68；退款以取得明确未提交证据为条件。初始正式库五单状态与账本复用接续方刚完成的只读结果，取得四旧单点击前失败证据后，按下节原授权结算。

发现搬砖原会话已经换成 `pcdesktopug5720o:01a26ba1-6f08-7910-9118-9910e47337aa`（「接入 CX 手机工作台 (2)」）；旧会话 ID 目前返回 404。新会话公开回报已逐笔找到四旧单，均在「几何与纹理」设置阶段因找不到「AI补全&3D增强」选项抛错，早于实际生成按钮：

| SD2 原单 | 搬砖本地 job |
| --- | --- |
| 8af28651-8bb4-4ae8-aa8a-ea29b6e779ec | job_mxkbcxlhl4jf |
| ecc2a477-b486-42e3-b6ac-4c0655021b11 | job_mxkke5ghs87y |
| 09ac9dc7-b80f-4a8b-8029-fd72fbd0eaf6 | job_mxkkibg41ert |
| 055b98d5-02d0-4f4a-995e-383a7456bdf8 | job_mxkmuahslu91 |

该回报有原失败截图入口；submitted 字段未写入，Tripo 原号、扣款及成品未找到。Mac 当前 tripo.mjs 的 submit 也显示 `await fill(p)` 在读取按钮和 `p.mouse.click` 之前，支持这次本机失败发生在点击前；没有将 submitted 字段缺失单独当作未提交证明。已在搬砖原负责人新会话发出一次只读补查，核当前源码、四单是否存在其他执行/重领及已有 GLB 归属；禁止生成、重发、退款、下载、重启、登录或打开 c603fe68。

本机原始 jobs.json 只匹配尾巴单 job_mxlghpoyvrwg，错误是 connectOverCDP 超时，没有 result 或上游号；Mac state.json 最后提交计数停在更早日期，不能当作 Tripo 原单不存在的证据。

本次 9333 /json/version 已返回200，原生 CDP Browser.getVersion 也成功，确认是专用 Tripo Google Chrome 与 ~/.sd2-tripo-runner/chrome-profile。队列 running/queued 为空。只读读取已存在资产页，显示「注册/登录」「注册免费生成资产」，未显示本人团队资产；因此连接恢复不等于上游可查，Mac Tripo 登录状态仍是查询阻点。没有刷新、导航、登录、启动浏览器或更改设置。

## 四旧单取得未提交证据后的结算

搬砖负责人补查确认：当前 tripo.mjs SHA256 `1dcc8f64e2771343713199689af9bd4bf78a5a8abf42158357274a8df3aa3d78`，缺少 ai_enhance 开关而参数为 false 时已跳过；明确 true 但开关缺失才报错。submit 先 `await fill(p)`，后 `submissionAttempted=true` 及按钮 click。四旧单各只有一个本地 job、一次启动，未找到同一 sd2TaskId 其他 job/重放证据；领单代码复用终态 job。四份原始错误均在 fill 阶段，故这四个原请求没有到达提交按钮。这是明确的点击前失败证据，不是凭字段缺失或空资产列表推断未提交。

依据用户原单「Tripo 没收到则退预留」和本次「取得明确未提交证据才退款」的条件授权，使用正式源 0cd499d69 的现有 `settleModel3DTask`→`settleTaskCredits`，以实际服务账号、原冻结快照在单一事务核对并结算四单；无直接余额调整或 SQL 改账。核对了精确 owner、runner、金额、原 freeze 账本、无上游号/费用/成品及 settled_at；原单和输入继续保留。结算后 status=failed、review_required=false、error_code=RUNNER_UNSUBMITTED、实扣0，分别退回150/80/70/70。

| 原单 | 本次退回 | 原单退款账本号 |
| --- | ---: | --- |
| 8af28651-8bb4-4ae8-aa8a-ea29b6e779ec | 150 | cmxlmeyfe0004l83ss0106e53 |
| ecc2a477-b486-42e3-b6ac-4c0655021b11 | 80 | cmxlmeyft0008l83s3rwvemvf |
| 09ac9dc7-b80f-4a8b-8029-fd72fbd0eaf6 | 70 | cmxlmeygc000cl83sfwt3m67s |
| 055b98d5-02d0-4f4a-995e-383a7456bdf8 | 70 | cmxlmeygq000gl83s6ri1v8k6 |

事务退出0，实际释放370点；总余额2184.65不变，冻结由703.1降至333.1。原退款账本 metadata 已记本地job、失败阶段、代码边界及证据线程。保护尾巴单的整行前后相同，仍 review_required、70点预留、未结算。未查询或操作 c603fe68；搬砖仅从已有本机关联确认那份GLB属于该被排除单，未打开它或借作旧单交付证据。

本轮没有修改应用源码、部署、启动浏览器或新建收费任务。Mac CDP现已可只读响应但Tripo资产页未登录，因此尾巴单仍缺能唯一对应的上游原号/结果，不退款或另号重发。原最小收费GLB自测未执行，继续遵守最新不新建收费单的限制。

结算后以调用方原Key经公网只读回查五个原任务：四旧单均HTTP200、status=failed、reviewRequired=false、chargedPoints=0、refundedPoints分别150/80/70/70；尾巴单HTTP200、review_required、SUBMISSION_UNCONFIRMED，费用仍null。接口显示与原单结算一致，未另做生成验证。
