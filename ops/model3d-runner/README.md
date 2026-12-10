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
