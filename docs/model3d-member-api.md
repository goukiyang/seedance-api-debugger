# 成员 3D API

实现基线：0.156.15 / 9821d6fa；B 方案。仅内部成员申请、原飞书审批、同账号唯一 Key；3D 任务与实际费用归本人。状态和证据以 [MODEL3D-API01 原工单](../tasks/todo/2026-12-10-model3d-member-api.md) 为准。

## 对话和 FormLab 生成前预检

每次新生成都先按本次原图、方向和设置获取报价，再调用 `POST /api/v1/3d/preflight`，请求体为 `{"quoteId":"本人的报价号"}`。这会将本次输入交搬砖在 Tripo 工作台填图读价，不点击生成，不建单、不预留、不结算。仅对获准交给 Tripo 的素材发起。不要用创建 dryRun 任务替代预检。

- 202 或 status=pending 时，每两秒向同一接口提交 `{"quoteId":"原报价号","preflightId":"返回的预检号"}`。检查窗口最长 120 秒且不超过报价有效期。断线查原预检，不调用 tasks。
- 对话直接展示本次响应的 markdown 表格。客户端可按 rows 的 label、value、status 展示通过、未通过、待核实。账号及团队仅显示工作台核对结果，不披露邮箱或余额。
- 仅 status=passed 才按本次报价显示确认。blocked、缺项、未完成或失效均暂停并提示 message，未通过时不允许提交。掉登录由搬砖既有自检尝试正常恢复，需要本人时保留原输入。
- 确认后才用原 quoteId 和保留的幂等号创建。换图、改参、换价或报价过期重新报价预检。原请求结果不明时只查原号。原有 tasks 仍独立核实接单状态和额度，预检不保证供应商最终交付。

## Agent 调用

所有成员接口使用 `Authorization: Bearer <本人 Key>`。先申请并获批 `model3d` 能力；已有图片/视频 Key 可继续使用，不领第二把。首次以 3D 领取的前缀为 `sd2_3d_`。

- `GET /api/v1/3d/models`：真实可选参数、当前换算率和本人每日上限。
- `GET /api/v1/openapi.json`：Key 可读取的接入协议；网页登录可从个人页读取同一协议。
- 图片沿现有 `/api/v1/assets/uploads` 上传，使用返回的 ApiAsset ID；也支持本人有效的站内图片 Asset ID。不能传任意远程 URL 或他人素材。
- `POST /api/v1/3d/quotes` 例子如下。演练只读 Tripo 网页设置和价格，不提交生成，站内预留在完成后全退。

```json
{
  "tool": "tripo_text_to_3d",
  "args": {
    "model_type": "hd",
    "ai_model": "H3.5",
    "prompt": "a ceramic teapot",
    "texture_quality": "2K"
  },
  "dryRun": true,
  "maxTripoCredits": 60
}
```

报价含 `quoteId`、`points`（估计）、`frozenPoints`（确认建单时按授权 Tripo 上限折算的预计预留点数）、`expiresAt`（10 分钟）。报价和预检均不冻结积分。创建任务才会预留，包含演练任务。H3.5 参考价 2K/4K/8K 为 60/70/80；未完全核实的旧高精度组合保守估价，不冒准确报价。实际结算使用任务创建时的换算率快照和 runner 回报。

创建：`POST /api/v1/3d/tasks`，JSON `{"quoteId":"…"}`，另带唯一 `Idempotency-Key`。接受后只保存这个 requestId/taskId，网络结果不明时沿原号查询，不换号重发。同 Key 重放原报价返回原任务，不重复冻结；同原号换报价拒绝。

查询：`GET /api/v1/3d/requests/{requestId}` 或 `/api/v1/3d/tasks/{taskId}`。返回 `status`、`stage`、`reservedPoints`、`chargedPoints`、`refundedPoints`、`tripoCredits`、`dryRun`。`review_required` 表示原受理或费用需核对，预留保持，不能自动重建。

`GET /api/v1/3d/tasks/{id}/files/glb` 下载本人的完整 GLB（支持 Range）。演练没有供应商产物。`POST /api/v1/3d/tasks/{id}/cancel` 仅取消从未领取的排队任务，全退；已领任务只能核对原任务。

图片工具改为 `tripo_image_to_3d`，在 args 外三选一：`image_asset_id`、`image_asset_ids`（当前只接受 1 张）、`view_asset_ids`（front/left/right/back 四项）。参数名和枚举见 models；高精度和智能网格不混用。当前回传合同一次只交付一个 GLB，批量多图和 quantity=2/4 暂不开放；可分别提交独立任务，四视图仍是一个模型。

### P2.0 四视图正式下单示例

1. 先查 `GET /api/v1/openapi.json` 和本人鉴权的 `GET /api/v1/3d/models`。确认 `runner.ready === true` 再继续。遇到 503 或工作台未就绪，先查状态，不循环提交。
2. 已有本人可用的图片 ID 可直接复用。新上传时每个文件保存独立的 `request_id`，向 `POST /api/v1/assets/uploads` 提供该编号及 `sha256`、`size_bytes`、`mime_type`、`file_name`。按票据向 `transfer_url` PUT 原始字节，带 `Upload-Nonce` 和一致的 `Content-Type`，再调用 `POST /api/v1/assets/uploads/{id}/complete`。核对 `asset.sha256`、`asset.size_bytes`，按方向填入四个 `asset.id`。
3. 向 `POST /api/v1/3d/quotes` 发送以下请求。请替换四个占位符，并按用户授权设置上限。图片输入应省略 `prompt` 和 `t_pose`，即使空字符串或 `false` 也会触发校验。

```json
{
  "tool": "tripo_image_to_3d",
  "args": {
    "model_type": "smart_mesh",
    "ai_model": "P2.0"
  },
  "view_asset_ids": {
    "front": "<front asset id>",
    "left": "<left asset id>",
    "right": "<right asset id>",
    "back": "<back asset id>"
  },
  "dryRun": false,
  "maxTripoCredits": 200
}
```

4. 按上文调用 `POST /api/v1/3d/preflight` 并展示预检表。HTTP 200 也可能是 `blocked`。遇到 `blocked/checking` 先等工作台复核就绪，报价仍有效时重新预检。只有整体 `passed` 且用户确认费用后，才用同一有效报价创建一次。演练单不能转成正式单。
5. 创建前保存唯一的 `Idempotency-Key`。结果未知时只按原号查询。保存报价号、到期时间、预检号、预检结果、任务号和结算字段，不保存凭据。正式单 `succeeded` 且有 `downloadUrl` 后下载完整 GLB。检查头部标识 `glTF`、版本 2、声明长度与文件字节数相符，记录 SHA-256。需确认拆件时查看模型节点和网格。

用户实测案例中，演练建单预留 200 点、全退。正式单预估 100 点、预留 200 点、实扣 100 点、退回 100 点，GLB 为 266,748 字节。数值仅供复盘，每次以实际报价、换算率、任务结算和交付文件为准。

### smart_mesh 实际可用参数

`args` 只传 `model_type: "smart_mesh"`、`ai_model`、`topology`、`face_limit`；文字工具另需 `prompt`，图片工具使用上述图片输入，不传 `prompt`。

| 参数 | P2.0 | P1.0 |
| --- | --- | --- |
| `ai_model` | `P2.0` | `P1.0` |
| `topology` | `quad`（默认）或 `triangle` | 只支持 `triangle`（默认） |
| `face_limit` | 500–25000，默认 5000 | 500–25000，默认 5000 |
| `quantity` | 只支持 `1`，可省略 | 不传 |

不要传 `texture`（包括 `false`）、`texture_quality`、`pbr`、`delight`、`part_generation`、`part_precision`、`ultra_geometry`、`ai_enhance`、`t_pose`。这些参数属于高精度模式，传入任一项都会返回「智能网格与高精度参数不能混用」。需要显式控制纹理时使用 `hd`。

图片输入的最小 `args` 示例：`{"model_type":"smart_mesh","ai_model":"P2.0","topology":"triangle","face_limit":5000,"quantity":1}`。`dryRun`、`maxTripoCredits` 和图片素材字段仍放在 `args` 外。

## Runner 与费用

内部 `/api/internal/model3d-runner/*` 只认单独的 `MODEL3D_RUNNER_TOKEN` Bearer，成员 Key 无权使用。第 3 节协议保持 claim / heartbeat / complete multipart / fail；输入地址绑定当前租约、有效期与 runner token，成员响应不暴露内部地址或租约。

- 租约 10 分钟，重领换 token；同任务租约唯一。
- 无提交证据失败全退；submitted=true、上游原号、正费用或生成/上传阶段进入待核对并保留冻结。
- 从未领走且超过 24 小时的任务由既有周期额度 worker 回收退款；它的异常不会中止正常额度工作。
- 素材变化：未领任务退回；已领任务保留待核对；坏原单不会堵住后续独立任务。
- GLB 只存私有目录，校验格式与内嵌资源，hash 固定；同事务登记本人私有作品、实际结算及回执。作品库 B 布局支持 3D/API 标识、预览、实际扣点、下载。

`/admin/pricing` 的换算率初始未启用，必须管理员明确保存；默认每日 Tripo 上限 300，可设置成员覆盖。不能在发布时自动采用测试价格。正式 GLB 存储默认 `/data/video-api-debugger/model3d`，也可显式配置 `MODEL3D_STORAGE_ROOT`；目录由服务身份读写，不能当公网静态目录。

## 本机隔离验收与联调

测试服务：`http://127.0.0.1:3337`。私有配置在本任务 worktree 同级 `local-test/environment.json`（0600），含临时 runner token、临时会话密钥与隔离数据库路径。只说位置，不输出配置内容。

- 必须 `MODEL3D_DRY_RUN_ONLY=1`；这同时约束报价和创建，禁止非演练输入。
- `scripts/model3d-engineering.ts`：第 7 节八项及原号、共用 Key、图片失效接续；仅允许名称含 model3d-local 的隔离 DB。
- `scripts/model3d-http-smoke.ts`：本机实际 HTTP 验证，生成一个本机演练原任务。
- `scripts/model3d-local-fixture.ts`：登记本机合成三角形 GLB 和测试会话，供浏览器预览/下载；不调用 Tripo。
- `scripts/model3d-runner-smoke.mjs`：只读导入现有 sd2-source.mjs，走已有 runnerd 共享队列；断言 taskId 与 dry_run，只演练，不启动第二个 daemon，也不改正式来源配置。

后三项使用 `MODEL3D_LOCAL_TEST_ROOT` 指向上述私有 local-test 目录。配置、测试 Key、会话、DB、日志、GLB 与截图不进 Git。

## 发布前保留事项

新增 SQL 仅建 Model3DTask / Model3DVersion 与六索引。`ops/sd2-model3d-migrate.py` 沿现有 check-schema / migrate-schema 接口，有一致性备份、精确 SQL 哈希、部分冲突拒绝和重复执行检查。现有无感引擎已登记 staged migration / 精确源与依赖桥；不允许未知 schema 或依赖改动。迁移前旧图片/视频读取不依赖新表；回退程序不回数据。

当前只准备 0.159.0 发布包，没有发布或生产迁移授权。VIDEO_DELIVERY_CALLBACK_SECRET 已在 0.157.0 轮换，本次不动；Linux 发布检查使用真实 Linux 环境。异常回报保护已交付候选，实际扣款凭证采集仍未闭环，收费保持关闭。正式换算率、模型目录存储容量和实际回退产物在发布时重新核实。

## 续修：默认演练与实际扣款凭证

默认仅接受 dryRun=true；只有完成实扣凭证采集后，才能显式设置 MODEL3D_DRY_RUN_ONLY=0 开放新收费任务。关闭新收费入口不阻断原请求幂等回查或已受理回写。

内部 heartbeat 可携带 tripoTaskId，保存原号并拒绝换号。complete 新增 costEvidence（source=tripo_task_receipt、taskId、receiptId、credits），必须匹配 tripoTaskId 和 tripoCredits。缺证或错证进入 COST_UNVERIFIED，保留冻结，不按按钮价结算；有效凭证进入原账本 metadata_json，同凭证只结算一次，换凭证拒绝。数据库结构与原迁移不变。

候选来源见[部署说明](../ops/model3d-runner/README.md)。原调度目录保持只读，尚未部署。最新本机入口 http://127.0.0.1:3338，仅演练。
