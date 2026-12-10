# MODEL3D-API01 / 0.159.0 seamless bridge 评审

本记录评审源码与迁移的相容方案，不表示已部署。检查的实际退出状态、源码 SHA、包摘要和文件清单随交付包保存，不预填未运行的结果。

## 基线与范围

- Main：实际线上 `ec7a46f0f66208d034aa401d141b5d8038f7d3c7` / 0.158.0。
- Guard：实际保留版 `fd8e9886a967568e339382baf035fa95d928530f` / 0.158.0+works-api-covers-guard.1。
- 新主版分支 `codex/model3d-api-0159-20261210`，版本 0.159.0；新 guard 从 fd8 派生，版本 0.159.0+model3d-api-guard.1。原任务分支不强推改写。
- 重放原 3D 提交与已验证的原号/凭证/默认演练修复；保留 0.158 API 视频封面、项目可见性、FormLab 及全部其他线上源文件。实际冲突仅合并其意图，不用旧整文件覆盖新基线。

## 两表与六索引

SQL：`prisma/migrations/20261210090000_model3d_member_api/migration.sql`。
SHA256：`bd7acac06fc261ca5bf0796bea0d7e3a848c210b05567df2d6cdcf6115420ca5`。

- 新建 Model3DTask：原请求/报价唯一性、冻结快照、状态/租约、上游号及结算回执。
- 新建 Model3DVersion：本人 GLB、大小/摘要和来源任务；外键仅指向新 Model3DTask，删除 RESTRICT。
- 六个显式索引含三唯一索引；不含 ALTER、DROP、INSERT、UPDATE 或 DELETE，不改旧表、原账本、余额、权限和旧请求。
- `ops/sd2-model3d-migrate.py` 固定 SQL 摘要，先作一致性私有备份；部分/冲突 schema 拒绝，完整已应用状态幂等。迁移只在隔离库重放，本轮不碰生产库。

## 前后消费者与 guard

1. 新 schema → 作品列表/素材权限：缺新表时使用空投影，旧图片/视频仍可读；有新表后按原 owner 与管理员规则读私有 3D。0.158 的 API 视频封面与项目权限分支保留。
2. 新任务 → 回写/账务：受理证据先持久化；迟到、错误原号或未知完成不越过待核对；未领取才可取消/离线全退。新收费报价/创建默认关闭，旧原请求幂等回查和已受理回写保持。
3. 扣款凭证 → 原账本：凭证绑定上游原号和实际积分，缺证不按按钮价结算。只增加 metadata_json 内容，不增旧账本列或重写旧账。
4. 追加 schema → 程序恢复：原 fd8 没有 3D reader/callback，且现有 staged-migration 准入要求新 guard 与 main 具有同一新 schema。因此必须出新 guard，纳入相同 3D 消费者；保留 fd8 已有恢复用 build-mode 差异，不恢复数据库或用户文件。
5. 发布源/启动入口：沿实际线上 startup-dependencies 清单封包，记录全部 Git blob 和显式私有/运行绑定排除项；源码不得丢失基线文件，持久数据、环境和密钥不装入代码包或被清理。

## 本地重放与检查边界

重放使用真实准入函数与精确源摘要：正常新表组合通过；旧 guard、错误源码摘要或非评审 schema 应拒绝。追加迁移对旧 schema 的隔离数据库执行，备份/重复执行后旧行不变。Main/guard 使用同一新 Prisma schema，3D 原号回写与费用保护的源码一致。

依工单冻结源码后执行 npm test、tsc、lint、Next build 和指定 release gate，各项只跑一次；guard 如需构建则单独按该恢复角色构建一次，不重复跑共享业务测试。原项目没有 npm test 主入口，本次仅串联已有 3D 隔离检查，不用生产 API 或空测试凑通过。

本轮不发布、不部署、不改生产数据、不花 Tripo 积分。VIDEO_DELIVERY_CALLBACK_SECRET 已在 0.157.0 轮换，本次不动。真实扣款凭证自动采集尚未闭环，0.159.0 保持演练限制，不能称为真实付费验收通过。
