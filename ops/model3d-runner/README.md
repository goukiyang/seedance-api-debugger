# MODEL3D-API01 调度来源

`sd2-source.mjs` 是 Mac 接单程序的唯一来源，装到 `/Volumes/Data/Projects/tripo-runner/src/sd2-source.mjs`（只去掉开头两行说明）。收到受理结果后先回报带原号的 heartbeat；查询、下载、等待结果、complete 回包异常均保留已知受理证据。队列已执行但结果不明也进入待核对。仅确定没有提交的拒绝或入队前输入失败才允许全退。

## 费用约定（2026-12-10 用户选定：余额差，封顶为报价）

Tripo 网页没有单个任务的扣款收据。接单程序在同一串行队列里、自己点击生成的前后各读一次团队余额，complete 附：

```json
{ "source": "tripo_balance_delta", "taskId": "与 tripoTaskId 相同的原号", "balanceBefore": 85580, "balanceAfter": 85545, "credits": 35 }
```

`credits` 必须等于前后差且大于 0，`tripoCredits` 与之相同。网站按 `min(余额差, 积分上限)` 折算站内积分，且不超过冻结额：多退，少不补。余额没降、读不到或原号不符时不结算，转待核对、冻结保留。重复相同凭证只结算一次，替换凭证拒绝。凭证存进结算账本 `metadata_json.costEvidence`。

已知边界：如果同一时刻有人在 Tripo 网页用同一团队账号生成，余额差会偏大；封顶保证成员最多付报价。

## 验证与后续部署

- `scripts/model3d-runner-closure.mjs`：真实候选模块配隔离 HTTP，模拟已受理故障，完全不导入真实 Tripo 客户端。
- `scripts/model3d-closure-engineering.ts`：真实隔离 SQLite 与原账务实现，检查凭证、冻结、重放；`--paid-admission-only` 只测默认演练开关和原单恢复。
- `scripts/model3d-runner-smoke.mjs`：候选来源接已有 Mac 队列，只接受预定本机原号与 `dry_run:true`，不调用真实生成完成或下载方法。

0.159.0 已发布；本节约定随下一版发布。`VIDEO_DELIVERY_CALLBACK_SECRET` 已在 0.157.0 轮换，本次沿用，不再次轮换。后续仍需核对实际主备产物和运行配置，并按用户通知发布。不能把本机或合成凭证测试当成真实扣款验收。

## 2026-12-16 自动核对

新调度器领取时声明支持 resumeOnly。失租后仅同一执行端能领取原单，找不到本机原记录不得入队。执行器为 SD2 生图任务在点击前持久化 preparing → clicking，只有点击前已终止的记录或明确未提交的拒绝可以全退。旧版无标记的中断保留冻结。登录失效暂停接单，团队空间与余额自检通过才恢复领取。

查询、下载和交付异常隔 10、20、40 秒重查原记录，已受理只用原号，不使用团队列表中的新图猜测归属。明确运行中的原单维持每 30 秒轮询。无法确定提交、结果或实扣时保留冻结并给有效内部管理员发一次站内通知。失败提示、余额未变或共享余额后来回升均不能单独证明已退款。

## OFFICE 专用接单切换

Windows 安装沿用现有 DPAPI 启动器和独立 Chrome 配置。将本目录的 `sd2-source.mjs` 配到核验过的 Windows 执行端版本，`sd2.json` 显式设为 `runnerId: "office01"`。生产服务用专用 `MODEL3D_OFFICE_TOKEN` 映射 OFFICE，只在 OFFICE 的 DPAPI 配置和服务端私有配置内分发。现有 `MODEL3D_RUNNER_TOKEN` 仅作切换前旧租约兼容。配置、命令记录和状态回执均不输出凭证。

先用隔离队列和隔离凭证预检已授权的 H3.5 输入，确认登录、团队、四槽及参数。OFFICE 默认不领单，只有配置 `acceptTasks: true` 且团队自检就绪才发就绪心跳和请求领取。就绪与任务租约分开。正常运行期间，长任务占用浏览器且就绪凭据过期时，现有任务继续，待空闲时刷新就绪。Windows 的 UTF-8 BOM 可读。

生产主版、切流候选与实际回退版均通过兼容验收后，使用 `node --import tsx ops/model3d-office-intake.ts status` 只读核对。使用 `draining` 同时停收新建和新领取；旧租约的输入、续租、回报保持有效。若旧租约丢失，按已受理原号核实，保留原任务和冻结。确认旧在途回报收口、旧应用连接排尽，启用 OFFICE 的就绪检查，然后用 `office` 放行。该工具会拦住旧单未排空、OFFICE 未就绪或任何切回旧执行端的请求。OFFICE 切换后可用 `office-paused` 停收，仍保留 OFFICE 原单回报。程序回退要使用支持同一接单状态的实际 guard。验证旧凭证失效之后撤除 MAC 与搬砖的生产轮询配置。

领取、续租、成品上传、站内结算分别核对。三笔已处于待核对状态的旧单保留原号与原账；资格切换本身不触发结算。无需收费生成即可验证停收、归属和原号恢复；真实生成和 GLB 交付以已授权的首笔本人验收为准。
