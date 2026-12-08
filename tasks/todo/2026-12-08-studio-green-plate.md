# 跟悦动小U一起合照原版标识替换

以生产 v0.156.9 的提交 `4f4dc02e330968b0c5c25055b38da30573d6227e` 建立本地分支 `codex/studio-green-plate-20261208`。目标模板为 `22a722d3-a7d0-4a6e-98b2-a4fc80d13767`。源样本和原版标识位于本机文档「美术相关／绿牌测试」，素材由模板作者上传并配置。

## 配置和交付

- 现有原模板定义保存 `PUT /api/image-studio/modules`（`saveIntent: "definition"`）可接受 `greenPlate: { enabled: true, symbolAssetId, lockupAssetId }`。两张素材分别是大 K 原图和带横排标识的完整海报。沿用工作区修订、原模板校验和原请求编号。省略该字段保留原配置。传入 `greenPlate: { enabled: false }` 关闭。默认关闭。
- 配方只参与原模板生图执行。绿牌指令追加到画面提示词，素材身份随新任务冻结，标识源图只由服务器用于合成。普通模型参考图、已有任务和费用结算继续走原流程。
- 同一张供应商原图完成验证后才替换。必须用到标识时，原始字节先存入持久目录 `storage/studio-billing/<taskId>/green-plate-original-<sha256>.<ext>`，成品和缩略图走正常资产入口。无检测结果时交付供应商原文件。已接受任务仍走既有恢复机制。

## 本地验证

```sh
node --import tsx scripts/studio-green-plate-check.ts "$HOME/Documents/美术相关/绿牌测试" /tmp/sd2-green2-brand-output.png
```

检查八块牌、牌周边外像素、紫色盒面、遮挡、原图字节、关闭时的既有输出路径和无牌原样交付。输出文件须使用新路径。样图实测八块全部替换，过渡边缘外改动 0 像素。成品为本机同一素材目录的 `green2-sd2-result.png`。

独立 TypeScript 检查和本机 Next.js 构建通过，生成了全部 107 个静态页面。现有尺寸拒绝专项在 Mac 环境的临时 Prisma 数据库初始化超时，发布预检需要 Linux。部署、改线上模板定义和付费生成等用户批准后再做（`dec_20261208_416d725969c54226`）。
