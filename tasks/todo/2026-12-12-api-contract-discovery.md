# API-CONTRACT01 API 地址直接读取接入协议

用户要求拿到 API 地址即可读取接入协议，不依赖网页登录。实际线上基线429d5286f /0.166.0，新分支codex/api-contract-discovery-20261212，候选版本0.167.0。

- 视频 /api/v1、图片 /api/v1/images、3D /api/v1/3d 的GET直接返回同一份完整OpenAPI；/api/v1/openapi.json及旧个人页?contract=1入口同样公开。仅静态协议公开，模型目录、账号、Key、报价、生成、取件与用量的原鉴权保持。
- 协议增加Agent快速接入段，写明Bearer、读取模型目录→报价→创建→查原号/下载、图片/视频真实扣费声明头及ASCII reason、3D quoteId/dryRun用法。阅读不生成、不扣点，也不作为真实生成授权。
- 个人页仅更换现有“接入协议”链接目标，无视觉改版。既有图片API工程用例同步公开文档断言，并继续检查吊销后私有模型/任务拒绝、已受理任务保留。
- 定向工程调用真实处理器，验证三个API基址、无Key/无效Key文档、旧链接、schema及付费头、相邻私有GET/POST拒绝；禁止外部fetch，不触发生成或扣费。新公共文档路由不依赖数据库；原业务模块的隔离SQLite启动初始化正常保留，核对文档和匿名拒绝没有查询业务数据。
- 不改表、不迁移、不改Key/额度/费用。沿原无感发布及相容guard保护在途请求；现有发布引擎不改造。类型/lint采用生产构建同一次真实执行，保留真实日志及复用标识，不伪造独立检查。

实施、检查及发布实际结果随回执追加。页面效果仍待用户手动验收。


## 发布与公网核对（2026-12-12）

- 已无感部署0.167.0；运行源 `9dbddd8d74d1cfc6f3e8374435c62f0fa1e01d9b`，BUILD `rvnXt-35KBEeRbE9rgWvd`。分支 `codex/api-contract-discovery-20261212` 已推送，实施提交18文件、增加169行/删除25行。后续仅补文档，不再次构建/发布。
- 定向真实处理器检查通过：三类API基址及显式文档不依赖数据库；无Key/无效Key均可读，旧contract=1链接无登录可读；schema和真实扣费头一致，私有模型/账号/任务及生成入口仍拒绝匿名请求。业务数据查询0、供应商调用0。
- 原发布器原生/定价准入退出0。Next完整生产构建退出0，包含同一次真实类型/lint检查，生成110页及4个公共文档路由。types日志/进程回执明确复用同一Next实际执行，不伪造独立tsc；本次没有额外全量tsc。旧缓存仅复制到候选，由Next验证复用；未据此宣称稳定提速。原发布器固定全量准入本批保留，未扩改发布引擎。
- 正式计划 `18b99534-3abb-4421-8efa-4a5118f65d3e` 八步完成。Web和图片worker加载上述源，原4个timer均恢复，控制器退出；原请求自然排空、无强杀、旧静态资源保留。相容guard沿用 `99bc0acbd30d400f7de7c4ddc7e70c7fd13821d8`，没有SQL迁移或数据回退。
- 公网不带Cookie/Key核对：`/api/v1`、`/api/v1/images`、`/api/v1/3d`、`/api/v1/openapi.json`、`/api/me/api-access?contract=1` 全部200且同一协议；规范化JSON SHA-256 `1b14d037ab7fc22b29b7b794de7e8fd4f7f2f5d7e7fb0b1eb3b980ea5f277742`。视频/图片/3D模型目录和普通个人状态仍401，版本接口返回0.167.0。
- 仅按原构建脚本清理本次隔离legacy夹具和其3个合成不可变标记，原生/定价检查回执保留。原Key、任务、账务和媒体数据保持，没有真实生成或扣费。
- 完整记录在本工作树同级 `delivery/`：`contract-engineering.log`、`prepared-release.json`、`deployment-result.json`、`public-http.json`、`fixture-cleanup.json`。服务器原构建目录 `/data/video-api-debugger/release-staging/api-contract-discovery-01670-9dbddd8d/` 保留实际日志；发布计划和回执在上述runId目录。CodeGraph已更新当前源索引并定位共用协议函数。

已部署，待用户手动验收个人页链接。公网API读取结果已核对；未新增任务外问题。
