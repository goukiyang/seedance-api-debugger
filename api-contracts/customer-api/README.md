# 客户 IP 视频 API v1

工程候选，默认关闭。部署、商业许可、客户售价、额度、媒体保留条款及实际开放需另行确认。本文不承诺特定第三方软件兼容，也不代表收费、隔离或并发手验已通过。

## 接入

- 地址由管理员提供，必须使用 HTTPS。开放 API 使用 `Authorization: Bearer <Key>`，不支持 URL Key 或远程素材 URL 导入，不开放通配 CORS。按编号下载原片或超分片支持 SD2 登录会话，也支持有 `content:read` 权限的 Bearer Key。
- 每个客户账号只绑定一把 Key。补发前先吊销原 Key，过期的 Key 也可在后台吊销。吊销不取消已受理任务或退款。Key 明文只在发放时显示一次，示例从 `SD2_API_KEY` 环境变量读取。
- 型号、时长、分辨率及素材上限以 `GET /api/v1/models` 为准。`seedance-2.0` 和 `seedance-2.5` 使用普通方舟，`seedance-2.5-ip` 使用独立 IP 线路。站内成员沿已批准的 Key 和站内费率调用，外部客户按客户及 Key 授权和报价调用。切换前的普通 2.0 报价须重新获取；已受理任务照常按原号查询。接口自动登记账号归属。
- 外部客户价格由客户合同设置。报价单位为点。成功按冻结合同扣点，明确失败按原账本退款；提交未知不承诺免费。用量记录保留提交时的 Agent 标识和 Key 编号，可按 agent_id 筛选。
- 当前上传硬上限：图片 30 MiB、视频 200 MiB、音频 15 MiB，同时受客户配置的更小上限约束。文件必须与申报 SHA-256、字节数及 MIME 一致，通过完整解码检查。不符合生成线路边长或像素限制的参考图在报价时拒绝，保留上传原件。
- 媒体保留时间以管理员与客户约定为准。本实现不自动删除文件；存储额度不足时拒绝新增。单任务成品预留上限由管理员配置，最多 200 MiB，超过上限不会提供不完整下载。

Agent 直接读取管理员提供的视频 `/api/v1`、图片 `/api/v1/images` 或 3D `/api/v1/3d` 地址，即可获取同一份完整 [OpenAPI 协议](openapi.json)，也可调用 `GET /api/v1/openapi.json`。文档无需网页登录、Cookie 或 Key，读取不生成、不扣点。真实模型目录、报价、生成和取件仍需 `Authorization: Bearer <Key>`。完整可恢复示例见 [client.py](client.py)，仅使用 Python 标准库。运行生成示例可能产生真实费用，请先确认授权及费用。

```bash
export SD2_API_BASE='https://管理员提供的域名'
# 在终端安全设置 SD2_API_KEY，不把真实值写入示例。
python3 client.py --state ./request.json --file ./reference.png --mime image/png \
  --prompt '镜头缓慢推进' --duration 5 --resolution 720p --max-cost-points 50 --output ./result.mp4
```

已获批的站内成员可加 `--model seedance-2.0` 选择普通方舟 Seedance 2.0。

`50` 仅演示调用者愿意支付的上限，不是售价。示例必须显式提供费用上限；管理员未设置价格不会接受生成。中断后使用相同参数和同一个状态文件继续；状态文件不保存 Key，但含本客户请求、素材和提示词，应自行妥善保存。

## 原号与恢复

上传先保存自己的 `request_id`，再调用开始接口。取得上传票据后，仅 `prepared` 可带原 `Upload-Nonce` 传输；`receiving` / `writing` 不因超时重新发送。`recover` 只核对原票据，只有系统能证明旧写入已停止且未写入时才重新开放同一票据；否则等待人工核对。`complete` 查询原上传结果，不重复写文件。放弃未写入的预留可以调用 `POST /api/v1/assets/uploads/:id/release`，存在在途写入或素材时接口会保留原票据。

生成提交前持久保存 `input`、`quote_id` 与 `Idempotency-Key`。同客户同号同一标准化输入返回原任务，不同内容返回 409。已受理任务使用原报价。补发的 Key 可按授权查询同一客户的原任务和账单。报价有效期 10 分钟；报价后改输入、改售价或改客户规则须重新报价，已受理订单不重算。

创建真实视频还须显式传入 `X-Paid-Generation-Intent: user_authorized_real_provider` 和 `X-Paid-Generation-Reason: customer_authorized_video_generation`。仅在客户已授权实际扣费时发送；未声明会返回 `PAID_GENERATION_AUTH_REQUIRED`。查询、上传和报价不收费，也无需此声明。

历史验收原单的查单和用量可返回 `settlement_source=archived_test_receipt`，表示 `charged_points` 源于原实扣回执。查阅该记录不会产生新的账户账目或占用活动任务额度。

提交超时先 `GET /api/v1/video/requests/:requestId`，只查原号。404 仅表示当前未找到，不证明请求不会迟到，不允许据此换号重发。`submission_unconfirmed` 表示可能已受理，保留原号及冻结费用，不自动退款或重发。原提交未明确结束时，不更换报价或请求号。明确拒绝回执给出 retry=`same_request` 或 `new_quote` 时，修正原因后沿同一原请求号和标准化输入继续。只有后一种需要新报价。

## 视频交付记录表约定

每条视频保留原请求号 `request_id`、客户 API 回执 ID（响应的 `id`）、站内任务 ID、站内详情链接、操作账号、操作结果、回读时间和证据。超分另记子任务 ID，交付另记原回执的取件入口、字节数与 SHA-256。已登记作品广场的结果需要在广场点赞时，再单列作品 ID。

1. **按编号定位。** 已有 API 回执 ID 时直接 `GET /api/v1/video/tasks/{回执ID}`。只有原请求号时用 `GET /api/v1/video/requests/{request_id}` 取回原回执。核对响应的 `id`、`request_id` 和实际操作账号。公开视频回执使用客户 API 编号，站内任务 ID 由同一条受理记录的 `ApiRequest.task_id` 确定。表里缺站内号时，由有权人员按 `ApiRequest.id` 精确查映射，或在管理员产出查询接口 `GET /api/admin/outputs?keyword={request_id}` 核对同账号、`source_type=customer_api` 和 `source_request_id` 完全匹配后的唯一 `id`。身份不符、找不到或有多条候选时记「待核对」。
2. **核对详情。** 在已授权的站内会话请求 `GET /api/video/status/{站内任务ID}`，检查返回 `id`、归属和 `local_status`，详情页为 `/tasks/{站内任务ID}`。作品广场用 `Work.source_kind=video_task`、`Work.source_id=站内任务ID` 和当前成片版本核对作品 ID，详情页为 `/works?work={作品ID}`。
3. **点赞并回读。** 任务详情的点赞对象是 `video_task:{站内任务ID}`。通过 `POST /api/content-reactions/state` 按内容键读取当前账号状态。尚未点赞时用 `PUT /api/content-reactions` 提交 `action: "like"`、`active: true`、读到的 `expectedVersion`、同一 `viewerId` 和本次 `requestId`。再按同一内容键回读 `liked: true`，把目标编号、账号、结果和回读时间填回原行。作品广场点赞走作品自己的详情与状态接口，核对作品和媒体版本后回读 `personal.liked`。写入结果不明时先回读原对象和原操作，再决定是否沿原操作号接续。
4. **超分与交付。** 超分使用核对后的站内任务 ID 作为 `source_task_id`，先核对源任务已经成功并取得报价。获授权提交后另记超分子任务编号。登录或使用有取件权限的 Key 后可按回执 ID 或站内任务 ID 下载指定版本。只取原片也可沿原回执的 `links.content` 取件，确认 `delivery_status=ready`，验收下载字节数与 SHA-256 后记录完成。

## 提交视频超分

已获批的站内视频客户可用带 `video:write` 的 Key 提交。源视频须是同一客户、本人可访问且已持久保存的 API 原片。传原片的 API 回执 ID 或站内任务 ID。服务端从原片记录读取时长和帧率并上传已校验文件。

| 方法 | 路径 | 请求与结果 |
| --- | --- | --- |
| POST | `/api/v1/video/enhance/quotes` | `{input,max_cost_points}`。返回 `id`、规范化 `input`、`points` 和 `expires_at`，有效期十分钟，报价不冻结点数。 |
| POST | `/api/v1/video/enhance/tasks` | `{quote_id,input}` 和原请求号及扣费声明。首次受理返回 202，同号同参数回读返回 200。回执含 `id`（API 回执 ID）、`task_id`（站内超分任务号）、`status`、`reserved_points`。 |
| GET | `/api/v1/video/requests/{requestId}` 或 `/api/v1/video/tasks/{id}` | 查原回执、进度、交付状态及实际扣点。 |
| GET | `/api/v1/video/download/{id}?variant=upscale` | 用站内超分任务号或 API 超分回执 ID 定位成片。也可直接使用回执里的 `links.content`。需 `content:read` 和取件权限。 |

`input` 包含 `source_id`、`resolution`（`720p`、`1080p`、`2k`、`4k`）、`tool_version`（`standard` 或 `professional`）及 `fps`（`null` 保留原帧率，或选 `30`、`60`）。原片与超分结果分别保存。

```bash
curl --fail-with-body -H "Authorization: Bearer ${SD2_API_KEY}" \
  -H 'Content-Type: application/json' \
  --data '{"input":{"source_id":"替换为原片编号","resolution":"1080p","tool_version":"standard","fps":null},"max_cost_points":5}' \
  "${SD2_API_BASE}/api/v1/video/enhance/quotes"

# 用户授权扣费后，将报价返回的 id 与 input 写入 enhance-order.json 后提交。
curl --fail-with-body -H "Authorization: Bearer ${SD2_API_KEY}" \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: enhance-order-001' \
  -H 'X-Paid-Generation-Intent: user_authorized_real_provider' \
  -H 'X-Paid-Generation-Reason: customer_authorized_video_enhancement' \
  --data-binary @enhance-order.json "${SD2_API_BASE}/api/v1/video/enhance/tasks"
```

`enhance-order.json` 使用 `{"quote_id":"<报价返回的 id>","input":<报价返回的 input 对象>}`。示例的 5 点是调用者上限，实际金额看报价。保存本次的原请求号。回包丢失时先查同一原号。即使暂时返回 404，也不可据此换号重发。若回执为 `submission_unconfirmed`，保存原号和回执等待核对。

| HTTP | 错误码 | 含义 |
| --- | --- | --- |
| 400 | `INVALID_INPUT` / `COST_CEILING_REQUIRED` / `SOURCE_TASK_UNSUPPORTED` | 规格、字段、费用上限或原片类型有误。 |
| 403 | `ENHANCE_NOT_ENABLED` / `PAID_GENERATION_AUTH_REQUIRED` / `SCOPE_DENIED` | 账号未开通、缺扣费声明或缺权限。 |
| 402 | `INSUFFICIENT_BALANCE` | 余额不足。此请求未受理。 |
| 404 | `SOURCE_TASK_NOT_FOUND` / `QUOTE_NOT_FOUND` | 原片或报价不存在，或当前客户无权访问。 |
| 409 | `SOURCE_NOT_READY` / `SOURCE_VIDEO_UNAVAILABLE` / `SOURCE_METADATA_UNAVAILABLE` / `SOURCE_FPS_UNKNOWN` | 原片未就绪、字节不可读、缺时长或原帧率未知。帧率未知时可显式指定档位。 |
| 409 | `QUOTE_CHANGED` / `COST_CEILING` / `PRICE_REQUIRED` / `IDEMPOTENCY_CONFLICT` | 核对报价、费用上限、费率或原号绑定的输入。 |
| 503 | `PROVIDER_UNAVAILABLE` / `REQUEST_NOT_ACCEPTED` | 暂未受理。若提交结果未知，按原号核对。 |

## 按编号下载原片或超分片

`GET /api/v1/video/download/{id}` 返回 MP4 文件流。`HEAD` 返回相同的文件名与总长度。使用 SD2 登录 Cookie 或带 `content:read` 权限的 Bearer Key。原片仍需原片属主和相应查看权限。超分订单的属主可依原权限取件，已从订单关联核对并登记的原片创建者也可以直接取该超分文件。授权仅限该文件，原片、项目和订单其他操作分别按原权限处理。Bearer 按回执查单时需使用该回执所属客户的 Key。Bearer 取原片也须核对同一客户的原受理回执。使用其他账号代跑的成片时，可以直接传超分订单号。

| 参数 | 位置 | 说明 |
| --- | --- | --- |
| `id` | 路径 | 外部 API 回执 ID、原片站内任务 ID 或超分订单的站内任务 ID。外部回执由服务端换算成站内任务 ID。 |
| `variant` | 查询 | `upscale`（默认）或 `original`。使用原片号取超分时，选择当前账号可取的最新已成功超分片。需要指定某个超分订单时直接传它的站内 ID。使用超分订单号取原片时，仍须有该订单和原片的取件权限。 |
| `Range` | GET 请求头 | 可选。单段字节范围，成功返回 `206` 和 `Content-Range`。 |

成功响应带 `Content-Disposition`、`Content-Length` 和 `Content-Type: video/mp4`。超分附件的 UTF-8 文件名为 `<超分任务ID>_超分.mp4`，原片为 `<原片任务ID>.mp4`。全量 GET 和 HEAD 的 `Content-Length` 是完整文件的长度，`206` 返回所取区间长度。下载响应禁止共享缓存。

| HTTP | 错误码 | 含义 |
| --- | --- | --- |
| 400 | `INVALID_DOWNLOAD_REQUEST` | 编号或 `variant` 无效。 |
| 401 | `LOGIN_REQUIRED` / `INVALID_KEY` | 需要有效登录会话或 Bearer Key。 |
| 403 | `SCOPE_DENIED` / `CUSTOMER_BLOCKED` | Key 缺少取件权限，或账号 API 访问已停用。 |
| 404 | `TASK_NOT_FOUND` | 编号不可见，或当前账号无权下载目标视频。 |
| 404 | `UPSCALE_NOT_FOUND` | 当前账号的原片没有可匹配的超分任务。接口在此情况下返回错误。 |
| 409 | `CONTENT_NOT_READY` | 找到了指定版本的订单，成品尚未生成成功。 |
| 409 | `CONTENT_UNAVAILABLE` | 订单已成功，文件暂时无法取件。 |
| 416 | — | 字节范围无效。 |

将 `SD2_COOKIE_JAR` 指向已有登录会话的本地 Cookie 文件，`VIDEO_RECEIPT_ID` 填外部回执 ID，也可以用站内任务 ID。Cookie 文件只用于正式站或对应的受信隔离环境。

```bash
curl --fail-with-body --silent --show-error --cookie "$SD2_COOKIE_JAR" \
  "${SD2_API_BASE}/api/v1/video/download/${VIDEO_RECEIPT_ID}" -o '视频_超分.mp4'

curl --fail-with-body --silent --show-error --cookie "$SD2_COOKIE_JAR" \
  "${SD2_API_BASE}/api/v1/video/download/${VIDEO_RECEIPT_ID}?variant=original" -o '视频.mp4'
```

使用已设在环境变量中的 Bearer Key，按超分订单取文件。

```bash
curl --fail -H "Authorization: Bearer ${SD2_API_KEY}" \
  "${SD2_API_BASE}/api/v1/video/download/${SD2_UPSCALE_TASK_ID}?variant=upscale" -o '视频_超分.mp4'
```

## 轮询与下载

视频任务用 `phase` 表达当前阶段，用 `next_action` 决定下一步。结算仍看 `fee_status`。按 OpenAPI 拼地址时，用 `servers[0].url` 加合同中的路径，例如 `/video/tasks/{id}`。任务返回的 `links` 已经包含完整 HTTPS 地址，直接请求。只向合同公布的正式域名发送 Bearer Key。

| `next_action` | 示例操作 |
| --- | --- |
| `poll` | 等待 `retry_after_seconds`，GET `links.self`，根据新状态继续判断。遇 429 按 `Retry-After` 延后。 |
| `download` | GET `links.content`，校验 `content_bytes` 和 `content_sha256`。 |
| `recover_delivery` | POST `links.recover_delivery` 一次，按返回的原任务继续判断。 |
| `stop` | 停止自动轮询。`phase=needs_review` 时保留原请求号并联系管理员。 |

例如 `delivering → poll → ready → download`。生成已成功的任务仍可能处于 `delivering`，等 `links.content` 可用再下载。

下载需有效同客户 Key 及 `content:read`，支持 HEAD 和单段 Range。没有公开永久成品 URL。下载可校验 `content_sha256`；接收完文件才算下载完成。Agent 侧使用轮询。供应商回执由服务端处理。

## curl 全流程

需 `curl` 和 `jq`。这些命令展示协议，不是自动重试脚本。替换域名、文件及费用上限，不填真实 Key 到文档。关闭 shell 跟踪，授权头通过标准输入给 curl，避免进入命令参数。

```bash
set +x
: "${SD2_API_BASE:?}" "${SD2_API_KEY:?}"
api() { printf 'header = "Authorization: Bearer %s"\n' "$SD2_API_KEY" | curl --silent --show-error --fail-with-body --config - "$@"; }
api "$SD2_API_BASE/api/v1/openapi.json" > openapi.json
api "$SD2_API_BASE/api/v1/models"

# sha256、size_bytes 必须来自当前文件；不要照抄下面占位值。
jq -n --arg id 'upload-client-0001' --arg hash '<文件SHA256>' \
  '{request_id:$id,sha256:$hash,size_bytes:12345,mime_type:"image/png",file_name:"reference.png"}' > upload-input.json
api -H 'Content-Type: application/json' --data-binary @upload-input.json "$SD2_API_BASE/api/v1/assets/uploads" > upload.json
UPLOAD_ID=$(jq -r .id upload.json)
# 仅 upload.json.status=prepared 时执行。
api -X PUT -H "Upload-Nonce: $(jq -r .transfer_nonce upload.json)" -H 'Content-Type: image/png' \
  --data-binary @reference.png "$SD2_API_BASE/api/v1/assets/uploads/$UPLOAD_ID/transfer" > upload-result.json
api -X POST "$SD2_API_BASE/api/v1/assets/uploads/$UPLOAD_ID/complete" > upload-result.json
# 断线恢复：GET 查询，必要时 POST recover，不能盲目重传。
api "$SD2_API_BASE/api/v1/assets/uploads/$UPLOAD_ID"
api -X POST "$SD2_API_BASE/api/v1/assets/uploads/$UPLOAD_ID/recover" > upload-result.json

jq -n --arg asset "$(jq -r .asset.id upload-result.json)" \
  '{model:"seedance-2.5-ip",prompt:"镜头缓慢推进",duration:5,resolution:"720p",image_assets:[$asset]}' > input.json
jq -n --slurpfile input input.json '{input:$input[0],max_cost_points:50}' > quote-input.json
api -H 'Content-Type: application/json' --data-binary @quote-input.json "$SD2_API_BASE/api/v1/video/quotes" > quote.json
jq -n --slurpfile input input.json --arg quote "$(jq -r .id quote.json)" '{input:$input[0],quote_id:$quote}' > submit.json
# 先将原请求号和 submit.json 持久保存，再提交一次。
REQUEST_ID='video-client-0001'
api -H "Idempotency-Key: $REQUEST_ID" -H 'Content-Type: application/json' --data-binary @submit.json \
  -H 'X-Paid-Generation-Intent: user_authorized_real_provider' \
  -H 'X-Paid-Generation-Reason: customer_authorized_video_generation' \
  "$SD2_API_BASE/api/v1/video/tasks" > task.json
# 提交响应丢失也只查这个原请求号。
api "$SD2_API_BASE/api/v1/video/requests/$REQUEST_ID" > task.json
TASK_ID=$(jq -r .id task.json)
api "$SD2_API_BASE/api/v1/video/tasks/$TASK_ID" > task.json
# 按 next_action 继续轮询，直到返回 download，再直接使用 content。
CONTENT_URL=$(jq -er 'select(.next_action == "download") | .links.content' task.json)
api -I "$CONTENT_URL"
api -o result.mp4 "$CONTENT_URL"
api "$SD2_API_BASE/api/v1/usage"
```

### 视频下单错误码

错误正文固定为 `{"error":{"code":"...","message":"..."}}`。客户 API 返回公开错误码和可读提示。提示词引用失败时，消息带本次输入缺失的图号。

| HTTP | 错误码 | 含义 |
| --- | --- | --- |
| 400 | `PROMPT_REFERENCE_ERROR` | 提示词引用的图号不存在。 |
| 400 | `INVALID_SPECIFICATION`、`REFERENCE_MODE`、`REFERENCE_LIMIT` | 规格不受支持、素材槽位与模式冲突或素材数量超限。 |
| 400 | `IMAGE_DIMENSIONS`、`REFERENCE_MEDIA_DIMENSIONS_UNSUPPORTED`、`REFERENCE_MEDIA_ASPECT_RATIO_UNSUPPORTED`、`REFERENCE_MEDIA_TOO_SMALL` | 参考素材尺寸或宽高比不符合要求。 |
| 400 | `REFERENCE_MEDIA_METADATA_UNAVAILABLE`、`REFERENCE_VIDEO_DURATION_UNSUPPORTED`、`REFERENCE_AUDIO_DURATION_UNSUPPORTED`、`REFERENCE_VIDEO_FORMAT_UNSUPPORTED`、`REFERENCE_AUDIO_FORMAT_UNSUPPORTED` | 无法读取参考素材信息，或视频、音频的时长或格式不受支持。 |
| 401 | `INVALID_KEY` | Key 无效、过期或失效。 |
| 402 | `INSUFFICIENT_BALANCE` | 可用积分不足。 |
| 403 | `SCOPE_DENIED`、`MODEL_DENIED`、`CUSTOMER_BLOCKED`、`CREATION_DISABLED`、`GENERATION_FORBIDDEN` | 当前 Key、账号、型号或生成配置未获相应权限。 |
| 403 | `PAID_GENERATION_AUTH_REQUIRED` | 缺少有效的真实扣费生成声明。 |
| 404 | `ASSET_NOT_FOUND` | 当前账号无可用的对应素材。 |
| 409 | `ASSET_UNAVAILABLE`、`QUOTE_CHANGED`、`IDEMPOTENCY_CONFLICT` | 素材原件暂不可用、报价须刷新或原号与请求内容冲突。 |
| 4xx 或 503 | `REQUEST_NOT_ACCEPTED` | 生成入口未提供已定义的公开校验错误。请按原号查询结果。 |

例如，`POST /api/v1/video/tasks` 可能返回 HTTP 400。

```json
{"error":{"code":"PROMPT_REFERENCE_ERROR","message":"提示词中引用的图号不存在：图1、图2。"}}
```

提交结果不明时按原号查询，重试沿用原号与相同输入。修正输入时先确认旧请求是否受理，再按修正后的输入重新报价。

## 管理与手验交付

管理员沿“API 设置 → 客户 API”创建独立外部客户身份和私有项目/视频卡，再沿现有账户点数入口入账。新增客户没有赠送余额、商业售价或额度。全局与单客户均需显式启用及许可确认；全局关闭或禁止新建不终止已有任务。访问封禁与禁止新建分开设置。预算时区开户固定，避免改时区重置当期预算。

站内成员可在「个人页 → API 使用权限」申请。管理员从审批记录进入原客户 API 设置补全线路、费率与额度，再通过申请。成员本人领取一把 Key，明文仅在领取成功时可复制。API 消耗本人长期余额，网页的每日额度单独使用。API 任务在「资产管理」显示 `API` 标签，成员可查看本人结果及实扣，管理员可跨成员查看，网页登录即可播放和下载原片。

停止新生成后，仍可补发仅查询、下载、查看用量的只读 Key，以找回同客户的已付款结果；`video:write` / `assets:write` 仍须通过完整开通条件。封禁读取时不能补发 Key。

隔离联调用实际 API 路由、临时 SQLite 和 Linux 私有媒体，验证单 Key 受理、重复发 Key 拒绝、原号接续、跨客户拒绝、Agent 用量归因和原成品恢复。复跑用仓库根的 `scripts/customer-api-http-engineering.cjs`，传入指向专用 Linux 数据卷的 `CUSTOMER_API_TEST_STORAGE_ROOT`，也可传入 `CUSTOMER_API_BASELINE_SCHEMA` 从旧库结构应用增量迁移。测试只使用临时账户和合成上游，无真实费用。

单独核对视频下单校验时，运行 `node --import tsx scripts/customer-api-http-engineering.cjs --video-validation-only`。可在最后附上一个包含 `prompt` 的请求 JSON 文件，使用指定原文做隔离对照。

生产手验沿原工单 A01–A10，包括实际代理的跨客户隔离和 Key 轮换、真实线路原号和费用回执、改价与预算边界、素材和下载、后台管理、站内入口兼容、发布及相容回退。

W08 未开始。发布前必须增量应用新表，备份现有数据库和私有媒体目录，核查磁盘与 ffmpeg、HTTPS 签名地址、足够强的服务端 SESSION_SECRET，以及全部在途消费者。新任务持久保存独立的原上游配置/凭据引用；凭据存于服务端数据库，不对客户返回，数据库备份必须按秘密管理。私有媒体位于既有受保护上传存储下的 `api-clients` 子目录，须作为永久媒体一同备份，不纳入临时上传清理。

回退先关闭新受理，保留新表、原请求、账本、凭据引用和私有原件，并保留本版可完成 API 在途任务的查询/结算/媒体消费者。旧消费者不识别客户私有媒体及冻结上游配置，不能直接回旧程序继续处理新 API 任务。未取得具体生产确认、许可/售价/容量条件或隔离安全证据前不得对外开放。

## 图片 API

站内成员每个账号使用一把 API Key。图片和视频分别申请审批，在新产品通过后直接使用账号现有的 Key。历史 `sd2_img_` 和 `sd2_live_` 前缀都可保留。请求的产品尚未获批时，服务会拒绝调用。外部客户 Key 继续仅用于视频。

- 开通：有站内生图权限的成员可以在「个人页 → API 使用权限 → 图片 API」申请。获批后首次领取 Key 的明文只显示一次，已有 Key 的成员直接使用原凭证。
- 价格：与网页生图同一套价格、同一个积分账户。报价、冻结、成功扣点、失败退款、按实际计费补扣/退回全部沿用站内账本，不另设 API 价目。
- 型号与规格：以 `GET /api/v1/images/models` 为准，每个型号返回可选质量、分辨率、比例、最多张数（8）和参考图上限。只列出当前通道和计费都已就绪的型号；通道一律走该型号的站内默认路由。
- 参考图：先用上面的 `/api/v1/assets/uploads` 流程上传（图片 Key 同样带 `assets:write`），把得到的 `asset.id` 放进 `reference_assets`。
- `input` 只接受 `model, prompt, count, quality, resolution, aspect_ratio, reference_assets`，多一个字段就拒绝；不接受站内模块、模板、项目或通道参数。API 生成不继承任何站内模板或全局上下文。

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/v1/images/models` | 可用型号与规格 |
| POST | `/api/v1/images/quotes` | `{input, max_cost_points}` → `{id, input, points, unit_points, billing_mode, max_cost_points, expires_at}` |
| POST | `/api/v1/images/tasks` | 头 `Idempotency-Key` + 扣费声明，体 `{quote_id, input, folder_id?}`，首次受理 202，重放 200 |
| GET | `/api/v1/images/requests/{requestId}` | 按原请求号恢复 |
| GET | `/api/v1/images/tasks/{id}` | 总状态、每张图状态、`fee_status`（reserved / charged / refunded） |
| GET/HEAD | `/api/v1/images/tasks/{id}/images/{n}/content` | 下载第 n 张（从 0 开始），支持 Range |

`billing_mode=actual` 的型号按实际用量结算：受理时按报价冻结，完成后以 `charged_points` 为准，多退少补都在站内账本里完成。报价是一次性的：一份报价只能受理一个原请求号，换号需要重新报价。提交真实生成同样须带 `X-Paid-Generation-Intent: user_authorized_real_provider` 与 `X-Paid-Generation-Reason: customer_authorized_image_generation`。

逐张读取 `images[].error` 显示提示，程序按 `images[].issue.code` 分支。正常时两者为 null。先判断单图 `review_required`，待核只查原号。例：`{"status":"failed","error":"内容审核未通过","issue":{"code":"CONTENT_REJECTED"}}`。

图片任务沿用 `queued / running / succeeded / partially_succeeded / failed / cancelled`。用批次的 `links.self` 查询，用每张图的 `links.content` 直接下载。单张待核对时仍可继续等待同批处理中图片。任务级 `review_required=true` 时停止自动轮询，保留同一请求号按需查询。是否已结算看 `fee_status`，部分成功时只对成功的图扣点。提交超时用 `GET /api/v1/images/requests/{原请求号}` 查原请求。

完整可恢复示例：[image_client.py](image_client.py)（仅 Python 标准库，运行即可能产生真实费用）。

```bash
export SD2_API_BASE='https://管理员提供的域名'
# 在终端安全设置已获得图片 API 权限的账号 Key。
python3 image_client.py --list-models
python3 image_client.py --state ./image-request.json --model gpt-image-2 --prompt '一只橘猫坐在窗台' \
  --count 2 --max-cost-points 20 --output-dir ./images
```

`/api/v1/usage` 的返回中，`image_records` 列出图片请求（按 Agent、Key 归因），视频记录保持原字段不变。

## 站内成员的 API 资产文件夹

用账号的 API Key 管理本人 API 文件夹。`GET /api/v1/assets/folders` 列出文件夹，`POST` 同一路径用 `{name}` 和 `Idempotency-Key` 新建，`PATCH /api/v1/assets/folders/{id}` 用 `{name}` 重命名。文件夹按账号隔离，站内项目和图集仍在网页管理。

生图和视频提交均可在请求体顶层附上 `folder_id`，报价流程照常。用原请求号重试须保留原 `folder_id`。资产管理可选「按 API 文件夹」查看。未指定文件夹的 API 产物仍显示 `API` 标签。
