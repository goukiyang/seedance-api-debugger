# SD2 循环决策请求

机器使用 HTTPS 和 Authorization 请求头，值为 Bearer 加一个空格和令牌。Mac 从登录钥匙串的 sd2-loop-token 服务读取，账号 gouki。服务端使用 SD2_LOOP_TOKEN_SHA256 校验摘要。令牌只在进程内使用，避免写进日志、URL 或命令参数。

## 发起请求

循环消息的 title 使用「项目 · 任务 · 版本」，body 首句写现状，第二句说明是否需要本人操作。提醒保留原抬头，单项目日报不重复项目名。

向 /api/loop/requests 发送 POST。无附件可用 application/json，有附件用 multipart/form-data 并带 Content-Length。重试同一次操作时带相同 Idempotency-Key，每张新单用独立键。成功返回 id，按此匹配答复。queued 表示已持久保存，飞书送达另看投递回执。已有同键请求返回原 id 和 duplicate。

| 字段 | 含义 |
| --- | --- |
| project | 项目名，最多 80 字符，与报活名称一致 |
| kind | decision 要决定，hands 要动手，fyi 日报 |
| title、body | 标题最多 160 字符，正文可选，最多 8000 字符 |
| options | 最多 8 个带 id 和 label 的对象，表单内用 JSON 数组字符串，hands 自带 done 选项「好了」 |
| recommended | 推荐选项的 id，不会自动提交 |
| images | 同名文件字段按顺序重复，卡片只展示前两张，按改前、改后排列，点击图片可放大。也接受 images[]。最多 8 张，每张最多 10 MB，支持 PNG、JPEG、WebP |
| video | 一个 MP4 文件，最多 30 MB。整单最多 64 MB |

decision 和 hands 的视频在飞书单独发送。fyi 合并到每天 18 点的一条跨项目摘要，摘要仅发文字，18 点后提交的内容留到下一次。decision 到次日 9 点仍未答复时提醒一次。时间按上海时区计算。

## 取答复和报活

GET /api/loop/replies?since=0 返回 replies 数组和下一次查询可用的 since。since 支持毫秒时间戳或 ISO 8601，返回严格晚于该时间的答复。先处理完当前批再保存游标，按 id 去重。每项含 id、project、kind、option、text、circles 和 time。option 为选项 id 或 null，text 保留原话。答复仅在飞书卡片内完成，circles 为空数组。点击选项或在卡片输入框发送原话，首次有效答复生效。

POST /api/loop/heartbeat 接受 JSON，例如 `{"project":"旷野","version":"v0.3.3"}`，version 可选，供停机和恢复卡片使用。首次报活后开始监测，超过 60 分钟没有新报活就排入一张停摆卡。按「好了」只记录答复。下一次报活才会发恢复通知，并重新开启监测。

## 保存和权限

原单、报活、飞书投递都使用现有 Notification 表。loop 通道保存业务记录，feishu 通道保存独立的卡片和视频任务。签名回调核对租户、收件人绑定、原卡消息 ID 和随机值。投递失败保留原单。附件位于 /data/video-api-debugger/loop，不提供网页或媒体访问链接。机器令牌不能代替收件人提交回复。
