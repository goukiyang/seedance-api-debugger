<!-- SEAMLESS01-DEFAULT-20261112 -->
## 默认发布：无感切换与自动接续（SEAMLESS01）

后续常规发布沿 `ops/sd2-release.mjs` / profile，要求 `policy` 显示引擎1.1.1、seamless及automatic-same-plan。旧分支先从 `codex/seamless-default-20261112` 聚焦合入；禁止复制历史“先停Web/先装503”的常规cutover，更新提示页仅作真实故障兜底。

1. 复用原候选构建链及仍有效的工程证据：完整Next/类型、实际进程回执、原source manifest、fresh pricing/native矩阵和prepared pricing entry。相同Prisma、持久写协议与依赖准入；不相容则留原站，不冷切、不回业务数据。
2. `prepare-seamless ENGINE_INSTALL.json MAIN_BUILD_EVIDENCE.json` 生成当次root封存计划，再 `release PLAN.json`。正常SD2连接/原请求排空由控制器自动等待和接续；`status-release`只读，`resume-release`用于异常中断后的原计划恢复。功能手验不阻断工程发布；真实准入、就绪或数据保护失败仍停止受影响动作。
3. 候选Web3303/独立图片worker先通过原root+i屏障、真实源/BUILD、实际进程及就绪凭据。私密策略沿现有应用UID/0600，临时副本不改权限；启动授权仍root封存。保留旧/新/guard静态资源，再只将Nginx用户发往本机3302的新连接转给已就绪3303，原连接继续原去处，晚到旧地址请求也有可用入口。
4. 排空只等SD2原3302后端连接、原同步请求及原角色自然退出，不等共享Nginx其它站点的长连接。确认旧writer/原根进程退出后，沿原三个启动控制、真正生效的CWD及私密消费者绑定交接；不覆盖DB、账本、原号、媒体或现价。
5. 正式3302和后台真实就绪后，再将晚到3303连接导向3302，排空并自然退役临时进程，恢复原timer状态。保留的3303旧入口桥接在下一候选真正就绪时才切换；常规站点配置未变时不重复reload共享Nginx。实际故障沿固定相容guard3304，仅回程序/配置。

最新补发应用v0.148.13（源55feb1a13，BUILD I3oEN80S2VNYtT5MwMdaP）已继承v0.148.12多视图修复，补齐作品视频一键参考和普通视频原号恢复，8阶段及7角色交接完成，双域普通curl各63资源/health/version/匿名401已核，功能待用户手验。默认引擎仍1.1.1，本次仅扩精确相容映射，安装输入在服务器pending-catchup-20261112/attempt01/engine-install.json；当前封存根后缀ee1f8acb8776a272db90df2833d882006005239c373b5d3957923890967b241b，原guard/数据/价格保持。首次1.1.1流程与本次补发、校验客户端403线索及失败原件分别见[原单§6–7](../tasks/todo/2026-11-12-seamless-default-release.md#7-r03-补发前面完成但未上线的改动)。
<!-- /SEAMLESS01-DEFAULT-20261112 -->

<!-- ARK-REFERENCE-TRANSPORT-1484-RELEASE-20261112 -->
## 2026-11-12 火山受控传图与安全错误留存 v0.148.4

已部署，待用户手动验收。main a4bcc44396b6d80a2b1341c1c3c19cbd74074a95 / BUILD z1Zk5c2dmIDvI36EaZNq6，继承实际健康cd331/v1483；实际九门相容guard仍b52d40fa8828faaea16918215c633f7abec8e5ac / Ql6C1Qe9HoUVfqN5Fjt10原完整成品。11:05:20Z公网、11:06:29Z七服务健康；9组隔离模拟/20源hash、完整types/lint/Next、34原生/关联30复用4刷新、fresh计价、59资源/10匿名401和四timer通过，build0/cutover0。原图、权限、旧请求、账务、36目标私密策略、持久链接和2h delivery看护保持；零真实上传/生成/浏览器功能验收，无DDL或业务数据恢复。

stage `/data/video-api-debugger/release-staging/ark-reference-transport-20261112/attempt01`，原writer自然退出，配置/一致DB备份仅服务器；恢复为本stage `program-recovery.sh release-input.json`，只回程序/config，不回DB、账本、媒体或回执，guard不包含本轮改进，未实际回退。后继必须鲜核并继承本次健康a4bcc443，不能用同版号另一候选覆盖。完整反馈、原号与发布材料仅本机私有，[原单](../tasks/todo/2026-11-12-feedback-submit-rootcause.md)和[脱敏发布摘要](materials/2026-11-12-feedback-rootcause/ark-reference-transport-release-summary.json)分开记录已部署及手验边界。普通提交转圈缺回执后客户端事件，仍待核，不重发原请求或补造旧错误。
<!-- /ARK-REFERENCE-TRANSPORT-1484-RELEASE-20261112 -->

<!-- LEGACY-THUMB-1481-RELEASE-20261112 -->
## 2026-11-12 完整旧缩略图与普通Seedance参考修复 v0.148.1

08:37:42Z已部署，08:38:40Z健康，待用户手验。main `8f73f25a7a6a83c461178f9097258ca7f507c1b5` / BUILD `rux_lj-5WkdLdQBnvZK3B`，继承健康355be/v1480；十门guard仍实际67305263189ecfddc79dcd11202764595bf2be1a / tX6SyfBNWAgTKvuak-X8k原成品。分支codex/legacy-thumbnail-complete-20261112已推。20工程/22绑定SHA、完整types/lint/Next、34记录25复用9刷新、fresh计价通过；build/cutover0、6启动/7服务4timer、54公网资源/12匿名401/内外health正常，2h看护保持。

stage `/data/video-api-debugger/release-staging/legacy-thumbnail-complete-20261112/attempt01`，自然停writer/配置和一致SQLite备份，既有三迁移仅只读核，无新DDL/业务数据恢复/原图或旧thumb覆写/真实上传/收费生成。恢复为本stage `program-recovery.sh release-input.json`，只回程序/config，不回DB/账本/媒体/回执；guard不含本轮显示/传输修正，未实际回退。价格/私密36目标及持久链接保持。两旧任务仍各135冻结/无上游ID，原key精准只读仍空回执，未重发退款，待供应商核对。首读仍可能等待原件；功能待手验。

后继请鲜核并继承本轮实际健康8f73，另一个同版候选1fe不是本次主源；不得用旧355或同版号覆盖，既有pre-cutover基线保护继续有效。[原单§16](../tasks/todo/2026-11-11-seedance-private-character-assets.md#16-旧缩略图完整显示修复与提交未知排查2026-11-12)与[发布摘要](materials/2026-11-11-seedance-private-character-assets/legacy-thumbnail-complete-release-summary.json)保原证/风险。仅索引同步成功，MCP结构查询超时，不冒功能验收。
<!-- /LEGACY-THUMB-1481-RELEASE-20261112 -->

<!-- FUSION-MODEL01-RELEASE-20261109 -->
## 2026-11-09 角色融合模型设置与原位清除

实际6326c2cc1b72fa6d3b39eca26d56114bff3b6a03 / v0.139.5 / BUILD AoNdyzGsO1MEBluVeppM3，继承139.4/86e；10:59:34Z完整原生/计价/Next/types/lint通过，11:05:44Z切换、11:06:11Z公网/11:06:41Z健康。6启动门、7服务4timer、35资源及2匿名401有证，控制器退出0；功能用户手验，无真实文字/视频/模型调用、浏览器或旧待核重发。

stage /data/video-api-debugger/release-staging/character-fusion-controls-20261109/attempt01，pair d8d6ddc3-f028-4792-b44a-ed14fc13a023；一致备份、配置保护和旧writer自然排尽，原价格全字段保持，137迁移只读继承，无DDL/回数据。67456579f8c0d41a7058ca7eec78224c4fb7e75a / qb5CShgt78X3naPgg_V4L原1516编译字节鲜核复用，不重编或改原时间。固定恢复为同stage program-recovery.sh release-input.json，只回程序/config指针；先核当前源及所有者，未演练生产回退。HD control保持active。详情/SSH包装原退出说明见[原单MODEL01](../tasks/todo/2026-11-08-character-fusion.md#model01-页面设置选择api模型2026-11-09)，原证保正式根私有材料目录。
<!-- /FUSION-MODEL01-RELEASE-20261109 -->

# Ubuntu 24 部署文档

<!-- STUDIO-READ-LOCK01-RELEASE-20261108 -->
## 2026-11-08 生图模块读取调度修复

最终应用2239a1eaaa8e91bf53cb7e6f18a99a4c5a1cb1ed / v0.138.3 / BUILD rn8XdBxbJp9LDnH00cgyr；基线fc82/138.2，run 1ea81450-aedc-435c-8f4d-77af3dd23113，stage `/data/video-api-debugger/release-staging/studio-read-lock-fix-20261108/attempt04`。23:13:32Z完整成品、23:14:57Z切版、23:15:37Z健康；15原生/16用量/计价/Next含types/lint、9项专项、6启动门、7服务4timer、48资源及3匿名401通过。源码及保护成品核对、旧writer排空、一致备份、137迁移只读继承及原三价格合同保持有证，本轮无DDL或数据还原。

生产同CPU预算约8分钟84事务全成功、提交收尾最慢5.8ms；模块暖读3次97–102ms、首60秒revision最慢427ms，首轮1.74秒与报价2.45秒保留为后续，不冒完整首开/高清一秒或多人容量。138.2上线后性能仍失败，故未作为最终修复；attempt01/02工程失败与真实启动对照均保留。仅回程序的原bbeb guard沿原完整成品/原时间复用（1491字节项鲜核），不回业务数据，回退可能恢复旧卡顿。已部署，待用户手动验收。完整事实与原证入口见[工单](../tasks/todo/2026-11-08-studio-module-read-latency.md)。
<!-- /STUDIO-READ-LOCK01-RELEASE-20261108 -->



<!-- HD-DISPLAY-LABEL01-RELEASE-20261108 -->
## 2026-11-08 大图实际类型标识补丁

实际运行源 `e8ef6eabf147b58999073c58977ee970ac080bb1` / v0.138.1 / BUILD `kbIXWCclwPsqKnmEk3Hcu`，承接88899/v0.138.0；21:03:47Z公网资源核对、21:04:53Z服务健康。完整候选含内置原生/计价/Next/types/lint通过，6启动门、7服务4timer、48资源字节及3匿名401有证，界面待用户手验。改动仅共用大图已有状态条按实际显示类型常显，不改schema、依赖、权限、画质或费用。

本次暂存 `/data/video-api-debugger/release-staging/image-kind-label-20261108/attempt01`，pair `9305c3cc-07ba-4690-9000-8d0d3405d417`；原始构建、保护备份、许可、公开资源和health记录保留。相容备用仍为 `bbeb854c82e47650ba3ea703f1918800af96881b` / v0.135.9+points-pricing-guard.2 / BUILD `bQTt2tX_GFRrdmNPmYcpf`，1491份产物字节按原完整构建证明鲜核复用；继承137推荐派生表迁移，不重复DDL、不自动回业务数据/价格/媒体/账本/回执。程序恢复沿本stage已冻结的 `program-recovery.sh release-input.json`，须先核当前所有者及实际源；不是后续不同版本任意套用的命令。功能详情见高清工单HD-DISPLAY-LABEL01。
<!-- /HD-DISPLAY-LABEL01-RELEASE-20261108 -->

## sd2 现网发布入口（2026-10-21）

`sd2.youdooart.com` 已有生产数据与持久启动屏障，**只走本节保护流程**。下方从零安装示例不是现网更新、迁移、回退或删目录命令，不得直接执行。所有候选、日志与发布材料沿真实挂载的 `/data`；只回程序，不回业务数据库、价格、媒体、账本、回执或历史证书。

<!-- DEPLOY-CHECK-R01-20261108 -->
### 相容备用源码与手工资源核对（2026-11-08补正）

相容备用源码使用当前工作区的`node scripts/create-pricing-compatible-guard.mjs --source MAIN_FULL_SHA --ref refs/heads/codex/points-pricing-settings-guard-YYYYMMDD`。它保留当前主版全部reader，仅改版本及六项既有恢复关闭位：费率写、成员抠图、角色body/recipe/grid与反馈上传。输入必须是真实完整主源；生成成功不是构建或可恢复证明，仍沿原构建/相容性/许可流程。已受理/未知请求、价格、数据与媒体不回滚。

手工发布的资源核对统一用下列只读入口，不再复制历史私有`public-proof.py`的静态文件200假设：

```bash
python3 ops/sd2-public-assets-proof.py --root /ABSOLUTE/MANAGED_RELEASE --origin https://sd2.youdooart.com --page /image-studio/page > /ABSOLUTE/PRIVATE/public-assets.json
```

`--root`须为本次已核对的实际服务工作目录，前后仍沿原流程核服务来源、BUILD与健康。Next脚本从实际构建清单定位，要求公网200且字节相同；`/tools/ultimate-canvas/index.html`与`app.js`要求307到同源`/login`并保留原资源`next`，本地文件另记摘要。登录跳转不冒充登录后的文件字节或界面验收，公开脚本也不能用登录页代替。该入口不带账号、不改鉴权、不生成作品、不读写业务数据库；不能替代原发布控制器或相容恢复检查。

修改这两处工具时，运行`node scripts/pricing-compatible-guard-engineering.mjs`及`python3 ops/sd2-public-assets-proof.test.py`，其真实Git/HTTP隔离正反例不调用模型。历史封存包与正在执行的发布工具保持原字节；新修复只供新工具安装与后继材料引用。
<!-- /DEPLOY-CHECK-R01-20261108 -->

固定准备入口为 `ops/sd2-release-prepare.mjs`，控制来源由同目录 `sd2-release-profile.json` 锁定。它先逐字核实正式根私有 `docs/materials/2026-10-19-upload-unknown-recovery/release-r16/` 的36个成功控制模块及原成功证据；ADMIN-USAGE另封新控制包，经profile的promotion精确锁定新增及允许变动文件，其余原模块逐字保留，不另建发布引擎、不上传私有材料到Git。r16及其原run只读，禁止复制旧run/PID/价格修订冒新鲜现场。根因及原附件见正式根费率工单§24.5。

```bash
node ops/sd2-release-prepare.mjs check-template /Volumes/Data/Projects/video-api-debugger/docs/materials/2026-10-19-upload-unknown-recovery
ssh -o BatchMode=yes root@42.193.221.253 'node --input-type=module' < ops/sd2-release-live-capture.mjs > /ABSOLUTE/PRIVATE/live.json 2> /ABSOLUTE/PRIVATE/live-proof.json
node ops/sd2-release-prepare.mjs prepare /Volumes/Data/Projects/video-api-debugger/docs/materials/2026-10-19-upload-unknown-recovery /ABSOLUTE/PRIVATE/plan.json
```

本机准备只读Git与原证，并独占创建私有新目录；不连服务器、不登记窗口、不上传、不停站。输入为 `sd2-release-plan.v1`，字段仅 `schema/repoRoot/outputRoot/liveCapture/contract/reuseBuilds`：

- `contract` 使用原控制 `MV_DIRECT` 的完整字段，按本次已审源码填写，不能自动套用旧批准范围。`sourceBase`只管Git祖先；`baselineSource/version/build/starts`只管当前运行；原证书身份留在未改动的历史校验模块。main/guard必须不同且均以真实完整SHA、精确变更集合、真实版本及固定ref锁定。
- `liveCapture` 为五分钟内只读实际捕获的 `observedAt/source/version/build/starts/pricingRevision/allowedSha256`，六角色启动身份必须齐全并与contract相等。`pricingRevision`明确取`pricing_policy_v1.revision`，不是`pricing_authoring_v1.revision`；薄只读入口`sd2-release-live-capture.mjs`沿该字段及真实units读取，并拒绝角色同源的未受管进程，不读Environment/env正文。本机格式校验不证明服务器仍未变化，stage及切换前原控制必须重新核对。合法guard来源不能误填退役清单，但它的旧PID和整个进程组仍须自然排尽。
- `reuseBuilds: null` 表示新源码完整构建；只有同main/guard整对已成功时才传 `{sourceRun,directory}` 指向两份原 `*-immutable-success.json`。入口生成完整reuse schema和两份原证SHA。服务器仍必须核源、依赖、环境、Node、工程输入、compiled/check字节及metadata不变，另出fresh准入；不改原构建时间、不混新旧pair，不因复用失败自动重编译掩盖漂移。
- `outputRoot` 必须是私有资料目录下不存在的新目录；失败保留原run，不能新建run来清零累计失败。输出 `run.mjs`、`control/` 和 `preparation.json`。其 `localPreparationOnly` 不是发布许可或功能验收。

正常后续只用新目录 `run.mjs package/window/stage` 接原控制的 `control-preflight`、prepare/build/verify、Review和保护switch。先整批跑原九组控制及新增role控制工程检查、维护前真实配置/证书/回退/HD准入，再决定是否构建；可变连接/在途/权限条件在切换时仍重核。维护批准依旧五分钟有效，并绑定原manifest、窗口、控制和候选回执SHA；复用时 `candidateEvidenceKind` 必须取 `preparation.json` 的 `sd2-candidate-build-reuse.v1`，不能漏字段或拿旧批准续签。本机生成器不代签维护批准。

本站独立无缓冲日志、精确nginx配置指纹、合法运行目录别名与root控制文件分读、fixture真实helper绑定、HD闭合缓存精确表、保留证书两条恢复路径均来自锁定控制。发现新现场不在精确表或控制变更时，先只读集中复盘，必要修正另封新包、统一原生验证和Review后更新profile；不得放宽门、删证书、改历史文件或一边停站一边补检查。价格全字段前后相等、原进程自然排空、启动屏障、相容guard和公网产物核对不减少。

本次ADMIN-USAGE联合批已证的四类准入适配须沿用，不重新试停站：价格修订只取上面的policy key；退役HD恢复VM须提供实际`restoreOriginalUsageRole`绑定，不能仅加允许清单；本机prepare完成退出0且preparation/manifest均已存在后才顺序package/window/stage，不并发消费未生成目录；e01的闭合缓存例外只认已核源码、tsx/esbuild/Node及实际编译字节，原inode/owner/mode/时序、锁与进程组排尽检查均保留，不清缓存或用哈希相同代生命周期结束。四类失败及范围变更后的旧成功main证据保留，不能靠新run号清零；用户扩范围后需新main/相容guard整对完整构建，不复用旧业务产物。

维护前瞬时连接等只读准入拒绝，不能重开号来重置或手补成功回执。新控制把完整原生用例的原退出状态/日志SHA/manifest与控制源码锁存为同run `native-control-preflight/batch.json`；只有完整且未变的成功批可复用，缺失/部分/失败或任何漂移继续拒绝。每次后续仅在新的受限只读子目录重新捕获全部真实配置、进程、连接为0、同步请求为0、原证书/上传与HD准入，失败另留原时点记录，成功才首次写最终receipt。原用例时间/日志和已完成receipt不改，不把只读工程续查当维护批准；真正切换仍要另取五分钟fresh准入并自然排尽旧writer。

整对成功构建重新取鲜准入时，包装控制若已经采用`sourceBase`且字节完全未变，属于原已审输入，不必再次套用旧`BASELINE_SOURCE`到`sourceBase`的升级差异。r05仅补完全相等的幂等检查；不相等仍只允许原来精确的一处祖先判断替换，运行来源、完整变更集合、配置及其他控制漂移继续拒绝。原构建与封存时间不改，新run沿同一失败链记录，不把客户端SSH清理退出255冒为构建失败。

r06正常续接仅用于维护前零副作用拒绝：新run的`contract.normalContinuation`锁定前次manifest/before/批准/原错误/lineage及原迁移回执、备份证明SHA，重新鲜核原六角色、配置/原价格和全部数据保护；任何503、fence、stop或writer等副作用不接受普通续接。`release.mjs adopt`只读验证同一DB文件身份、原空表/索引/SQL、原备份完整性与SHA，独占写`operation: ADOPT`的新证，原run/时间/回执及备份不改，不执行DDL。角色启动沿统一candidateEvidenceFile读取fresh候选与原迁移的有效证据。HD完整判断先落盘后判门，后续正常run另做完整鲜检查和新批准，原错误不倒填；已发生副作用继续原恢复，不把该路线当故障通道。

r08承接r07的首次运行别名准备，并完整核对首次复用生命周期：原完整构建run须没有任何switch-before/发布/排空/启动记录，当前候选无活跃进程且不在运行角色中，全部原封存与输入已验证，才可首次新建`.next-prod`到原固定编译目录并另留原构建时间不变的记录。已有正确别名也必须核上述来源/未运行条件；fresh回执固定其dev/inode/owner/metadata，后续verify、切换和固定guard恢复均核同一对象，准备后换为同目标也拒绝。错误、损坏、普通文件或先前已发布后缺失均拒绝，不覆盖修复。维护批准的数字毫秒/严格UTC时间由同一解析器供正常入口与固定guard准备使用，五分钟/来源/窗口/控制SHA门不变。临时停机策略、部分nginx安装或已撤回安装的记录也算已发生副作用，只走原恢复，不能普通重试。

完整原生控制批须含`candidate-lifecycle-engineering.mjs`：隔离合成现场串联实际原成功输入核对、跨run复用、首次别名、维护批准、guard准备、自然退出、整对许可发布、启动/角色合同、首次上线/收口、普通相容回退与故障恢复；前序真实生成的回执由后序直接读取，不能在测试里预造缺失后置回执。系统服务/网络/DB观察由显式隔离适配器提供，不是生产回退演练或功能验收。全部关联修正与完整批次统一Verify、同lead Review后才可生产鲜准入，不靠逐次现场试切发现下一处旧假设。业务/编译字节、旧运行目录和原immutable证据不改。

统一离线工程检查：`node ops/sd2-release-prepare.test.mjs /Volumes/Data/Projects/video-api-debugger/docs/materials/2026-10-19-upload-unknown-recovery`。仅检查工具、原证与生成接线，不运行任何服务器动作或功能验收；离线检查不冒上线成功。

首次真实发布已完成：2026-10-21T14:58:50.364Z，联合ADMIN-USAGE＋PROJECTS-USAGE＋C01由r08正常run `a6deeb1c-1a4a-40da-bfa2-2c611b494b27`切换并收口，未借故障恢复。实际Web/image/HD/role同源`9c39aeb7de06c3c9e676477febf214c089cb9727`、v0.101.0、BUILD`wbv8uoX8-xBv0cpbUkY1I`；role保持TasksMax128，原四类writer自然退出、整组排空，两只读辅助服务未重启。相容guard为`0adc2bcfb164d8d189cfaed17b4eb2ab176e6840`、v0.101.0+admin-usage-guard.1、BUILD`K00Q-koXcFAuheX6emKtc`，保本批新事务、scope/token、CAS/active与role writer合同；仅回程序、不回数据/归属/配置/媒体/账本/回执/屏障。原整对完整构建与封存时间不改，本run仅ADOPT原13:19成功迁移，无重复DDL/回填。13组Linux控制、16项隔离完整生命周期、22项固定入口检查和同lead Review完成后才正常fresh准入；原价格全字段/原业务行/DB身份、18页61编译资源及8匿名边界均有真实发布证据。正式根ADMIN-USAGE工单§13.18及资料索引保存私有原件；旧run/失败/备份/时间保留，不公开原图、提示词或私有控制资料。已部署，待用户手动验收：两单U01–U13、实际旧客户端更新弹窗和C01操作未自动执行；合成回退用例不是生产回退演练。当前应用运行源不随文档HEAD变化，文档收口不另构建、升版本或重启。

### 视频批次增量表（LibTV）

首次启用视频2/4批次使用profile锁定的`release-libtv-template-r05`，保留原r16/r06、LibTV r01–r04及历史run。`contract.canvasVideoBatchSchema`分别绑定原Prisma、新Prisma、增量SQL、迁移脚本和schema合同SHA；只允许精确插入两个模型及两个表/九个索引，原声明与UsageAttribution原证保持。不允许复用旧业务pair，main/guard各完整构建，guard编译时关闭新批次创建，保读、停止、原号回执与旧writer能力门。

新迁移必须在原Web/image/HD/role自然排尽、固定整对许可已发布后、任何新writer启动前执行。`ops/sd2-canvas-video-batches-migrate.py`核真实/data、空间、同点一致备份与完整性、原schema/业务行，再仅加表索引；新启动及固定guard恢复均核同run回执和备份证明，不回业务数据。缺失/半成品不能造回执补过门。本入口只实现首次增量及同run恢复；后续发布须显式继承已成功批次迁移的绑定证据，不能仍把新表当不存在，也不能移除schema保护来通过。

首次真实完成：2026-10-21T21:46:20Z，run `05d24c02-b3f3-4041-88e3-464b98ecac22`加2表9索引，业务行写入0、历史回填false；同run `/data/video-api-debugger/release-staging/05d24c02-b3f3-4041-88e3-464b98ecac22/canvas-video-batches-migration/consistent-backup.sqlite`与原回执已核可读、完整性及SHA。21:46:52Z正常发布main `86dc32f2e1dcf3b038e23e7702afcc82bb526a5c`、v0.102.0、BUILD `144JweHixHdObEov_wdAS`，guard `c25663b582193dbc9f06ed56238a19b737109d73`、v0.102.0+libtv-guard.1、BUILD `LmZt_MmqI-TLpm8cz7t35`；两份完整构建原时间保留，16组Linux控制/同lead Review/8页53资源通过，21:47Z窗口正常收口。原Usage只采用原证，四服务同源、角色TasksMax128、两辅助服务未重启。正式根LibTV原单§14.1和资料索引记录完整证据；A01–A22、旧客户端更新弹窗待用户手验，无真实回退演练、浏览器或收费生成。文档提交不改变运行源。

发布输入的`publicationRun`必须对应实际运行版本最近一次成功正常发布，原`migrationRun`仍对应最初加Usage表与备份；两者不能因为沿用历史资料而混填。16组原生控制包含新迁移生产者/消费者隔离检查，直接从已锁定main/guard源码包取真实SQL与迁移函数，在临时SQLite实际产生备份和回执，再由真实控制读取；检查原writer未停时拒绝、缺回执拒绝、同run不重写时间及坏回执/备份拒绝。它不是生产迁移或回退演练。整流程VM必须显式绑定新增schema helper，不能靠修改计数或假成功返回代接线；失败批/历史源码保持不变，另封新输入并重新取得正常鲜准入。

隔离VM装载模块统一沿现有TypeScript语法解析器识别真实import/export节点，不用行首正则剥离；模块可能包含嵌入Python的`import`文字，错误剥离会破坏真实探针。r03只修此隔离装载，不改迁移函数、生产控制或任何原始回执。

r04另登记现网e00已完成高清任务实际观察的三份缓存精确字节；源码、编译器及配置SHA与已核验e01相同，仅路径归一后字节相同，原只读证明见LibTV资料`hd-cache-equivalence-r03b.stdout`。保留旧白名单且逐次重核来源、终态、原进程组消失、原时间/权限与读取稳定性；不删除缓存、不修改原任务或放宽未知缓存。新增该原件的隔离正反例检查，原r03b十六组通过不冒充正式准入。

r05在候选隔离空库的既有`db push`阶段生成当前Prisma客户端，不再沿用现网node_modules中的旧模型。仍只对候选私有空库执行，不是生产迁移；用同一Prisma格式器格式化私有源码副本，再逐字核对生成schema，避免把格式化差异冒源码差异。原源码不改，正式DDL仍只在自然排空后由绑定迁移执行。r03的三个prebuild失败完整保留：两个前端隔离消费者的登录/数量/新批次只读接线未同步，另一个实际新表delegate缺失由候选生成时序造成；不删除断言或放宽业务门。

### 使用归属增量表（ADMIN-USAGE）

`0.101.0`新增`UsageAttribution`只读统计归属能力，首次启用新writer前必须单独完成以下增量准备，不运行`db:push`或自动回填，不改旧业务行、配置、账本或回执。它不是降级正常发布门的故障恢复通道。

1. 新main及相容guard必须各完成真实完整构建与内置工程门，再由同一lead完成源码Review。新reader允许归属表或旧行缺失；guard须保留新后台合同，不混用旧成功pair。原程序无需该表，新增空表不改变其查询。
2. 从本次冻结main候选内运行`ops/sd2-usage-attribution-migrate.py`，传本次私有manifest及已核manifest/SQL SHA256；脚本默认仅预检，显式`--apply`才写。它核真实`/data`挂载与空间，生成同一时点的SQLite备份并做完整性/原schema及数量核对，留独占恢复点后仅执行一张表及三个索引。
3. 迁移回执须证明原schema/原业务行未改变、新表为空、无历史回填，且绑定同run/main/guard/manifest/SQL；同run重复检查还须核新表/索引定义与原备份SHA。缺回执、半成品、结构变化或空间/挂载异常都停止，保留备份及失败证据，不覆盖重试或改用系统盘。
4. 旧程序仍运行时确认增量表兼容及迁移回执，再沿原控制重新取得正常fresh准入，排尽原进程并保护切换。迁移不替代原九组控制、价格全字段、HD/上传、数据/权限和公网健康检查。后续相容程序回退保留此表及已写归属，不恢复备份、不删除新表或重写业务数据。
5. 独立角色coordinator也首建文字Attempt，必须与Web/image/HD同批纳入：真实unit与TasksMax128保持、原配置只做不输出正文的指纹保护，临时禁止强杀且SIGTERM等待完整进程组退出；正常切换及相容guard恢复都实际启动同批角色writer。新持久启动门核确切pair源码/BUILD/归属helper和新表定义，runtime核实际PID与已加载源码。作品渲染和模板提示词后台不首建本批事实，保留原进程，不能用“都重启过”代覆盖证据。

迁移schema、备份/恢复与旧reader兼容在同一候选的内置隔离工程门记录；它不访问应用数据库，也不是U01–U13功能验收。首次真实迁移/切换证据登记正式根ADMIN-USAGE工单§13，未取得真实回执前不得称已迁移或已部署。

本文档用于将 `video-api-debugger` 部署到 Ubuntu 24.04 LTS 单机环境。当前项目使用 Next.js 14、Prisma、SQLite，并存在运行时上传文件，因此推荐先使用带持久磁盘的 VPS / 云服务器部署；不要直接把当前形态部署到无持久文件系统的 Serverless 平台。

## 1. 部署结论

- 推荐环境：Ubuntu 24.04 LTS + Node.js 20 LTS + Nginx + systemd。
- 推荐数据库：短期使用 SQLite 绝对路径，例如 `file:/var/lib/video-api-debugger/prod.db`。
- 推荐上传闭环：生产必须配置 Cloudflare R2 或火山引擎 TOS，确保上传素材能被 Seedance 从公网访问。
- 不建议生产使用 `db:push`；生产数据库迁移只使用 `npx prisma migrate deploy`。
- 不把 `.env`、SQLite 数据库、本地上传目录、`.next`、`node_modules` 打进发布包。

## 2. 上线前检查

在本地发布前先完成：

```bash
npm ci
npx prisma generate
npm run build
```

如需 lint，当前项目的 `npm run lint` 会触发 Next.js 交互式 ESLint 初始化提示，说明仓库尚未固化 ESLint 配置。上线前不能把这个交互提示当成 lint 通过。

确认发布包不包含以下内容：

```text
.env
.env.local
.env.*.local
*.db
*.sqlite
*.sqlite3
.next/
.vercel/
node_modules/
storage/
public/uploads/assets/
public/uploads/thumbs/
test-api.sh
*.tsbuildinfo
```

本轮已生成的本地发布包示例：

```text
/tmp/video-api-debugger-20260515184052.tar.gz
sha256: e341ab6daebb7f78caafe9289574232c0660f92ad87903e181ae306691308fde
```

如果后续重新打包，应以最新包为准。

## 3. 服务器基础准备

以具备 sudo 权限的用户登录服务器：

```bash
sudo apt update
sudo apt install -y ca-certificates curl gnupg nginx sqlite3 unzip
```

安装 Node.js 20 LTS：

```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
node -v
npm -v
```

创建运行用户和目录：

```bash
sudo useradd --system --create-home --home-dir /var/lib/video-api-debugger --shell /usr/sbin/nologin videoapi
sudo mkdir -p /opt/video-api-debugger/releases
sudo mkdir -p /opt/video-api-debugger/shared
sudo mkdir -p /var/lib/video-api-debugger/public/uploads
sudo mkdir -p /var/lib/video-api-debugger/public/videos
sudo chown -R videoapi:videoapi /opt/video-api-debugger /var/lib/video-api-debugger
```

## 4. 上传并解压发布包

在本地上传发布包：

```bash
scp /tmp/video-api-debugger-20260515184052.tar.gz ubuntu@YOUR_SERVER_IP:/tmp/
```

在服务器解压：

```bash
release=20260515184052
sudo mkdir -p /opt/video-api-debugger/releases/$release
sudo tar -xzf /tmp/video-api-debugger-$release.tar.gz -C /opt/video-api-debugger/releases/$release --strip-components=1
sudo cp -an /opt/video-api-debugger/releases/$release/public/videos/. /var/lib/video-api-debugger/public/videos/ 2>/dev/null || true
sudo rm -rf /opt/video-api-debugger/releases/$release/public/uploads
sudo rm -rf /opt/video-api-debugger/releases/$release/public/videos
sudo ln -s /var/lib/video-api-debugger/public/uploads /opt/video-api-debugger/releases/$release/public/uploads
sudo ln -s /var/lib/video-api-debugger/public/videos /opt/video-api-debugger/releases/$release/public/videos
sudo chown -R videoapi:videoapi /opt/video-api-debugger/releases/$release
sudo chown -R videoapi:videoapi /var/lib/video-api-debugger
sudo ln -sfn /opt/video-api-debugger/releases/$release /opt/video-api-debugger/current
```

这里必须把 `public/uploads` 和 `public/videos` 指向持久目录：

- 上传接口会在运行时写入 `public/uploads`。
- 视频下载接口会在运行时写入 `public/videos`。
- 如果不做 symlink，重新发布或清理 release 目录后，本地文件会丢失。

## 5. 生产环境变量

创建服务端环境文件：

```bash
sudo install -o root -g videoapi -m 0640 /dev/null /etc/video-api-debugger.env
sudo nano /etc/video-api-debugger.env
```

参考模板：

```env
NODE_ENV=production
PORT=3000

DATABASE_URL="file:/var/lib/video-api-debugger/prod.db"
SESSION_SECRET="replace-with-a-long-random-secret"
REGISTRATION_SECRET="replace-with-a-long-random-secret"

NEXT_PUBLIC_BASE_URL="https://your-domain.example.com"

SEEDANCE_API_KEY="replace-with-provider-key"
SEEDANCE_BASE_URL="https://etc.seedance-api.net/server/api"

# 注册邮件验证按需开启
REGISTER_EMAIL_VERIFICATION="false"
REGISTER_EMAIL_DEBUG="false"
RESEND_API_KEY=""
AUTH_EMAIL_FROM=""
EMAIL_FROM=""

# Cloudflare R2，推荐生产配置
R2_ACCOUNT_ID=""
R2_ACCESS_KEY_ID=""
R2_SECRET_ACCESS_KEY=""
R2_BUCKET=""
R2_PUBLIC_BASE_URL=""

# 或火山引擎 TOS，二选一
TOS_REGION=""
TOS_BUCKET=""
TOS_ENDPOINT=""
TOS_ACCESS_KEY=""
TOS_SECRET_KEY=""
TOS_PUBLIC_BASE_URL=""
```

注意：

- `SESSION_SECRET` 和 `REGISTRATION_SECRET` 必须使用强随机值。
- `NEXT_PUBLIC_BASE_URL` 必须是正式公网 HTTPS 域名。
- R2/TOS 至少配置一套，否则上传素材会回退本地路径，Seedance 可能无法访问。
- 不要把 `/etc/video-api-debugger.env` 放入代码仓库或发布包。

## 6. 安装依赖与迁移数据库

在服务器执行：

```bash
cd /opt/video-api-debugger/current
sudo -u videoapi npm ci
sudo -u videoapi npx prisma generate
sudo -u videoapi bash -lc 'set -a; source /etc/video-api-debugger.env; set +a; npx prisma migrate deploy'
sudo -u videoapi bash -lc 'set -a; source /etc/video-api-debugger.env; set +a; npm run build'
```

上述命令会从 `/etc/video-api-debugger.env` 加载变量，避免把密钥展开到命令行参数里。

如果需要创建管理员账号，必须在确认生产环境变量和初始密码策略后再执行种子脚本。该脚本会写数据库，不应作为默认部署步骤自动执行。

## 7. systemd 服务

创建服务文件：

```bash
sudo nano /etc/systemd/system/video-api-debugger.service
```

写入：

```ini
[Unit]
Description=video-api-debugger Next.js service
After=network.target

[Service]
Type=simple
User=videoapi
Group=videoapi
WorkingDirectory=/opt/video-api-debugger/current
EnvironmentFile=/etc/video-api-debugger.env
ExecStart=/usr/bin/npm run start
Restart=always
RestartSec=5
TimeoutStopSec=30

[Install]
WantedBy=multi-user.target
```

启动服务：

```bash
sudo systemctl daemon-reload
sudo systemctl enable video-api-debugger
sudo systemctl start video-api-debugger
sudo systemctl status video-api-debugger --no-pager
```

查看日志：

```bash
sudo journalctl -u video-api-debugger -n 100 --no-pager
```

本机健康检查：

```bash
curl -I http://127.0.0.1:3000
curl http://127.0.0.1:3000/api/config
```

## 8. Nginx 反向代理

创建站点配置：

```bash
sudo nano /etc/nginx/sites-available/video-api-debugger
```

写入：

```nginx
server {
    listen 80;
    server_name your-domain.example.com;

    client_max_body_size 60m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 120s;
        proxy_send_timeout 120s;
    }
}
```

启用站点：

```bash
sudo ln -sfn /etc/nginx/sites-available/video-api-debugger /etc/nginx/sites-enabled/video-api-debugger
sudo nginx -t
sudo systemctl reload nginx
```

如使用 UFW：

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
```

## 9. HTTPS

建议使用 Certbot：

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d your-domain.example.com
```

证书签发后确认：

```bash
curl -I https://your-domain.example.com
```

## 10. 上线后冒烟测试

按以下顺序验证：

1. 打开首页和登录页。
2. 登录管理员账号。
3. 访问 `/api/config`，确认不会泄露完整 API Key。
4. 上传图片，确认返回的是 HTTPS 公网 URL。
5. 使用上传素材创建视频任务。
6. 查询任务状态，确认 provider task id、状态轮询和错误展示正常。
7. 成功后预览与下载视频。
8. 验证点数冻结、扣减、失败退回。
9. 访问后台用户、任务、成本、反馈页面。
10. 重启服务后确认数据库记录和已上传资产仍可用。

重启验证：

```bash
sudo systemctl restart video-api-debugger
sudo journalctl -u video-api-debugger -n 100 --no-pager
```

## 11. 备份与回滚

SQLite 备份：

```bash
sudo systemctl stop video-api-debugger
sudo -u videoapi sqlite3 /var/lib/video-api-debugger/prod.db ".backup '/var/lib/video-api-debugger/prod-$(date +%Y%m%d%H%M%S).db'"
sudo systemctl start video-api-debugger
```

发布目录回滚：

```bash
sudo ln -sfn /opt/video-api-debugger/releases/PREVIOUS_RELEASE /opt/video-api-debugger/current
sudo systemctl restart video-api-debugger
```

注意：

- 如果本次发布执行过数据库迁移，代码回滚不等于数据库回滚。
- 数据库回滚必须基于上线前备份单独执行。

## 12. 常见问题

### 构建成功但上传素材不可用

优先检查 R2/TOS 环境变量和 `NEXT_PUBLIC_BASE_URL`。生产环境不要依赖本地 `/uploads/...` 路径完成 Seedance 闭环。

### `prisma migrate deploy` 失败

确认：

- `DATABASE_URL` 使用 SQLite 绝对路径。
- `/var/lib/video-api-debugger` 对 `videoapi` 用户可写。
- `prisma/migrations` 已包含在发布包中。

### Nginx 413 请求体过大

确认站点配置里存在：

```nginx
client_max_body_size 60m;
```

项目上传接口当前最大允许 50MB，Nginx 应略高于应用限制。

### 服务启动后 502

按顺序检查：

```bash
sudo systemctl status video-api-debugger --no-pager
sudo journalctl -u video-api-debugger -n 100 --no-pager
curl -I http://127.0.0.1:3000
sudo nginx -t
```

## 13. 后续产品化建议

- 将 SQLite 迁移到 PostgreSQL 或 MySQL。
- 将所有运行时文件写入统一改为对象存储。
- 固化 ESLint 配置，让 `npm run lint` 可非交互执行。
- 建立 CI：安装依赖、Prisma generate、lint、build、发布包抽检。
- 补齐 `.env.example`，覆盖源码实际使用的生产变量。


<!-- SHARE-CHAIN-FIX01-138 -->
## 2026-11-08：共享链路 v0.138.0

实际source 88899f3477ede694247e3282970da590abdb1ee5 / BUILD iyTda8_zchUn4upVpJdl8；stage template-sharing-chain-fix-20261108/attempt04，pair b7a5cad7-276c-4875-a2e8-4f3d31965281，20:19:45Z公网、20:20:31Z健康，7核心服务/4timer与控制器0。R1–R5及飞书命名交集已落地，功能用户手验。公网48资源/2 protected、匿名GET3及写2均401；39专项、fresh native/计价与完整Next有证。应用源与之后文档HEAD分开。

03后核误配/tools/page导致保护回guard，04真实编译路径预验，核1514成品字节复用原20:09:32完整构建和原native/时间；无重建、无DDL、无数据/费用回滚，只读继承137三派生表/7索引/sqlite_sequence。guard bbeb/0.135.9+points-pricing-guard.2/BQT原1491字节和16:31原时间保留；04仅恢复入口只读准入有证，03实际回退原证不改。后继发布不可照跑旧恢复脚本。

完整记录沿共享审计§8及原联合单§16.13；私有44元证在正式根docs/materials/2026-11-07-pin-wide-gallery/recovery-20261108/sharing-chain-fix-138，700/600、Git忽略，不含DB/env/原价格/密钥/用户正文。费率全字段d03保持。通用编译页面预检固化作为任务外发现，未冒已做。
<!-- /SHARE-CHAIN-FIX01-138 -->

<!-- TPL-CURRENT01-DEPLOY-20261109 -->
## 2026-11-09 生图模板当前输入 v0.140.1

已部署，待用户手验。主源e0b82e2d560c190235f54307615fe84a9070298e / BUILD f0SnA9FbSNYxPYAEqyIDX；新guard e6e82df1a6ff9c625f74f70c5760f7ca3bbdaa50 / 0.140.1+points-pricing-guard.1 / BUILD q_Jb-iJjNq-ROe8asIOfv，均完整构建、类型、代码及新鲜内置门通过。继承实际3c/0.140.0，保Works真实受理归因及角色融合79b两UI。

正式stage /data/video-api-debugger/release-staging/template-current-input-20261109/attempt02，pair c65b290c-7bb4-4035-948f-08c824e76780；cutover0，19:12:40Z公网45资源/3匿名401，19:13:31Z七服务同源与本机/公网健康、控制器0、4timer运行。旧writer自然排尽，一致备份及迁移仅读，无DDL、数据/媒体/账本恢复；价格全字段d03c539d...与私密策略不变。

新studio-current-input-v1合同已生效，后继先继承实际源；恢复只用本stage program-recovery.sh release-input.json及新guard，先核所有者与运行版本，不能回旧674。恢复入口第一段只读核定通过，未实际回退。首次包装器旧ST引用在切换前被保护拦住，inactive后修正本stage路径并保原证，未重建未变产物。详细工程、失败保护、恢复证据与手验清单沿[原单§8](../tasks/todo/2026-11-09-template-current-input.md#8-最终交付回执)，无收费生图或浏览器功能验收。
<!-- /TPL-CURRENT01-DEPLOY-20261109 -->

<!-- FUSION-UX06-RELEASE-20261110 -->
## 角色融合UX06／v0.141.6（2026-11-10）

实际健康源e0c216c1d52974473915af3583257e4dabea6c67，BUILD lsPdfmtGbxJCrfijCOPoN，完整继承af172／0.141.5。固定stage `/data/video-api-debugger/release-staging/fusion-ux06-20261110/attempt01`，pair 0ebbb691-76b3-4cf9-8f87-82c4e93e21c6。单main完整Next/types/lint通过，guard79ab／0.141.0+points-pricing-guard.1／zxSxN0_ODrOhrA3gjUCPz沿原健康产物复用；17原生、16关联复用、1关联刷新和fresh pricing有证。六份继承证明均在启动前补齐，新导出保旧103项非运行排除，8项差量全部Git blob验证。

12:40:10Z公网、12:40:55Z健康：7服务4timer、58资源/4匿名401、融合页13资源字节匹配、controller0；同数据/环境链接、私有policy和价格保持，既有迁移只读核，无DDL/数据还原/收费调用。相同stage的configuration-before、database-before.sqlite和program-recovery.sh仅保服务器，不导出；程序恢复不回数据。本次融合页按R03合并卡片与按需操作并复用广场色板，已部署，待用户手验，无自动浏览器功能验收。完整范围及原证入口见[原单UX06](../tasks/todo/2026-11-08-character-fusion.md#ux06-r03方案落地与按需图标2026-11-10)。
<!-- /FUSION-UX06-RELEASE-20261110 -->

<!-- FUSION-UX07-RELEASE-20261110 -->
## 角色融合UX07／v0.141.7（2026-11-10）

实际健康3d32f549a086ee51bbd332f56e58a5fdcc7cc879，BUILD kZ9Q8IQHJzXgm99agJDVN；完整继承e0c216／0.141.6。stage `/data/video-api-debugger/release-staging/fusion-ux07-20261110/attempt01`，pair ce668db9-410e-4d48-a59d-4f69276ed562。单main完整Next/types/lint通过，17原生及16关联复用、1关联刷新和fresh pricing有证，guard79ab／zxSxN0_ODrOhrA3gjUCPz沿既有健康产物。13:09:30Z公网、13:10:12Z七服务四timer/controller0、58资源/4匿名401及13融合资源字节匹配。价格、私有policy和同数据/环境链接保持；无DDL/数据还原/收费/自动浏览器验收。相同stage保configuration-before、database-before.sqlite和program-recovery.sh，仅服务器留存。锁头/独立×交互待用户手验，后续源码继承本实际健康源；9发布窗已释放。详见[原单UX07](../tasks/todo/2026-11-08-character-fusion.md#ux07-锁头紧邻类别与独立移出按钮2026-11-10)。
<!-- /FUSION-UX07-RELEASE-20261110 -->


<!-- TPL-EDITOR04-RELEASE-20261110 -->
### 2026-11-10 TPL-EDITOR04 模板上下文与原封面入口：v0.142.1

已部署，待用户手动验收。主源c9945dc4db3eee450a2dfae4a1c047b34da108ef / BUILD V2d6Nlr58aJXPzru7fABb，继承角色融合08a49383/v0.142.0；仅统一ImageStudio只读/编辑入口和本人live原件封面入口，不改模板生产定义。6项新隔离工程、完整类型及Next/type/lint，17+17内置矩阵相同输入复用及5项刷新、鲜计价通过。无收费生图或浏览器功能验收。

stage：`/data/video-api-debugger/release-staging/template-editor-entry-20261110/attempt02`，pair49073d46-0bcb-49cb-9eb2-3167c14188ad；build/cutover均0。16:57:54Z公网58资源和4匿名401，16:58:33Z七服务同源、四timer及controller0，本机/公网健康200。一致备份SHA ede325946e0b63a4104c49ea220c6bb464538cbc88cc6c9b129fc0da43b22aba，价格d03c539d...和策略/持久链接不变，无本轮DDL或数据恢复。恢复沿本stage program-recovery.sh及79abce5c6b06bd714261609678992a3161ba4bad / zxSxN0_ODrOhrA3gjUCPz，首段只读前置验证通过，未实际回退。

attempt01缺baseline.build，创建候选/Next/切服务前退出；失败原证保留，attempt02补齐实际基线后成功。装备设计新旧定义差异和未覆盖边界见[原单§11](../tasks/todo/2026-11-09-template-current-input.md#11-tpl-editor04-原模板复用草稿及装备设计排查2026-11-10)。入口 https://sd2.youdooart.com/template-studio?type=image 。发布窗已交回后继。
<!-- /TPL-EDITOR04-RELEASE-20261110 -->


<!-- ARK-CHARACTER-ASSET01-DEPLOY-20261111 -->
## 2026-11-11 私域角色资产 v0.144.0

主源 `428c425739cf63a2cad9f43f092d6b1538c4b023` / BUILD `p9rZvxSRRS7FkgPUwJ5X3`，相容guard `fb2dbdb050a51e6e0e186787501863c181014184` / BUILD `Yxw1jVGLULCDIvK9QgCI7`，两者本次完整构建通过。阶段 `/data/video-api-debugger/release-staging/character-assets-20261111/attempt01`，pair `e32d2e50-4628-4f41-81aa-c1e70049c966`；2026-11-11 08:42:09 UTC保护部署完成，7服务4timer/51公网资源/4匿名401通过，2h视频交付看护保留。

只有 `prisma/migrations/20261111090000_owner_character_assets/migration.sql` 新增CharacterAsset表及2显式索引；自然退出writer、一致备份和原价格保护通过后由锁定helper执行3DDL，不跑全仓migrate deploy，不回旧数据。备用版本与main共享新隐私/历史读取，保留原六个写关闭并关闭第七CHARACTER_ASSET_WRITES_ENABLED。固定恢复：`bash /data/video-api-debugger/release-staging/character-assets-20261111/attempt01/program-recovery.sh /data/video-api-debugger/release-staging/character-assets-20261111/attempt01/release-input.json`，只回程序/配置指针，不恢复新表、账本、媒体或回执；旧79ab不再作为本批回退源。

唯一真实4秒IP任务已成功、本地/公开保存/原片下载及实际20点/冻结0核对；没有浏览器验收。详[原单§10](../tasks/todo/2026-11-11-seedance-private-character-assets.md#10-保护发布与一次实际任务闭环)及[发布摘要](materials/2026-11-11-seedance-private-character-assets/release-summary.json)，已部署，待用户手动验收。
<!-- /ARK-CHARACTER-ASSET01-DEPLOY-20261111 -->

<!-- FUSION-UX15-DEPLOY-20261111 -->
### 2026-11-11 角色融合 UX15 v0.145.0

已部署，待用户手动验收。主源 `b2a4afa63c6c71550287f5a30594b38dfdd0e634` / BUILD `uWJv_QJSKrQaWse2KqXTx`，继承最新 v0.144.2 / `541334e9e2050cdd3cafca3e9489f9c452415efc`；兼容回退 `b0348ffc56734fd97b625287fe0ee147ef427fcf` / v0.145.0+points-pricing-guard.1 / BUILD `aMXonkkV_rnXcd8s9oXHF`，两版均本源完整类型/Next构建通过，9门关闭、reader保留，启动守卫通过。

固定 stage `/data/video-api-debugger/release-staging/fusion-catalog-agent-ux15-20261111/attempt02`；`2026-11-11T12:16:43Z` 公网及54项资源、7服务/4 timer、7匿名401通过，12:17:28Z内外 health200。只新增5表/13索引/18DDL，旧 schema/行保持；一致备份和配置在该私有stage，未还原数据库/改价格/私有策略。程序恢复沿同stage `program-recovery.sh release-input.json`，须先核无后继发布及实际所有者；仅切已构建兼容程序，不删表、不回数据，未实切演练。旧源/旧回退不是新格式下的任意恢复目标。

工程11组、闭环风险、具体证据及手验边界沿[原工单](../tasks/todo/2026-11-08-character-fusion.md#fusion-ux15-release)和[发布摘要](materials/2026-11-08-character-fusion-prototype/implementation/ux15/release-summary.json)。本次无浏览器、真实模型/收费请求、媒体生成或自动功能验收。
<!-- /FUSION-UX15-DEPLOY-20261111 -->

<!-- FUSION-UX16-DEPLOY-20261111 -->
## 角色融合 LLM 真实验收修复 v0.145.3（2026-11-11）

已从实际健康adbc/v0.145.2保护发布 `ffafd6ed1d8fa8c29ad3253d1524c0fd19954930` / v0.145.3 / BUILD `SQZzOAm0j3pGyjlwLTJM7`，资产缩略图上传保留。stage：`/data/video-api-debugger/release-staging/fusion-llm-theme-ux16-20261111/attempt02`；build-resume-exit与cutover-exit均0，完整类型/Next、14组融合工程及必要native/费率检查通过，15:00:40Z公网54资源/8匿名401，15:01:23Z内外健康/7服务/4timer正常且无发布控制器。

兼容guard复用 `bbbcc1f9b6a311de9ea1fa83d5d8c50525615d68` / v0.145.1+points-pricing-guard.1 / BUILD `wFBPdtkUEn_EQ74oygoGx`，证据仍在`fusion-llm-live-ux16-20261111/attempt01`；原精确9门guardBase为90fb/v0.145.1，compiled buildFiles锁保持，未把1452冒原开关对照基源。回退用本stage `program-recovery.sh release-input.json`，只回程序/配置，保持久数据与原请求，不恢复旧数据库。

本批无DDL/schema/依赖/数据格式变更；三项迁移仅只读核形，价格/私有策略/持久链接不变，停旧writer与一致备份已完成。实页验收另有当前账号gpt-6.1-sol真实证据，部署元证自身functionalAcceptance=false仍保持原义；范围、失败与后续重验见[原单UX16](../tasks/todo/2026-11-08-character-fusion.md#fusion-ux16-live-acceptance)，[私有最终工程/发布元证](materials/2026-11-08-character-fusion-prototype/implementation/ux16/followup02/evidence/)。
<!-- /FUSION-UX16-DEPLOY-20261111 -->

<!-- FUSION-UX17-DEPLOY-20261111 -->
## 角色融合常驻文档与口语体型 v0.145.4 / v0.145.5（2026-11-11）

- v0.145.4：`121328db431d6cb492c30e50597bc4a0e666a1a7` / BUILD `XJhNjCBt5grBkc3DeBlIB`，16:17:19Z部署、16:18:28Z健康；stage `/data/video-api-debugger/release-staging/fusion-persistent-documents-ux17-20261111/attempt01`。
- v0.145.5：接续该健康基线，仅助手语义指导词和版本4文件，`d339d3d345b8a6f14984e235f5673f16f02ca9c8` / BUILD `g6h9hDpP96p8vhiBFvM4-`，17:13:53Z部署、17:14:30Z内外health200；stage `/data/video-api-debugger/release-staging/fusion-mario-body-ux17-20261111/attempt01`。构建`sd2-fusion-mario-ux17-build-20261111.service`、发布`sd2-fusion-mario-ux17-release-20261111.service`均exit0/已结束，54资源、8匿名401、7服务/4timer通过。15组融合工程、完整类型/Next、必要native/linked/费率检查通过，原生证据按依赖真实字节复用。

两轮无schema/DDL/依赖/数据格式变化，原迁移仅只读复核，价格和PG私有策略相等；停旧writer、一致数据库保护及配置备份已完成，无自动数据恢复。兼容guard沿原UX16证据`bbbcc1f9b6a311de9ea1fa83d5d8c50525615d68` / `wFBPdtkUEn_EQ74oygoGx`，其精确9门基源仍90fb/v1451，不冒称与最新网页同源构建。

已核定程序恢复入口：1455上述stage的 `bash program-recovery.sh release-input.json`，恢复本轮核定的配置并切换到上述9门关闭的兼容guard（bbbcc1f9），保留当前生产数据/账本/素材/原操作，不还原旧数据库；健康1454产物另行保留，不冒充该脚本的实际目标；运行前须先核本轮控制器已结束和当前实际部署归属，不能覆盖后来的发布。

[原单UX17真实验收](../tasks/todo/2026-11-08-character-fusion.md#fusion-ux17-persistent-documents)另证本轮指定模型/文档功能通过，部署元证的functionalAcceptance=false原义不改。[1454元证](materials/2026-11-08-character-fusion-prototype/implementation/ux17/evidence/)、[1455元证](materials/2026-11-08-character-fusion-prototype/implementation/ux17/followup01/evidence/)只复制批准的JSON，不复制DB、env或配置备份。
<!-- /FUSION-UX17-DEPLOY-20261111 -->
<!-- FUSION-UX18-DEPLOY-20261111 -->
## 角色融合八场景修复 v0.145.6 / v0.145.7 / v0.145.8（2026-11-11）

- v1456：d64f7f2de4bbeae70d0f3c3d38a8ff4c3938a844 / BUILD BSjw9AlpRT5bMEsyDb56O，18:23:43Z部署，18:25:34Z健康；stage `fusion-eight-scenarios-ux18-20261111/attempt01`。源类型/lint/17组融合检查通过，准备包装断言误保15后先终止，停止期间修为17，保原失败与已过证据，通过独立resume控制器接续native/Next与发布。
- v1457：73365e729ef4aef53e1a51edbad0e4faa83e6e1e / BUILD EfBgBXDrhibtZUSVDYvlb，18:59:16Z部署，18:59:24Z健康；stage `fusion-context-ux18-20261111/attempt01`，build/release两控制器exit0。完整类型、改动lint、17组融合、17native/17linked及完整Next通过；54公网资源/8匿名401/7服务/4timer，私有策略/费率相等。S08 UI仍超上下文，不能认功能全部通过。
- v1458候选：2a4d309df在`fusion-pagination-ux18-20261111/attempt01`完整类型发现ES5编译目标不支持Set展开，exit2/包装exit1，未切版；改为等价Array.from后的10435ba8ff03d900b5ce0bc28986ede33efda61a已聚焦提交推送，在`attempt02`独立构建。此时尚未部署/未验，不改旧失败出口或复用失败为成功。

完整stage前缀均`/data/video-api-debugger/release-staging/`。三版只改原助手/动作与工程检查及版本，不改依赖、schema或执行DDL，不回写旧结果或生产数据恢复。兼容guard仍bbbcc1f9b6a311de9ea1fa83d5d8c50525615d68 / wFBPdtkUEn_EQ74oygoGx，精确9门基源90fb/v1451保留；各版program-recovery入口实际切到该关闭新写的guard，保当前数据，不冒称直接切回前一完整功能版。运行恢复须核实际控制器/部署归属，保护后继发布。当前功能证据沿[UX18原单](../tasks/todo/2026-11-08-character-fusion.md#fusion-ux18-eight-scenarios)，发布元证functionalAcceptance=false不改其原义。

1458最终发布：`10435ba8ff03d900b5ce0bc28986ede33efda61a` / BUILD `SIGDvh8jibctVS8D4ja3Y`，2026-11-11T19:20:48.451993Z部署、19:20:49.231779Z健康；stage `/data/video-api-debugger/release-staging/fusion-pagination-ux18-20261111/attempt02`，`sd2-fusion-pagination-ux18-build-20261111-r02.service`及`sd2-fusion-pagination-ux18-release-20261111-r02.service`均exit0/已结束。完整类型0、改动lint0、17组融合0、17native/17linked按依赖字节复用及新鲜费率检查通过、完整Next0；54公网资源/8匿名401/7服务/4timer通过，privatePolicyUnchanged和pricesUnchanged均true。实际程序恢复入口为上述stage的`bash program-recovery.sh release-input.json`，目标仍9门guard，不回数据；健康1457产物另存。元证见[最终1458批准JSON](materials/2026-11-08-character-fusion-prototype/implementation/ux18/followup03/evidence/)。页面指定流程测试正在进行，另由原单验收证据结论，不改发布元证语义。

1459最终发布：`9eecde071f5a6641b35aa3d773749f47b9baeb70` / BUILD `fC_J9bL0UMQn3C-6rqNCm`，2026-11-11T20:12:06.102717Z部署，20:13:37.464918Z健康；stage `/data/video-api-debugger/release-staging/fusion-continuation-ux18-20261111/attempt03`。构建`sd2-fusion-continuation-ux18-build-20261111-r03.service`、发布`sd2-fusion-continuation-ux18-release-20261111-r03.service`均exit0/已结束，完整Linux类型/改动lint/17组融合/完整Next通过，17native及17linked按真实依赖复用；54资源、8匿名401、7服务/4timer、原私有策略/费率相等。仅7文件改动，不改依赖/schema，不执行DDL或历史回填。attempt01仅c773准备未构建，attempt02/a82在类型检查终止；attempt03只修源码类型，发布逻辑无改动，不重命名旧失败证据为成功。本机依赖缺失不冒全类型通过。

当前程序恢复入口为上述1459 stage的`program-recovery.sh release-input.json`，实际目标仍既定兼容guard bbbcc1f9/wFBPdtkUEn_EQ74oygoGx，保当前数据，不是切回1458；健康1458产物单独保留。实际执行前核当前部署及控制器归属，不能覆盖后来的发布。[1459批准元证](materials/2026-11-08-character-fusion-prototype/implementation/ux18/followup06/evidence/)，功能复测另由UX18原单收口证据确认。

UX18最终指定功能验收另证通过：8原句/32条、5续聊及视图/刷新；scope、失败修复和未验边界见原单最终收口及私有final-closure-assertions。此结论不改各次发布元证的functionalAcceptance=false。
<!-- /FUSION-UX18-DEPLOY-20261111 -->

<!-- FUSION-UX20-DEPLOY-20261111 -->
## 角色融合对话工作台 v0.146.0（2026-11-11）

已部署，待用户手动验收。主源 `299b233059d5cb0eb3535c0156f339e4ea0a6fcb` / BUILD `3bx2WwtUhmnJqcUOd8sp8`，完整继承实发v0.145.9/9eec。新同源相容保护版 `432d731391f74f3d68e05e56533d53bcf715bad0` / `0.146.0+points-pricing-guard.1` / BUILD `hef-UaX18nry02e07nlE0`，保新版JSON reader/元信息与双原号接续、关闭既有9门。

stage `/data/video-api-debugger/release-staging/fusion-workbench-ux20-20261111/attempt01`；build控制器 `sd2-fusion-workbench-ux20-build-20261111.service`、release控制器 `sd2-fusion-workbench-ux20-release-20261111.service` 均exit0/已结束。两版各自完整类型/Next、主版目标lint与26组真实隔离SQLite通过，guard新鲜原生/关联/费率/reader和精确源差量已验。22:28:56.924723Z公网54资源/10匿名401，22:30:42.964598Z内外health200、7服务/4timer正常，无发布控制器。

旧writer自然退出/排尽、无强杀，一致数据库备份与配置保本stage，未执行DDL、生产回填/数据恢复、改价或改PG私有策略。新格式仅在后续正常业务编辑产生，不批改旧must/candidates或旧正文。两版源码已分别推送既有任务分支及 `codex/fusion-ux20-guard-20261111`。

恢复入口：`bash /data/video-api-debugger/release-staging/fusion-workbench-ux20-20261111/attempt01/program-recovery.sh /data/video-api-debugger/release-staging/fusion-workbench-ux20-20261111/attempt01/release-input.json`。同入口加 `--verify-only` 仅做只读核验，本次已通过，未实切恢复。真实恢复只切程序/配置到上述新保护版，保当前DB/账本/文件/回执，不依赖损坏主候选源码；先核无后继发布，旧bbbcc/1459不作新版开放写恢复目标。

本轮无浏览器/真实模型或媒体生成，部署元证 `functionalAcceptance=false` 保原义。实际语言理解、界面/触控及A01–A13待用户手验；源工程不冒真实模型验收。[原单UX20实施与交付](../tasks/todo/2026-11-08-character-fusion.md#fusion-ux20-implementation)，[15份批准JSON](materials/2026-11-08-character-fusion-prototype/implementation/ux20/evidence/)。未导出DB/env/配置备份，原正式根脏改保留。
<!-- /FUSION-UX20-DEPLOY-20261111 -->

## 更新插件下载目录

维护入口与动画抠底 ZIP 沿用同一个发布机和账号。网页每次加载时读取 `/data/sd2-ext/plugin-downloads.json`。内部账号登录后可见条目。

1. 新增或换包时，按原 ZIP 发布流程把已校验的文件放到 `/data/sd2-ext/mj/skills/`。换包使用新的版本文件名，便于恢复上一版。
2. 复制当前 `/data/sd2-ext/plugin-downloads.json`，保留一份原文件用于回退。在副本里新增或编辑条目，`zip` 填文件名，更新时保留 `id`。下架时从副本移除条目，允许清单为 `[]`。字段示例见[动画抠底首条清单](../ops/plugin-downloads.initial.json)。
3. 在当前 SD2 正式工作目录，以原 ZIP 发布账号执行 `node --import tsx ops/publish-plugin-downloads.ts <清单副本路径>`。命令验证条目与 ZIP 后原子替换清单。刷新[插件下载页](https://sd2.youdooart.com/tools/chrome-extension)即可看到变更。需要回退时用同一命令重新发布原先保存的清单。

下架移除页面入口，已发出的 ZIP 直链仍可访问。需要撤销直链时，沿原 ZIP 发布流程处理文件。生产桥的正式版和安装包继续由生产桥签名发布流程维护。
