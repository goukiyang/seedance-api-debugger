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
