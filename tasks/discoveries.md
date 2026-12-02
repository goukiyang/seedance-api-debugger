# 项目任务外发现报告

<!-- CANVAS-QA01-DISCOVERIES-20261201 -->
## 无限画布首轮实测的追加线索（2026-12-01）

- 成功视频的「下载视频」在 Ego 打开 MP4 播放地址，没有触发浏览器文件下载。详情页为对象存储 URL 创建带 `download` 属性的链接。独立受保护播放地址读回的原件完整可解码。
- GPT-5.5 返回一次 503，保留原稿后可以继续编辑。角色图在重开后读回，场景图保留原上传编号，按原节点查回执返回 409「节点已不在当前画布」。场景原文件是否已到服务端仍待核。现有证据不足以把这些现象归到稳连。
- 批量上传给每个文件预分配节点编号，收到最终关联回执才创建节点。原编号查询在读取回执前要求该节点已经保存在画布，导致首次关联前的恢复被拒绝。最初传输失败的原因仍待核。
- 已在独立测试副本复现「移除参考素材」后无法撤销。保存后连线和引用都被移除，「撤销编辑」仍禁用。该按钮直接调用引用移除函数，未进入画布的编辑事务。
- 上述线索和重叠控件拦截点击沿[原工单 §5–§6](todo/2026-11-30-canvas-workflow-test-plan.md#5-实测进度)保存，本轮首批修复集中在报价、首次提交和分镜保存。
- 第二轮带两图视频的估价成功并显示 25 点。实际创建因场景图 720×480 低于最小 409600 像素明确返回 400，在冻结前结束。画布仍显示「提交结果待确认」，只查原号仍为 `unconfirmed`、无任务。报价前缺相同的尺寸预检，拒绝后页面也没有呈现具体素材及修正办法。原号留在[测试工单 §8.2](todo/2026-11-30-canvas-workflow-test-plan.md#82-第一阶段真实生成)。
- 候选实页上，原生图控件鼠标点击中心被重叠的空态图标拦截，Tab 聚焦后按 Enter 可进入 2 点确认页。鼠标命中证据为原坐标的 `elementFromPoint` 返回 `generation-empty-icon`。此现象与首轮的重叠控件点击问题一致。
- 第二轮用旧视频与原场景上传号再次复现下载入口打开播放页、上传查回执返回 409。新场景图是不同字节的新素材，走普通上传能够完成关联。两条上传路径的结果均已保留。
- 同一个第二镜先用节点连线加首帧、再经素材库加尾帧，后加的素材库图排到了首帧。统一在素材库按所需次序选入时，画布、实际报价和创建请求三处的首尾身份一致。见[工单 §8.3](todo/2026-11-30-canvas-workflow-test-plan.md#83-续测断线复制与第二镜首尾接力)。
- 同一画布的返工视频运行时，向别处拖素材不会进入上传队列。视频已有成功回执、画布还在准备稳定下载时，页面明确提示「当前画布不可编辑，未上传文件」。影响其他镜头的备料，原视频回执与账务保持。见[工单 §8.4](todo/2026-11-30-canvas-workflow-test-plan.md#84-第二镜返工与在途编辑)。
- 站内拖入的视频和音频能入库、关联并获得混合报价，真实创建却明确拒绝，因为引用地址对供应商不可访问。发生在冻结前，画布仍把拒绝显示成待确认。见[工单 §8.5](todo/2026-11-30-canvas-workflow-test-plan.md#85-混合参考实测)。
- 单条生成通用入参里的 `entry` 被重复传入父批，导致实际双条报价返回 400。已在候选客户端批次入口修复，原准备请求重新报价成功，两条各结算 25 点。见[工单 §8.6](todo/2026-11-30-canvas-workflow-test-plan.md#86-双条批次与下游引用)。
- 同一个下游草稿的旧画幅报价响应迟到，界面当前值已改成另一个画幅，仍显示原规格的付费确认。已取消，未创建。见[工单 §8.7](todo/2026-11-30-canvas-workflow-test-plan.md#87-免费补测刷新与交付回查)。
- 迟到报价候选修复已通过 Ego：由 16:9 改为 9:16 后旧报价不弹确认，新规格仍正常弹出。见[工单 §8.8](todo/2026-11-30-canvas-workflow-test-plan.md#88-迟到报价修复与剩余分支复核)。
- 故事页默认 GPT-5.5 仍可选，实时目录已不返回该模型。图片工作流的系统配置和已授权模板都收到了供应商停用，界面仍提示点击运行可重试。
- 报价与提交的已知素材校验差异已在候选补上。R2 已完成原件支持短期附件直连，Ego 实际下载并与原件逐字节核对通过。修复证据和正式复测区别见[工单 §8.9](todo/2026-11-30-canvas-workflow-test-plan.md#89-已知素材拒绝提前到报价与原成片下载)。
- 首轮旧场景图已按原哈希、大小、类型和画布所有人查到有效原件。原请求无画布关联回执，候选已修复预分配节点无法按原号查询的问题，正式复测待发布。见[工单 §8.10](todo/2026-11-30-canvas-workflow-test-plan.md#810-旧场景原件与上传关联恢复)。
- 双页保存冲突时，B 页编辑器保留文字，但同画布本机自动草稿键为空。A 成功会清理共享的本机草稿键。B 页随后用「另存副本」保存成功。另有保存中主动刷新后恢复本机草稿并正常保存的实测；浏览器异常终止后的持久恢复仍待，见[工单 §8.11](todo/2026-11-30-canvas-workflow-test-plan.md#811-双页冲突原保存回执和另存副本)。
- 发布候选首轮工程失败由既有高清测试的 750 毫秒读取时限触发，单独复测该后端用例通过。首轮和接续阶段的证据保留，见[工单 §8.12](todo/2026-11-30-canvas-workflow-test-plan.md#812-候选发布准入和免费工程补验)。
- v0.152.10 由新正式基线无感上线。画布原结果 1 的真实附件链接可经键盘原生下载，文件与原件逐字节一致；其鼠标入口被相邻图片节点覆盖，两个节点的层级相同。见[工单 §8.13](todo/2026-11-30-canvas-workflow-test-plan.md#813-正式基线更新后的续测)。
- 发布后 Ego 观察到状态查询超时，画布 HTML 有一次 41.2 秒才完成，同机 curl 有一次同域 TLS 错误。稳连只读核对未发现该域拦截或出口核验异常。随后原号与四条已出片费用均成功读回，断点原因仍未知。
- 普通任务详情下载的按钮仍可直接使用对象存储播放 URL，绕开本次的画布下载入口。原详情点击打开播放器的证据仍有效，见[工单 §8.13](todo/2026-11-30-canvas-workflow-test-plan.md#813-正式基线更新后的续测)。
- 以上画布节点遮挡和普通详情页附件两处问题已在 v0.152.11 修复。正式 Ego 均通过鼠标触发原生下载，并取回完全相同的原文件。见[工单 §8.14](todo/2026-11-30-canvas-workflow-test-plan.md#814-画布和任务详情的正式附件复测)。
- v0.152.11 在同一张测试稿重现混合来源角色颠倒。先有的画布连线在从库添加旧 I3 之后被标为尾帧，移除该连线也没有撤销记录。v0.152.12 已修复，正式 Ego 通过移除、撤销、重做、恢复后保存刷新及实际报价。见[工单 §8.15](todo/2026-11-30-canvas-workflow-test-plan.md#815-混合来源首尾帧顺序与撤销)。
- 分镜页「更换原图」选中只有素材 ID 的旧图时，仍发带冒号的旧工作区标签。关联接口返回 500「工作区标签标识无效」，镜头保留旧原图。v0.152.13 统一使用画布的服务端工作区标签后，Ego 同稿换图、重开及下游固定素材估价通过。编辑详情折叠时只显示长文件名，识别所选原图需展开并预览。画布素材库另一例的精确查询曾返回 409，界面仅显示「素材权限核对失败」，同一选择重试后完成关联，首次 409 原因待核。见[补测工单 §9](todo/2026-11-30-canvas-workflow-test-plan.md#9-设计师工作流零点补测t19t23)与[复测 §9.1](todo/2026-11-30-canvas-workflow-test-plan.md#91-v015213-t21-换图修复与正式复测)。
- T05 原上传标记在浏览器仍存在，v0.152.13 重开时托盘消失。原号可找到 5056 字节原件，画布和关联回执仍缺原节点。v0.152.14 已复测托盘恢复。同原号的重新关联、保存、预览和标记清理在独立测试稿通过。首轮旧记录缺原卡信息，原件可从个人素材库选用。
- T14 正式 Ego 使用 32 节点测试稿。适应视口为 10%，手动放大后再缩小停在 15%，设计师需要再次使用「适应视口」恢复全览。详[工单 §10](todo/2026-11-30-canvas-workflow-test-plan.md#10-t05-原上传与-t14-密集画布零点续测)。
- V4 使用普通 Seedance，已授权的站内视频在创建时仍被旧公网地址条件拦截，报价也无法使用已启用的受控视频通道。v0.152.15 已修复并在正式 Ego 验证视频＋图估价。原音频没有对应交付能力。另一次重开原稿观察到只更新保存时间也增加修订，图和原请求内容未变化，具体触发入口待核。见[工单 §11](todo/2026-11-30-canvas-workflow-test-plan.md#11-v4-混合参考零点续测)。
- Ego 确认旧成片回查重复标脏，图片估价随即发送只改保存时间的写入。v0.152.16 修复后，原稿两次打开仍为修订 84，独立 B 稿的实际文字编辑可保存并重开读回。见[工单 §11.2](todo/2026-11-30-canvas-workflow-test-plan.md#112-旧成片重开与正常保存复测)。
- T02 旧成片的正式任务已完成且可稳定下载，重开故事页仍显示生成中，只能手动查状态。T17 选用两个普通生图已就绪的型号后，工具流兼容通道仍返回停用。见[工单 §12](todo/2026-11-30-canvas-workflow-test-plan.md#12-文字两场分镜与工具流零点续测)。
- 已复现正文重开时失去故事入口、故事页允许提交未列入实时目录的 GPT-5.5。v0.152.17 已发布并在正式 Ego 核对原七镜往返和旧模型禁用。见[工单 §12.1](todo/2026-11-30-canvas-workflow-test-plan.md#121-v015217-故事入口与文字选型复测)。
- v0.152.18 修复旧成片完成后故事页重开仍显示生成中。正式 Ego 开页与刷新读到已完成，原视频可播可下载，取回的附件和原稿均保留相同摘要。见[工单 §13.1](todo/2026-11-30-canvas-workflow-test-plan.md#131-v015218-故事页旧成片重开播放和下载)。
- T17 在隔离真实运行复现：一张成功一张失败后，重试成功的资产未追加到已有输出。v0.152.19 已上线，隔离验证保留旧图并追加归档，正式旧通道仍停用。T14 在 Ego 复现 10% 全览向下滚动却放大到 15%。见[工单 §14](todo/2026-11-30-canvas-workflow-test-plan.md#14-t17-局部重试交付及-t14-滚轮补测)。
- T15 的方形节点标题在 39% 全览被竖版预览覆盖，点右缘才可选中。T14 原稿 32 节点缩放问题已在 v0.152.20 修复。另确认重开媒体副本后 21 条引用指回七个旧节点，改名保存被拒，服务端副本仍为修订 1。见[工单 §15](todo/2026-11-30-canvas-workflow-test-plan.md#15-t15-三种画幅估价与-t14-缩放复测)。
- v0.152.21 在正式 Ego 复测了原保存 409 的旧副本。21 条错误来源均恢复到副本的实际连线，同号保存重开、24 条实际估价和新私有副本均通过。见[工单 §16](todo/2026-11-30-canvas-workflow-test-plan.md#16-v015221-媒体副本素材引用修复)。
- T15 同一交付稿的站内旧视频与旧音频预览／取件返回 503；正式 v0.152.22 已复测视频播放、两类范围读取与原件下载通过。另确认切回标签时，客户端因漏登记 `/api/model-availability` 抛英文错误，实际接口返回 200。交付画布两次全媒体就绪分别为 68.8 秒和 32.5 秒，症状与主要时段已留痕。见[工单 §17](todo/2026-11-30-canvas-workflow-test-plan.md#17-t15-三规格交付与站内音视频预览)。
- v0.152.23 在 Ego 证实切回模型状态 GET 200、显示正常。原 T15 画布首开不再发两类侧栏请求，全媒体就绪仍为 68.3／32.4 秒。新确认素材面板三条上传交付同名，原画布节点文件名正常。见[工单 §17.1](todo/2026-11-30-canvas-workflow-test-plan.md#171-v015223-切回模型状态与素材面板按需加载)。
<!-- /CANVAS-QA01-DISCOVERIES-20261201 -->

<!-- D-20261112-MEDIA-ERROR-COPY -->
## D-20261112-MEDIA-ERROR-COPY 媒体读取失败沿用喜欢功能文案（已确认，非阻断）

本轮旧缩略图/参考传输修复的风险核对中，定向源码确认`src/app/api/content-reactions/media/route.ts`在非鉴权读取异常时调用共用`reactionError`；`src/lib/content-reactions/http.ts`对未知异常固定503与“喜欢暂时不可用，请稍后重试”。因此该媒体API实际错误场景的JSON提示与图片读取无关。普通img失败仍走既有不可用占位，不等同原件丢失/权限绕过/生成失败，未做浏览器现场复现。

后续在该读取route窄改为明确媒体错误提示，保401/403/404、Cache-Control及真实503，不扩改其它喜欢/删除接口。本轮main8f73已冻结构建，未将这项旧错误文案夹入或重建全站；完整缩略图与普通视频引用两项目标继续。原任务和证据入口：[LEGACY-THUMB-REPAIR16](todo/2026-11-11-seedance-private-character-assets.md#16-旧缩略图完整显示修复与提交未知排查2026-11-12)。
<!-- /D-20261112-MEDIA-ERROR-COPY -->

项目全名：video-api-debugger（sd2 视频生成API调试平台）
正式根：`/Volumes/Data/Projects/video-api-debugger`
建立日期：2026-11-01
规则：[额外发现与夜间维护](/Volumes/Data/CodexHome/rules/rule-sync-and-maintenance.md#额外发现与夜间维护)
处理线程：[半夜维修工登记](/Volumes/Data/CodexHome/tasks/night-maintenance.md)

本报告仅保存正常任务中额外发现的线索、问题及处理入口，不扩大原任务，不替代[固定todo](todo.md)或已有工单。本轮仅录入导航排查的额外线索，不表示已做全项目排查。

## 待核线索

<!-- D-20261107-PIN-MEDIA-SCOPE -->
**D-20261107-PIN-MEDIA-SCOPE｜已证读取放大 / P3，非已证当前延迟根因。** resolveStudioPinnedAsset查单asset索引后仍读整root（上限200）；可见性又读全部私密绑定，列表前后各核。生产29同源码隔离SQLite顺序6组×7暖样本：1pin/0绑定p50=5.63ms、10次查询/6返回行；200pin/0绑定10.96ms/404行；1pin/1000绑定29.98ms/2006行；200pin/1000绑定42.61ms/2404行。计数是Prisma返回行，不是底层扫描行，非HTTP/并发SLO或改造收益。生产只读当次仅3pin（最大组2）、77相关绑定/23引用/20独立asset、格式异常0，另9metadata子记录按reader排除。另在合成库添加1个无关不兼容私密引用后，两个模板的同事媒体和普通feed失败、管理员读正常，证明全局parse的故障放大；生产坏行0，属已复现风险，不冒当前根因。定向catalog SQL同样有全局兼容检查，不能只传assetIds或忽略坏行就称修复。沿[原单§16.8.3](todo/2026-11-05-template-sharing-cutout-open-preflight.md)优先按原索引缩小任务/资产范围并复用权限投影，保撤权/文件别名/私密保护，不先建缓存、表或服务；无真实坏行时不加理论兜底。原始42样本、源码身份及故障注入见正式根私有pin-wide-gallery/architecture-audit-20261107。
<!-- /D-20261107-PIN-MEDIA-SCOPE -->

<!-- D-20261107-PIN-REMAINING -->
**D-20261107-PIN-LEGACY-SOURCE｜已确认历史谱系边界 / P2，待界定兼容发布。** 同一9宫格旧工作区6条成功active、任务与冻结source均null的结果全部早于当前共享源创建（2026-10-04T14:34:12Z）；原冻结名为未命名/表情，publisher/binding/reproduction关联均无。现规则403可复现，原图保留；不是42条工具样本，也不证明6条都应按今天源共享。现代绑定不可变，不按名字猜来源。不能回写source冒历史事实；补可信执行/显式发布关联，沿原单§16.8.3处理。

**D-20261107-PIN-VISIBILITY-STATE｜已复现本人管理状态投影缺口 / P2，待实施。** 私密化后stored pin保留而普通读者被正确过滤，管理员仍可见；补测普通生成者自己也可遇stored=1/visible=0，后端active=false可取消，但按钮从可见集合推断active，不能得知此记录仍已发布。应分离本人已记录管理状态与读者可见投影/原因，不放松私密或原图权限。生产本次3条pin，同asset私密引用重合0（未覆盖文件别名的ACL全判定），不冒现场发生证明。

**D-20261107-PIN-CONFLICT-RECOVERY｜已确认目录游标恢复缺陷 / P2，待实施；CAS保留。** 隔离生产29原源码两用户对不同图从同revision提交，一成功一409；旧feed游标在置顶变化后连续两次409，新读成功。普通onRetry仍用taskRetryCursor，已翻页silent不更新nextCursor；喜欢列表refresh虽首读但pageReads>1仍保旧nextCursor，后续more可再遇同409。最小修法针对目录失效重建分页边界，保持已见结果/账号/模块/筛选；不吞全部409或移除CAS。待确认置顶原操作只存模块Map，整页刷新接续提示丢失但服务器记录不丢；未证生产重复操作、丢图或并发频率。

统一入口为[原联合工单§16.8.3](todo/2026-11-05-template-sharing-cutout-open-preflight.md)。新证为正式根私有pin-wide-gallery/architecture-audit-20261107下生产只读元数据与两次隔离探针（均退出0、无网络/费用）；12相关源SHA与生产29一致。原§16.8.2保留前次判断，以上为后续取证收窄，不冒已修复/功能验收，不重复建单。
<!-- /D-20261107-PIN-REMAINING -->

<!-- D-20261107-SHARED-CPU -->
**D-20261107-SHARED-CPU｜同机资源待核 / P3。** 2026-11-07T17:05:03Z只读资源核对：服务器4逻辑核，PID830293（仅命令名python3）已运行2863727秒，ps报告CPU99.3%。未调查用途、所属项目或合法负载，不能据此判定异常、模板故障根因或用户延迟收益。可能压缩同机可用CPU预算，后续先核归属与时间窗口再判断；本轮不杀进程、不改资源分配。原证：[共享生成修复资料](../docs/materials/2026-11-07-template-sharing-generation/shared-cpu-clue.json)，仅含资源元数据，无进程参数或业务内容。
<!-- /D-20261107-SHARED-CPU -->

| 编号 | 类别 / 优先级 | 事实、潜在影响与证据边界 | 来源与证据 | 状态 / 下一步 |
| --- | --- | --- | --- | --- |
| D-20261106-PRICING-BOOT-READ | 恢复后的待核线索 / P3 | v0.134.7切版后第一次管理员费率GET为503，未提交保存；原503正文未保留，随后GET200、正常CAS和独立只读核对均完成。所采服务日志仅见启停，细因未证，不当成持续故障或核验通过。 | [原单运行记录](todo/2026-11-05-ledger-rate-accounting.md#rate-video01-最终交付)；13:03切版后的首次配置读取，最终13:06:26Z保存成功。 | 已恢复、不阻本次交付；复发再保响应正文和关联日志，不扩成冷启动优化。 |
| D-20261106-RELEASE-FINALIZE | 工程包装层待核 / P3 | RATE-10 guard完整Next、类型/lint和源码校验已成功并写原证，但包装层退出120，链接/权限/ready未执行；原控制器已退出而本机SSH仍未返回。仅核证后补齐原收尾，未重编或改旧失败。输出连接为疑似原因，尚未证实细因，不是生产功能复现。 | [原单最终交付](todo/2026-11-06-points-scale10-welcome.md#最终交付)；服务器points-scale10-20261106/attempt01/build-progress.json与guard-finalization-recovered.json | 发布已完成且数据未回；后续若复发补采原stdout/stderr与连接状态，不因此重跑已成功构建或扩改发布引擎。 |
| D-20261106-HD-GATE-STATE | 待核线索 / P2 | 费率启停候选的原有HD检查相同源码输入一次通过、一次E06执行响应身份失配用例得到queued而非failed（22/23）。不是生产复现，根因尚未确认；本轮不修改HD模块。 | RATE-ENABLE01；服务器pricing-item-activation-20261105/attempt02原失败报告及hd-chain-ub4HpD/child-1.log，和attempt01通过回执逐字段源码hash相同。 | 待独立核查用例时序和执行状态；保留失败原证，不以重跑掩盖。 |
| D-20261102-02 | 已确认机制、线上影响待核 / P2 | 网站反馈POST仅前端submittingRef防重，服务端每次新建Feedback；网络丢回执后重提可能形成多条反馈和多份通知。未查生产重复数，不能称已发生。 | [提交源码](https://github.com/goukiyang/seedance-api-debugger/blob/6629e540dadaa816d17e6784a904d24ec50262a1/src/app/api/feedback/route.ts)、[插件反馈工单](todo/2026-11-02-plugin-feedback-entry.md) | 插件新路径已设计同事务耐久提交回执，尚未实施；网站旧入口另行核影响与迁移，保旧行为，不在本轮工单阶段修代码。 |
| D-20261101-01 | 待核线索 / P2 | 生产构建已确认共享 Prisma 类导入桥；实际客户端实例数、跨 Next 路由 bundle 的展示缓存是否共用仍未知。可能重复建连接或重算菜单，不能认定已发生。 | [窄拓扑证据](../docs/materials/2026-11-01-admin-usage-read-snapshot/built-cache-topology.md)、[初始化](/Volumes/Data/Projects/video-api-debugger-worktrees/admin-usage-read-snapshot-reader-20261101/src/lib/prisma.ts) | 待核；需要时映射实际初始化与缓存身份，不先改 singleton / TTL，不加生产探针。 |

## 已确认问题

<!-- D-20261108-RELEASE-RECOVERY-ANCHOR -->
**D-20261108-RELEASE-RECOVERY-ANCHOR｜已确认，相关入口已修正；未实际回退演练。** 复用135.0 stage发现program-recovery.sh仍断言旧pin-wide-gallery/attempt03及3516，与fusion真实stage/3654不符，事故时会在停服前拒绝；没有由本次切版触发现场故障。原作者4修其fusion stage、角色2修其role31入口，各保原脚本及SHA。本人最终135.4 stage pin-recovery-20261108/attempt02锚点为本stage/cbaf239基线，F0原构建1469文件验证；真实切版后marker/备份/contract齐备时第一段只读前置通过，实际恢复未执行。不能复制切版成功回执冒恢复入口可用，后继按实际源/目录接续；[原联合单§16.8.4](todo/2026-11-05-template-sharing-cutout-open-preflight.md)，私有recovery-readonly-preflight.json保存无业务写证据。
<!-- /D-20261108-RELEASE-RECOVERY-ANCHOR -->

PIN相关原四项处理：135.4/38fc52f已部署目录恢复、本人管理/取消、可信旧图显式发布及单图定向权限，完整22聚焦/types/native/Next及发布检查通过，待用户手验。新单图Prisma目标任务/Asset各1行，但全局兼容坏行探测与整组CAS仍保持；旧6图未批量发布，旧未知/CPU等不关闭。详原联合工单§16.8.4及正式根私有recovery-20261108证据；上方§16.8.3为原调查事实，不冒全站无问题。


**D-20261105-ACTUAL-RATE-COVERAGE｜已修复部署，功能待用户手验**：历史aff41下已确认样片用3/4.5固定点数、IP未接人民币，原抽查30条流水与各自冻结合同一致；该历史事实保留。2026-11-06 RATE-VIDEO01/v0.134.7已正常CAS新增16条同代同分辨率人民币关系、移除2条旧通用规则，当前22条视频规则按10点/元，新缺价付费报价拒绝旧兜底。原40金额/来源/开关及旧账不改，新用户赠分仍关；站内继承不冒供应商实扣。[原单最新交付](todo/2026-11-05-ledger-rate-accounting.md#rate-video01-最终交付)为唯一详情。

| 编号 | 类别 / 优先级 | 事实、潜在影响与证据边界 | 来源与证据 | 状态 / 下一步 |
| --- | --- | --- | --- | --- |
| D-20261105-NOCHARGE | 已确认旧判定不等于原账证明 / P2 | taskCostFailureClassification仅按未获provider_task_id判failed_no_charge，理由本身写“暂按未收费”；旧界面部分将其写成“已确认未收费”。此次缺口中116条命中旧标记，不能证明供应商确未受理或免单，不应据此补0或解除未知请求保护。未证实际漏费。 | src/lib/costs/ledger.ts:210；src/app/admin/outputs/AdminOutputsClient.tsx:193；COST-CHECK01追加缺口清单 | 本批保留原账和原请求，不按旧标记补0；另行局部区分旧推定/上游明确未收费，缺上游凭证继续待核，不全量改历史。 |

## 结构性线索与方案

| 编号 | 类别 / 优先级 | 事实、潜在影响与证据边界 | 来源与证据 | 状态 / 下一步 |
| --- | --- | --- | --- | --- |
| D-20261101-02 | 疑似结构问题 / P2 | 目录 revision 仍按 templates / assets 全局域更新；无关回执已排除。多人跨账号刷新放大尚未量化，未证无限循环。 | [失效边界](/Volumes/Data/Projects/video-api-debugger-worktrees/admin-usage-read-snapshot-reader-20261101/src/lib/catalog-directory-writes.ts)、[D 调查](../docs/materials/2026-11-01-admin-usage-read-snapshot/investigation-D-gallery-feedback.md) | 待确认；先量化真实定义变更的账号影响，再比较局部失效与现状，保权限失效保护。 |
| D-20261101-03 | 疑似结构问题 / P2 | SQL 已独立只读；自然报表仍有 1,403 次查询、25,750 行、约 7.45 MB IPC，Node fold 0.82–1.52 秒。数据增长可能增加 Web 竞争，但尚未证明 fold 阻塞重叠导航或并发上限。 | [B 调查](../docs/materials/2026-11-01-admin-usage-read-snapshot/investigation-B-shared-runtime.md)、[汇总实现](/Volumes/Data/Projects/video-api-debugger-worktrees/admin-usage-read-snapshot-reader-20261101/src/lib/admin/usage-analytics.ts) | 待确认；先分解查询和转码成本，再据重叠证据比较减少往返或隔离纯计算；不顺手建 worker 池或迁库。 |
| D-20261101-04 | 疑似结构问题 / P2 | 生图政策解析仍构建含 image / IP / enhance / H3 的共享计价目录；本轮已减少重复计算。其他配置异常会否导致整份生图菜单失败，尚未逐项核实。 | [政策读取](/Volumes/Data/Projects/video-api-debugger-worktrees/admin-usage-read-snapshot-reader-20261101/src/lib/pricing/policy.ts)、[共享目录](/Volumes/Data/Projects/video-api-debugger-worktrees/admin-usage-read-snapshot-reader-20261101/src/lib/pricing/catalog.ts)、[汇总](../docs/materials/2026-11-01-admin-usage-read-snapshot/findings.md) | 待确认；先用隔离夹具核故障范围，再比较按能力分区展示；保真实收费、权限和来源核验。 |

## 最近关闭与归档

总览只保留简短状态及链接；已关闭历史索引变长时按需移至 `discoveries/archive/`，保留可检索入口和原编号，不改写历史结论。

### D-20261108-FUSION-RECOVERY

已确认缺陷 / 发布保障；本单已修，实际恢复未演练。角色融合attempt03继承的program-recovery.sh仍固定旧任务stage/baseline，会在停服前拒绝恢复；实际发布成功未触发，无线上中断。10:04Z仅修本单两处锚点，保原脚本/前后SHA，bash语法、只读前置和F0原1469编译哈希通过；未运行后段恢复或改服务/数据。源头为15号复用资料时补查；其它历史stage未核，不扩修。证据及完整边界：[原单补正](todo/2026-11-08-character-fusion.md#发布保障补正2026-11-08t1004z)，私有anchor-fix-proof.json沿原单；后继15已获知自身stage需绑定自身输入。

## 记录约定

- 新项使用项目内稳定编号，如 `D-20261101-01`；同根因或同对象的新证据更新原编号，不重复建单。
- 各分区条目使用“编号、类别、影响/优先级、简述、来源与证据、状态、详情链接”的短表格；明确事实与待验证假设。
- 短线索就地记录；较长调查与方案放 `discoveries/<编号>.md`。已有工单或附件直接链接，不复制长文、私有媒体或凭据；没有实际详情时不造空文件。
- 详情按需保存现象、证据、影响、根因/假设、候选方案与推荐、确认状态、实施及验证/恢复结果。状态区分待核、待处理、待确认、处理中、受阻、已修待手验、已关闭。
- 小修沿既有授权及项目工程检查执行；结构性、大范围及影响不明事项先出方案等用户确认。功能验收仍由用户手动完成，不以构建、推送或健康检查冒充通过。

- **D-20261104-TEMPLATE-MARK-LIST-SCALE｜个人收藏列表先全量解析再分页｜待核线索 / P3**：`/api/content-reactions` 的模板组织列表沿 `listReactions` 先读取本账号全部有效标记，逐条 `resolveReactionContent` 后再截取页；分组统计也读本账号模板标记。实现事实已核，当前收藏数量、请求耗时和瓶颈未测，不能判成已发生的性能故障，也不把它归因于本次统一标记。CP01/ARCH03封面目录的有限SQL分页仍保留。本轮不扩为重构；后续如列表卡顿，先固定真实账号、标记量、权限条件，测一次请求耗时/查询数，再决定是否将组织列表接入相同授权投影与分页，不能先分页后漏权限/搜索结果。来源：TEMPLATE-MARK01，`src/lib/content-reactions/service.ts:listReactions`、`template-favorites.ts:favoriteOrganization`；未做浏览器或生产规模测试。


**D-20261108-ROLE-RECOVERY｜已确认并修正本单恢复入口锚点。** 同类发布模板复用后，角色31/movable-layout/attempt04的program-recovery.sh首段仍断言pin-wide旧stage与3516旧baseline，自动恢复未触发，因此此前cutover0并不能证明入口可执行。按15/4证据，仅修本单两常量至role31 stage/179f，保原脚本及SHA；只读首段通过guard检查后正确拒绝后继135，未执行停服/切版/写配置/数据。新135.3恢复入口匹配本单stage及实际135，发布前验证自身首段。详见角色原单§19、movable-layout/attempt04/anchor-fix-proof.json与image-fit新批证据。不扩改其他发布或创建治理系统。

## 2026-11-08 共享全链路追加审计（SHARE-CHAIN01）

- **D-20261108-SHARE-STATE-ORDER｜已确认缺陷 / P1，已部署v0.138.0，功能待手验。** 实际a50/135.11的共享receiver直接替换；真实React延迟旧读在active props已为8后仍投递7并回退token。已发布共享onSettled又仅写isShared，丢掉真实回执的moduleRevision（示例9/页面8）；接收端隔离复现成立；普通save父层原已有refresh，不能断言该完整路径必然回退。修法按同账号/对象的统一确认投影与读取代次，不能只加Math.max、比较hash大小或吞撤权。上轮原文回调修复仍有效，不冒整个共享已闭环。
- **D-20261108-SHARE-COMMAND-DURABILITY｜已确认恢复缺口 / P2，已部署v0.138.0，功能待手验。** 普通模板定义保存原号只在moduleSaveRequest ref，temporaryDraftPayload无原号，真实React重挂后null。服务器原回执没有丢；未证重复生成/扣费。沿既有耐久命令方式保最小元数据，刷新先查原号，不把私有正文写本机。
- **D-20261108-SHARE-DEFINITION-STORAGE｜已确认交集缺陷 / P2，已部署v0.138.0，功能待手验。** 严格加密合成库中，作者只读definition返回存储信封，专用private-editor返回同一授权明文，组件直接渲染context。需接既有私有正文授权/解密/脱敏边界；不是生产明文泄漏证明，也不授管理员绕策略的权限。
- **D-20261108-SHARE-COUPLING-ISOLATION｜结构耦合及已复现风险 / P2，已部署v0.138.0，功能待手验。** 真实rename仅改名、生成正文/参数/参考不变，仍改生成token；无关合成坏复现记录使目录/旧revision整体失败，健康定向读取成功。生产本次17条复现、82binding相关JSON异常0，不冒本轮线上根因。分离展示/生成合同、目录摘要与条目解析，私密保护失败不能被静默忽略。
- **D-20261108-SHARE-LEGACY-MATRIX｜兼容样本已补 / P2，生产逐模板待手验。** 原18:08Z生产只读有24个带source无新binding工作区、11个共享原件无新publisher映射；82新绑定owner/source匹配且无缺workspace。需分类旧apply/个人副本/历史/现代live，不按名字推断迁移，不批量回填。多人吞吐和逐模板实页未验，不把2秒轮询/32队列上限当人数承诺。 无binding/无publisher与参数副本/modern live隔离样本已过；不回填旧记录。

- **D-20261108-SHARE-NAV-NAME｜交集缺陷 / P3，已部署v0.138.0，功能待手验。** 飞书导航label读raw workspace.name，共享源改名主要改source.name并增workspace revision。已核任务快照冻结实际源moduleName；新导航优先该次受理名，旧无字段任务保本人工作区名。隔离工程检查覆盖新/旧路径，真实飞书卡片待手验；不重发、不改共享范围。

完整证据、边界和整改顺序见[共享全链路审计](../docs/template-sharing-chain-audit-2026-11-08.md)及[原联合单§16.11](todo/2026-11-05-template-sharing-cutout-open-preflight.md)。原17项和完整构建复用，新增三批诊断仅复现新缺口，无生产业务写/收费生成/浏览器验收；上述新增缺陷尚未修改上线。

SHARE-CHAIN-FIX01收口：R1–R5及飞书命名交集已部署0.138.0，实际回执/原失败沿联合单§16.13与审计§8；数据与费用不回滚。旧生产模板逐项、真实卡片与多人吞吐仍待手验/取证。

## 2026-11-08 发布资源页面预检（任务外发现）

- **D-20261108-RELEASE-PAGE-PREFLIGHT｜已确认流程缺口 / P2，通用工具固化待办。** 我在03发布资源配置中猜用了不存在的`/tools/page`，后核触发保护回guard；应用构建/服务本身已过，未回业务数据。04按真实app-build-manifest先核4个路径及1514原成品字节，同构建接续成功。本轮已做前置核对；后续在现有发布准备工具加同样局部预检，让缺项在停服前拒绝，保公网HTTP/字节核对，避免靠事后回退发现配置拼错。未顺手扩建平台或把通用工具冒已改。


<!-- D-20261108-STUDIO-REVISION-READ-AMPLIFICATION -->
## 生图模块读取的后续规模线索（2026-11-08）

**D-20261108-STUDIO-REVISION-READ-AMPLIFICATION｜已核实现，规模影响待测 / P3。** 活动模板共享revision约2秒轮询，沿sharedStudioRevision解析当前共享定义，并经readSharedStudioSnapshot使用Prisma事务；SQLite该事务即使只读也竞争写锁。STUDIO-READ-LOCK01已定位一CPU引擎线程争抢造成约10秒停顿，最小修法在原生事务入口排队，不能由此声称轮询成本或多人容量已解决。生产基线首60秒21次revision（含10.15秒长尾）及约6KB模块样本保留，不构成人数上限。后续先测真实并发、查询量与依赖标记覆盖，再决定是否以现有目录修订构建纯读投影；权限/撤权及模板/风格/提示词依赖不能被缓存省略，不预先改库或扩建平台。[原单](todo/2026-11-08-studio-module-read-latency.md)保存根因、当前修法和部署证据；本条不要求扩大本轮范围。
<!-- /D-20261108-STUDIO-REVISION-READ-AMPLIFICATION -->


<!-- D-20261108-STUDIO-COLD-QUOTE-TRACE -->
## 生图首轮报价与无父请求事务（2026-11-08）

**D-20261108-STUDIO-COLD-QUOTE-TRACE｜现象已核，归属/持续性待核 / P3。** 138.3严重10秒SDK提交饥饿已修，但同一真实只读首轮仍有模块HTTP1735.7ms，其中事务入场1374.8ms；同段另有Web无父requestId事务正文1363.7ms、首次报价HTTP2447.8ms。quote/route.ts未接traceHttpRequest已核，不能仅凭时段重叠把长事务判给报价；未证金额错误、重复扣费或持续每次2.45秒。后续先补报价原请求关联与必要阶段计时（不记录私有提示词/凭据），核无父事务调用方，区分冷初始化、价格/快照读取与普通数据库排队；按同口径复测再定最小修法，保冻结合同、权限及费用，不先缓存掉撤权或改价格。首轮3样本和追加3暖读均保留，[原单§8](todo/2026-11-08-studio-module-read-latency.md#8-最终部署与本次只读性能收口2026-11-08)及attempt04私有原证可追；本轮不顺手扩改收费核心。
<!-- /D-20261108-STUDIO-COLD-QUOTE-TRACE -->


<!-- ARCH-AUDIT01-20261108 -->
## 2026-11-08 共享基础设施横向排查（ARCH-AUDIT01）

完整证据和11项边界见[结构排查清单](todo/2026-11-08-shared-resource-architecture-audit.md)，审计基线2239/v0.138.3；下列为发现时事实。A01–A11现已整批部署v0.139.2，实际结果与保留边界见原单§9。

- **D-20261108-DB-CLIENT-COVERAGE｜已确认入口/初始化缺口，隔离复现 / P1。** 反馈独立SDK未走进程共享原生队列；4引擎线程/8反馈事务合成样本10.02秒、7个P1008，包装对照57ms。真实两应用client的busy_timeout分别10000/5000ms、synchronous NORMAL/FULL，原因是进程初始化标记只覆盖第一份实例。覆盖网站/Bridge/管理/飞书反馈状态路径，但不是已证当前生产反馈事故。先补共同准入和按client初始化，保反馈隐私不打印正文、原号/事务保护；不拿8个事务当8人容量上限。
- **D-20261108-DB-PREFIX-PLAN｜已确认查询计划 / P2。** 实际Prisma5.22固定参考startsWith生成LIKE，EXPLAIN为SCAN；范围候选可用现有key索引。当前4604配置、JSON约11.55MB，未证这是10秒根因；核前缀/大小写/旧ID语义再局部改查询，不重复加同列索引。
- **D-20261108-QUOTE-PREVIEW-LIFECYCLE｜已确认清理路径缺口 / P2。** 固定报价早返跳过实际分支的旧预览清理；607预览中601固定/6实际全部过期。受理仍会CAS消费，不说所有票据永久累积；本轮未删生产记录。后续共用有界预览清理，保已受理/未知合同和账本。
- **D-20261108-PRICING-FAULT-DOMAIN｜隔离复现的跨业务耦合 / P2。** 图片报价可进入全10配置源校验，假的坏H3 JSON阻断整个目录；未证生产H3已坏。按业务能力缩小故障范围，真实共用费率损坏继续拒绝，不吞错误/补0价/切更贵供应商。
- **D-20261108-PREVIEW-DB-TOPOLOGY｜运行事实已核、只读合同待核 / P2。** 老源72f4的mj-dna预览服务打开生产同一device/inode数据库，未证只读策略、写权限及实际写入；不判定污染或越权，不停服务。补完整writer拓扑和迁移隔离边界，本次无DDL。
- **更新原D-20261107-PIN-MEDIA-SCOPE：** 现代置顶任务/资产已有目标查询；残留非管理员封面权限仍全局引用LIMIT257、超过256拒绝，现有22未触发。无ID兼容路径仍读全局绑定；按目标/文件别名缩小，不忽略私密坏行。
- **更新原D-20261104-TEMPLATE-MARK-LIST-SCALE：** 先全量授权解析再分页仍存在，现存63全站标记、单人最大52；延迟未测，待批量授权投影/分页同口径处理。
- **更新原D-20261108-STUDIO-REVISION-READ-AMPLIFICATION及COLD-QUOTE-TRACE：** 两大目录全局域/约2秒活动依赖解析及报价复用提交准备事务已核；隐藏/离线已有轮询门。沿用首读1.74秒/入场1.37秒、无父事务1.36秒、报价2.45秒原证，不能按时间重叠认定持锁者。先补现有请求关联再缩事务，不省撤权/价格校验。
- **更新原D-20261101-03及SHARED-CPU：** 报表已有独立只读capture后fold，旧1403查询/7.45MB IPC/0.82–1.52秒不是本轮复测；当前4逻辑核及各worker quota不等于实际争用/预留。同机负载、供应商容量和高清/原件出口仍单列待核，不先扩容或换库。

**2026-11-09T07:26:09Z接续：** A01–A11已统一部署9784618d1 / v0.139.2 / BUILD 2XhgF8s3POHaZvOTAlE6y。完整原生/计价/Next/types/lint及7服务4timer/58资源/6匿名401通过；旧预览已实际内核只读，同库旧SDK读取正常。反馈隐私/FULL、原权限撤权、费用/原号/CAS及历史保持；无DDL、手工生产清理或改价，待用户手验。收藏批量后精确搜索统计仍O(N)，不可归属坏legacy仍保守拒绝；B01–B03仍缺证，本轮未新增任务外产品问题。
<!-- /ARCH-AUDIT01-20261108 -->

<!-- D-20261109-CAP-REPORT-HD -->
## 本轮新发现的线索与问题（CAP-REPORT-HD01）

- **已确认缺口已修：Works鉴权计时与HD暂停可见性。** v1397计时含route鉴权/作品权限，线上合法样本HEAD200已见auth3.4ms/work_access25.6ms，access31.2ms包含两者，不相加。HD硬暂停由现有通知投影管理员，10项工程覆盖故障/正常/身份，正常GET200；UI手验及离线推送边界保留，不冒全套存活告警。
- **已确认结构残留：目录就绪核对仍承担大量源码工作。** 同次同root重复hash减半，127次每次仍296读取/3.54MB；8actor四个10秒均成功不证明长期全站上限。后续若真实请求仍由此主导，将发布身份绑定的只读就绪制品与浏览分责；本批不跳过鲜核、加跨请求缓存或放松吊销。
- **已确认增长残留：proof/ref、IPC与fold。** cash10x SQL6501→2850，但仍96742行/34.3MB IPC，整CPU仅单次-1.7%。有限准入已部署，Web计算隔离未做；沿原分段先裁重复关联/传输，再判断既有只读计算是否移出Web，不造第二套账。**待核**个人/项目近6月120s事务路径无相同规模数据，不能当成已证长占锁或已整改。
- **原验收残留：** 旧4.11MB高清冷开6/6超标，正常Chrome完整组/手机/未就绪等仍缺证，Ego约1Hz不可替代。固定新样本任务15:44真实删除，两HEAD404符合保护，未恢复；历史保原时间，另一个合法样本HEAD仅验计时，不冒同源A/B。

详[统一工单§12](todo/2026-11-08-capacity-report-hd-closure.md#12-第二批交付与逐项验收utc-2026-11-09)，原值/失败/复跑入口保正式根私有资料索引。未扩全项目审计，未加账务真值、云消费或媒体外传。

- **本轮边界补查已确认：项目列表与个人报表耦合。** view=list等待近六月个人用量完整读取/汇总，翻页和筛选重复承担它；home/lite不在该链。实际拖慢程度待测。下一批先解耦列表/摘要，保原费用和权限。
- **已确认应用排队机制及取消缺口：** 个人/项目报表callback事务与部分写入共用进程串行queue；其HTTP和snapshot未传播请求signal，管理员1运行+1等待不覆盖这些入口。不能称已证数据库锁120秒；应审纯读后迁既有只读快照、保真实写入排序并接取消。
- **已确认方案前置缺口：** 当前140.2发布源码由运行UID所有，无只读挂载/immutable封存；在补运行写目录分离与发布制品封存前，不能把每次fresh源码核验改成只信收据。
- **待核放大路径：** 正常任务状态/usage变化推进全局目录版本，实际订阅重读放大未测；部分服务无服务级CPU/memory预算，但HD/role已有配额与应用门，尚无当前资源竞争致延迟证据。均沿原链补测，不扩成全站换库/重构。

- **已确认共同阻塞源并已写最小修复：** 现有日志精确找到1158.5ms个人用量读取及五笔666.5–1144.8ms排队；当前Linux Prisma5.22隔离库确证SELECT callback使用BEGIN IMMEDIATE并挡另一连接写。作品大图权限SQL/部分封面读也进同网页进程队列，但五笔未标op，不能指认其路由。a9f58已将公共用量接既有RO固定快照、接signal/late-close清理并复用报告预算，7项/7子进程检查过；尚待发布，不改真实写保护。
- **已确认目录重读机制，规模待核：** 一次全局版本变化让两个active封面查看者各重读一次，非active工作台和同版本重复值不重读；任务status/usage会推进版本，lease单独续期不会。未测生产人数/触发率/CPU，不称全员无限风暴。
- **共享资源待核已补被动样本：** 20秒窗口四服务无OOM/节流、HD未编码，主机另有负载；它不与历史慢请求同窗，不能认定或排除HD满载争用。未改其他进程/额度，详原单§14与原始私有元数据。
<!-- /D-20261109-CAP-REPORT-HD -->

<!-- TPL-CURRENT01-TOOL-20261109 -->
## D-20261109-CODEGRAPH-IO 本机索引准备缓慢（待核线索）

TPL-CURRENT01的实际独立checkout初始化CodeGraph约50分钟仍未完成，进程处于读取等待，已停止本人索引；未取得可用查询，不声称覆盖当前源。日志 /Volumes/Data/Cache/template-current-input-20261109/codegraph-init.log，过程及安全源码替代见[原单](todo/2026-11-09-template-current-input.md#8-最终交付回执)。与既有D-20261101-06 worktree准备缓慢同属本机工具链线索，未核是否同根因，未证明仓库损坏或网站故障。应用以精确Git源、32项工程、两套完整构建和必要部署证据交付；本轮不扩为磁盘、Git存储或索引服务整治。

R02扩查补证：准备入口虽返回READY，独立checkout的git-common-dir不符合适配器限定，实际SQLite缺少current-inputs/tasks/batches/shared-contract四个后端文件。studio.tsx和PrivateDefinitionEditor.tsx已有记录且与当时源SHA一致，前端结构查询可用；不能据此声称后端索引恢复。缺口按定向源码接续，未扩改全局工具。
<!-- /TPL-CURRENT01-TOOL-20261109 -->

<!-- FUSION-UX15-BUILD-EXIT-DISCOVERY-20261111 -->
## D-20261111-BUILD-INTERRUPT-ZERO 构建控制器中止后退出码可误写0（已确认工具缺陷）

UX15 为避开另一项活动构建而停止自身候选控制器后，`main-complete-types.log` 明确记录 `Session terminated, killing shell...`，但 `build-exit.txt` 为0。继承 `build-controller.sh` 仅在 EXIT trap 读取当前 `$?`，没有把 TERM 中止固定为非成功，因而该文件不能单独证明完整检查完成。原证在[本轮中止材料](../docs/materials/2026-11-08-character-fusion-prototype/implementation/ux15/interrupted-01/)。

本次完整类型没有报通过；尚无本次 main/guard build-success 与 source-pair 完整证明，后续发布仍被实际完整证明约束，未因退出码0切换线上。已完成的源码校验/私有Prisma准备可以按字节复用，被中止的类型检查须接续。发布引擎与另一任务均未修改；后续专项维护控制器时修正信号/退出记录，不能删除必要成品证明条件。本轮主任务继续，不扩大为发布工具重构。
本轮发布影响已关闭：最终 b2 正式版与 b034 兼容回退版均有同源完整类型/Next 成品、源对和启动检查，v0.145.0 已部署并通过服务/公网检查。未用中止退出码0作成功证明；工具自身信号记录问题仍待专项维护，未冒称已修复。
<!-- /FUSION-UX15-BUILD-EXIT-DISCOVERY-20261111 -->

<!-- FUSION-UX16-DOCUMENT-SWITCH-20261111 -->
## D-20261111-FUSION-DOCUMENT-SWITCH 首次重验的文档切换（待核线索）

1453真实LLM验收首次重验时，当前URL曾切到另外两份空的本人文档；当轮模型对不存在的第3条正确不写，原验收文档结果/设置保持。尚无原始点击/创建来源证据，不能断言自动新建缺陷或归因浏览器工具/人工操作。

后续显式核文档身份及界面就绪，记录点击和创建请求，两轮重载及成功的局部调整/新词抽卡未复现；最终9条刷新保持。保留原文档与观察，不删/改两份来源未定的文档、不为猜测加并发架构。后续单独核创建来源与触发；完整事实与私有原证见[原单UX16](todo/2026-11-08-character-fusion.md#fusion-ux16-live-acceptance)及[观察材料](../docs/materials/2026-11-08-character-fusion-prototype/implementation/ux16/document-switch-investigation.private.json)。

后续事实：限定nginx创建路由/时段已核15:10的7次新文档来自Windows Chrome157，而本次调试为Mac Chrome156，不能将这些创建定性为当前页自动创建。用户随后明确反馈新建/继续体验问题并要求输入常驻，本线索已并入[UX17实际修复与验收](todo/2026-11-08-character-fusion.md#fusion-ux17-persistent-documents)，当前按用户正常流程测通，不扩大为来源不明的后台清理。
UX17收口：v0.145.5按本轮用户授权完成实际新建A/B/C、A/B及C/B互切、独立草稿、讨论不抽卡、原话8条双语、继续只改单条、刷新和保存中停止。当前指定流程通过；不把这次结果倒推成旧URL切换的已知根因，不清理来源未定文档。详见原单UX17；本轮未新增范围外问题。

<!-- /FUSION-UX16-DOCUMENT-SWITCH-20261111 -->
<!-- FUSION-UX18-DISCOVERIES-20261111 -->
## D-20261111-FUSION-LOCAL-LINT 本机依赖缺口（已确认，待维护）

本次角色融合聚焦lint在本机工作区因缺原依赖debug无法启动；候选Linux相同源码的改动lint及完整Next成功，因此不是生产故障证明。本轮未安装或升级无关依赖，不扩大成仓库依赖清理；后续本机维护按原lock/现有安装核对。工程证据沿[UX18原单](todo/2026-11-08-character-fusion.md#fusion-ux18-eight-scenarios)和正式根私有`docs/materials/2026-11-08-character-fusion-prototype/implementation/ux18/followup01/evidence/main-focused-engineering.json`。

浏览器工具自有覆盖层挡鼠标、5分钟空闲关闭及一次测试脚本把键盘成功code=Enter误当报错均已区分工具/脚本与站点行为；原生同控件键盘继续、明确停止本人窗口，不更改共享工具或关闭用户Chrome。站点实际缺陷留原单修复/复测，不将这些路线观察记为额外站点Bug；未做全项目排查。

后续补证：本机完整tsc还缺dotenv/recharts/radix/dnd-kit等已有依赖，并带出相关页面隐式any，完整本机类型检查未通过；本次改动模块无类型报错。保留正式根ux18/local-engineering/local-complete-types-environment.log，不为通过检查安装/升级共享依赖或改动无关页面；最终必须由同源Linux正式候选完成完整类型检查。

最终补证：9eec/v0.145.9同源Linux完整类型exit0、改动lint与17组融合/完整Next通过；本机依赖缺失仍待独立维护，本轮不冒已修本机环境，也未新增范围外线上故障结论。
<!-- /FUSION-UX18-DISCOVERIES-20261111 -->


- **D-20261112-RELEASE-PROCESS-SCOPE｜待核线索，未改。** Ark受控传图发布准备复用既有pre-cutover时发现，含`/release-engine/`或`sd2-release-run.mjs`的命令行会统一按其他发布器阻止，未解析实际build/cutover动作。尚未证本轮被此条件阻止；最终须核实际健康基线与mutating controller，普通candidate build本身不占切版窗口，也不在未知CLI协议下放宽保护。源码及判断见[本轮原单](todo/2026-11-12-feedback-submit-rootcause.md)和本机私有ark-reference-transport01/deploy/pre-cutover.py。主任务按原发布入口继续，通用维护另核实际动作协议。


- **D-20261112-PRIVATE-MEDIA-CONSUMERS｜已证源码合同残留，实际新事故待匹配。** 001524/v1470正确收紧普通原件匿名访问，旧`isPubliclyReachable`仍只按本地存在/URL形态判断。a4/v1484图片修复没有适配H3匿名首尾帧读取及视频/音频裸URL传输。只读聚合有79本站active视频，一份原件存在且匿名HEAD404；未逐个核参考规格/启用线路或匹配新失败任务，不能称79次失败。普通未知尺寸/缩放准备也残留匿名读，但1906本站图均无该条件。8项前后真实函数合成重放和限界见[原单REGRESSION-ORIGIN01](todo/2026-11-12-feedback-submit-rootcause.md)及本机私有regression-origin01；本轮没有源码/业务修改或收费。后续按现有授权与各供应商协议收口消费者，不全局放开原图、不盲套图片data URI、不重发旧任务；不扩为全站重构或新存储平台。

- **D-20261112-ORDINARY-UNKNOWN-UI｜已确认状态合同消费者漏接，未实施。** 3e36f4bf2（10/31）为普通创建新增HTTP202、本地id和submission_unknown，但生成页仍只认10/1的IP错误码/布尔待确认标志，普通响应可走普通成功分支，最近卡显示原始状态。v1481已修资产页/交付标签，生成页此判断仍留。真实源码AST返回对象/条件表达式离线回放及12项运行源哈希有证；不是完整React或浏览器验收，不据此证明永久转圈、实际重复提交或费用已结。后续沿普通创建/原号恢复/最近卡/详情对齐，保预留和未知只查原则，不强判失败或解锁重发。详[原单REGRESSION-ORIGIN02](todo/2026-11-12-feedback-submit-rootcause.md)；本轮仅审计记录。

<!-- WORKS-INPUT-ATTRIBUTION-20261112 -->
## D-20261112-WORKS-INPUT-ATTRIBUTION 普通视频输入参考的成功归因（已确认关联缺口，另行接续）

WORKS-VIDEOREF01接通视频详情到既有 `/generate` / `/generate/ip` 输入复用。现有成功method归因只冻结模板方法新草稿及其template/run身份；普通任务输入复用没有这份模板凭据。新按钮不能凭点击、草稿或仅任务受理冒成功推荐，也不能伪造模板身份补分。后续应沿实际复用原回执和真实成功产物单独接通，保原号、费用、账号/原作品权限与去重；本轮没有扩大实现。证据：`src/lib/works/method-reference.ts`、`src/lib/works/recommendation-sources.ts`、`src/app/api/tasks/create/route.ts`及原作品单WORKS-VIDEOREF01。没有据此推断其它推荐链路失效。
待核线索：按原锁文件安装检查依赖时，npm对既有Next 14.2.5输出安全更新告警。本轮只确认锁定版本与该告警，未核实本站适用条件或可利用性，不把提示当已发生攻击；没有顺带升级依赖或改变发布范围，后续沿依赖安全维护核查。
<!-- /WORKS-INPUT-ATTRIBUTION-20261112 -->

<!-- SEAMLESS-PYTHON-CF1010-20261113 -->
## 待核线索：备用域名拒绝Python校验客户端（2026-11-13）

v0.148.13部署后，sd2-server.youdoodesign.com对Python-urllib返回Cloudflare1010/403；同机现有普通curl对health/release、63份真实资源及匿名复用状态检查均正常。切换原探测备用18条403、主域名18条200、无502/HTTP0；不将403算作应用502，也不把全部探测冒200。属于客户端/既有防护适配线索，是否需要允许该校验客户端待后续核定；未改WAF、权限或其它项目。证据沿SEAMLESS01原单§7及catchup-20261113/public-deployed.json。
<!-- /SEAMLESS-PYTHON-CF1010-20261113 -->


<!-- D-20261112-SEAMLESS-WAIT-PROBES -->
## D-20261112-SEAMLESS-WAIT-PROBES 旧连接等待期间的公网探测超时（待核线索）

SEAMLESS01本次标准curl等待阶段1854条采样中有16次在8秒内没有HTTP响应（HTTP0）；不能据此断言应用502、数据损坏或根因已明。其余1838条200；实际项目隔离交接段218条均200/ok，最终两个正式入口及7角色健康。保留原日志于服务器seamless-default-20261112/attempt02/public-health-during-resume.ndjson；后续按该窗口核DNS/TLS/连接与应用日志，不先改超时、重发生成或扩大为性能大修。原单§6及正式材料public-deployed.json为入口，本轮未额外收费/浏览器复现。

<!-- MV-REF-PROBE-20261113 -->
2026-11-13追加：MV-ACTION-REF01 / v0.148.14 / run957b9930发布日志又记录一次15秒curl公网 `/api/release` 探测超时。源码ingressReady会沿原计划重试，最终8阶段complete，七服务、两域release/health及目标多视图JS SHA均正常；未记录具体命中的域名及DNS/TLS/连接阶段，根因仍待核，不能当成已证应用故障或全程零中断。原日志在服务器multiview-ai-reference-20261112/attempt03/release.log，最终回执同stage/public-deployed.json；本轮未顺带修改网络、WAF或生成链路。
<!-- /MV-REF-PROBE-20261113 -->
<!-- /D-20261112-SEAMLESS-WAIT-PROBES -->

<!-- UIUX-ART-API02-NETWORK-20261122 -->
<a id="uiux-art-api02-network-20261122"></a>
## 2026-11-22 API02 上传网络异常（待核环境线索）

本机Git TLS、现有代理CONNECT503、GitHub连接器及既有SSH通路失败，影响本次支线上传；尚未定位配置／上游原因，不认定为代理产品缺陷。原证与接续归[原工单](todo/2026-11-22-uiux-art-integration-assessment.md#8-api02-实施记录)。未改全局代理、系统安全策略或另派跨项目任务。自测阶段Git网络恢复，已正常推送并核远端；原SSH代理仍失败，同登记主机单次直连成功，未修改全局连接配置。网络产品根因未定。
<!-- /UIUX-ART-API02-NETWORK-20261122 -->


<!-- UIUX-ART-API02-MODEL-20261122 -->
## 2026-11-22 真实分析默认模型不可用（已确认配置线索）

服务器现有受保护文本接口的默认gpt-5.5实际返回503“无可用通道”；鲜读合法目录存在gpt-5.6-luna，用户授权自测中明确选择该型号后成功。未改生产默认、权限或供应商配置；本次按显式选择完成，默认配置维护留原项目后续处理。该现象不能证明整个供应商离线。原证见[自测记录](todo/2026-11-22-uiux-art-integration-assessment.md#uiux-art-api02-selftest)。
<!-- /UIUX-ART-API02-MODEL-20261122 -->


<!-- UIUX-ART-API02-AUDIT01 -->
## UIUX ART / AUDIT01 五项修复及补验

原5项缺陷已在支线修复并补验。新增同因发现为冲突标记刷新丢失及原feed不消费job.error，均已修并验证。原待核导入图件定位与其他非文本草稿已补证。最终宿主6fa99ffe9/私有a50245488b18，13项工程检查、实际交接/失败草稿/7库取件/部分成功原号恢复及浏览器下载导出通过；0新真实API或生产写入，旧原号和账务保持。来源已缺失且无法唯一定位的个人旧结构保留marker和成品，不凭空重造；生产/Linux/实体手机边界保留。见[修复原单](todo/2026-11-22-uiux-art-integration-assessment.md#uiux-art-audit01-fixed)。未新增范围外未决项，不代表全项目无问题。
<!-- /UIUX-ART-API02-AUDIT01 -->

同支线效果补验确认，桌面结果缩略图中心的一部分点击会被浮层空白拦截。图片上部、查看按钮和键盘仍可预览。建议将浮层空白设为鼠标事件透传，保留按钮命中，见[补验记录](todo/2026-11-22-uiux-art-integration-assessment.md#uiux-art-branch-validation)。
