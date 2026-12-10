# MODEL3D-API01 调度来源候选

这里的 `sd2-source.mjs` 是待部署候选，不是已启用的常驻来源。只读原件仍在 `/Volumes/Data/Projects/tripo-runner/src/sd2-source.mjs`；原件 SHA256 为 `68e5a7fed188ca6c7a90814192eb6331ff262a55672c80eb66bcbde7be8a5f9c`。没有修改该目录、覆盖正式来源配置或重启 daemon。

候选沿用工单第 3 节端点、同一持久队列和原任务幂等。收到受理结果后先回报带原号的 heartbeat；查询、下载、等待结果、complete 回包异常均保留已知受理证据。队列已执行但结果不明也进入待核对。仅确定没有提交的拒绝或入队前输入失败才允许全退。

## 费用约定

原 SDK 的普通 `result.cost` 是按钮报价，不能证明某个任务的真实扣款。共享团队余额差也不能排除其他成员并行消费。complete 新增可选的 `costEvidence`：

```json
{
  "source": "tripo_task_receipt",
  "taskId": "与 tripoTaskId 相同的原号",
  "receiptId": "真实上游扣款凭证号",
  "credits": 40
}
```

`tripoCredits` 必须与该凭证的实际净扣款一致；凭证通过后保存到原结算账本的 `metadata_json.costEvidence`。缺失、原号不符或金额不符会保留冻结、转入待核对，不按报价结算，也不重新派发。重复相同凭证只结算一次，替换凭证拒绝。

现有只读 SDK 尚未提供这份原号凭证。候选没有伪造采集器或用分钟时间匹配账单；因此**真实收费采集链路尚未闭环**。服务默认只允许演练；只有后续完成凭证采集和核验，才能显式设置 `MODEL3D_DRY_RUN_ONLY=0` 开放新收费任务。关闭新收费入口不阻断旧原单查询、幂等回查、已受理回写或独立演练。

## 验证与后续部署

- `scripts/model3d-runner-closure.mjs`：真实候选模块配隔离 HTTP，模拟已受理故障，完全不导入真实 Tripo 客户端。
- `scripts/model3d-closure-engineering.ts`：真实隔离 SQLite 与原账务实现，检查凭证、冻结、重放；`--paid-admission-only` 只测默认演练开关和原单恢复。
- `scripts/model3d-runner-smoke.mjs`：候选来源接已有 Mac 队列，只接受预定本机原号与 `dry_run:true`，不调用真实生成完成或下载方法。

本轮只准备 0.159.0 发布包，不部署。`VIDEO_DELIVERY_CALLBACK_SECRET` 已在 0.157.0 轮换，本次沿用，不再次轮换。后续仍需核对实际主备产物和运行配置，并按用户通知发布。不能把本机或合成凭证测试当成真实扣款验收。
