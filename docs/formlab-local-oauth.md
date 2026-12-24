# FormLab 本机授权接口约定

开发分支，尚未上线。仅供本机服务进程接入。SD2 站内登录、审批、成员 Key、额度和历史归属保持原合同。客户端注册固定如下。

| 项目 | 值 |
|---|---|
| 服务端 | `https://sd2.youdooart.com/api/oauth/formlab` |
| 应用 | `client_id=formlab-local`，公共客户端，无 client_secret |
| 回调 | `http://127.0.0.1:4386/oauth/callback`，必须逐字匹配 |
| 权限 | `image` 和 `model3d`，空格分隔，可单选 |
| 时限 | 授权码 120 秒，一次性。访问令牌最多 900 秒。设备授权自确认起最长 30 天，刷新不延期，不能超过成员 Key 的有效期 |

## 1. 发起与确认

仅绑定本机回环地址。本机服务为每次登录生成独立随机 state（建议 32 字节随机数的无填充 Base64URL，非空且不超过 512 字符）和 code_verifier（43–128 位 RFC 7636 unreserved 字符）。由本机服务保存并绑定本次浏览器请求。code_challenge 为 verifier 的 ASCII 字节经 SHA-256 后的无填充 Base64URL。禁止在网页、日志和错误信息中暴露 verifier 或令牌。

系统浏览器发起 `GET /authorize`。URL 查询参数必须编码，每项只传一次。

```text
response_type=code
client_id=formlab-local
redirect_uri=http://127.0.0.1:4386/oauth/callback
scope=image model3d
state=<本次随机状态>
code_challenge=<本次挑战>
code_challenge_method=S256
```

未登录先跳转本站登录。确认页仅展示本人已获批、可用且请求的能力，无可用权限时不发码。本人已绑定有效成员 Key 时仅关联编号。若尚无有效绑定，确认页明确说明首次领取，正确换码时在同一事务沿既有领取流程办理。长期成员 Key 不会交给 FormLab，不自动申请其他产品。

同意后 303 到固定回调，查询串含 `code` 和原值 `state`。用户拒绝则含 `error=access_denied` 和 `state`。无效回调或请求直接报错，不重定向。客户端先逐字核验并一次性消费本次 state，再由本机服务换码。拒绝、缺失、重复或不匹配时终止。回调响应禁止缓存，关闭带参数访问日志，随即跳回无查询串的本地页面。

## 2. 兑换、刷新及撤销

以下 POST 均由本机服务端发送，Content-Type 为 `application/x-www-form-urlencoded`，参数只在正文，不能携带 Basic、Bearer 或 client_secret。

| 路径 | 表单字段 |
|---|---|
| POST /token | grant_type=authorization_code、client_id、redirect_uri、code、code_verifier |
| POST /token | grant_type=refresh_token、client_id、refresh_token。不要传 scope |
| POST /revoke | client_id、token（该设备当前的访问令牌或刷新令牌） |

两种 /token 成功均为 200 JSON。access_token、refresh_token 为不透明字符串，token_type 固定 Bearer。expires_in、refresh_expires_in 为剩余整秒，scope 为实际授权的空格分隔字符串，device_id 为这次安装授权记录的 UUID。只保存在系统安全存储，按设备和本机登录用户隔离，禁止传给页面 JS 或存入 localStorage。

同一授权只能串行刷新。每次刷新使旧访问和刷新令牌立即失效，必须原子替换两者。重新使用已消费的授权码（且验证正确）或历史刷新令牌会撤销整条设备授权。刷新或换码结果未知时重新授权，不重放。单次授权最多轮换 4096 次，建议临近过期才刷新。撤销成功或未知令牌均返回 200 空响应。本机退出时先撤销再清空本地授权。网页也可通过个人中心的「管理 FormLab 设备授权」或 GET /devices 查看并单独撤销，按授权时间和 device_id 前八位辨认。撤销不吊销本人长期 Key，不影响其他设备和已受理任务。

## 3. 权限和业务调用

`GET /permissions` 使用 `Authorization: Bearer <access_token>`。成功 200 JSON，返回 device_id、scope、permissions.image 和 permissions.model3d（布尔值）、expires_at（访问令牌到期 UTC ISO 8601 时间）。权限随当前账号、审批和续期变化。新增能力需重新授权。权限可用不表示执行器就绪。

- image 对应原 `/api/v1/images/*`。model3d 对应原 `/api/v1/3d/*`。两者均可使用 `/api/v1/assets/uploads` 及其上传子路径。视频、音效、用量、文件夹管理及站内工具不在授权范围。
- 业务请求按原成员协议发送，Bearer 值改为 access_token。可先读两个产品的 /models 目录。3D 仍需核对 runner.online、ready，按原报价执行 /3d/preflight、展示检查表，费用确认后才允许建单。续期、限流、积分、原请求号幂等、本人查询与取件不变。已受理或结果未知的请求只查原号。
- 接入文档见 [成员 API](https://sd2.youdooart.com/api/v1/openapi.json) 和 [3D 合同](model3d-member-api.md)。本授权扩展独立于原合同。

## 4. 异常

OAuth 端点返回禁止缓存的 JSON，字段 error 和 error_description。按机器码处理，不解析中文文案。

| HTTP | error | 处理 |
|---|---|---|
| 400 | invalid_request、invalid_client、invalid_scope、unsupported_response_type、unsupported_grant_type | 检查固定参数、编码、重复字段、授权方式 |
| 400 | invalid_grant | 重新授权，不复用旧码或旧刷新令牌 |
| 401 | invalid_token | 访问令牌失效，可串行刷新一次 |
| 403 | access_denied | 核对本人登录、授权、审批和续期 |
| 405 | invalid_request | 请求方式不符 |
| 503 | temporarily_unavailable | 暂停并提示稍后重试，换码或刷新结果未知时不得重放 |

原业务接口仍返回 error.code、error.message，含 401 INVALID_TOKEN / INVALID_KEY，403 SCOPE_DENIED 或原权限错误和 429 RATE_LIMIT。业务鉴权失败不等于可以重发生成。不要把 OAuth 请求失败当作任务失败。

设计依据为 [RFC 8252](https://www.rfc-editor.org/rfc/rfc8252)、[RFC 7636](https://www.rfc-editor.org/rfc/rfc7636)、[RFC 9700](https://www.rfc-editor.org/rfc/rfc9700) 与 [RFC 7009](https://www.rfc-editor.org/rfc/rfc7009)。
