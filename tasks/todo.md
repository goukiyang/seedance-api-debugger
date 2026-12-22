## [站内生图工具统一接入](todo/2026-12-22-image-tool-api-unification.md)

全站入口已核，FormLab个人Key同步生图与assets/generate旁路已统一站内公共服务；UI报价修订和Youdooart误导提示已补。0.179.7工程检查通过，保并行3D修复，主备构建准备中。允许工具薄适配，不要求同URL或成员Key；旧未知与非生图保持，功能待用户手验。

## 全站生图失败原因与待核对反馈

[全站生图逐张反馈原单](todo/2026-10-22-image-error-recording-fix.md#image-feedback-20261222)。v0.179.5 / `25509bb39` 已无感部署并完成主备交接；造境、画布、FormLab、Youdooart修复与逐张回放有证，角色/故事已发布页面复测通过。主备原prebuild、完整构建及类型通过，四timer已恢复。有效成员Key、真实新付费生成和结算未测；FormLab原同步接口无原号查询，原23379c1b仍524未知、无图。

## [造境 KV 接入](todo/2026-12-22-zaojing-kv.md)

[R06 B 组合创作规划](todo/2026-12-22-zaojing-kv.md#kv-b-r06) · 2026-12-23 已选 B，基于正式 v0.179.7 建独立分支。构图、角色参考、标题可分别锁定，先做组合预览，再接本人保存和既有生图链路。当前仅规划，未实施、未发布。[设计原件](../docs/materials/index.md#kv-b-r06)

[B 方案任务清单](todo/2026-12-22-zaojing-kv.md#kv-b-tasks) · B1–B4 共 15 项，当前 0 项实施。下一步 B1.1–B1.3，先验证锁定角色和标题、连续换构图、一步撤销。[风险与恢复验收](todo/2026-12-22-zaojing-kv.md#kv-b-audit)已补入原任务，离线原型发现套用覆盖、刷新丢组合和全锁提示滞后三处差异。

初版已部署，预览、草稿、素材、识别和套图导出及三项局部修复已实测。本轮 v0.179.5 已部署原稿逐张状态和正确原图序号，14项候选页面回放有证，部署后受保护脚本与源码一致。原23379c1b上游524未交付，单笔0.6冻结未结算；不重发、改账或伪称自动恢复。详原工单和全站逐张反馈入口。

## [游戏音效库](todo/2026-12-21-sound-library.md)

搬砖已读通共享，接入目录搜索、试听和免费自动审批。

## Customer API 视频超分与交付状态修复

- [原工单](todo/2026-12-14-customer-video-enhance.md)承接私有原片临时链接、生成页重复刷新、内部客户 API 超分创建三项，按同批发布验收。

## 资产视频复用输入

资产详情点「复用输入」直接进入生成页的独立草稿。一次性跳转凭据与新工作区绑定，原页的输入、待确认回执和生成记录仍可在原处恢复。新草稿沿现有权限核对回填提示词、可访问参考素材及生成参数。刷新保留新草稿，切换普通/IP线路沿用同一工作区。生成仍由用户主动点击。

## 我家小猫 API 修复

图片共用 Key 鉴权误拒已修并通过隔离检查，smart_mesh 文档已补。3D 四原单共370点预留保持，待搬砖执行器证据；收费 GLB 自测未执行。见[本轮工单](todo/2026-12-12-cat-api-repair.md)。

## 超分成片的原片创建者取件权限

两条历史订单已补共同取件授权并回读。0.162.1 已正式部署，隔离鉴权通过，待邱永恒本人下载验收。见[工单](todo/2026-12-11-upscale-creator-download.md)。

## 生成页最近任务筛选

候选 `codex/generate-task-filters` 已对齐正式站 0.162.1，包含 B 版分段筛选、终态、对账、超分下载与下单 API 校验错误。验收和叠加边界见[工单](todo/2026-12-11-generate-task-filters.md)。

## 私有参考图签名链接 A3（候选准备，未部署）

已merge线上0.161.1 / `de2e856f`，分支 `codex/reference-signed-url-20261211`，保留双方254个bridge条目。服务器独立staging以gouki身份完成Linux tsc和7个目标脚本；前轮SSH/类型检查缺口已补齐。官方北京Ark/IP使用私有短链，未验证中转站仍等比压缩且完整请求≤8MB。新guard沿实机9c9d388d血缘保留9项限制，候选准入/包位置见[补工单记录](todo/2026-12-11-参考图私有签名链接-A3.md#补工单对齐01611并补齐linux检查)；未发版、不收费生成。

## 视频卡单与反馈闭环候选

第二轮已接到线上 `ec7a46f0`（0.158.0），分支 `codex/video-confirmation-closure-20261210-v3`；收紧自动退点并纳入交付重试耗尽。只读18单预演为3单可接回、15单待确认、退点0。完整构建、类型检查及162项测试通过，未部署。最终发布门日志随候选包交付，见[第二轮记录](todo/2026-12-10-卡单与反馈闭环根治工单.md#第二轮候选收紧自动判定与交付负责程序)。

## MODEL3D-API01 成员 3D API（B 方案，未发布）

隔离八项测试、浏览器预览/下载及 Mac 演练联调通过；未发布，保留 Linux 与对方异常回报缺口。分支、边界与剩余风险见[原工单](todo/2026-12-10-model3d-member-api.md#本次实施记录b-方案)。

## 资产管理的作品分享开关

已补选中多件后的分享入口，并去掉资产管理的原始文件名。发布和手验见[工单](todo/2026-12-05-asset-share-toggle.md#多选分享与去掉文件名)。

## 作品广场重做

分支 `codex/works-plaza-rebuild-20261204`。附录界面、可见范围、推荐快照和旧预览补跑见[原工单](todo/2026-12-04-works-plaza-rebuild.md#实施记录)。作者软上限与补充验收见[补充工单 1](todo/2026-12-04-works-plaza-rebuild.md#补充工单-1--作者软上限)。按作者轮流补位见[补充工单 2](todo/2026-12-04-works-plaza-rebuild.md#补充工单-2--按作者轮流补位)。本轮只交付分支，发布与历史作品补开由用户另行决定。

<!-- SEAMLESS01-20261112 -->
## SEAMLESS01 默认无感发布（v0.148.13补发已上线，自动流程已固化）

R03已补发作品广场视频一键参考和普通视频待确认/原号恢复，继承多视图AI整理修复：55feb1a13 / v0.148.13 / BUILD I3oEN80S2VNYtT5MwMdaP；8阶段/7正式角色/双域各63资源已核，价格与策略保持，功能待用户手验。各任务完成后由各自会话连续无感发布，本次仅补此前漏发；当前默认1.1.1精确相容引擎与失败原证见[原单§7](todo/2026-11-12-seamless-default-release.md#7-r03-补发前面完成但未上线的改动)。

应用2c338614/v0.148.11/BUILD F0nHdqbVfbkJgcJk-cptg已完成7角色交接、临时服务自然退役及原timer恢复，当前/上一版/guard资源可达，权限/价格/数据/原号保持；功能待用户手验。发布引擎1.1.1已安装，70871af64已推，默认入口自动等待并接续，只核SD2自己的后端连接，不因共享Nginx其它站点长连接停住，不操作ArtReview。26项Linux、4组内核命名空间、4类CLI子进程检查通过；最终交接218探测全200，早先等待阶段16次HTTP0超时待核。旧任务分支先聚焦合入当前默认发布实现；完整证据/失败历史/手验边界见[原单§6](todo/2026-11-12-seamless-default-release.md#6-r02-实际发布与默认流程固化)。
<!-- /SEAMLESS01-20261112 -->

<!-- FB-PULL-20261112 -->
## FB-PULL-20261112 Ark传图与安全错误留存（已部署，待用户手验）

已于11:05:20Z保护部署a4bcc443/v0.148.4/BUILD z1Zk5c2dmIDvI36EaZNq6，11:06:29Z七服务健康，待用户手验。Ark普通图及必要尺寸准备按既有权限读原件、使用自身builder核大小/格式并保序，asset://保持；安全诊断进入现有JSON、真实HTTP与后台可见错误文字。8文件聚焦提交推送核远端；9组隔离模拟/20源码hash、完整Linux types/lint/Next、34原生/关联4刷新30复用及fresh计价通过，59资源/10匿名401/四timer/build0/cutover0。原图/权限/旧请求/账务/反馈状态和2h看护保持，无DDL、数据恢复、真上传/生成或浏览器功能验收；相容恢复只回程序/config。详本机私有[原工单](todo/2026-11-12-feedback-submit-rootcause.md)ARK-REFERENCE-TRANSPORT01及[发布摘要](../docs/materials/2026-11-12-feedback-rootcause/ark-reference-transport-release-summary.json)。

提交等待另案：133.768秒整体创建交换与同步等待已确认，后续原任务成功；新增54次状态读取只能证明客户端继续请求，缺回执后渲染事件，永久转圈及UI已恢复均未确认。本轮只读续查，不改未证状态机、不重发/再次退款。原图字节大小/SHA吻合仅证存在与同字节，不冒内容合法或供应商400唯一原因。工程模拟/构建与部署不代用户手动功能验收。

REGRESSION-ORIGIN01溯源：已定位001524「外部模板开放」随v1470收紧本站原件匿名读取，但普通/IP消费者未同步，先后漏接导致v1481只修普通、v1484再修IP；8项实际前后函数合成重放证明旧204→新404。超分追到614630精确计价与prepare源信息漏接；裁片、IP提示词组限制和300秒看护均有更早提交来源，不能全算这两天新增。现源码修复指纹未被覆盖。新增同因残留为H3匿名首尾帧/视频音频裸URL及普通未知尺寸准备；79本站视频中一份原件存在且匿名HEAD404，尚未关联新失败；1906本站图片未命中尺寸残留条件。未改应用/业务/账务或发模型请求，详细依据、边界及后续限定见同一私有原单REGRESSION-ORIGIN01，新风险D-20261112-PRIVATE-MEDIA-CONSUMERS。

REGRESSION-ORIGIN02继续追溯：实际同址切版前完整/短200、切版后404已对照；早期3条供应商下载超时不归稍后权限改动。普通修复后16条新任务已完成；火山修复后截至12:25无新提交，仍待手验。23条当日火山InvalidParameter均为普通四图，无私域角色/提示词组，不能错归新增角色能力。另确认3e36普通202待确认合同未被生成页IP旧判断识别，实际源码表达式回放有证，未冒永久转圈根因或改状态机；H3配置开但无30天任务、参考视频历史确有使用。12项线上源SHA核同；默认/专项检查盲点及Nginx临时目录副作用边界详同一私有原单，新状态消费者残留D-20261112-ORDINARY-UNKNOWN-UI。无应用修改、线上写入、旧任务重发或收费。

REGRESSION-ORIGIN03追到10月18日：80d5图片结果发布将verified-uploads接成软链接，上传helper父子字节未变却因布局拒绝503，视频参考共用该链；ef7aac73同次安全整改既强制单连接、又新增缺tx的视频事务报价，历史原生5010ms/P2028对照已证。cff99项目删除预览让GET逐项目开写事务，项目/共享DB超时有证，但单条视频持锁归因未闭合。2278创作恢复缺陷另列直接视频改造，不混作外部模块。历史修复与原请求边界保留，5项当前运行源hash核同；新核Git/6原证及2份私有JSON详同一原单ORIGIN03。无新生成/上传/函数重放、应用修改或部署，未新增已证当前缺陷。

REGRESSION-ORIGIN04前推至9月：主历史181条、全部当前本地refs222条（非上线次数）已筛查。9/21生图A1–A6发布后uploads/videos脱离持久盘、storage缺失，视频生成页参考图404；9/23发布再覆盖上传软链造成EACCES，恢复原目录后真实上传200。已补门禁的preflight在两版同SHA，仍复发；缺实际发布命令，不能断言哪个执行步骤漏检。9月初无原号报错、2.5比例拒绝、下载反馈、缩略图修复与已撤回目录候选分别归类，不并为同因。12份历史Git对象/3份额外记录及6份私有JSON详原单ORIGIN04；未改应用、旧请求、账务或部署，未新增已证当前未修缺陷。

STABILITY-PLAN01研究/建议已完成、未实施：22项一手资料区分RFC9110/9457与W3C正式标准、SRE/DORA及发布/异步实践、社区工具。建议沿现有视频边界先核闭普通待确认/剩余素材入口，再固定实际运行目录、tx贯穿与相关最小工程证据，最后按耗时评估耐久异步提交；复用已有队列/原号/发布机制。ESLint/依赖规则、Pact、Playwright及OpenTelemetry均列适用限制，模拟不冒真实供应商，前端灰度不隔离共享DB/ACL。7工作包/完成条件、权限/旧账/回退与用户手验边界详同一原单STABILITY-PLAN01；本轮仅资料与方案记录，无工具安装、应用改动、测试或生产操作。

CCCC-DEBATE01已完成两轮实际Claude Code只读交锋，canonical wrapper均0、d66f77a源及轮内Git状态未变。修订建议首批3包：普通待确认状态/可见恢复→当前实际发布入口/目录形态→活跃素材路径限定核修；异步提前评估但本批不切流，H3/未触发尺寸分支后置。已纠正“原号全丢/永久转圈已证”、把历史脚本当当前入口、全局改公网bool及仅缩短认领窗口等过强判断；实际intent回执/CAS和目录ACL分支经主控核对。原始卡片、反方、主控回应与审计9原件/摘要沿同一私有目录cccc-debate01，详原单同节。仅单次进程代理修正后恢复咨询，未改全局配置、应用、权限、旧任务或账务；方案未实施，功能仍手验。

CC-DISCUSS01按用户新要求完成两轮真实Claude Code共同讨论（wrapper均0），建议沿现有最小核修继续，再分开视频执行/版本发布，保单一账务/权限/数据权威，暂不拆库；首次发送异步单独切流。纠正图片停即全停/任何发版必断POST等过强判断，现有finalize/delivery模板与真实运行关系待核，oneshot证据和状态差异已明确。完整背景、10份原件/2审计/16源码指纹和最终阶段建议保同一私有原单CC-DISCUSS01及cc-discuss01/；只讨论记录，未改应用、测试、生产或上线，未把建议当功能通过。

STAB01首批已随统一无感版本v0.148.13部署（55feb1a13/I3oEN80S2VNYtT5MwMdaP，2026-11-13T05:07:38Z），待用户手验。最终纯客户端5文件保普通/IP待核原key/GET恢复并区分重试等待；31项真实回调工程、完整候选types/Next/lint及34 native/linked（7刷新27复用）通过，双域各63资源SHA/401与7角色同源正常。价格/私密策略/旧原号/原图和2h看护保持，无DDL、回业务数据或真生成/浏览器验收；独立执行与长期转圈细因仍按原单STAB01接续。实际源为55feb统一候选，不是本分支暂拟b1da。

STAB02已无感部署v0.148.15（829c8b013/xfnEuRxzRTuT120krmFTx），待用户手验。已证本地任务先入库、创建HTTP仍等上游而页面仅转圈；新增10秒一次原号只读查询/原任务入口、提交中禁结束准备与阶段标记。12+31工程、完整候选构建、34 native/linked（2刷新32复用）、双域目标JS与7角色通过，3旧未知行及价格保护保持；无重发旧任务/改账/DB恢复。外层旧检查名单失败原件及限定接续0保留。成功响应后永久转圈仍缺原事件；Web首次发送、image重试宿主与角色发布隔离仍待成套交接，未启用旧扫描器，详同一原单STAB02。
<!-- /FB-PULL-20261112 -->

<!-- ARK-CHARACTER-ASSET01-20261111 -->
## ARK-CHARACTER-ASSET01 私域角色资产与红框管理入口（已部署，待用户手验）

已部署v0.144.0 / `428c425739cf63a2cad9f43f092d6b1538c4b023` / BUILD `p9rZvxSRRS7FkgPUwJ5X3`，08:42:09Z收口。红框角色资产管理、有序图片/角色引用、显式切IP、草稿/版本/历史/隐私与报价受理链落地；18组主链、23组读取鉴权模拟及15项客户端断言通过，main/新相容guard完整构建通过。7服务4timer、51资源、4匿名401；一致备份后仅新增CharacterAsset表，原数据/价格/2h看护保留，只回程序不回数据。唯一真实4秒任务 `cmwbvf30t0009ulv9d99occnn` 已succeeded并完成本地/公开保存和原片下载，实际20点、冻结0、上游仅创建1次。2.5和替换ID为模拟覆盖，无额外收费；未核查供应商管理Active。界面/手机和成片效果待用户手验。见[原单§9–10](todo/2026-11-11-seedance-private-character-assets.md#10-保护发布与一次实际任务闭环)，无新增任务外问题。
提示词组急修已于2026-11-11T10:35:49Z部署v0.144.1（56ab5da0／AKcfrbYiND6eQc9UsrHtn），普通/IP及2.5固定入口、选组保留和实际编译链已接通；双完整Next/types/lint、主18/真实guard reader5、计价及公网51资源/4匿名401/7服务4timer通过，仍待用户手验。原两次工程失败保留、resume03及切版0；精确Ark发送配置已生效，无新DDL/收费/浏览器，详[原单§13](todo/2026-11-11-seedance-private-character-assets.md#13-提示词组固定可用与-25--ip-创建链修复2026-11-11)。按图下拉选择已于10:59:21Z单独部署v0.144.2（541334e9／ZD2wem-SWZ1sVQdXyUkkt），保留PG修复；完整Next/types/lint、计价及51资源/4匿名401/7服务4timer通过，36目标策略/价格/2h看护保持，无新DDL/收费/浏览器，仍待用户手验；详[原单§12](todo/2026-11-11-seedance-private-character-assets.md#12-下拉按角色缩略图直接选用2026-11-11)。
新增/编辑角色直接上传缩略图已实现，12项临时SQLite/实际回调工程及窄types/lint通过；上传/准备分开恢复，保存才绑定，生成输入与原图保持。已继承健康1451并于纽约09:36:37（14:36:37Z）部署v0.145.2（adbc4587／U1Vfw8JndDHcOREZCUOex），完整types/lint/Next、12项本源工程、计价及54资源/8匿名401/7服务4timer/health通过；复用实际九门guard，策略/价格/数据/2h看护保持，无新DDL/真实上传/收费/浏览器，实际功能仍待用户手验，详[原单§14](todo/2026-11-11-seedance-private-character-assets.md#14-角色缩略图直接上传2026-11-11)。
2026-11-12 LEGACY-THUMB-REPAIR16已部署v0.148.1／8f73f25a7a6a83c461178f9097258ca7f507c1b5／rux_lj-5WkdLdQBnvZK3B，08:37:42Z发布、08:38:40Z健康。旧裁片按同一授权原件完整派生/不重传，普通Seedance私图直传漏接及未知中文状态已修；20工程/22源SHA、完整types/lint/Next、34记录25复用9刷新、fresh计价、6启动/7服务4timer/54资源/12匿名401通过。原图/数据/价格/私密36目标与2h保持，无新DDL/真实上传/收费/浏览器，仍待用户手验。详[原单§16](todo/2026-11-11-seedance-private-character-assets.md#16-旧缩略图完整显示修复与提交未知排查2026-11-12)及发布摘要；§15只读原根因仍保留。
风险/未闭环：两旧unknown各135冻结，无上游ID，原key各查一次仍空回执，未退款重发，待供应商核对受理与费用；首读仍受源站速度影响。十门guard673052/tX6原成品保留，仅回程序/config不回业务数据；后继须鲜核并继承本轮健康8f73，不用旧355或同号覆盖。新增非阻断媒体错误文案已记D-20261112-MEDIA-ERROR-COPY。
<!-- /ARK-CHARACTER-ASSET01-20261111 -->

## ASSET-ENHANCE01 恢复资产页视频悬停超分入口

超分无卡旧门槛及旧提交链原因已定位；四文件最小修复及Linux类型/lint检查通过，待前序4健康后继承构建部署。复用现有v2超分与原资产标准版key，保权限/费用/原请求；下载诉求已按用户新指令撤回，未收费生成，功能用户手验。详[原单](todo/2026-11-09-assets-enhance-hover.md)。

<!-- FUSION-MODEL01-TODO-20261109 -->
## 角色融合模型设置与清单清除（v0.139.5已部署，待手验）

页面设置增加API模型下拉/相邻更新，按账号记住并用于卡片对话和英文补齐，费率关闭项隐藏。清单清除首次原位变确认，二次清本次清单，失焦/Esc取消，规则/模型/对话/配方保留。实际6326c2cc1b72fa6d3b39eca26d56114bff3b6a03 / BUILD AoNdyzGsO1MEBluVeppM3继承139.4，11:06:41Z健康。原6场景及差量UI检查复用、完整原生/计价/Next/types/lint和7服务4timer/35资源/2匿名401通过，674原guard复用；无DDL/改价/数据还原、真实文字/视频/模型调用或旧待核重发，HD control仍active。界面及实际AI待用户手验。本轮未新增范围外问题。[原单MODEL01](todo/2026-11-08-character-fusion.md#model01-页面设置选择api模型2026-11-09)。
<!-- /FUSION-MODEL01-TODO-20261109 -->

<!-- CLAIM-SIDEBAR01-20261109 -->
## CLAIM-SIDEBAR01 领取积分页统一侧栏（本地检查通过，待构建发布）

精确 `/points/claim` 接原广场 `WorkspaceSidebar/AppShell`，账户菜单补领取入口和当前项，保折叠/手机/账号记忆；未改领取/API/金额/截止/防重复/账本。项目AGENTS原导航章节补后续统一复用规则，不自动迁移无关旧页。导航先红后绿、完整tsc/两文件lint及本树CodeGraph同步/查询通过。139.3未发布，已承接ed1、4024和34bf夹具类型修正，真实Next ambient/原ES5定向类型通过；唯一139.4/attempt03构建发布，执行基线978/139.2，B01输入变动实际补8checks，674原成品复用。尚未部署，真实效果用户手验。详[原领取单](todo/2026-11-08-credit-claim-page.md#claim-sidebar01-领取页复用广场侧栏)，本轮未新增范围外问题。
<!-- /CLAIM-SIDEBAR01-20261109 -->

<!-- ARCH-AUDIT01-20261108 -->
## ARCH-AUDIT01 共享基础设施结构整改（已部署，待用户手验）

[完整清单§9](todo/2026-11-08-shared-resource-architecture-audit.md#9-统一发布闭环2026-11-08当地--utc-11月9日)：A01–A11已统一部署v0.139.2 / 9784618d14106dcbe77c7e960b9d896f26234b95 / BUILD 2XhgF8s3POHaZvOTAlE6y，2026-11-09T07:26:09Z健康收口。共同SDK/初始化、显示及报价只读、依赖失效/定向权限与索引、收藏批量投影、报价生命周期/计价故障域、请求关联及预览只读共同落地。完整原生16核心/16关联、30计价、Next/types/lint通过；7服务4timer、58资源、6匿名401、170模块worker同源；无DDL或改价，数据备份及674相容guard/仅程序恢复入口保留。原失败证据保留，无浏览器/收费测试。收藏O(N)、不可归属legacy保守拒绝及首用码短初始化明确保留；B01报表/B02容量/B03高清一秒及原件仍缺证，不冒总目标已达标。
<!-- /ARCH-AUDIT01-20261108 -->

<!-- STUDIO-READ-LOCK01-20261108 -->
## STUDIO-READ-LOCK01 生图模块长时间读取

已部署v0.138.3 / 2239a1eaaa8e91bf53cb7e6f18a99a4c5a1cb1ed / BUILD rn8XdBxbJp9LDnH00cgyr，23:14:57Z收口。实际worker依赖创建两应用SDK，单CPU共享引擎却按client分别排队，引起约10秒COMMIT饥饿；改原native入口的进程共享FIFO，保正文、原号、权限与费用。真实依赖图合成5020ms/P1008→59.95ms双成功；生产约8分钟84事务全成功，提交最慢5.8ms；revision首60秒最慢10.15s→0.427s（21/28次均保留），暖读3次97–102ms。首次3次仍有1.74秒及同段2.45秒报价，另登后续，不冒全流程1秒。完整原生/计价/Next/types/lint与发布检查通过，无DDL/费率/CPU预算变化，界面待用户手验。详[原单](todo/2026-11-08-studio-module-read-latency.md)；138.2工程已过而性能未过的否决证据保留。
<!-- /STUDIO-READ-LOCK01-20261108 -->

<!-- HD-DISPLAY-LABEL01-20261108 -->
## 大图高清／原图标识（已部署，待用户手验）

v0.138.1 / e8ef6eabf147b58999073c58977ee970ac080bb1 / BUILD kbIXWCclwPsqKnmEk3Hcu 已于2026-11-08T21:04:53Z健康收口。大图与双图对比按实际画面常显高清、原图或轻量预览；不提前把加载目标当已显示。完整候选内置门与Next/types/lint、6启动门、7服务4timer、48资源及3匿名401通过；原件/权限/费用不变，无DDL或付费生成，功能待手验，1秒目标不冒完成。详[原单](todo/2026-11-02-hd-delivery-stability.md#hd-display-label01-大图实际显示类型常显2026-11-08)。本轮未新增范围外问题。
<!-- /HD-DISPLAY-LABEL01-20261108 -->

<!-- WORKS-REC03-PUBLIC-20261109 -->
## WORKS-REC03 精选与真实复用推荐（已部署，待用户手验）

用户已批准：默认推荐，管理员精选、作者提交限量新作，其他同事近30天成功复用才自动入选；按人数/作者分散排序、同批去重，新作独立限4件。保全部成品、原权限与账本，不代选历史精选、不发奖励。已由前序v0.139.0/139.1发布，本次v0.139.2继续继承对应源码与原迁移证据，无重跑DDL；功能仍待用户手验。详[原合同](todo/2026-11-02-team-works-implementation.md#works-rec03-精选与真实复用推荐2026-11-08-用户批准推进)，界面/多人仍用户手验。
**WORKS-AUTO01（2026-11-09）**：自动限量新作曝光＋一键参考后图片/视频成功产出的推荐归因已实现、聚焦推送并保护部署v0.140.0（源3c660ec24 / BUILD nOkZjjM7FnbrDLJisYnEe）。保原权限、无额外操作、页面只读后台结果；封面ready、停止不复活、真实受理冻结与成功幂等归因接通。17组native＋16组linked覆盖（无变原证复用，仅重跑1失败恢复夹具）、30组计价及完整构建含type/lint通过；公网49资源/4匿名401、7服务健康/4timer、6启动检查通过，无DDL/历史覆盖，价格和原数据链接不变。后台只读已见自动曝光5条，未模拟用户操作或生成；已部署，待用户手动验收。详[原单WORKS-AUTO01](todo/2026-11-02-team-works-implementation.md#works-auto01自动曝光与一键参考成功归因2026-11-09-用户授权实施)。
<!-- /WORKS-REC03-PUBLIC-20261109 -->

<!-- WORKS-REC02-PUBLIC-20261108 -->
## WORKS-REC02 全员预计算推荐（已部署，待用户手验）

v0.137.0／应用9207ebe0ce48a7605011b55d16282394941e24c3／BUILD _Sz4vFnV4E2oNSCz6S9zg，2026-11-08T19:25:47Z健康收口。真实加减分、12进入/低于8退出、按原权限的内部飞书全员后台结果与「推荐」筛选已接通；页面不重放历史、不启动算分。隔离13组Works、40项HD、最终完整原生/计价/Next含types/lint、6启动门、7服务4timer、33资源字节/2登录307及GET3/POST2匿名401有证，无浏览器或模型验收。三派生表+7显式索引和SQLite自动内部表成功增加，旧schema/行及价格不改；首次对象检查漏计内部表已事务撤销并程序恢复，第二次只修预期集合后复用同一主/guard成品原时间续发，未回业务数据。后台未开页已推进，历史逐批处理，当前记录尚无达标，不补造分数。功能/界面/多人手感待用户手验；CodeGraph本树准备/查询超时，已定向源码复核。详[实现记录](todo/2026-11-02-team-works-implementation.md#works-rec02-background-recommendation-for-internal-feishu-users-2026-11-08)及正式根原单§18；本轮未新增范围外问题。
<!-- /WORKS-REC02-PUBLIC-20261108 -->

<!-- WORKS-RECOMMENDATION-AUDIT-PUBLIC-20261108 -->
## 作品评分推荐现状核验

2026-11-08以实际v0.135.9源码及query_only聚合核实：广场入口已对有效内部飞书身份开放，逐作品权限独立；评分仅原账号+8持续试算，完整真实加减分、多观众与推荐展示尚未完成，不能将开关或数学回放当自动推荐上线。全部作品沿原完成/权限收录。本次未修改代码、数据、曝光或门槛，详细原单§18.8和私有聚合记录保留正式工作区；未新增范围外问题。
<!-- /WORKS-RECOMMENDATION-AUDIT-PUBLIC-20261108 -->

<!-- HOME-PROJECT-HEIGHT01-PUBLIC-20261107 -->
## HOME-PROJECT-HEIGHT01 最近项目限高

已部署v0.134.24，待用户手动验收。应用74b6f09d1／BUILD -kbbpJwQu6tLhRpQH2wRj，于洛杉矶2026-11-07 11:45收口；仅一份首页CSS和三版本文件。最近项目保持单排，卡片高112px/宽最多280px、封面80px，单项目不铺满，手机横向浏览；标题/时间/原入口保留，骨架同高。CSS解析、完整工程/计价/Next含类型、启动/服务、实际CSS公网字节与健康通过；原guard及23刷新证据复用，无价格/权限/数据变化或回退。详细原单§28.1与原证留正式工作区私有，本轮未新增范围外问题。
<!-- /HOME-PROJECT-HEIGHT01-PUBLIC-20261107 -->
<!-- CREDIT-CLAIM01-20261108 -->
## CREDIT-CLAIM01 可配置积分领取页

[原单](todo/2026-11-08-credit-claim-page.md)：用户点击领取，管理员设每人积分、北京时间起止、适用账号和启停；每账号每活动一次。复用原余额/流水及PlatformSetting唯一回执，无DDL、不自动建活动或赠分。页面/API已实现，17组当前schema隔离工程及类型检查通过（含重复并发、精度、禁用/过期、版本冲突和失败整笔回滚）；最终构建、提交推送及后继保护部署进行中。功能待用户手验，不测试生产发放。
<!-- /CREDIT-CLAIM01-20261108 -->

<!-- BR-DIAG01-20261108 -->
## BR-DIAG01 生产桥诊断修复

[原单](todo/2026-11-08-bridge-diag-rootcause.md)：网站0.134.30候选，继承实际0.134.29。上传票据按原键/nonce有界恢复，持续繁忙返回清楚503；16项隔离工程通过，完整构建与上线待完成。扩展修复独立交付0.6.25；不混用版本，不改schema或生产数据。
<!-- /BR-DIAG01-20261108 -->

<!-- HOME-WORKS01-PUBLIC-20261107 -->
## HOME-WORKS01 创作首页与广场合并

已部署v0.134.23，待用户手动验收。应用2ddbb25ef／BUILD ZaMxo4ZN_eimZIG1Y7FXy，于洛杉矶2026-11-07 11:12公网收口，完整继承22。收藏模板首次默认折叠并记账号选择，下方展示作品广场；可见列表30秒限频读取及焦点/联网恢复，保深读页、筛选和返回位置；首页刷新保原内容不先清空。旧入口保留，侧栏与顶部合并为创作首页。9组定向工程、最终原生/计价/Next含types/lint、6启动门、7服务4timer、公网页面及实际Home/Works/CSS字节、匿名401与健康通过；原guard及原时间复用，无数据/价格/权限变化或收费/浏览器验收。本轮无新增范围外问题；详细工单§28与原证留正式工作区私有，本条仅公开摘要。
<!-- /HOME-WORKS01-PUBLIC-20261107 -->

<!-- WORKSPACE-SIDEBAR-PAGES-PUBLIC-20261105 -->
## SIDEBAR-SCROLL01 五组页面侧栏统一

项目、任务、图集（各含详情）、用量/费率、资料/通知/帮助共11个路由形态统一使用作品广场侧栏，保留原入口，详情归父菜单高亮，按账号恢复筛选、分页和返回位置；已有显式锚点优先。v0.134.2／e3e4ecb11／BUILD aJIZXag_3dseg9EJD9pjB于2026-11-06T07:13:52Z保护部署，待用户手动验收。完整原生/价格/Next含types/lint、6启动检查、7服务4timer、16页面资源与侧栏JS/CSS公网字节、3匿名401及健康检查通过；guard沿原成功证据复用，无数据迁移或还原。原失败及一项工程夹具待核线索保留正式工作区私有记录。本条仅公开摘要，详细决策仍在原作品广场工单§27.1。
<!-- /WORKSPACE-SIDEBAR-PAGES-PUBLIC-20261105 -->
<!-- VIDEO-SUBMIT01-20261106 -->
## VIDEO-SUBMIT01 视频生成按钮置灰（2026-11-06）

用户明确反馈按钮无法点击，非费用问题。实际线上8b6c49f/v0.134.7；截图239.1点符合现价，禁用条件不含金额/余额判断。已确认一个反馈缺陷：普通生成将creation.loading/error标成外部原因，GenerationComposer却刻意返回message:null/tone:ok，同时保持禁用；已有原因和重读入口在提交栏下方，截图不可见。已删除这个仅用于隐藏原因的父子prop，复用原状态行显示真实原因，不改变canValidatePrompt/canSubmit/handleSubmit、项目/素材权限、报价/审批或费用。

实际源码片段红→绿工程检查：`node scripts/test-video-generation-submit-state.cjs`，覆盖上下文错误/加载仍禁用且原因可见、恢复后无陈旧提示、素材阻断、提交中、1080审批和旧版报价门；纯合成、零网络/数据库/收费。此补丁不代表原截图的具体阻断原因已定位。当前Chrome自有新草稿/admin/v7按钮正常（未点击生成）；用户授权只读的Ego2也只有作品广场/样式页，原样交还，待用户打开原页或提供同事身份后继续。尚未功能验收、构建或部署；拟合入同批v8，沿新965a保护版/当前e52费率，不回旧3234/03db。前序视频复用手验及Image2.6通道/报价仍保留。
<!-- /VIDEO-SUBMIT01-20261106 -->

<!-- WORKS-FEISHU01-20261106 -->
## WORKS-FEISHU01 作品广场开放给飞书用户

[原作品工单](todo/2026-11-02-team-works-implementation.md#works-feishu01-open-the-square-to-internal-feishu-users-2026-11-06)：已随0.134.6／67c23a3be／BUILD mjE_aQjizKlKb-xBSWWA_在11:48:55Z保护部署。内部有效租户飞书身份可进入导航、页面及API，原精确试用账号保留；推荐试算继续单账号。Works12组、完整原生/计价/Next/types/lint、6启动、7服务4timer、2公网JS同SHA、3匿名401及公网健康200通过。原作品/项目/原件权限、价格03db和数据保持，guard3234沿原完整构建复用；功能待用户手验，无浏览器/真实生成/扣费。前置重复备份与文档差异原证保留，未造成停服失败或数据回退。
<!-- /WORKS-FEISHU01-20261106 -->

<!-- SHARE-READBACK02-20261105 -->
## SHARE-READBACK02 过度帧首次共享回读失败

[原联合单§16.2](todo/2026-11-05-template-sharing-cutout-open-preflight.md#162-实际部署与本次指定的ego验收完成2026-11-06)：共同读取、既有保存及显式维护计划已修，真实加密6组及完整主/guard构建通过。0.134.4/dd570b073保护部署，当前0.134.5已继承。用户指定的真实Ego作者页面关闭共享、重新开启、刷新保持均通过（GET503→200，revision59→61，原请求待确认0）；最终开启。模块/原件四密文字段SHA、归属和来源不变；真实普通同事身份在生产源码一致快照getter通过且不返回原文，不冒充同事浏览器实测。无重新生成/扣费/密文迁移；早期错误探针与成功保护恢复留原证。视频复用仍待手验，2.6通道/费用/目的地许可仍未确认，未自动开放。
<!-- /SHARE-READBACK02-20261105 -->

<!-- VIDEO-REUSE26-20261105 -->
## VIDEO-REUSE26 视频复用与 GPT Image 2.6（2026-11-05）

[联合工单](todo/2026-11-05-video-reuse-image26.md)：冻结ID优先和URL去重、拒绝参数回执与回查撤权已修，实际旧两样本只读prepared4/7、skipped0，聚焦工程和完整Linux主/guard检查通过，已随0.134.4/dd570b073保护部署并由0.134.5继承。视频前端待用户手验。2.6两型号统一目录/JSON/multipart已发布，默认关闭且价格null；真实通道/费用/目的地许可缺证，不冒已开放或已出图。无新生成/扣费/旧回执改写；新guard含全部相容读者与五项关闭门，早期1d/d2不能用于回退后继正式配置。
<!-- /VIDEO-REUSE26-20261105 -->

<!-- ASSET-TOP01-PUBLIC-20261105 -->
## ASSET-TOP01 资产管理顶部重构

已随 v0.133.5 发布：顶部导航与常用查找操作精简，筛选、显示和上传按需打开，保留原筛选及批量能力。应用源码37da20a10／BUILD NIM07SA7CbZKn5Sf3J7ao；工程与发布检查通过，实际功能待用户手动验收。

原图、详细工单及运行原证保留正式工作区私有记录；本条仅为公开发布摘要。
<!-- /ASSET-TOP01-PUBLIC-20261105 -->

<!-- PLUGIN-COVER01-20261105 -->
## PLUGIN-COVER01 插件下载页与模板封面共享（2026-11-05）

实施中，网站 v0.131.7 候选；已继承费率说明 0.131.6 首候选，等待同批最终源。工具菜单 Chrome 插件入口、签名发布清单自动版本/平台下载、名称旁复用共享开关及默认编号共享修复；原请求/CAS/权限保留，未发布须显式保存才生效，不新增表。26 项离线/隔离工程检查已通过，最终构建/部署未完成，功能待用户手验。原工单抠图跨项目开放尚待范围明确，不冒联合完成。

正式工单：[实施追加](todo/2026-11-05-template-sharing-cutout-open-preflight.md#10-本次实施追加插件下载页与模板封面共享开关2026-11-05plugin-cover01)。生产桥 MJ-SAFE01 仍待其 0.6.11 所有者交付基线后接续，未改该批应用输入。
### 插件下载目录

本批以 v0.152.28 为基线。插件下载页继续要求内部账号登录。下载项常显名称、影响选择的版本与说明，以及下载按钮。读取失败只提示「其他下载」区域。动画抠底迁至运行时清单，保留原 ZIP 地址。生产桥继续读取原有签名清单，程序回退不需要迁移数据库。

有原 ZIP 发布权限的维护人员沿现有入口维护，操作见[更新插件下载目录](../docs/ubuntu24-deployment.md#更新插件下载目录)。工程核对同一构建下新增、换包及下架；真实下载和安装按项目约定手验。

<!-- /PLUGIN-COVER01-20261105 -->

# V1.2 剩余模块落地 Todo

<!-- LEDGER-RATE-ACCOUNTING-20261105 -->
**RATE-EDIT03进行中：** 旧草稿与新费率冲突导致输入/开关全禁用已复现并修复；允许继续编辑草稿，保存前仍须显式核对当前费率。11组源码工程/旧源红对照通过，单独准备v0.134.22，接21之后串行发布；原0.051测试残留已正常UI撤销并核持久rows0。2.6 Sunburst0.5元为参照Flare登记的站内价，非API实扣；8f4价格未改。[原单](todo/2026-11-05-pricing-item-activation.md#rate-edit03-旧草稿不应锁死编辑2026-11-07)。

**CREDIT-EMAIL01已部署，待用户手验：** v0.134.8/d5d77d6e8＋新guard be92a5e9f，邮箱账号沿顶部积分申请、原管理员飞书审批、站内结果；13组隔离检查及双完整构建通过，500门槛/唯一待办/单笔账和1080p原身份保持，不提权/自动赠分/真实发放。[原单](todo/2026-09-15-credit-applications.md#credit-email01-最终交付)。

**RATE-EDIT02已部署，待用户手验：** v0.134.8/d5d77d6e8修同账号切回错误隐藏编辑器，真实失权/换号及原写入保护保持。双完整工程/构建、6启动、7服务4timer、4资源/3匿名401与health通过；e52现价/×10/赠分关/default0不变。原网络失败成因未定位；顶部小数显示另记后续。[原单](todo/2026-11-05-pricing-item-activation.md#rate-edit02-最终交付)。

## COST-CHECK01 账本费用核算接入（2026-11-05）

- RATE-10：v0.134.5已部署（c2dc/新guard3234），正常preview/CAS已保存1元=10点，40规则和四图片1/0.5/0.6/0.7读回；人民币基价/启停、旧余额流水与冻结合同不重写，新用户赠分关/default0。完整工程/构建/健康通过，功能待用户手验；新价SHA03db，旧194e仅为保存前。[原单](todo/2026-11-06-points-scale10-welcome.md)。

- RATE-ENABLE01：逐项费率启停已部署v0.134.3（7dc33318a/新guard0e840e2d），主/guard完整工程与构建通过，待用户手验；关闭不回退旧价，旧价格/冻结合同/账本保留，费率两键仍194e8d3a。HD检查非稳定线索已登记，窗口已交后继15号。[原单](todo/2026-11-05-pricing-item-activation.md)。

**RATE-VIDEO01已部署，待用户手验：** v0.134.7/8b6c49f76＋新相容guard965a，正常CAS新增16条金额关系、移除2条旧通用固定点数，当前56成员（22视频/4图/30增强）统一10点/元；新付费视频缺人民币拒绝旧兜底。原40金额/来源/开关、旧余额流水及已受理合同不改，赠分关/default0。双完整工程/构建、启动及公网健康通过，当前价SHA e52bb566（旧03db仅保存前）；[原单最新交付](todo/2026-11-05-ledger-rate-accounting.md#rate-video01-最终交付)。

**当前价重算已部署，待用户手动验收：** v0.134.1 / aff41ac30 / BUILD yInCrZREmBsu5NEEsZ-R6于UTC 2026-11-06T06:04:46Z收口，继承765b角色与d2ee新guard。资产、本人/项目/管理账本、趋势/排序/CSV统一当前费率报价及折合点数；原现金、已扣点和冻结合同不重写，失败/在途仅标价不计合计。费率页新增可编辑历史参考价、旧型号映射及文字token价，独立key/CAS/原号回执。只读4223条快照中3448视频+763图片全部有价，11文字+1排队抠图待登记单价，不填假0。最终原生/价格/Next/types/lint、6启动门、7服务4timer、4资源同SHA/4匿名401及health200通过，价格两键194e8d3a保持，无DDL/真实生成/浏览器验收。原单“当前价重算追加”和私有release/attempt05为入口，窗口已释放。下列为旧批次历史口径。

**最新追加：** v0.133.6 / 213c0596e / BUILD 72IjU8mLcMmyT8I1ANeIB于19:52:26Z保护部署，继承37da资产顶部两UI，待用户手验。31项隔离金额与最终完整构建、服务/公网/数据保护通过；19:53:07Z只读复核4195条，原缺口中97图片旧美元参考价+3明确免费H3补齐，新增参考核算¥43.372；成功视频无空金额。仍351条分为30缺价图片、7缺费率/用量文字和314失败/取消/未知，不填假0。原账、费率与旧点数保持，窗口已释放。原单“费用缺口追加”和私有 `release/followup-gap-audit/` 为逐条清单入口；下文v0.133.4为首批交付历史。

已部署v0.133.4，待用户手动验收。视频复用资产管理的金额/用量核算，图片按冻结或当前已确认人民币费率；确认实扣优先，不重叠汇总，不补扣历史点数、不写原账、不改费率。个人/项目/管理账本、趋势、排序与CSV共用只读投影；缺可靠依据仍待核，不造零。23项隔离金额检查、最终完整原生/价格/Next/types/lint、6启动门、7服务4timer、2公网资源同SHA及2匿名401通过，无DDL/真实生成/浏览器验收。

应用源 `0b166d223a34c0725b857da837fcec7e1ad238d0` / BUILD `pwKGQBXWQ3e9wpOqTfwgG`，19:09:56Z公网收口；相容guard沿1d452/4THsI43mwKhhvzVsWliHk，仅回程序不回业务数据。费率全字段保持原194e8d3a；窗口已释放。历史缺冻结价的当前费率核算并非不可变历史付款凭证，后续改价可改变该估算；原现金账不变。详情及手验项见[原单](todo/2026-11-05-ledger-rate-accounting.md)，私有发布原证见 `docs/materials/2026-11-05-ledger-rate-accounting/release/attempt02/`。
<!-- /LEDGER-RATE-ACCOUNTING-20261105 -->

<!-- TEMPLATE-USAGE01-20261105 -->
## TEMPLATE-USAGE01 模板使用次数统计与显示（2026-11-05）

用户追加“增加一个使用次数统计，并显示”。基于已部署0.131.2/d098实施，只读聚合；后续继承同站0.131.3费率reader和其相容guard，再准备0.131.4，不覆盖定价工作。

- [x] 图片封面、模板收藏列表、视频模板列表/详情显示“使用 N 次”，保原入口、收藏、作者与操作。旧接口未带字段时不伪造0。
- [x] 复用耐久任务：图片按owner+batch去重，视频按已创建的原提交任务统计；失败/取消/软隐藏不回减，原请求重试/刷新不增加。共享定义总数，私人模块本人；缺历史归属不猜。
- [x] 冻结source_preset和run.templateVersion作来源，不按草稿当前绑定回算历史；纯提示词整理无视频任务不计。旧视频模板的新工作台承接按冻结legacy run来源合入，与直接任务UNION按任务ID去重。当前页已授权身份批量查询一次，不加表、索引、计数写入或每卡请求。
- [x] 隔离SQLite的11项计数专项、本次4组目录消费者及20组目录对照通过；原完整15项ARCH03证据保留；统计读取故障为null，不冒0，不改生成/账务。视频详情仅展示GET附加统计，生成获取定义路径不带计数查询。
- [ ] 最终Linux候选构建及内置类型/lint、继承新费率运行源与保护发布。独立types/lint已通过、主体Git已推送；legacy漏计修正一并接续。当前没有生产计数写入、生成或功能浏览器验收。
- [ ] 用户手验：旧记录计数、多图批次/重复查询、收藏及普通/视频模板入口、手机展示、返回后重新读取和零次状态。

Review/残留：现网只读规模754图任务/22视频run/3344视频任务，视频冻结元数据小表聚合不解密提示词；未来规模性能按真实慢请求核实。早期新增样本曾留queued影响同一隔离库worker公平性断言，已改terminal样本并通过完整专项，不改原断言。TypeScript旧target不支持Set/Map展开，已按本项目Array.from习惯修正，不改tsconfig。复核发现工作台run与旧template_id在创建入口互斥，已补冻结legacy来源及双字段去重两断言，不改生成写入。上线与手验状态待收口。
<!-- /TEMPLATE-USAGE01-20261105 -->

<!-- TEMPLATE-MARK01-20261104 -->
## TEMPLATE-MARK01 模板喜欢与收藏合并（2026-11-04）

用户要求两套模板标记合成一个，取代 CP01 的“模板独立点赞/严格收藏”旧设计，仅改变模板，普通结果点赞保留。基线 v0.131.1／df43c03fc；隔离工作区 `template-favorites-unified-20261104`，L2，复用原 ContentReaction、权限、CAS、回执和分页。

- [x] 模板封面、标题及侧栏统一单爱心与“我的收藏”，保留个人分组/别名；按 liked OR favorited 读取旧记录，不批量迁移。
- [x] 新收藏只加私人收藏，不把旧收藏变成公开点赞；取消清除两列。旧 v2/无统一标记请求保原语义，新操作独立指纹且保原号核对。
- [x] 类型、差量 lint、双原生前置及双完整 Linux Next 构建（含类型/lint）通过；真实隔离 SQLite 的20组目录对照、旧标记并集和账号隔离通过。协议 fixture 为合成事务替身，未冒充真实数据库并发证明。
- [x] 聚焦提交推送、保护部署、持久链接、原进程自然排空、一致备份、6项启动检查、7服务/4定时器、公网产物及两个匿名401通过；费率全字段前后相同。
- [ ] 用户手验：旧仅喜欢/仅收藏/双选模板在两入口一致；取消后两边移除；重开、分组、视频模板与手机入口；普通结果点赞保留。旧页面需刷新。

已部署 **v0.131.2**，应用源 `d09830e2691081846849d4daac1416f62d1bfc42`，BUILD `-zSf7_X7lT7IQ4vWtTeJl`，公网收口 2026-11-05 07:45:54Z（洛杉矶 11-04 晚间）。相容保护版 `ca7a7d5ea97280c350907778f92d10015be95c64`／`0.131.2+template-mark-guard.1`／BUILD `-9GNWWJQks5mGxt19ECSi` 保新旧读取和原号回放，关闭新的统一标记写入；仅回程序，不回数据库、媒体、账本和回执。恢复入口为服务器本批 `attempt02/program-recovery.sh`，未线上演练。回退不可直接用不识别v3的旧183000ce8。

Review：共同原因是旧联合列表、严格收藏目录和双按钮并存，现已统一模板标记语义及SQL/参考筛选；本人权限、历史公开人数、已受理操作不改。原测试期望漏算前序夹具的仅喜欢工作区，已修正并保原失败；额外专项检查引起的两次临时目录准备权限错误已归因，恢复原准备器顺序，未放宽引擎或生产权限。guard原完整构建回执已存在，但原会话未交回结果、剩余产物别名尚未完成；取证时服务器无原执行者，复用原成功构建/时间接续配对与发布，未重编，不猜测具体连接故障原因。

正式证据：[发布及工程回执](../docs/materials/2026-11-04-template-favorites-unified/release/attempt02/)；服务器 `/data/video-api-debugger/release-staging/template-favorites-unified-20261104/attempt02/`。无真实收藏写入、浏览器功能验收、收费生成或数据迁移。另将现有收藏列表全量逐条权限解析登记为规模性能待核线索，未把它认定成本次性能故障。
<!-- /TEMPLATE-MARK01-20261104 -->

<!-- BR-FEEDBACK01-20261102 -->
## BR-FEEDBACK01 插件右上角信封反馈入口（2026-11-02）

用户要求写工单并复用网站后端反馈链路到SD2生产桥。[正式工单v1.0.0/R01](todo/2026-11-02-plugin-feedback-entry.md)已完成源码取证与设计：共用表单+ChatGPT/MJ即梦共用头部两适配，SW Cookie网关与原上传协议，反馈领域服务/提交回执/来源标识，原飞书outbox/后台/本人历史。后端取证6629，插件整合3609/v0.3.6；正式插件root旧0.2.12不能覆盖整合线。W1–W5待实施，A01–A10用户手验，本轮无代码/部署/实发。网站旧提交幂等机制线索见D-20261102-02。
<!-- /BR-FEEDBACK01-20261102 -->

## MUSK-503 聊天 503 与受保护图片（2026-11-02）

目标：修复 Musk HTTP 503 只显示状态码、本人站内上传图片无法被上游读取的问题。基线 `32a956d4b` / v0.127.0；候选 v0.127.1，分支 `codex/musk-llm-503-20261102`。不调用真实 Musk/聊天/反推，不收费、不做浏览器功能验收。

- [x] 共享传输读取并限制上游错误原因；429/502/503/504 约2秒后最多重试一次，400/中止/总超时边界保留。
- [x] `/api/llm/chat` 对本人 active image 按账号、ID与规范化原路径核权，元数据/实际字节单张8MB双检查后内联；外部URL不变，文本不复制base64。
- [x] 专用 mock、脚本语法、定向 lint、完整 TypeScript 与差异格式检查通过；旧 PRE34/私密提示词整套检查分别受独立缺包和沙箱缓存权限阻断，不冒通过。
- [ ] 完整 Next 构建、聚焦提交与推送：直接 `next build` 已退出0；`npm run build` 的既有 Linux-only prebuild 在 darwin 拒绝。聚焦 `git add` 创建 `index.lock` 被环境 `Operation not permitted` 拒绝，暂存区为空，`.codegraph/` 未纳入，远端目标分支尚不存在。
- [ ] 按实际现网基线完成保护部署、服务健康和公网检查：只读确认现网仍为 `32a956d4b` / v0.127.0 / BUILD `ybCPF_HfWFqDOgMeIxfX4`，无需合并后来源码；因无候选提交/推送而未上传、停服或切版，功能仍待用户手动验收。
- [x] 只读日志核对：11月2日三次浏览器 `/api/llm/chat` 均为503/88字节，精确匹配旧通用上游错误体；应用日志无上游正文。配置启用、Key已配、默认 `gpt-5.5`、未设置 `allowed_models`；本轮未发聊天或 Musk 请求。

架构判断：共享 `createMuskChatCompletion` 的有限重试有7个文本消费者，按本工单统一生效；图片内联保持聊天路由专属，不改全站资产读取、权限、数据库或账务。详细证据与残留见 [交付记录](../docs/materials/2026-11-02-musk-llm-503.md)。

## BR-FEISHU01 插件出图发到本人飞书（2026-11-02）

目标：按 `HANDOFF-feishu-send.md` 的既定插件合同，实现本人预检、投递与状态查询。实现基线 `37c8eb37f` / v0.126.6，候选 `205bf68d9` / v0.127.0。2026-11-02 用户已追加授权发布到现有 SD2 环境，Web 与 feedback worker 同步；不改生产数据/飞书应用或权限，不真实外发，插件收件由用户手验。

- [x] 复用上一轮架构判断并完成 hook 登记；独立通知类型、本人资产原图 hash、冻结绑定、CAS 租约、未知不重发，无 DDL。
- [x] 实现三个 API 入口并接入现有 feedback worker；不改上传及视频/图片工作室投递。
- [x] 临时 SQLite + 严格 fetch mock 的14组实际路由/消费者检查通过，旧视频飞书30组检查通过；全量类型0错误、整体lint退出0（271条既有warning），8个改动文件定向lint无warning/error。
- [x] 功能聚焦提交 `205bf68d958d2048ad943bafd0c2f683e6206661` 已在本地核实；用户已明确告知推送 `origin/codex/bridge-feishu-send-20261102`，本轮未重新核实远端。
- [ ] 发布候选/构建/内置检查/数据保护与回退，随后同步 Web 与 feedback worker：只读核对发现现网为 `6629e540…` / v0.126.7，fetch 此提交时 `FETCH_HEAD` 写入被环境拒绝，已停在该步骤；未上传、构建或切版。
- [ ] 部署后确认公网匿名 GET 新入口401、Web/worker加载目标版本及旧通知兼容；当前只有部署前本机404证据。
- [ ] 发布记录已写当前工作树，提交/推送尚未执行；阻点及确切命令见交付记录。
- [ ] 用户手验插件 MJ 四图、提示词、作品链接与本人飞书收件；本轮不真实发送。

验证按 L2 数据归属/幂等影响选择真实隔离 DB 和 mock 传输，不使用生产数据或真实飞书请求，不派独立审查。Git Plan：沿当前分支/基线，不 rebase/reset、不装依赖；实现、版本与本工单记录形成一个聚焦提交。详细文件、检查和上线/回退注意见 [交付记录](../docs/materials/2026-11-02-bridge-feishu-send.md)。

<!-- SAVE500-SUNBURST-BRIDGE-20261031 -->
## SAVE500 / SUNBURST / BRIDGE 接续落地（2026-10-31）

已部署 **v0.123.0** / `74d55961a91369996257043c5262a9f3bd5be602` 已聚焦提交推送；BUILD `eR2ihrtuj-7sSeQDLx8pW`，2026-11-01T01:57:43Z公网收口，待用户手动验收。只集成Bridge report最小切片，早期远程配置/panel令牌与frame权限不并入。

- [x] **SAVE500**：只读原两时间窗及修后日志，v0.121.6后未观察到settings PUT；现有13项真实route/AES/SQLite工程与20个对应文件仍匹配。无新增可证失败，不虚构补丁或历史唯一根因；正常保存仍待用户手验。
- [x] **SUNBURST**：原medium通道两次有界新诊断均实际发送2880²并完整返回2048²，A/B仅差ratio；共0.10 USD供应商usage，不放大、不换更贵通道、不重发四旧任务。供应商内部原因仍未知。
- [x] 该独占medium通道通过正常preview/save/CAS同事务形成新不可变修订`f4a48550-4e17-409c-8b3e-a0e42ea05489`、开放1K/2K；仅重绑原Sunburst价规则，原0.05 CNY站内基价/10点每元不变。真实1K/2K各0.5点，新4K因capability拒绝且不提供收费报价；旧ae54/accepted/unknown、四图原件/冻结/退款、其它通道与费用不变。
- [x] **BRIDGE**：新增`/api/bridge/client-reports`，复用OperationLog；服务端仅保留兼容producer的技术信息，自由正文摘要、URL去query/hash、DOM白名单、UTF8完整JSON上限。实际service/route隔离证明15个隐私标记未落库、身份401/403/200、去重/限频/kind指纹前缀；无生产报告试写。
- [x] main完整Next内置types/lint通过；固定main+旧88 guard，11 writer自然排空、当前f4/2757一致SQLite备份、6启动门通过，7服务同源/4timer恢复，7静态资源公网200且SHA一致，report匿名GET/POST均401。切换01:57:17Z至本机健康01:57:41.744Z，约25秒；无强杀、无schema迁移。
- [ ] 用户手验保存、插件真实错误报告及当前4K选择/素材保留；线上admin GET与普通GET未使用伪造身份测试。

首候选2989仅因Bridge局部变量命名违反Next lint被拒；已纯rename为moduleName并证明行为等价，未降低检查。供应商usage自报0.05 USD/次与站内原0.05 CNY基价为独立来源，费用合同不变，不据此声称供应商成本已按人民币核实。

部署原证：`docs/materials/2026-10-31-save500-sunburst/implementation/release/attempt02/deployment-result.json`；公网`paidGenerationTests=0`仅指部署检查，整批确有前述2次诊断共0.10 USD。

正式根私有证据：`docs/materials/2026-10-31-save500-sunburst/implementation/`。原输入工单在`/Volumes/Data/Projects/video-api-debugger-worktrees/bridge-config-20261031/tasks/todo/bridge-client-reports-release-20261101.md`；未修改该外worktree源码。回退复用`88f57e096c02a649b60b9788d469e5a0dadde68c` / v0.122.0+safe-retry-guard.1原产物与原时间，仅回程序，不回配置/DB/账本/媒体；report退404沿插件原暂停恢复合同。新程序分辨率拒绝明确“暂不提供”，不宣称永久不支持或已修出4K。
<!-- /SAVE500-SUNBURST-BRIDGE-20261031 -->

## FS-UX01 / FS-EXT01 飞书发送体验与附件后缀前置（2026-10-31）

两个问题必要前置已完成，**待实施，未修改业务代码或部署**。[正式前置工单v1.0.0/R01](todo/2026-10-31-image-feishu-send-ux-and-filename-preflight.md)已核v0.121.5源码/运行基线：点击自动展开管理及旧通知、错误主题变量白底、上传两个名称硬编码“原图”导致无后缀。现有transport隔离复现与官方SDK字段有证，原两图已归档。

已定：一键发送/真实短反馈，详情与旧通知按需；真实MIME对应“原图.png/jpg/…”；v1/v2原事件与带后缀冻结名称兼容，只在全无外部起点时原号接续，未知及已发不重传，实施须有新reader相容回退。现有五键、原图/权限/费用不改。中画质4K供应商待核继续原单，不冒本轮已修。阶段授权仅前置，执行交接及手验/回退标准已入原单。

## IMG-COMP01 当前交付与标签追补（2026-10-31）

已部署 **v0.121.5** / 运行源`6a0d74f2b5782a52b797cdf99434bb48e15e7bf4` / BUILD`KKbtPluYPhxXmeN8BjQKp`，待用户手验。等待异常固定红色图标、真实完成提醒与逐目标定位、五键换行/完整原图飞书、无文件名/长号/卡下常驻说明、raw冻结snapshot核对已交付；旧auto警示不再覆盖原图操作状态。四张原PNG已沿原号/原SHA挂卡，原冻结共2点释放，无重新生成或追扣。

**中画质4K实际返2048的供应商原因仍未解决，待核；不把整项标为全部完成。** 四原请求证据与无原wire/上游日志缺口保正式根私有主题。当前程序回退复用v0.121.4 / `669842c61d2d7546ffd250e075dac0617b2a64fd` / BUILD`Ceov8j4TO-63Vbd0EBZfF`，没有第三个guard/回退重建，不回业务数据。[原单最终范围](todo/2026-10-28-video-feishu-delivery-repair.md#153-原图发送标签遗漏追补与最终范围v01215)。

v0.121.4双构建与v0.121.5单主完整Next/类型/lint、实际服务与公网字节有证；仅追补3个DOM状态例，未重跑未变套件，无浏览器、收费生成、工程消息试发或独审。当前运行源与后续文档commit分开记录。

## IMG-COMP01 完成提醒、原图飞书与四图恢复（2026-10-31）

已部署 **v0.121.4** / `669842c61d2d7546ffd250e075dac0617b2a64fd` / BUILD`Ceov8j4TO-63Vbd0EBZfF`。完成提醒按真实输出落到实际可见卡片后清除；异常入口不挤动进度，五键自然换行。本人可鲜核后发送原字节图片或30MB内完整“原图”附件，未知不重传；自动旧通知保持。四个2048²原PNG已按固定manifest恢复，明确与冻结2880²不符，未重生成/追扣。[原单§15](todo/2026-10-28-video-feishu-delivery-repair.md#15-img-comp01-完成提醒原图飞书与原件恢复2026-10-31)。

41+17+4组及DOM/CSS、类型/双Next与保护发布有证；guard`9022aabeb2cf1c228061d6473688886e595ac248`仅关新手动原图受理。已部署待用户手验，无浏览器、收费生成、真实试发或独审；完整证据保正式根私有主题目录。

## IF-CARD01 图片飞书卡片与四键125%（2026-10-31）

已部署 **v0.121.3** / `ced3525ddd6d8b20c78e71aa59d0e44c8ac6ca18` / BUILD`XeYx2LGSpDy03g80GHarx`，2026-10-31T10:55:57.707047+00:00公网收口。新图片用单卡、短状态及“查看原图”，不显示文件名/长任务号/裸URL；大图明确预览、原件不变；四键按现尺寸1.25倍，触摸44px保持。旧v1/历史回执保留、未知保原UUID/payload，原两通知指纹未变，无补发。[原单§14](todo/2026-10-28-video-feishu-delivery-repair.md#14-if-card01-图片飞书卡片与结果四键2026-10-31)。

25+5+1组及受影响恢复fixture、类型/双Next、6启动门、7服务/4timer与公网真实CSS/新原图入口保护有证。相容guard`6252306ec1d4e870509e3f7d427795dcc8030b36`保v1/v2交付，只关新选择；仅回程序，不回数据。已部署待用户手验，无浏览器、收费生成、真实试发或独审；完整原图/工程/失败及发布证据保正式根私有主题目录。

## PG-COVER01 提示词组封面区落地（2026-10-31）

已部署 **v0.121.2**，应用源`3a3d7986e4cd6ad10a27a85334dbdb0494e070d0`、BUILD`6joyg6KOI0MavlHikurxk`；09:17:26Z服务加载、09:17:55Z公网入口、09:20:42Z实际共用封面JS/CSS字节相符。[原单§13.12](todo/2026-10-12-style-skills-unified-selector.md#1312-pg-cover01-提示词组封面区落地安全摘录2026-10-31)对应本批剩余项，新旧两编辑器共用名称后常显封面区，沿原上传/素材选择、受保护URL/原媒体URL、完整预览与显式保存；仅选取/解除关联不另存组或删素材。

主控语法/定向lint/diff及本人源码Review、新候选完整Linux Next含类型/lint通过；未变13/15工程保时复用，pricing仅补现有30分钟校验要求的fresh工程，原失败保留、未改release-engine。11旧服务自然排空、一致DB保护、6启动检查、7新源服务和4timer有证；原9b/v0.121.1完整运行产物复用作回退，不重建、不回数据。已部署，待用户手验；无浏览器、收费生成、真实业务保存删除验收或独立审核。完整原单/原图与回执保正式根私有资料目录。

## IMG-RESTORE01 / IMG-REQ01 图片补充与提交恢复（2026-10-31）

已部署 **v0.121.1**，应用源 `9b55cf22c5a9b76df09ccb71870fb980dcac51b8`、BUILD `i8f8NqmDpzIPlFtgvCO2B`；2026-10-31T08:46:29Z服务加载检查完成，08:46:45Z公网收口。[图片工作台](https://sd2.youdooart.com/image-studio)。个人补充独立明文保存并安全恢复；旧密文不再回填。提交按匹配原号的真实拒绝回执显示原因，未知只查原号；“核对并结束本次提交”鲜核无原任务、父批、同步受理或费用证据才结束，迟到写入同事务拦截。工程没有清用户当前pending或重发请求。

13组隔离SQLite/原号/API、9组个人投影、6组客户端恢复、20组原恢复合同及20文件语法检查通过。主/guard完整Linux Next（含类型/lint）、6项实际启动检查、7服务、4timer及公网两页产物/新API匿名保护有证。两份13组image、15组公共合同及pricing原生证据在等价ES5工程脚本修正后按字节一致性复用并重核，保原时间与原失败；不冒本次重新执行全部检查。

新相容guard `9466fa94b6eb73b4f1d89d1c83aa2a4df27c87b0`、v0.121.1+image-submit-guard.1、BUILD `Yjv-t7nUSBfnnY7vtvpAQ`保全部个人/隐私/终态保护，仅停新闭号入口；只回程序，不回DB/媒体/账本/配置/回执，不能直接回旧3b。已留一致DB备份。功能待用户手动验收，无浏览器、收费生成、生产业务写验收或独立审核。详见[本批工单](todo/2026-10-31-image-studio-personal-prompt-recovery.md)，原图与完整证据保正式根私有资料目录。

## CHAR02 角色差异与独立视图重规划

2026-11-05 “全身正反面”独立制作页与全工具HD展示已部署 **v0.132.3 / 4b679e4c0**，BUILD V5usaUOiwn_qrka4Rvoxp。四步流程、正背独立生成/选用/历史、素材及候选/微调/合成/素材弹窗高清预览已实现，生成与显式导出保原精度。完整工程、Next/类型/lint、七服务四timer、页面JS SHA/两匿名401及health通过，价格与数据保持。承接dd937两个UI组件，从已恢复d2d8 guard保护发布。**已部署，待用户手动验收**，详见[原单§8.2](todo/2026-10-31-character-reference-replan.md#82-发布完成2026-11-05)。

## CHAR01 角色参考图工作台（2026-10-30）

已部署 **v0.121.0**，应用源 `3b19c1d438e2ddf876c594b4fc22184f69268fcd`、BUILD `dtT-BETLiEPv83lK9Daq6`；2026-10-31T05:50:35Z切换，05:50:58Z公网收口。[工具入口](https://sd2.youdooart.com/tools/character-lab)，管理员在同页“提示词管理”编辑上下文并保存版本。按定稿完成原图与4/9差异人脸、主辅方案选择、2:3成品预览及直接保存/PNG或ZIP导出；滑杆只影响下一次主动生成，保存导出不生成。本人草稿/历史、管理员规则与原请求/费用快照分别保留。

最终Linux完整类型与Next构建（含类型/lint）、主/回退6项启动检查、7服务同源和4timer、新页及首页公网产物同字节均有实际证据。原内置prebuild中独立runtime夹具漏生产bootstrap的失败原证保留，已复用其它通过项并仅补该组6场景，不冒原整套通过。无schema、依赖语义或现有worker逻辑变更；无浏览器、收费生成、生产业务写验收或独立审核。功能待用户手动验收。原v0.120.1/6eccfa5f完整程序回退点保留，只回程序，不回DB/媒体/账本/回执。定稿与[交付证据](../docs/materials/2026-10-30-character-reference-workbench/implementation/deployment-result.json)保正式根私有目录。

## PG-UI03/04 与 PG-IP01 视频输入落地（2026-10-30）

用户已明确授权原单§13 U1–U5实现、工程检查、自复核、聚焦推送及现有保护部署，功能用户手验。原[工单§13.11](todo/2026-10-12-style-skills-unified-selector.md#1311-pg-ui0304-与-pg-ip01-实施增量2026-10-30)为本批执行入口；正式根保完整历史和五张私有原图。U1–U4及U5实现、7组合同/任务复用基础/最终类型/局部lint及自复核已完成，完整构建与发布待执行；旧离线集成夹具同一失败已在未改基线复现，不冒通过。未部署，不冒功能验收。

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| PG-UI03 | 视频生成页四处布局调整 | U1–U4实现、工程检查、自复核 | 进行中 |
| PG-UI04 | 提交与发布 | 聚焦推送、保护部署、可恢复证据 | 未开始 |
| PG-IP01 | 同一模型下拉整合IP生成线路 | U5与草稿/身份/素材/能力合同 | 进行中 |

必要检查：`scripts/video-mode-switch-engineering.ts`核完整refs/隐藏后缀、换线型号映射与完整素材、存储失败/身份tab/context/nonce/revision、目标旧稿与task-reuse隔离；完整Next含类型/lint。真实页面、触屏/键盘操作与恢复效果留用户手验，无浏览器/收费/真实业务写入或独审。保留v0.119.0及现有相容保护版，不回数据。自复核尚未完成。

## PG-UX01/02 Video prompt group management (2026-10-30)

| ID | Task | Completion criteria | Status |
|---|---|---|---|
| PG-UX01 | Prompt group management UX | Direct selected-group editing, menu deletion, explicit save/use behavior, retained list position and prompt-first editing | Engineering delivered; user manual acceptance pending |
| PG-UX02 | Build and protected deployment | Focused push, Linux build, live artifact checks and program recovery retained | Login continuity followup deployed v0.118.3; manual functional acceptance pending |

Login continuity followup: v0.118.3 / `f7607bfd851179d072b13e668a4d9d1034f22120`, BUILD `VowiMWSGOMJW71E3YWmnm`, deployed 2026-10-30T10:41:43Z. Fresh verified Feishu proofs share the existing seven-day site cookie lifetime. Existing signed expiry is never renewed or backfilled; ordinary password/CLI sessions still require one real identity verification. Logout clears both cookies. Nine real-function synthetic authentication checks, full Next/types/lint, six startup checks, seven services and public artifact proof passed. No real credentials, browser login, generation or business save/delete tests. Recovery retains v0.118.2 program only and its original eight-hour verification behavior. The reporting account's exact missing/expired proof condition remains unknown. Earlier creation-entry and first-batch records follow.

Creation-entry followup: v0.118.2 / `8d3689550278551b15263464f57b022120ef37b9`, BUILD `7An3u29yFMN2eCtICkRsM`, deployed 2026-10-30T09:39:27Z. The new-group action stays in the fixed dialog header across permission states. Actual component checks cover five synthetic states; full Linux Next, six startup checks, seven services and public changed-chunk proof passed. Existing authorization and identity verification remain enforced. The reporting user's exact capability reason is not yet observed. Recovery retains v0.118.1 program only. No browser, generation or real business write tests. The earlier first-batch record follows.

Application source `359760ed31d3d5bef45d759a0777a5888ee69c13`, BUILD `37db3I5R0EPvrNvLnXnHh`, deployed 2026-10-30T09:13:44Z. Full Next build includes types and lint; six existing startup checks, seven services and public generate/prompt-group chunks match the candidate. Existing v0.118.0 program retained for recovery. No schema, authorization, billing or historical-data changes. No browser, paid generation, real business save/delete tests or independent review. Full private task and evidence remain in the formal project records.

## MV-RESULT01 当前页结果与历史视频（2026-10-30）

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| MV-RESULT01 | 当前页结果与历史视频 | 同页显示视频、真实状态、实际扣费；历史视频直接可见并可播放 | 已完成工程交付：v0.118.0已部署，待用户手动验收 |

工程交付：2026-10-30T08:26:40Z已部署v0.118.0，源码d58cd491/BUILD `5Kn3bDOS7VrfyjoCAH4wZ`已推送；27项隔离工程检查、完整Next/types/lint、原主/回退6项启动门和公网multiview产物校验通过。7服务加载新源，恢复点4db784f9/v0.117.7已核，只回程序不回数据。常显结果/实扣与24条分页历史已接旋转和动作区；历史点选不改输入，未知不重发。零新生成/收费/浏览器/独审，实际页面效果待用户手动验收。完整证据见正式根原单§23.7.4及implementation/mv-result01/deployment-result.json。

用户授权本批独占实施/必要工程检查/本人review/聚焦推送/保护部署，无新子agent、独审、收费调用或浏览器验收。沿正式根原多视图单§23.7；同工作区鲜核当前正式4db784f9/0.117.7及干净4096b856，开发分支codex/mv-result01-20261030，根目录他人脏改不覆盖。复用本人分页任务、run与费用投影，常显结果并独立播放历史，不覆盖编辑输入、不重发未知、不改权限/配方/账本/历史。页面最终用户手验。

## MV-VIEW01 动作视频任务详情回看（2026-10-29）

| 编号 | 任务内容 | 完成标准 | 当前状态 |
|---|---|---|---|
| MV-VIEW01 | 修复动作视频在任务详情中无法回看 | 成品可经原授权入口读取，内部配方不泄露；检查、推送、部署后交主控 Ego 验收 | 已完成：v0.117.7已部署，主控Ego任务详情结果显示与完整播放专项通过 |

主控已用Ego在本人多视图工作区完成已有成品播放及作品回看，补充证据替代先前浏览器连接受阻状态；不新生成、不扣费。仅任务详情遗漏受保护成品，修复前端消费者，保密投影及权限不变；已安全合入HD01/HD02代码保并行成果，最终切换前重核运行源。正式根原单§23.6.5与私有资料保存详细证据，主控后续已完成任务详情结果显示与完整播放专项验收，最终证据如下。

2026-10-30T06:23:42Z已保护部署0.117.7/4db784f9，BUILD B_Z66JY5Dz8918V6mGpl6；17项隔离检查、完整Next/types/lint及公网任务详情JS同字节通过。安全合入高清批最后修正，合并HEAD63e177ae全部应用归档输入与运行4db相同；恢复6481163b/0.117.6完整构建及1919源/1261产物核同。11旧服务自然退出、6启动门通过、7服务同源、4timer恢复；无DDL、数据/媒体/原号改写或新生成/扣费。第一轮构建仅在继承高清Set遍历处失败，一行等价兼容修正后完整重建，旧失败保留。主控Ego37/p1最终结果已回传并写入ego-playback-evidence.json的postDeployment：v0.117.7任务详情视频就绪，canonical play_url可用，无“暂无结果”，显示28.90点；原生全屏预览以Space播放，从running/time0.01765/9帧至ended/time4.064/101帧，error=null。ego-task-detail-playback-fixed.png已由主控查看，Ego finish({keep:[p1]})已完成。费用沿原账本一次28.9点，本轮零新生成、零新增扣费。仅任务详情结果显示与完整播放专项通过；小窗口自动scroll干扰仅为验收范围限制，不定性新Bug，不新增工程，也不冒全部控件/视口已验。正式根原单§23.6.5和私有implementation/mv-view01/r02/保存完整证据及固定程序恢复入口；本执行者无浏览器/收费/独审，L3，无本批分类误判。

## QUOTE01 / PREP02 报价与原准备恢复（2026-10-29）

| 编号 | 任务内容 | 完成标准 | 当前状态 |
|---|---|---|---|
| QUOTE01 | 排查并修复报价链路对生成的错误阻断 | 保留权限、余额、扣费及未知请求保护；完成工程检查、提交推送和必要部署，交用户手验 | 已完成工程交付：v0.117.4已部署，待用户手动验收 |
| PREP02 | 恢复没有准备记录的未知原请求 | 显式核对无受理证据后封旧号，保留输入与已受理任务；专项检查和保护部署，交用户手验 | 已完成工程交付：随QUOTE01统一部署，待用户手动验收 |

2026-10-30T04:12:42Z已部署c87d751c/v0.117.4，BUILD dNjFw7CtyM87cqX9-VJnQ。图片模板不再强依赖预览报价先成功，服务端正式事务仍核费用、权限与已展示上限；无确认金额或涨价先返回零受理价格确认。普通/多视图准备保原费用保护。新增显式核对并结束没有准备记录的原号，事务有证据则不解锁，无证据才封旧号，保输入且迟到准备拒绝，不自动重发。
完整Next/types/lint通过；图片UI、真实SQLite账务、prepare-close竞态、React恢复及四个v2入口工程证据复用。11旧服务自然退出、6启动门、7服务同源、4页面公网资源同字节；恢复de314efe/0.117.3仅回程序不回数据，未在线演练。正式根原生成页工单第15节和同批私有资料保存完整证据；公开仅本脱敏记录。历史图片503具体异常未知，不冒已还原。无浏览器/收费生成/真实消息/独审，用户手验及MV-TEST01原本人确认阻塞保留。

## HD02 提前准备与默认高清（2026-10-29）

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| HD02 | 提前准备高清并默认高清打开 | 保留原图与画质，不抢先加载原图；完成工程检查、提交推送及部署 | 进行中 |

最新补充：确认没有可用高清就看原图，不为等待高清阻塞查看；仅查询未知时不抢读原图。范围与证据沿[原单HD02](todo/2026-10-18-hd-chain-reliability.md#hd02-提前准备与默认高清2026-10-29)，局部修改，不扩架构，直接部署后用户手验。最终候选bab7c415/v0.117.6已推送，高清80项与原上传13项通过，完整构建进行中；098a3d87仅先前候选，未部署，不把它当预计运行源。后续发布保留HD02并鲜核实际source；完整批次两处旧检查脚本提醒见原单，不冒全量prebuild通过。

## HD01 高清转换全链路修复（2026-10-29）

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| HD01 | 排查并恢复高清转换 | 查明当前状态，修复确认的问题并完成必要发布检查 | 已完成：v0.117.5已部署，六张旧成品读取及两张超时图恢复有证，页面待用户手验 |

详见[高清链路原单HD01](todo/2026-10-18-hd-chain-reliability.md#hd01-全链路排障与修复2026-10-29)。保护原图、原key及历史，不重发生成、不改费用或画质；功能用户手验。

## MV-TEST01 真实生成失败后素材衔接修复（2026-10-29）

2026-10-29最新接续：用户要求重新借用核实真实出片、扣费和回看。只读对账找回同一作品已有成功动作任务，完整媒体解码通过、费用仅结算一次、任务冻结已释放；本轮零新增生成或生产写入。原Chrome页签借用后RPC读取超时，已归还并关闭会话，独立ClickOps同页连接也超时，真实页面播放仍待恢复。回看为动作参考拼图工作区的“视频”页签及对应任务详情，不是选帧“原视频”。详细原号/金额/证据沿正式根原单§23.6.4私有保存，不公开Git；无需为只读核验重构建或部署。以下无任务与本人确认阻塞段落保留为历史。

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| MV-TEST01 | 真实生成失败排查修复 | 查明本次断点、完成修复与必要检查部署，交主线程刷新复验 | 已完成本次专项：已有出片、一次28.9点扣费、Ego完整播放及作品回看已证；MV-VIEW01/0.117.7任务详情结果显示与完整播放通过，本轮零新生成 |

仅/multiview制作动作视频；共用素材转公网时改了URL形式，输出登记比原字符串误报不可用。改用既有可信同站路径身份，保owner/hash/版本/原源权限；失败关确认层显原错误，closed/no-task只提供主动重新准备，未知不自动重发。普通生成UI、账号/参数/作品、GEN及两个按钮/自由布局不变。主线程独占真实xiaobo Chrome/杨波账号和最终单条生成，本执行者不碰浏览器或生成API、不修改旧pending/closed。
正式根原多视图单§23.6及私有 `docs/materials/2026-10-29-multiview-action-fixes/implementation/mv-test01-chain-evidence.json`、截图 `mv-test01-first-failure.png` 保本次失败证据；候选0.116.4，原MV-GEN02/0.116.3历史保留。L3，完整构建/本人Review及原保护发布；恢复0.116.3程序不回数据，最终真实生成仍待主线程复验。

同一衔接的必要下游配套：私有拼图匿名读取404，动作分支补接项目既有原图字节直传，不开放匿名权限、不持久化base64、不新增收费/供应商机制；实际route分支/共享传输/payload的隔离失败→通过已证。初始feb04092未部署，合入后一并重建同0.116.4。架构顾问轻量复用已有全貌，仅查直接上下游，无全库扫描/架构扩包。

发布前线上已更新0.117.0/b4f21474，旧候选未切换；已安全合入该运行源、保新增风格/提示词组，当前候选0.117.1/bf01b97b，重新完整构建，恢复改用0.117.0。原失败与未发布0.116.4证据保留，相关原源/传图字节未被并行版本改动，复用专项检查不重跑无关功能。

已于2026-10-29T17:18:09Z部署v0.117.1/bf01b97b，BUILD yhLMwMILHfn8n5GMq8U5u，完整Next/type/lint、本人Review、6启动门/7服务及公网多视图JS同字节。总回执沿正式根私有同目录mv-test01/deployment-result.json；恢复0.117.0/b4f21474，程序回退不回数据。已通知主线程刷新继续真实单条验收，本执行者未操作浏览器/生成API、无收费、未改作品或旧pending/closed；首次真实失败仍保留为未通过，非以发布冒实页成功。

追加真实复验：0.117.1的final确认500，未到tasks/create；原失败截图`mv-test01-final500-v1171.png`保正式根私有implementation。线上同秒同进程共享读取有P1008等锁日志，但final自身只记异常类型，原错误码不能追认。服务器内断网数据库副本用实际素材/权限/私密规则复现final写事务P1008，原源无竞争可正常准备；复用已有retrySqliteBusy只重试已回滚的P1008，原编号及事务内权限/版本重核不变。相同占锁修复后仅一条final，同号重放不新增，任务/上游/账务零增量；等待中源失权仍404且零final。补安全错误码/阶段日志，不写正文、配方或Key。普通生成UI不改；已合入实际最新0.117.2内容。完整证据沿正式根原单§23.6.2及mv-test01/final500-*，单条真实生成仍由主线程继续，工程/部署不冒验收。

2026-10-29T18:01:24Z已部署0.117.3/de314efe，BUILD 53LXpXhwtNlOdnZdx9cIZ。完整Next/types/lint、6原启动门、11服务自然停止/旧源进程0、7服务同源及公网多视图资源匹配，4timer恢复。恢复bbf964d4/0.117.2只回程序，保最新普通生成UI和原动作修复，不回数据。证据在正式根私有mv-test01/final500-release/deployment-result.json及public-deployed.json；已通知主线程刷新原独占tab继续，目标仍进行中，不用工程部署结束真实验收。

主线程后续回报当前浏览器借用需human confirmation，60秒超时后已stop，工具明确不得自动重借或换工具；没有借用成功、新生成或新扣费。0.117.3真实验收尚未开始，不把连接阻点写成新版生成失败，也不写手验通过。正式原单§23.6.3及私有final500-release/real-acceptance-blocked.json记录转述来源；等待用户完成原工具确认后由主线程继续同一单条并回传唯一taskId，本执行者只读核账，不代发API、换账号/工具或解锁原号。

## MV-GEN02 动作视频生成链路修复（2026-10-29）

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| MV-GEN02 | 动作视频生成链路修复 | 查明断点、修复并完成必要检查和部署，交用户手验 | 已完成工程/推送/部署v0.116.3；真实收费生成待用户手验 |

仅 `/multiview` 的制作动作视频。普通生成UI不改，两入口共用原creation准备/计价、任务受理/费用事务、Seedance发送及status/结果后端。修复共用可用性检查误把动作绑定当旋转snapshot；不删源权限/私有规则检查，不另建收费机制，不重发未知或处理旧原请求。最新两个按钮位置、GEN-UX21–25及自由拼图/显式保存保持。
原链路与实际失败→通过工程证据保正式根私有 `docs/materials/2026-10-29-multiview-action-fixes/implementation/mv-gen02-chain-evidence.json`；正式原单 `tasks/todo/2026-10-25-multiview-page-ux.md` §23.5。已部署v0.116.3/12c41394，BUILD H8e1qqoC8QSRJWwNgrLaR；完整Next/type/lint、本人Review、6启动门/7服务及多视图公网资源同字节。回执沿同目录mv-gen02/deployment-result.json。风险L3，恢复复用0.116.2/29cfd72a，不回业务数据。无收费生成/广泛浏览器/独审，功能最终用户手验。

## FULL01 七组全量恢复（2026-10-23）

用户最新授权“开始修改落地其他的全量”。当前恢复[联合单v1.3.0 §10](todo/2026-10-22-creation-experience-merged.md#10-full01-七组全量恢复实施2026-10-23)全部R01–R07及最终保护发布，保QUICK01 v0.103.2/129bf4fd、SIZE和旧差量；此前其余暂停状态转为历史。默认功能用户手验，不自动浏览器/收费生成/独审，整批实现后统一必要构建与发布保护，直接发布。effort4未确认仍默认6，pricing/canvas不盲开。

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| R01 | 视频创作与提交 | v2受理/审批/版本交付与全入口齐 | 源码齐，待统一构建/保护发布 |
| R02 | 工作现场、复用与结果 | 迟到隔离/原号回执/回填/原图与反馈齐 | 源码齐，待统一构建/保护发布 |
| R03 | 模板作者、权限与封面 | 真实作者/定义权限/首次分享固定封面齐 | 源码齐，待统一构建/保护发布 |
| R04 | 多视图正常使用与拼图 | 保密/正常生成作品及RC06齐 | 源码齐，待保护发布，保留双头修复 |
| R05 | 高清与大图 | 公平调度/确认打开/真实进度/兼容齐 | 源码齐，待统一构建/保护发布 |
| R06 | 上传与原号恢复 | 限定连接/非空错误/原票据核对齐 | 源码齐，待统一构建/保护发布 |
| R07 | 发布接续与恢复 | 已证缺口修正和整批保护发布齐 | 构建门/原发布引擎配套收口中 |

## QUICK01 双重试请求头（2026-10-23）

用户要求先挑简单项快速发布，仅FB-W05普通/私有视频双请求头获单独授权。已部署 **v0.103.2**，source `129bf4fd`，BUILD `bxmdOdFrHDfeu8K6-Q7cO`；完整构建/内置检查与发布原退出0，公网release/config200，其它5消费者及三false不变，待用户手动验收。中文已从两处HTTP头移至JSON审计显示，原授权/权限/费用/原请求保护保持。重置、RC06、多视图恢复及其它7组继续暂停。

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| QUICK01 | 双重试请求头 | 两处稳定ASCII、原保护保留，Git/完整构建/保护发布原证齐 | 已部署，待用户手验 |

正式[联合单§9](todo/2026-10-22-creation-experience-merged.md#9-quick01-双重试请求头快速发布2026-10-23)与[反馈原单§17](todo/2026-10-22-feedback-5h.md#17-quick01-双请求头部分交付2026-10-23)仅登记此子项；[最终证据](../docs/materials/2026-10-22-image-generation-failure-root-cause/implementation/quick01-ascii-retry-20261023/final-evidence-index.json)保原失败、1692源清单、26份内置回执及备份/固定0816回退局限。私有正文/附件留正式根，公开仅索引。

## REORG01 未完成事项统一整理（2026-10-23）

除QUICK01双请求头已单独获准并部署，其余实施、测试、发布继续暂停；不新增工作流。已上线的尺寸与错误记录修复单列待手验，剩余重复事项合并为7组：视频创作、工作现场与复用、模板与共享封面、多视图、高清查看、视频上传、发布恢复。完整v1.2.1台账及旧编号映射见[联合原单§8](todo/2026-10-22-creation-experience-merged.md#8-reorg01-未完成事项统一台账2026-10-23当前唯一接续入口)。完整工单及私有附件仅在正式项目根保存；不因本索引存在而冒实施或发布完成。

## 当前入口

- [ ] DESIGN03/04（2026-10-22）整批实现/发布中。用户授权正式设计对齐单D01–D11全部落地，保现功能后保护部署并由用户手验；当前安全分支`codex/projects-design-alignment-20261022`。项目/记录/图集/费用/本人用量/成员/手机/任务媒体/局部外框已落代码，统一工程检查接续。鲜核运行仍v0.102.1，候选一次PATCH为0.102.2，尚未发布。私有原单§9及implementation保完整证据，不公开原图/实页或私有日志。

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| DESIGN03 | 落实设计对齐工单 | 完成D01–D11及配套保护，不删现有功能 | 进行中：整批代码已落，工程检查与复查中 |
| DESIGN04 | 构建与保护部署 | 必要检查通过、上线可访问、保留回退并交付手验清单 | 进行中：固定入口检查通过，准备Linux完整构建 |

当前执行顺序（2026-10-21）：PROJ-ERR01/02与FIFO01已完成，DESIGN01/02设计对齐前置亦已完成。无明确优先要求的独立事项追加队尾，受阻项保留原位与缺口，不以旧任务完成代替新请求。

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| DESIGN01 | 核对设计稿与实际页面 | 找到最终稿，逐页确认差异、原因和修改位置 | 已完成：8图、13运行源文件、8组实页与16张截图对照，含桌面/手机尺寸证据 |
| DESIGN02 | 整理前置修改工单 | 附对照证据、具体修改项、验收与回退要求，登记到项目 | 已完成：正式根v1.0.0/R02含D01–D11、方案与A01–A10；未实施 |

完整私有正文在正式根`tasks/todo/2026-10-21-projects-design-alignment-preflight.md`，附件沿既有设计资料并补源码、实页和DOM证据；35本地链接有效，16PNG尺寸/字节数及13源摘要核对一致。用户授权独立窗口只读取证，工具会话已结束；手机为模拟、项目非空图集由确定源码证明，边界写入工单。无业务改动、收费生成或部署，不冒修复验收；下方FIFO与旧故障记录保留。

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| FIFO01 | 全局插入事项顺序规则 | 全局AGENTS及已有执行细则一致：先登记、先完成当前工作、再按原队列逐项开展，多轮插入不丢项不插队 | 已完成：全局AGENTS与原execution细则已合并更新，精确差异及链接通过核对 |

FIFO01交付（2026-10-21当地，UTC次日04时）：实际在PROJ-ERR02发布与记录收口后执行。规则位于`/Users/gouki-youdoo/.codex/AGENTS.md`“中途新增事项按队列处理”，细则位于`/Users/gouki-youdoo/.codex/skills/using-skills/references/global-rules/execution.md`“插入事项排队与恢复”；替代旧先做插入事项的表述，不另建技能。已核对两文件仅本次精确差异、唯一细则入口和有效链接；人工语义核对A进行中依次新增B/C仍A→B→C、当前任务纠正并入原项、明确优先/暂停按新指令、跨轮依原列表恢复。此为文档规则核对，不冒自动调度测试或全聊天强制执行证明；全局目录无Git仓库，不伪造提交推送，不改现有备份自动化。项目本批guard本地worktree已安全归档，远端源与服务器回退产物保留。

## PROJ-ERR01/02 我的项目列表读取失败（2026-10-21）

最终交付（2026-10-22 03:56Z）：r08完整16组隔离和正式控制检查、49源语法及prepare28项通过；原main91943a8a/guarde931db7f两完整构建经全部输入/产物完整性与新鲜准入核实复用，未重编或改旧时间。正常run bafc2bb2于03:55:51Z切换，03:56:31Z收口，实际Web/image/HD v0.102.1/BUILD3T3hcNj01IPSuVLDAVog9；公网43资源同字节、原鉴权边界、worker真实模块及保护读证通过。无重复DDL、业务数据回滚、收费生成或浏览器验收；旧客户端更新提醒及项目列表实际体验仍用户手验。固定guard e931db7f/v0.102.1+project-list-guard.1保同一修复及既有保护，未线上回退演练。保留两次正式拒绝，不冒此前已上线。最新控制登记781ffc76已推送，文档HEAD不是运行源码。正式根implementation下switch-r03/public-main-r03/readiness-r03/final-proof-r03/close-release-r03的stdout及对应command.json为原证，后续按资料索引读取。

2026-10-22 03:38Z接续前置复盘：r02/2feb832b完整16组原生检查仅preflight-resume旧静态断言失败，未进入候选准备、维护或切换；已正常failed关闭占用并保留全部原日志。累计正式失败2次（维护前拒绝1、原生前置拒绝1），不能清零。r08仅同步检查中的营业身份观察与排空后严格隔离边界，并把隔离预检覆盖完整16组；真实业务main/guard和原两成功构建不变。下一run仍直接引用首个完整构建与原拒绝证据，另保留r02失败；尚未上线。

用户原文：“我的项目页面出错你自己看下，项目列表读取失败Internal server error，没有把读取失败当成空列表。”本轮限定项目列表/详情的同因读取及必要发布，不删除项目、不更改账本/模型、不重发生成请求；此前RESTORE-R04已单张受理但供应商失败、5点全退，成功出图闭环仍缺证，不混入本轮。

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| PROJ-ERR01 | 排查项目列表读取失败 | 找到实际报错和原因，确认影响与修复落点 | 已完成：实际P1008/P2028堆栈命中逐项目删除检查事务 |
| PROJ-ERR02 | 修复并保护发布 | 列表不再开启逐项目写事务，删除保护保留，构建及上线检查通过 | 已完成：v0.102.1已保护部署并收口；功能仍待用户手动验收 |

证据：实际服务仍86dc32f2/v0.102.0。/var/log/video-api-debugger/sd2-gray.log出现[Projects] List error，Prisma5.22.0 P1008/P2028及transaction expired（5秒限额，实际20–25秒）；堆栈同时落入分页与兼容列表Promise.all，最大已见index46。当前只读Project表仍有36个active团队项目、20个archived团队项目，数据库WAL；这证明不是空目录，不泛称逐项数据完整性已验。日志还出现workspace/credits/preferences等超时，同期影响成立，不据此断定全部仅有一个原因。

根因：cff99a27新增GET逐项目getProjectListOperationFields→prisma.$transaction→getProjectDeletionBlockers，每个项目执行约20项关联查询。已核对匹配引擎605197351a3c8bdd595af2d2a9bc3025bca48ea2的[Prisma SQLite源码](https://raw.githubusercontent.com/prisma/prisma-engines/605197351a3c8bdd595af2d2a9bc3025bca48ea2/quaint/src/connector/sqlite/native/mod.rs)169–175：事务使用BEGIN IMMEDIATE，即使这里只读也提前争用写锁；[官方事务说明](https://www.prisma.io/docs/orm/v6/prisma-client/queries/transactions)建议缩短事务。无需新增依赖、换数据库或放宽超时。修复复用当前权限helper，GET直接只读预览并遇首个阻碍即停；真实DELETE保事务内全部检查/CAS/权限/审计。普通与管理列表、详情使用同入口，查询失败继续真实报错，不回空列表。服务端忙返回中文503，未知错误中文500，内部堆栈只留日志。保个人/系统及无管理权限不可删除，保隐藏/历史/预算阻碍。

执行：父线程直接修7文件，独立复杂执行者仅并行准备发布控制输入（不写业务、不测试/SSH/部署、不提交）。安全APP分支codex/project-list-timeout-20261021由a600fc84开始，已核实际线上源为祖先；正式根脏改保留。拟补丁0.102.1，既有更新检测沿用、摘要已改，尚未发布。整批结束后统一检查现有项目工程fixture/类型/完整Linux构建，再保护发布；不跑收费任务或全站功能回归。本次用户明确报错排查范围内可核项目读取，最终仍区分工程证据和手验。回退仅程序，不回业务数据，现有usage/canvasBatch/计费/HD/上传/原请求合同必须保留且无重复DDL。

守门员start已运行：debug/ui、L3-visible-runtime，无block warning；实际发布保护按L4处理，项目明确不自动独立审核，父线程统一Review。当前没有分级/归类误判。关键日志/完成证据归正式根docs/materials/2026-10-21-project-list-timeout/implementation；后续更新本条，不另建平行工单。

02:22Z首次切换拒绝：main91943a8a/guarde931db7f两完整构建已成功并封存，run403c9968因维护入口未关闭时仍有20条连接而在before-maintenance拒绝。实际尚未停服务/装503/改网络或允许源；六服务原启动与保护数据/配置保持。已正常登记失败关闭占用，原12份关键证明与两日志校验保留在正式根implementation/retained-refusal-r01。r07仅修检查时机和同一构建对的正常无副作用接续，不更改原构建时间、不回业务数据、不混版本或借故障恢复入口发布；累计正式失败1次，工程补检与上线仍待完成。

阶段记录：原APP的tsx依赖为其它平台，未运行用例；改用本机已安装且匹配的tsx运行同一脚本，12组隔离内存用例通过（含48并发只读预览不启事务、全部删除阻碍及读失败透传），无真实DB/业务调用。这不冒充SQLite并发或页面验收。随后类型检查仅发现新增测试替身一处强转声明，已按unknown中转修正，待整批统一复核。源码Review确认前端原有失败非空列表、重试与旧成功结果保留逻辑适配中文错误，无需另改前端。

发布前置：原LibTV r05仅支持首次批次表迁移，后续正常发布需明确采用已成功迁移的原证与备份，旧prepare亦把已部署新schema误按首次插入判断。发布执行者在新独立控制包补只读接续及正反用例，保留旧包/原证/首次路径，不重跑DDL、不去掉保护、不停站试门。现网仍v0.102.0；本轮新main及相容guard将整对完整构建，guard关闭新批次/后台费率写且保同一查询修复，不混旧成功pair。

2026-10-22 01:43Z统一本地复核：项目操作fixture R02全12组、prepare25项、新接续源校验fixture、tsc --noEmit --incremental false及diff检查全部退出0；同lead源码复核完成，尚未Linux原生16组/完整构建，不冒上线许可。r06新增采用原批次迁移证据和只读schema检查，只写本次发布证明、不重跑DDL；旧r05原包不改。关键原证/新包及哈希在正式根本轮implementation。Chrome xiaobo现有后台页签属其它浏览器会话，未接管；本聊天原站内页签连接超时后，独立BrowserSkill连接成功但借用确认60秒超时，已stop fscx，不自动重复请求或换工具绕过。当前没有新页面读证，功能仍未验，服务器代码及发布工作继续。

- [x] LIB01/LIB02（2026-10-21，已部署待用户手验）：[LibTV细节统一工单v1.3.0/R04](todo/2026-10-21-libtv-detail-fixes-preflight.md)§14全部W1–W12完成实现与配套工程检查，正常run `05d24c02-b3f3-4041-88e3-464b98ecac22`于21:46:52Z发布v0.102.0，运行源`86dc32f2`、BUILD `144JweHixHdObEov_wdAS`；相容guard `c25663b5`已完整构建保留。16组Linux控制、main/guard完整构建、同lead Review与公网8页53资源/9工具登录边界/2批次API边界通过。原writer自然排尽后一致备份，仅加2表9索引，原业务行/价格/历史保护保持；不回业务数据。原失败及构建时间保留，详情见原单及资料索引。无浏览器、收费生成或独立reviewer；A01–A22与真实旧客户端更新提醒仍用户手验。原模板收费R04另存，不纳此批。

| 编号 | 任务内容 | 完成标准 | 当前状态 |
|---|---|---|---|
| LIB01 | 落地详情页修正工单 | 完成工单全部有效要求及配套修改 | 已完成；真实效果待A01–A22用户手验 |
| LIB02 | 检查与保护发布 | 必要构建通过、提交推送、上线并保留回退，交你手验 | 已完成；v0.102.0已保护部署并收口 |

## RESTORE-D01 模板复用失效调查（2026-10-21）

2026-12-04「9宫格剧照」归属恢复。正式 v0.155.0 / 79d710d6 的只读历史查到 16 条同一作者、同一工作区的任务以「表情」快捷预设生成，任务行与快照相符。该工作区保存的快捷预设清单包含「表情」及当前「9宫格剧照」。旧校验逐字比较历史与当前预设 ID，忽略了可核实的工作区内切换，导致结果可见、原图可取，但恢复后的报价或生成可能被拒绝。本轮让显式恢复、刷新续接、共享保存、原文历史、报价与创建共用服务端归属校验。只有可确认的同账号旧普通记录使用该关联，仍鲜核旧预设访问及归档状态。作品广场一键参考仍打开原任务工作区，沿同一恢复入口。历史、费用与原请求保持。工程用例覆盖合法关联、缺失或他人关联、归档、不同工作区及共享快照的拒绝。本条只记录实现与工程证据，正式切换和用户手验以实际结果为准。

补核：16 条记录里 15 条沿工作区保存的同一笔历史来源生成。4 条与截图模型、画质和尺寸一致，均保存了单张主图及两份上下文。v0.152.1 改作品详情和恢复入口，v0.152.2 的相关模块改动只涉及封面原图推断，v0.152.0 和 v0.152.2 的归属校验相同。站内最新反馈来自该工作区的收件测试，未关联具体任务。工程回归 37 项已过。正式候选继承已完成交接的 v0.155.1 / a5346380。

R04实际单张接续（2026-10-21当地，UTC 2026-10-22 01:04）：用户同意部署后重新借用，本次BrowserSkill本人确认成功，复用xiaobo Chrome原模板页并刷新核实v0.102.0；无其他相关活跃任务占用证据。恢复旧记录后，“机械材质02”及补充“单人物”可见，生成前刷新保留；报价5点后仅提交1张。原请求b541f376、任务2eae578b实际受理，冻结快照含task-settings-v1、原任务66754684、风格ID/修订/参考及个人文字，实际prompt含个人文字。供应商明确失败，无图片；5点预留全退、实际扣0，未重发。失败结束和再次刷新均保留风格/文字；成功出图分支仍未证实，不标闭环通过。未保存共享模板、未测版本冲突写入、未扩大LibTV验收；标签页已归还（原窗口不可用，由工具放回现有Chrome窗口），会话已关闭。正式根私有证据为docs/materials/2026-10-21-template-restore-fix/implementation/paid-r04-result.json，资料索引已登记。下方浏览器超时段落是本次接续前的历史。

r08保护发布收口（2026-10-21 19:28Z，以下旧段落保留为过程历史）：正式run `a1b134d0-10af-4357-97bf-74d4c1d52376` 已完成，19:30Z正常关闭发布窗口。实际web/image/HD/role同源 `e00a886e725442e2a330df2ad3fe1b5bf22b63e5`、v0.101.1、BUILD `Ar9Q9hw41mb2S2RVp9rFN`；相容guard `ade68a74980a351aaccf8e4aeba7c7522563ab11`、v0.101.1+template-restore-guard.1、BUILD `9IipBjfn19FFJLaRQu_PT`。两完整构建、15组原生控制、25生命周期、184缓存项、鲜准入及同lead Review通过；公网6页43资源/4匿名边界及共享worker10源文件核对完成。价格和受保护记录不变，两辅助服务未重启；仅回程序，不回DB/配置/媒体/账本/回执。原7次正式失败及独立诊断失败原证全部保留。已部署，待用户手动验收；R01/R02真实效果和父线程独占R04未闭合，旧客户端实际更新弹窗亦未实测。

父线程独立补核（2026-10-21）：config200、release实际0.101.1；父线程已读route确认匿名summary按权限故意为空，非缺陷，本轮不展开摘要检查、不另发版。Guardian finish L3-visible-runtime通过且无block warnings为父线程回报，非lead重复验收。当前控制分支文档HEAD不是运行源。真实入口：https://sd2.youdooart.com/template-studio?type=image&moduleId=8b530765-c95a-421e-aa85-0e131d714a08 。关键原证见正式根资料索引本条。

r08单批修正：完整原tsconfig诊断收齐仅TS2802；fixture改Array.from后在原失败候选的内存编译视图复查1545源文件，0诊断、原文件未修改，非发布准入。main e00a886e/guard ade68a74同补丁已推，v0.101.1不再抬号，r06生产控制保持；重新执行正常鲜准入与两完整构建，原7失败保留。

r07构建复盘（19:01Z）：正式15组、25生命周期、184缓存及全部17项npm检查通过，Next进入类型检查后因新增fixture的MapIterator展开不符合既有target拒绝。没有成功构建或切换，原六服务/价格/allowed已核保持，failed-r07已关闭占用；原日志与回执保留main-build-failure-r07。累计正式失败7，窗口拒绝1、隔离目录拒绝1及本机编译器平台不符另记，不清零。先在同一失败候选用原tsconfig收齐全部类型诊断，整批修正后统一复查，不改target或跳过类型检查；新stage暂不开始。

r07准备（2026-10-21）：r06完整构建17项收齐，仅复用检查报告缺forbiddenCalls被总门拒绝；本体20项通过。原六服务、价格、allowed保持，无维护/切换，原占用已关闭。仅补真实禁止调用计数，main081f0d36147c288832f189a136338e03934edaae、guarde0ab74f5c3fc3f5328b8f1cdecbbb9396e8b3eac均已推送；同v0.101.1，两完整构建重做。保留6次正式失败、1次窗口间隔拒绝和1次诊断目录拒绝，不抹历史、不降低门。

r06整批证据（18:33Z）：49语法＋25准备器通过，隔离15/15通过，生命周期25保持通过，四个真实缓存参考共184拒绝/接受项通过；同包现网只读HD核对canEnterControlledDrain=true、unstable=false、issues空，原六服务/价格/allowed未变。只补三指纹并重核五文件来源，不删旧缓存或改生产记录。正式根isolation-request-r06.json指向完整原证，仍admissibleForRelease=false；继续第六正式run的鲜准入/两完整构建/保护切换，旧5正式拒绝＋1诊断拒绝保留。

r05正式鲜检查与准确新根因（18:28Z）：新run5887d116的正式15组和生命周期25均通过，随后HD准入unstable拒绝。初看“状态仍变化”只是待核解释，实际63个非退役缓存中58过、5个已于15:14–15:27Z结束且ready的9c39缓存因Unknown tsx cache bytes拒绝；inventory的60个目录提示是同次transient连带，不是60独立故障。全部5×3文件只替换9c39源码根路径即逐字节匹配e01已允许产物，三源文件＋compiler＋tsconfig SHA完全相同。复用费率原单§24.4既有1f7等价路径，不增加发布引擎/依赖或忽略未知缓存。原六服务/价格/allowed、候选根不存在、无构建/adopt/维护/切换已证，failed-r05正常关占用；累计正式拒绝5，诊断目录拒绝1，原证明细保留。一次只读探针字符串换行语法错误未执行远端逻辑，修正后取证成功，原错误也保留。

lead就绪单包r06：冻结r05不动，新控制包只改hd-storage-preflight三个已证明精确缓存条目＋同一五文件来源证明，以及hd-closed-cache-engineering加入9c39引用和五项篡改拒绝，另44模块完全同r05。没有删除/清理缓存、锁或生产记录，原PID/进程组/时间/owner/mode/nlink/软链/未知文件门全保；main356/guard554与v0.101.1不变。先整批隔离15＋现网只读HD准入观察，再正常fresh正式发布，不复用拒绝为许可。当前未构建部署，R01/R02目标与父线程R04不缩减。

r05b隔离重跑完成（18:21Z）：15/15实际通过，生命周期25完整通过，全部日志SHA及原六服务/价格/allowed未变已核。原诊断失败和四次正式失败保留，无第五正式stage、构建或切换。将沿固定prepare及原控制器重新做正式鲜准入和完整main/guard构建；隔离结果admissibleForRelease=false，不代替任何正式门。业务main356b5b07/guard554fcee5仍冻结，R01/R02实效未验、R04仍父线程部署后1张。

r05整批交付与隔离首轮（18:19Z）：真实producer/consumer矩阵已核，45生产模块字节不变；49文件语法及25项准备器检查通过。生命周期原20＋5共25场景在Linux全部通过，含真正第二fresh proof。隔离整15组14过，唯一cutover-safety因lead诊断目录不符合原release-staging前缀拒绝；该原脚本后续nginx捕获还要求UUID目录名，已一次核清。不是生命周期再次失败，不删除原证。新r05b只改诊断目录为release-staging/diagnostics/UUID，无manifest/window/预约或正式stage调用，生产控制及参数不改，整15组重跑中。正式失败累计4，诊断失败另记1；原六服务/价格/allowed未变，无构建/维护/业务写入。资料与原SHA见implementation/fresh-pair-contract-handoff-r05.txt、local-control-verification-r05.json、isolation-request-r05.json、diagnostic-path-correction-r05b.json。所有诊断均不具发布准入效力；正式fresh stage及完整两构建仍待完成。

第四次拒绝与主管执行纠偏：r04 c3e4da1d整15组14过；重复switch污染已排除，第二fresh-pair到真实candidateEntry时因手写build回执缺gateReceipt被拒绝。全部日志SHA已核，原六启动/价格/allowed不变，无候选准备/构建/adopt/维护/切换；failed-r04正常关占用，累计4不清零。停止新增stage。主管要求一次核对整个后半链，不是用户新增产品需求或费用授权；用户R01/R02/R04目标不变。

已实际恢复同Galileo，完整[限定返修包](../docs/materials/2026-10-21-template-restore-fix/implementation/fresh-pair-contract-r05.prompt)只写新r05 fixture/wrapper/profile，45生产模块保持。lead逐项读实际candidate.mjs、switch、pricing-start-pair、guard-recovery、deployed-usage及role控制，确认当前fresh prepare/build回执过简、verify仅读JSON、second proof未调用三处同因缺口；要求复用真实输出构造及消费者、文件权限和摘要绑定，不再补一字段即试。范围映射如下，最终实际修正与验证以交回矩阵/原证为准，不把源码核对冒运行通过：

| 后半链 | 一次核对的合同与落点 |
|---|---|
| prepare | source schema/完整files+fileDetails/伴随文件、真实size/mode/hash；prepared schema/label/来源/manifest与source SHA、运行软链、隔离输入和探针；stage根权属与普通文件 |
| adopt | 实际deployed只读沿用非空归属、迁移004/发布002独立原证与时间、候选迁移程序/SQL同字节、uid1004/mode644/nlink1、数据库身份不回退 |
| buildReceipt | 复用candidate实际生产输出表达式或构造器，不手抄子集；gateReceipt、source/prepared/compiled/log摘要、两探针与真实时间合同；模拟编译不冒真实构建 |
| verify | 接实际verifyCandidate及适用纯消费者；gate文件本人目录下无软链/单链接/uid1004/0600/非空JSON；日志路径/hash、compiled/build、source复核与30分钟门；原生观察单独明示 |
| arm | 实际verifyBoth/candidateInput/buildPair/armGuardRecovery；全源与编译树、运行软链、原guard及immutable、manifest/approval/receipt全绑定，5分钟准入不改 |
| switch | 实际停止/隔离/发布/启动顺序与role旧拥有者控制；旧PID全退才替换、复用首pair与fresh后pair准备身份分开；模拟服务不可回落到真实命令 |
| proof | 实际second proof输出再核run/manifest/pair/source/build、三writer和role、startIntent、DB/价格/只读与历史原字节；不手造final success |

路线仍为fixture局部修正，无新发布引擎/生产门修改。lead另写非准入隔离收集器：复制r04冻结控制，45生产文件按原SHA相等，只换新fixture；从原control-preflight的AST取同15脚本与参数，独立/data诊断目录及TMPDIR，前后鲜核原六服务/价格/allowed，保原stage/batch未变。全部编写完成后才统一执行；结果明确admissibleForRelease=false，不能替代正式新run的鲜准入。目前只编写，未运行隔离15或第五stage。

三次失败后的整链复查（2026-10-21，第四次修改前完成）：r01旧静态源码表拒绝合法9c39；r02混同历史迁移与原build；r03正常首发布后先执行重复switch反例，真实catch保留switch-failure，随后作为正例导入next，history135行正确拒绝。三次run/时间/日志保留；r03整15组14过、19场景未完成。native-refusal-state-r03核原六启动/价格revision/allowed不变，无candidate/adopt/build/maintenance/switch，failed正常收口。前条“新旧构建类型衔接”的初判已纠正。

已读完整fixture及相关producer/consumer，复核build001/migration004/publication002/next003身份、实际switch/proof、非空schema只读沿用、role归属/自然排尽、fresh/reuse证据、正常guard回退与两个故障恢复。选项A把反例挪到末尾仍留顺序耦合，不选；B独立负例fixture且导出成功proof前检查无失败痕迹，选用；C换框架或真实systemd沙箱成本/范围更大，当前无必要。禁止删除失败文件或降history门。

已读[Node20.20.2 TestContext及postRun reset代码](https://github.com/nodejs/node/blob/v20.20.2/lib/internal/test_runner/test.js#L249)与[独立实例测试](https://github.com/nodejs/node/blob/v20.20.2/test/parallel/test-runner-mocking.js#L299)、[Capistrano发布/回退独立Scenario](https://github.com/capistrano/capistrano/blob/master/features/deploy.feature)、DockerGateway及MIT许可证。只借隔离思想，无代码复制/新增依赖/改生产发布系统；远端master仅当时参考，不作已验证安装版本。

由lead直接修新不可变r04检查包，45生产模块字节保持。重复switch独立fixture并核失败痕迹存在，干净正例留原链；原19项保留并增独立反例。整批完成后统一语法/准备、Linux15组/完整场景、两完整构建/Review/保护发布。此前未试第四次；收费R04仍父线程独占。原证私有implementation/native-control-r03-logs、native-refusal-state-r03.json、failed-r03-command.json。

用户已明确授权本次修复；新分支`codex/template-restore-fix-20261021`沿干净3c1c4c6c，预计PATCH0.101.1，发布前鲜核。旧ADMIN/PROJECT/CAN已完成，不恢复旧修改。完整当前进度及私有证据归正式根同一固定todo，保其LibTV等并行记录。

| 编号 | 任务内容 | 完成标准 | 当前状态 |
|---|---|---|---|
| R01 | 修复设置复用与生成后保留 | 风格组、补充描述实际用于本次生成，生成后及刷新可恢复 | 进行中：v0.102.0实页确认旧设置恢复、入新任务及失败结束/刷新保留；供应商失败，成功出图分支仍待验 |
| R02 | 修复版本冲突 | 查明触发原因，正确处理版本变化且不覆盖草稿 | 进行中：已实现并部署v0.101.1，构建检查通过；真实保存/草稿效果待用户手验 |
| R03 | 保护发布 | 必要构建及部署检查完成，提交推送并上线，交用户手验 | 已完成：r08双完整构建、聚焦推送、保护切换及公网/数据保护核对完成；原失败保留，待用户手验 |
| R04 | 收费实测复用闭环 | 新版实际生成1张，核对风格/补充描述真正用于生成且完成后/刷新保留，记录真实费用与结果 | 受阻：已提交唯一1张并核入参/失败后/刷新保留；供应商明确失败无图，5点全退、实际扣0，未重发；成功出图闭环未通过 |

R04执行记录（2026-10-21）：父线程已只读核对xiaobo Chrome与原模板页，无其他相关活跃任务占用证据。CUA连接超时后接续BrowserSkill，列出的原标签页相同；借用确认超时后按工具明确提示停止，session已关闭。没有登录、恢复设置或收费提交，不能声称页面已刷新到新版或实效已验证。已询问用户是否在部署后重新发起一次本人确认，尚未收到回复；原单张收费授权仍有效，不重复请求收费授权、不绕过工具确认。恢复后仍先核实际加载版本和真实报价，再仅提交1张，未知只查原请求。

2026-10-21追加收费实测授权：R01–R03保留，由当前lead继续实现和保护发布。R04由父线程在新版保护部署成功后，通过正常Chrome/当前账号及现有模型，先核实真实报价，只生成1张；未知结果仅核对同一原请求，不换号重发。父线程可先准备浏览器会话与只读测试对象，不在旧版生成或操作共享保存。当前lead与workers均不发收费请求，不扩大业务、费用或权限边界。发布交付须提供精确URL、source、BUILD及可验状态；R04保持待执行/进行中直至实际证据齐全，不以旧用户手验说明终结新增实测。

R04准备现状（父线程回报）：xiaobo Chrome只读识别原模板tab576245085、module8b530765-c95a-421e-aa85-0e131d714a08，页面当前需登录；CUA连接超时，BrowserSkill可列同一页签但借用要求本人确认，超时工具明确禁止自动重复/换工具。会话已stop，无登录或付费；父线程已询问部署后是否重新发起该工具确认。该浏览器证据缺口不影响R01–R03，lead仍不执行浏览器或收费动作，不绕过工具/鉴权边界。

实施合同：仅明确恢复结果设置时启用原任务来源标记，主图及恢复后继续编辑的个人描述优先，风格历史版本保留；普通未保存定义仍沿已保存模板，不能自动发布。报价、单张、批量和新冻结快照统一使用同一来源，原任务/未知请求不重发。R02已定位保留作者草稿分支提前返回而漏更新工作区revision，以及本机草稿旧revision回写；未将此直接冒充用户当时409或消失的唯一触发。保存区分工作区更新与模板内容变化，实际变化采用编辑前/当前/最新三方比较；旧草稿缺原基线时不伪造可自动合并。未知保存继续核对原回执，不用空查询解锁。

本批原生并行已确认server Bohr、release Galileo（均complex_implementer6.1-sol/xhigh）；lead独占前端/冲突并统一Verify与同lead Review，不派独立审核。server确认draft.styleGroupVersions；release采用deployedUsageSchema且与normalContinuation互斥、reuseBuilds必须null。用户本轮补充：新guard必须保留restoredSettings相容reader/报价/服务端校验和旧任务消费者/原回执，不能静默忽略新marker；role-control只在鲜核前次成功发布所拥有的控制且自然排尽后更换。应用main/guard已提交推送，完整构建和上线尚未开始。

实现参考已读[React Hook Form createFormControl.ts的keepDirtyValues](https://github.com/react-hook-form/react-hook-form/blob/master/src/logic/createFormControl.ts)：采用保留已编辑字段及更新保存依据的成熟思路，项目内小型纯函数合并，无新增依赖/框架。Jev本机doctor返回deferred，未配置授权/密钥，0调用，继续本流程。私有工程与发布原证将归[RESTORE实施目录](../docs/materials/2026-10-21-template-restore-fix/implementation/)；旧诊断如下保历史。

整合进度：server已完成六文件交回；lead已逐段核对请求解析、原任务恢复优先顺序、来源关系、历史风格/上下文、单批报价及公开投影，并把studio-restored-settings-engineering纳入现有check-image-recovery。新增检查仅合成数据，尚未执行，不冒通过。release已改用原先真实保留的proof stdout及command receipt，复制原字节到新run，不伪造历史final-proof.json、不改旧时间。等待发布包最终交回后统一Verify；无浏览器、收费请求或生产业务写入。

首轮发布记录：run bd17d86d-ba16-4303-9c2c-1043998a9d04在captureLegacySourceContract被旧十文件哈希表拦住，其中五文件已随合法9c39发布变化；十文件当前Git字节均与原成功发布proof相符。fresh只读核对六个原PID/Invocation/起点、价格revision及启动allowed哈希均不变，stage仅上传输入，无manifest、candidate根或maintenance入口；原占用以failed正常收口。原run/错误/时间不改，Galileo同worker实际恢复，须在新不可变r02整批修正capture到finalize的同类假设后统一检查；无降门、DDL、业务回写或新生成。私有stage-refusal-state-r01、baseline-source-comparison-r01和failed-r01-command为证；本地漏参及输出目录错误均在准备入口被拦后修正，非生产切换。发布控制后续沿单独codex/template-restore-release-control-20261021，不移动已锁定应用main/guard。

| 编号 | 任务内容 | 完成标准 | 当前状态 |
|---|---|---|---|
| D01 | 排查模板设置复用失效 | 找到触发条件和代码依据，区分已确认原因与待核实项 | 已完成限定源码与只读数据调查；具体点击来源和消失时序待核实，未实施修复 |

r03整链复盘补充：原build001、历史migration004、首发布002、后继新pair003独立；第二次消费首发布真实模拟switch/proof产物和未改历史文件。反例补入实际migration-before并先证明正常输入通过，防缺参误过；保原18场景并加身份混入拒绝，共19。45份生产控制不变、无放宽alias保护；同lead逐段核对差异及生产消费者，local-control-verification-r03记录49语法/25准备检查通过，原生15组仍待本轮实际执行。累计失败2，若下次触发3次，先路径/开源实际实现复查及方案比较，再决定后续，不盲试第四次。

17:20:28Z阶段记录：r02返修完成，统一49文件语法和25项准备入口检查通过，同lead源码Review当时未见阻塞项。17:25新run9235eae2真实stage通过，随后整批15组原生检查收齐：14过，仅candidate-lifecycle-engineering失败；新增真实源码入口8项通过，不再是首轮旧哈希拒绝。生命周期模拟将原迁移switch-before写入同一个“从未发布的构建sourceRun”，原alias保护正确拒绝，整18场景未跑完，不冒通过。已鲜核原六启动/价格revision/allowed哈希不变，candidate/adopt/build/maintenance/switch皆未开始；原占用failed正常结束，原证与时间保留。原worker整链返修说明已写、待主管实际恢复转交，不能零散修一条直接重发；新r03不降生产门、不改业务或历史。原证为私有local-control-verification-r02、native-control-r02-logs全15原日志/批次、native-refusal-state-r02及failed-r02-command。以下D01内容保留原调查时点，不覆盖当前实施状态。

范围：用户反馈“转写实（推进）”恢复风格组但补充输入未恢复，生成后设置消失，并出现旧记录描述与其他页面保存提示。数据库当前相近模板名为“转写实（推荐）”，未找到同名“推进”；以下实例为该相近对象，不冒充已锁定用户点击的具体结果。真实Web运行源9c39aeb7de06c3c9e676477febf214c089cb9727/v0.101.0；沿部署源码读取，无业务代码、生产数据或配置修改，无生成、扣费、浏览器和自动回归。

已确认：src/app/image-studio/studio.tsx:2970–3004共享恢复分支仅将风格/提示词组写入设置编辑状态，并清除历史复现来源；1754起生成派生及2848起payload仍取服务器保存定义，shared草稿不传styleGroupIds/skillIds。所以“框内已恢复”不等于本次生成采用，现有成功提示未说明此差异。补充输入仅接受snapshot.personalPrompt；缺字段时保留当前文字，即使旧snapshot.prompt有内容也不会回填。src/lib/image-studio/tasks.ts:1235/1305投影只在sharedLive有效时输出分拆字段；新共享任务889附近会写入personalPrompt，不能一概说服务器没存描述。

只读实例证据：同名相近模板最近12条任务的styleGroupIds/skillIds均为空；2026-10-16及12日的部分历史任务有2个风格且具personalPrompt；2026-10-10的旧普通任务存在1–2个风格、无personalPrompt，其中一条旧prompt长度3。查询仅输出字段存在/长度/计数及有限任务元信息，不读取或外传提示词正文/媒体。证明新旧数据形态和未带风格的真实任务存在，不证明其中哪条就是用户本次点击来源。

尚未锁定：第二条提示来自保存409的工作区revision或模板原件updated_at条件冲突，不足以证明有人在另页编辑；tasks创建本身未见工作区revision递增。前端1934起刷新有保留作者脏草稿、失权清理、无脏草稿覆盖三条路径，不能仅凭“生成后消失”选定一条。需要原结果标识及当时页面请求/现场，才能把源记录、409分支和消失时序逐一对应；本轮未新发收费任务来复现。不把10月13日B规则本身当缺陷：它要求普通新生成沿已保存定义；待修的是显式历史复用与该合同之间的断开，不能擅自自动保存/发布共享模板或恢复未保存拦截。

守门员等价核对：限定故障调查与文档登记；代码链、实例数据、推断分开，主图/权限/旧任务/原请求/费用不动；无业务分级误判。仅本条诊断记录提交推送，不抬应用版本或部署。

### ADMIN-USAGE 管理使用分析（2026-10-21）

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| W01 | 归属与事实合同 | 全来源接入，仅新增归属不改历史 | 源码已落，待统一候选构建 |
| W02 | 统计、明细与导出 | 全量同口径，未知费用不造零 | 源码已落，目录/选中元数据及精确追溯已集成 |
| W03 | 总览、成员、项目 | A总览与B主从详情，原管理保留 | 源码已落，功能用户手验 |
| W04 | 导航、异常、API配置 | 真入口与筛选，原配置保护保留 | 源码已落，待统一构建和同lead复核 |
| W05 | 工作现场与新图项目 | 安全恢复、报价绑定、版本提醒一致 | 源码已落，候选v0.101.0，未发布 |
| W06 | 集成与保护发布 | 新main/相容guard构建、保护迁移及正常发布 | 进行中，未迁移/部署 |

完整工单、A/B概念参考和覆盖/过程证据仅留正式根私有目录，不公开Git。使用事实只读投影与`UsageAttribution`只增表/索引，不回填或重写历史/账单/费用。无自动功能、浏览器或收费验收；U01–U13用户手验。当前已合入原范围Agent文字步骤、目录切换/选中对象元数据、无现成原页的只读详情及未关联费用精确列表。发布沿本项目现网固定入口，不混用旧main/guard成功构建或降低数据/价格/原请求保护。

### RELEASE-FLOW 发布流程固化（2026-10-21 UTC）

| 编号 | 任务内容 | 完成标准 | 当前状态 |
|---|---|---|---|
| RELEASE-FLOW | 固化小改发布流程 | 根因有据、现有入口实际采用修正、必要检查通过，保护不降低 | 已完成：固定入口接入原成功控制，22项离线检查通过，35个保护模块逐字保留；新入口首次真实切换待下次授权发布取证 |

只改发布工具与现有记录，不改业务/价格，不部署重启、不收费或浏览器验收。入口见[现网发布流程](../docs/ubuntu24-deployment.md#sd2-现网发布入口2026-10-21)，正式根费率工单§24.5保留六类根因和原附件。新入口首次真实切换不在本轮范围，随下一次已授权发布取证。

- [x] RATE-FIX（2026-10-20当地，UTC次日）：v0.100.2/e01fb180/BUILD F1nLPH-jZ14gxCVX2c2t4已于04:15Z同run64295afe正常保护部署，Web/image/HD同源，43公网资源核对通过；费率画质/范围/当前价与草稿/采用启停状态/筛选展示修复。原main/154 guard完整成功构建复用、九组原生检查及同lead Review通过；全部原进程自然排尽，历史证书保持，价格全字段前后相等。r15真实guard恢复及r16定向祖先修正原证保留，不按run清失败。已部署，待用户手动验收；无付费/浏览器测试，RATE-ENG3/TRACE/GEN保持暂停。[费率原单§24.4](todo/2026-10-18-points-pricing-settings.md#244-rate-fix-完整实施2026-10-20授权)。

- [x] RATE-CHECK（2026-10-20）：只读核对最后确认规则与线上配置，已采用范围一致：统一10点/元、普通无参考视频六档、中等0.5/最高5点、GPT2停用。新合同最终一位取整，旧合同保留；未改价、未新生成或付费测试，不等同全部真实扣费验收。[费率原单§24.2](todo/2026-10-18-points-pricing-settings.md#242-rate-check-当前规则核对2026-10-20)。

### MV-STATUS 进度与更新专项（2026-10-20）

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| MV-STATUS | 进度与更新不同步专项 | 找到实际原因，修复后定向验证并发布 | 已完成工程及保护部署：v0.100.1；15项无费用检查、原选帧、两完整构建及43公网资源核对通过，真实效果待用户手验 |

范围同时覆盖状态轮询、阶段映射、跨组件更新、新结果到来及客户端更新提醒；沿[整合原工单§11](todo/2026-10-19-multiview-integrated-ux-preflight.md#11-mv-status进度与更新专项2026-10-20)。按最新指令不操作浏览器、不收费测试、不新增生成；不主动调用带finalizer写入副作用的状态GET，不重发、不改历史或账务。先收齐原因；已证缺陷可沿既有授权最小修复，统一定向检查、构建与保护发布。根目录仅固定记录，业务继续使用原干净实施worktree，不恢复TRACE/GEN/RATE暂停任务。

2026-10-20 12:03:57Z保护切换，12:04:35Z同run收口；实际源`1f7eb77bf840fa40fef98fa62e8a63df8c944d6a`／BUILD`2uG8W5tTgBXwS4OpksWRJ`。固定guard`d3994e83416413758ac894819f8c754ce989811f`／v0.100.1+mv-status-guard.1／BUILD`NKrOaZT6yLMmvFDIybYzy`，仅相容程序回退、未演练。原上传证书原字节保留、无新增证明或媒体恢复；三服务同源active、重启0，详见[发布收口§11.3](todo/2026-10-19-multiview-integrated-ux-preflight.md#113-v01001发布收口)。

- [x] 本批必要恢复保护：用户追加要求核清后，确认旧控制的早期原pair恢复与固定guard故障观察均误判保留证书。已单独封存`recovery-certificate-r01`，只修这两处及派生阶段位；Linux21项隔离检查、固定guard原产物/控制/证书只读重验及真实模块加载通过，未线上回退。原冻结包、成功时间、允许清单、业务数据和服务不改，详见原单§11.4。
- [ ] **下一次发布硬前置**：新控制包必须合入§11.4保留证书修正，并验证早期中止和固定guard两条路径后才能进入发布。禁止直接复用旧r08证书断言或删除证书兜底；本批恢复操作只能从封存的`recovery-certificate-r01/run.mjs`进入，正常回退仍需鲜准入，已成功发布不能使用中断恢复例外。混合复用“新main＋旧main作guard”尚不支持，原aa5产物完整重验通过，不据此称旧构建失效。

### 多视图整合批次（2026-10-20）

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| MV-HD / UP-RECOVER | 保留已有修复 | 整合后保留原图显示、上传恢复及保护 | 已完成工程及保护部署；未声称找回截图原文件或48项全部恢复 |
| U01–U06 | 多视图整合体验 | 完成原单实现，A01–A15交用户手验 | 已完成工程及部署；A01–A15待用户手验 |
| PRESET | 下拉快捷设置管理 | 本人可编辑、覆盖、改名、删除；他人共享仅另存 | 已完成工程及部署；两个多视图下拉补齐管理，原生图管理保留；实际效果待手验 |
| RELEASE-FLOW / RELEASE | 发布流程与统一发布 | 新完整构建、保护发布、正式记录齐全 | 已完成：两完整构建、8组控制前置、源码复核、保护切换及42公网资源同字节 |

2026-10-20 09:02Z已部署v0.100.0，实际Web/image/HD源`aa5e1681d5e677ff5fdd96e78eac6fb7e47e6fa4`/BUILD`wdNLcYdCV_QCX_gzgutbH`；09:03Z同run36c11143收口。相容guard`fdd5b70722a118c62b67729c399fe1cdc2b8d4fe`/BUILD`phsYrh0MTxtUUh4Mf4S6D`保留，只回程序，不回生产数据，未演练。详细证据与A01–A15手验边界见[工单§10.2](todo/2026-10-19-multiview-integrated-ux-preflight.md#102-v01000保护发布与手验交付)。后续文档提交不改变实际运行应用源；下方未部署文字为历史时点。

- 当前范围按[整合工单§9–10](todo/2026-10-19-multiview-integrated-ux-preflight.md)；替代下方历史记录中“仅HD与上传、先单独发布旧候选”的批次安排。完整新候选为v0.100.0，不发布旧v0.99.4包。
- 仅运行发布必需构建和隔离内置检查，不执行浏览器功能验收、收费生成或自动派审。正式根保留原图附件及私有发布材料；功能交用户按A01–A15手验。
- 快捷设置改名、删除沿本人权限、版本比对和原操作回执；共享他人设置只另存。原上传、费率、高清后台、未知请求及历史保留，不批量修写数据。

### MV-HD / UP-RECOVER / RELEASE（2026-10-19）

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| MV-HD | 选帧后补原清晰度 | 轻图交互、停下补原帧，原尺寸操作不退化 | 实现完成；完整构建通过，功能待用户手验 |
| UP-RECOVER | 修复上传未知的恢复链路 | 有证据才转状态，保留原文件与请求、不重复上传 | 实现完成；完整构建通过，逐笔证明在排尽旧 writer 后签发 |
| RELEASE | 合并上线 | 聚焦提交推送、保护部署、公网健康；待用户手验 | 旧双包构建通过但已过原时效，未维护/切换；先完整核验发布恢复控制，再准备新鲜 run，不改历史时间或复用过期回执 |

- 正式工单及原附件仍以正式根 `tasks/todo/2026-10-17-multiview-instant-frame-workbench.md` §20/21、`tasks/todo/2026-10-19-image-upload-preflight.md` §9 和 `docs/materials/2026-10-19-upload-unknown-recovery/` 为准；不覆盖其它协作的 MV-PROGRESS-D01。
- 上传截图仅证明一项文件与总数48，不推定同因。该单文件原请求仍 writing、无本人 Asset/回执，服务器未找到原件；浏览器是否仍有原 File 未核。缺原文件时须用户重选同一原文件，沿原请求恢复，不冒称已找回。
- 本批仅 MV-HD 与 UP-RECOVER，按既有常规发布授权在系统拦新及实测自然排空下发布；不借旧维护窗口、不自动重发、不清未知项，不启动 TRACE03、GEN01–02、RATE-ENG3 或进度方案实施。
- 主管已明确批准本批专用故障恢复合同：维护前必须在原五分钟发布窗口与三十分钟候选门有效时锁定唯一已完整构建的相容 guard；仅本 run 故障恢复可保原成功构建时间不变，重新核完整源码/BUILD/资源字节、权限、永久屏障、自然排空及现时数据合同后恢复同一 guard，不继续发 main 或换对象。正常发布门不变；上传证明发布或新 writer 尝试后只能回该 guard，不回 DB/媒体/账务/回执。私有控制原文与证据仍归正式根原单第21.2节，不公开生产材料。

- [x] H01–H10（2026-10-19，工程与保护部署完成，待用户手验）：v0.99.2已上线，Web/image/HD同main6512e723、BUILD laGD9U4RLJWwcK60Qxkxa。固定HD根/原锁、提交后登记、独立公平发现、隔离单图/有限重试、渐进预览、原权限下载及后台状态整批交付，不是只修目录。两完整Linux20构建/默认8组/RATE/HD70与类型lint通过、Review0open；39目标资源及升级layout公网同字节。原图/已有高清/费用/隐藏/未知请求保持，TRACE/GEN暂停。[原单§9.5](todo/2026-10-18-hd-chain-reliability.md#95-h01h10已保护部署待用户手验当前)。

  9b720于22:37:38Z在有效批准/构建时效内切换完成：旧三服务自然结束，精确旧Web保护实际安装/恢复、新pair/prestart及两入口200通过；22:41终核原数据/其它三服务保持，正常Restart/Timeout策略已恢复，临时run drop-in已撤，HD canonical/原锁/no-fork及同一既有ready直接读取有证。主6512/guard4e040已push，guard完整BUILD oAi35q9S2WJaIg3uq38Pc保留，仅三服务相容程序回退、未演练。73发布/原生原件及两包各43工程原件归正式根；之前Mac未通过、全部Linux失败/恢复历史仍保留，不抹失败或重编码。守门员finish无blocking warning，真实功能和旧客户端升级弹窗仍用户手验。

MV13–MV17已于2026-10-19 15:13:19Z保护部署v0.98.0，待用户手动验收。实际Web/image同源058cc070f42b6d6ab148243a71c9df23ea9065c1，BUILD9jE1upB8dBEzxH2oF2C8i；双完整构建/原生门/同lead Review0open，公网基础/定价9资源及多视图定向8资源同字节，原DB/费用/原图/隐藏/未知上传/作品和四后台保持。TRACE/GEN暂停不变；性能仅同原片隔离对照，不冒用户Chrome整页实测。原工单§15.6与正式根私有9e54 run为证据入口，失败历史保留。

- [x] MV17（2026-10-19）：同workId普通编辑/自动/普通保存更新原作品，仅显式另存新建；原mutation/CAS/账号隔离与原画质保持，既存同名/不同源作品不去重删除。已随v0.98.0保护部署，待用户手验；用户已明确参考生图模板，inline截图附件缺口保留。[正式原单§15.4](todo/2026-10-17-multiview-instant-frame-workbench.md#154-mv17追加同作品默认更新用户明确要求)。

- [x] MV13–MV16（2026-10-19）：生成设置/独立360提示词版本及实际选帧方案保存、另存、默认授权同事共享；视频实高加倍与首用循环，左右调帧用轻量atlas，导出/作品仍原尺寸。已随v0.98.0部署，功能用户手验；无媒体/项目权限共享、原未知/费用不改。[正式原单§15](todo/2026-10-17-multiview-instant-frame-workbench.md#15-mv13mv16-保存设置与即时调帧2026-10-19已部署待手验)。

- [x] FIX01（2026-10-19）：UP01/UP02已保护部署v0.97.1，待用户手验。实际Web/image同源e6bbdb0a／BUILD IpkPjAZqZMQr2xbzi7C7w；Linux20主/相容guard完整构建及既有RATE/image与上传工程门、同lead Review、公网9资源同字节通过。固定canonical安全兼容、原nonce前置拒绝、逐文件原因及真实恢复动作已交付；30旧未知上传/60回执/DB/费用/19leaf与四后台保持，旧writing未解锁重发，TRACE/GEN仍暂停。正式原单§8及私有d983e8ce run在项目主目录，不推原图/DB/私有诊断。

- [ ] MAT-M01／MAT-M02／RELEASE（2026-10-18）：手机添加/上传素材弹窗专用紧凑布局及12–24张自适应分页正在实施。保留常显来源、全部筛选、上传/选择/权限与恢复，取代只按三行限制；完整构建与保护部署后用户手验。[正式计划](todo/2026-10-02-unified-resource-library.md#mat-m01mat-m02-手机素材选择与分页2026-10-18)。

- [ ] IMG-VIS01／IMG-VIS02／RELEASE（2026-10-18）：已部署 v0.95.3，待用户手动验收。完整返图尺寸/格式不符仍显示并保留普通操作；用户指定原图已同字节恢复原任务/本人结果列表，原参数与退款账本不变。实际80d5cf6f／BUILD rTIGsl4F2099Dbb_cnZSp，主/相容guard完整构建及各27组内置检查、30公网资源与访问保护通过；web/image同源，HD/作品/角色/DB/配置保持，无生成/重发/DDL。相容b4f489ff回退保新reader，不能直接退旧e92，未演练。正式工单为项目主目录 `tasks/todo/2026-10-10-fluxport-image-api.md` §17.5，私有原图及恢复/发布证据在同根 `docs/materials/2026-10-17-image-content-incident/inc24/`，不推公开Git。

- [ ] CTX-UI01／CTX-UI02／RELEASE（2026-10-17）：已部署 v0.95.2，待用户手动验收。模板工作台工具栏已移除共享状态文字和通用“保存失败”文字，保留共享开关的可访问名称与错误重试入口；“变更记录”已移入“模块上下文”弹窗，沿用原权限、分页、近时和错误重试。实际源码 `8fea472b41d8289306907c7893486673ed7375c0`，BUILD `SAg5SzejilemGjHuVxhE5`；本地／服务器完整构建和内置检查、公网 release／config／login、模板页 30/30 静态资源、数据库只读完整性及服务健康检查通过。只切换 `sd2-gray` 网页进程，图片生成、多视图作品和反馈进程未重启，数据库／配置／媒体未改；未运行浏览器、收费生成或功能验收。完整 v0.95.1／`5a59c00aaba195c42d90c612a37224ad59b12ee0`／BUILD `Jm1epHEo3L4CXMlMABTM1` 保留为程序回退，未演练。[原图与资料登记](../docs/materials/index.md#模板工具栏文案与变更记录归位2026-10-17)。

- [ ] [3D多视图即时选帧与全宽工作台实施计划](todo/2026-10-17-multiview-instant-frame-workbench.md)：已完成页面结构、约1秒卡顿根因、JPEG图集v1、滑轨／倍速／指定帧及风险闭环终审；当前未实施、未构建、未部署、未生成扣费。实施前重锁最新正式源，保留D01–D20、MV05、原画质、权限、作品、恢复与兼容回退合同。

- [ ] PAGE03图片结果翻页已部署v0.94.5，待用户手动验收：单张/批量及原请求确认受理后回当前模板全部结果最新页，顶部/底部复用同一翻页；图片结果卡与资产图片卡移除“已对账”徽标，真实账务不改。实际Web源`ad6f6bdf916de1e3a5e642a16ef6e5d8c977a153`、BUILD`sphjfz9ljJjkXayv0bRJv`；服务器完整候选构建和公网版本/静态资源检查通过，图片worker未重启，无生成扣费。待验：真实生成后的自动跳页、两处翻页同步、手机布局及旧客户端更新提醒。

- [x] B18工程交付：同v0.50.0已部署60b/BUILD WfltAR1-_emLNggnJQikz，统一隔离及主管同产物10项实页PASS，包含cursor真正新24条仍三行与reset；主管session已停止，源码不再改/测/部署。原17并未全完成，CUT-A2/NAV2/PIN1、真实付费ZIP/物理touch/clipboard缺口及新FB未实施保留；私人JSON/作品截图不推公开Git。

- [ ] 当前60b/Wflt同产物主管最小实页复核PASS：SIDE sticky/URL刷新/明确链接、CMP modeoff换图/两pane/分层返回、PAGE18横竖屏三行/next/刷新/resize恢复；无新生成/上传/费用。数据cursor-more主管补证中，三原受阻及付费ZIP/物理touch/clipboard缺口不变，不能原17整单结项。两张真实作品像素只私有归档，源码/运行冻结，lead不再改源/测试/部署。

- [ ] PAGE18及三review fixes同v0.50.0已保护部署，当前冻结运行60b2001/BUILD WfltAR1-_emLNggnJQikz，完整候选、877源文件及15公网检查通过；SIDE/PAGE18隔离6组、未读10项通过，CMP原6组复用。391回退tag/构建/源码保留，worker未重启。待主管独占真实浏览器同产物最小复核，不冒称原17项全完成；CUT-A2/NAV2/PIN1及真实付费ZIP/触屏/clipboard/像素缺口保留，新CMP同行/左右顺序未实施，未读禁止折叠gate未改。[当前同编号表](todo/2026-10-04-template-context-version-code.md#17-大图自由选择对比对象与同批收尾2026-10-07公开安全回执)。

- [ ] 2026-10-07同一17项v0.50.0批次已保护发布，真实UI核查中：实际built/deployed-source391f741，BUILD vY7OzJRcpu43z04VlqWd_；14组隔离及受类型修正影响7组通过、服务器完整build通过、12公网静态资源200/SHA一致，worker原PID/InvocationID保持。主管Ego68确认正式版本并开始整批核查，source冻结，执行者只记录收尾、不追加测试/改应用/部署。CUT-A2本人绑定、NAV2真实用途图/脚本、PIN1位置仍缺，不能整单结项。[同编号17行表及回退](todo/2026-10-04-template-context-version-code.md#17-大图自由选择对比对象与同批收尾2026-10-07公开安全回执)、[交付](../docs/materials/2026-10-06-batch-simplify-cutout-handoff/implementation-v0.50.0/delivery.json)、[统一diff](../docs/materials/2026-10-06-batch-simplify-cutout-handoff/implementation-v0.50.0/source.diff)。正式根完整外来第17/18节与私有资料未被本公开回执覆盖；三次误判分别留事实，不标无。

- [ ] 2026-10-06：LIKE1-LIKE3收藏与点赞合并为“喜欢”，采用用户指定Bencho Like UI与动效；[正式工单](todo/2026-10-06-unified-likes.md)。v0.49.0/9adbaa2/BUILD qm5JfAJ6THxzn3X5MOiUZ已部署；LIKE1/LIKE2实现及发布完成，真实历史/视觉/触屏待用户手动验收，LIKE3发布检查完成。本人旧记录并集保留，历史私人收藏仍私密；[统一diff](../docs/materials/2026-10-06-unified-likes/source.diff)、[交付证据](../docs/materials/2026-10-06-unified-likes/delivery.json)、[公网证据](../docs/materials/2026-10-06-unified-likes/public.json)，可回退。

- [生成过程耗时统计 TIME1](todo/2026-10-06-generation-timing.md)：v0.48.0/ecbbc325/BUILD F2D7ZkKByROZ0JjfpqvaX已部署，待用户手动验收；管理中心增加视频、超分、图片的真实耗时/有效样本、模型线路对照及CSV。只读计算、不改生成与计费/schema，0收费任务；构建、类型/lint、服务及15项公网发布检查通过，不冒充效果验收。正式原文及证据归项目主目录。

- [设置保存成功关闭统一修正 S1/S2](todo/2026-10-04-settings-save-close.md)：2026-10-04 v0.39.1已部署；图片/视频上下文、模板编辑弹窗及后台 API 设置统一成功退出、失败留输入，多表单与新草稿保护。源码9c8a9ac（codex/settings-save-close-20261004），衔接v0.39.0保留原新版功能，构建/17源码/19新公网静态/4服务检查通过；待用户手动功能验收。[统一diff](todo/2026-10-04-settings-save-close.diff)、[证据](todo/2026-10-04-settings-save-close.evidence.json)。
- [D1统一素材库实施与发布](todo/2026-10-02-unified-resource-library.md#10-最新设计实施与发布2026-10-03)：按设计v1.2.0与v2原图实施；图片/视频参考直接开库，库内上传、类型/来源分离，真实图集/项目、全范围搜索、收藏、最近选用与顺序添加接通。v0.37.0已部署正式站（应用源码6d2f390，来自codex/canvas-liblib-layout，本目录仅同步记录）；构建/远端/公网/回退证据见工单，待用户手动验收。L2部分完成：use-only且无原图下载权限的共享/公共图片不能用于图片工作台，明确禁选；视频参考保留原ReferenceImage适配。[资料索引](../docs/materials/index.md#统一素材库批准实施)。
- [C3/C4更新提醒](todo/2026-10-02-feedback-primary-navigation.md#c3c4更新刷新与外部提醒2026-10-03)：已部署v0.36.10，源码b26f9d216949c3601d2cc36d050e6fc922422ab1、BUILD MFC_yPnyTMuIibuxAwjsx；去掉无条件刷新二次确认，安全存入浏览器的模板草稿不误报丢失，真正保存/上传未完成及保存失败仍保护。外部保留版本提醒及刷新入口，不展示/返回更新摘要；23公网静态/8源码一致，4服务active，待用户手动验收。[原图索引](../docs/materials/index.md#更新刷新重复提醒与外部摘要)、[统一diff](todo/2026-10-02-feedback-primary-navigation.diff)、[证据](todo/2026-10-02-feedback-primary-navigation.evidence.json)。
- [C2外部视频扣费金额](todo/2026-10-02-feedback-primary-navigation.md#c2金额显示续办2026-10-03)：已部署v0.36.9，源码527d925ae1943557d164858f0a74cc7e1fd62c85、BUILD gbpec82z8F5gOaOcQAm6y；同普通生成账单模型/参考类型费率×真实生成用量显示金额，实扣优先、估算注明；19公网静态/8源码一致及4服务active，待用户手动；无现金账务回写或权限修改。[资料](../docs/materials/index.md#外部账号视频封面费用)、[diff](todo/2026-10-02-feedback-primary-navigation.diff)、[证据](todo/2026-10-02-feedback-primary-navigation.evidence.json)。
- [C1上下文复制粘贴](todo/2026-10-02-feedback-primary-navigation.md#c1上下文复制粘贴2026-10-03)：已部署v0.36.7，源码8f481400ecfbbcd8b50d021117e77f933221f731、BUILD hdFoauPtV4mwfhsevAtTe；图片/视频模板及同类通用上下文框上方增加复制全文、按光标/选区粘贴按钮，权限/字数/保存保护不变；20公网静态/8源码一致、4服务active，待用户手动验收。[资料](../docs/materials/index.md#模板上下文复制粘贴)、[统一diff](todo/2026-10-02-feedback-primary-navigation.diff)、[证据](todo/2026-10-02-feedback-primary-navigation.evidence.json)。
- [P1弹窗定位与T1文案选项测试](todo/2026-10-02-feedback-primary-navigation.md#p1统一弹窗定位2026-10-03)：P1已部署v0.36.6，源码f1f6db05347f0713fc1d5186a4b2e1751b3b4fb0、BUILD zLCFc71j3c0EpKfW2zQ7I；共享短确认/命名框靠近按钮并避让，完整设置不改，20公网静态/5源码一致、4服务active；待用户手动验收。T1经用户明确执行后已真实测试6个文案GPT模型，6/6短请求成功并返回有效prompt JSON，各一次、零重试；1265 tokens，实际费用未返回，不含浏览器/队列全流程测试。[证据](todo/2026-10-02-feedback-primary-navigation.evidence.json)、[资料](../docs/materials/index.md#弹窗位置反馈)、[diff](todo/2026-10-02-feedback-primary-navigation.diff)。
- [R1图片生成重复确认](todo/2026-10-02-feedback-primary-navigation.md#r1图片生成重复确认2026-10-03)：已部署v0.36.5，源码47d3528c3a2b5715e81cfb4a64626c1d39abf938、BUILD jecj9uPdtiWkqyM2f-FR7；删除任意旧待确认任务/复现来源触发每次生成确认的7行条件，保留同步锁、requestId及未确认原请求只查询保护。候选build及20公网静态/4源码一致、4服务active；未运行生成或浏览器功能验收，待用户手动。[原图索引](../docs/materials/index.md#图片生成重复确认反馈)、[diff](todo/2026-10-02-feedback-primary-navigation.diff)。
- [模板保存与主图默认 N1/N2、最新生成异常 G1](todo/2026-10-02-feedback-primary-navigation.md#图片模块保存位置主图默认与g1诊断2026-10-03)：N1/N2已部署v0.36.4，源码0fcea7dd2a91a5de427a1e1c9934c176e146fb9a、BUILD 0I77QmnNWDzJglbNdkjLN，20公网静态/9源码一致及4服务active；用户手动验收待办。N1保存按钮数量设置下方靠右留白，N2新建/缺省主图最多1张、已有设置不覆盖。G1只读明确最新3条10-12秒HTTP 502无图，接口内部原因未知、不重发；[本轮附件索引](../docs/materials/index.md#模板保存与最新生成异常2026-10-03)。后续待办：待确认状态应清楚展示已有HTTP错误事实，不改变未知受理和退款保护。
- [主图导航及视频参数 I1-I6](todo/2026-10-02-feedback-primary-navigation.md)：v0.36.3已部署，最新运行源码8315f02776290cda1c0f1e7286856d193f95dfca、BUILD TIe6lesNJcjyQirM3FMpx；I1-I5代码/部署完成待用户手动，I3模板工作现场按surface/user本地持久化并迁移旧session记录。D1最新候选内置检查/4服务/20相关公网静态/2变更源码一致通过，首次整批27静态/20源码证据作为历史保留；[证据](todo/2026-10-02-feedback-primary-navigation.evidence.json)/[统一diff](todo/2026-10-02-feedback-primary-navigation.diff)。正式资料根目录/Volumes/Data/Projects/video-api-debugger；W1视频标注原图仍待归档，不称附件齐全；I6故障阶段明确，底层网络/代理/上游原因无法追溯待查，不改Provider/等待/重试/积分或DB。

- [模板工作台体验优化 WS1-WS7](todo/2026-10-02-template-workbench-ux.md)：v0.36.2已部署；WS1-WS7实现及发布检查完成，待用户手动验收。源码f647817，BUILD OlWyIuDDh1fBfDOaID4Tt，4服务/21公网静态/15源码一致；图片worker未重启。正式正文、既有附件与[发布证据](todo/2026-10-02-template-workbench-ux.evidence.json)归入主目录；无bulk视频契约按待确认，不新增后台。

- [加载与体验优化 U1–U6](todo/2026-10-02-loading-ux.md)：v0.36.1已部署；源码实现、发布必需检查与安全部署完成，待用户手动验收。运行源码8acaf46，BUILD Ec6Hfe91C-vrdLDtYaCKN，4服务/40公网静态/24源码一致、图片worker正常排空；完整正文、既有附件入口与[发布证据](todo/2026-10-02-loading-ux.evidence.json)归入正式根目录。

- [画布视频方案拆分 v1.1.0](todo/2026-10-01-canvas-plan-split.md)：v0.35.0 最终产物已部署；SP1–SP5 含历史查询收尾修正已实现并部署待用户手动验收，SP6 发布检查及正式归档完成。真实资源ID复用，assetId 如实 null，不创建 Asset；源码80afb99，BUILD ILxByLZ7_8R-4aPl4WWhH，4服务/32公网静态/10源码一致；原版与中间候选均可回退。全文与证据归入 `/Volumes/Data/Projects/video-api-debugger/tasks/todo/`。

- [模板主操作与产品弹窗](todo/2026-10-02-template-primary-actions.md)：v0.34.2已部署；G1/G2完成，G3代码已实现并部署待用户手动验收，G4构建、正式公网32项静态检查、回退及归档完成。

- [统一创作资源库功能盘点与整合建议](todo/2026-10-02-unified-resource-library.md)：I1–I3盘点、A1–A4审查完成；3个代码问题及6处体验问题已部署v0.34.1，R3发布检查完成，R1/R2待用户手动验收。统一资源目录仍待后续批次；正式正文和原图已归入项目主目录，发布预约流程缺口已如实登记。
- [图片复制、站内分享与模板离开提醒](todo/2026-10-02-media-copy-share.md)：v0.34.0已部署，M4发布检查完成；M1-M3已上线，待用户手动验收。
- [画布输入面板、连接菜单与风格广场](todo/2026-10-01-canvas-liblib-layout.md)：v0.33.0已部署，L4发布检查通过；L1–L3/L5–L7实现已上线，待用户手动验收。包含文本快捷栏、通用/专属规则和模板页六种文案模型。
- [图片下载超时与原图找回](todo/2026-10-01-image-download-timeout.md)：v1.1.0 ID1-ID4 已实现并部署 v0.36.0，待用户手动验收；最终源码afc4489、BUILD vNT0S5yAGwiHTBok0KVLe，4服务/25公网静态/14源码一致，原请求查询已从新生成条件解耦、worker正常排空、回退点和完整记录到位。I1及D1/D2/T1-T4历史保留，旧图未救回；上游查询/幂等未确证、透明请求未开放、已退款终态不自动领图。正式正文、参考原件与发布证据见资料索引。
- [图片模板通用上下文恢复与全局生效](todo/2026-10-01-image-studio-global-context.md)：2026-10-01 已恢复批准原文，v0.30.1 已部署；两组非付费定向测试和发布检查通过，待用户手动功能验收。
- [IP 生成接入 Seedance 2.5 与完整交付闭环](todo/2026-10-01-ip-seedance25.md)：2026-10-01 实施中，默认 2.0 不变；完成后自动部署，用户手动验收。

### AV01–AV07 全站同类媒体预览合并方案（2026-09-30，已部署v0.28.0，待手动验收）

用户反馈：资产栏非宽屏视频及图片预览体验差，要求找合理方案/开源优选；随后要求查找其他同类问题一起合并规划。沿用AV01–AV04，新增AV05–AV07，不拆成重复方案。用户随后明确“修改落地”，开始执行；开工核对线上v0.27.0、源码f729a63，当前工作区4cd48b5仅多规划记录且干净。候选v0.28.0，不迁移数据库、不安装依赖、不付费生成；构建发布后交用户手动验收。

- 已确认代码原因：`src/app/globals.css`的`.asset-detail-drawer`宽度上限440px，`.asset-detail-preview`固定16/10；`src/app/assets/page.tsx`虽读实际宽高，结果只决定is-portrait类，没有改变外框。图片详情直接使用thumbnailUrl，放大不能自动获得原图细节。收藏的ContentPreview与普通详情为两个入口/容器规则，现有ZoomableImagePreview又有独立图片全屏能力。不能说所有问题均由CSS造成，具体媒体失效/编码故障需另查。
- 采用方案：保留资产网格、选择/框选、筛选、排序与原详情字段；点击媒体打开统一近全屏查看器，详情按钮打开可折叠信息区。图片复用现有ZoomableImagePreview的鼠标轴心缩放、拖动防误关闭与对比能力，视频保留原生video播放，用一个共享尺寸适配规则覆盖生产历史、项目、收藏、赞过、图片/上传入口。不为本次把全站所有查看器推倒重做。
- 尺寸按媒体真实宽高及实际可用舞台宽高取较小缩放比例，默认完整显示、不拉伸不裁边，不固定16/9或16/10。元数据未就绪时稳定占位，图片onLoad/视频loadedmetadata校正，容器变化用ResizeObserver；顶部操作栏、底部视频控件、手机安全区先扣除，信息区不挤占竖片。横屏按宽、竖屏按高、方图按短边适配；长图提供适合窗口/适合宽度/实际像素，超宽图可放大平移。只在当前打开的媒体上读取元数据，不批量下载全列表。
- 图片源分层：缩略图用于列表/占位，预览用受权限保护且确实存在的高清接口，需要时明确加载原图；实施先核对各接口能力，不假定都有高清层。view/use/download权限不能因查看器合并而扩大。普通预览只保持当前一个播放器，切换/关闭停止上一段，controls/playsInline/fullscreen可用；超分双视频对比是明确例外，保留同步播放/暂停/定位。拖进度条不能触发关闭、切换或图片拖动。
- 连续性：上一张/下一张沿用当前筛选顺序，在已加载边界按需取下一批，失败可重试；关闭恢复原条目位置、焦点和批量选择。按账号+内容ID+版本保存安全查看状态及视频位置，恢复到暂停态，显式链接优先；不存签名URL、不恢复播放声音/下载/生成。内容删除或撤权返回安全占位，不展示旧敏感缓存。
- 开源查证：已读[Yet Another React Lightbox VideoSlide源码](https://github.com/igordanchenko/yet-another-react-lightbox/blob/main/src/plugins/video/VideoSlide.tsx)的容器测量/按比例计算/离开暂停实现，以及[Video](https://yet-another-react-lightbox.com/plugins/video)、[Zoom](https://yet-another-react-lightbox.com/plugins/zoom)文档；[package.json](https://github.com/igordanchenko/yet-another-react-lightbox/blob/main/package.json)声明React18兼容及构建/测试，许可MIT。适合作为统一开源替代候选，但现有图片对比、任意拖移、防误关闭、鉴权和点赞控件仍需适配；本轮未安装、未评估构建后实际包体/完整依赖安全。当前推荐参考其尺寸算法、独立实现容器，先复用已有图片能力，减少行为回归风险。
- 其他候选：[PhotoSwipe官方说明](https://photoswipe.com/custom-content/)以图片为主，视频需自定义，不作本次混合媒体首选；已读[anvaka/panzoom源码](https://github.com/anvaka/panzoom/blob/main/index.js)及说明，适合后续确有手势缺口时替换图片缩放内核，但它不是视频播放器，本次不与现有缩放同时叠加。没有把搜到项目当成已验证可用。

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| AV01 | 预览入口与根因 | 普通资产/收藏/图片/视频入口及布局源核对 | 已完成本次同类入口源码盘点；未浏览器复现 |
| AV02 | 统一自适应查看器 | 按真实比例完整显示，详情可折叠，原列表操作保留 | 实现与部署完成，待用户手动验收 |
| AV03 | 图片视频交互与恢复 | 高清/原图权限、缩放、防误关闭、视频控件、关闭返回和安全恢复完整 | 实现与部署完成，待用户手动验收 |
| AV04 | 发布与用户验收 | 必需构建/回退/公网检查，交用户横竖方图等样例手动验收 | 发布检查、回退保护与交接已完成；功能待手动验收 |
| AV05 | 媒体地址与传输 | 封面/播放/原图/下载用途分离，正确类型与分段响应，原权限不扩大 | 实现与部署完成，待用户手动验收 |
| AV06 | 普通入口统一接入 | 资产、收藏、生成参考素材、图集、模板产物和项目任务复用预览，选择行为保留 | 实现与部署完成，待用户手动验收 |
| AV07 | 专用场景适配 | 超分双视频同步、画布节点交互、移动端手势及例外边界有明确交接清单 | 实现与部署完成，例外已记录；待用户手动验收 |

#### 实施记录

- 发布：v0.28.0，源码`697e2c3880bf89ccd42caaa590af63d540d50f3b`，BUILD_ID `hgGT2pMaWEoRTJYIs4xwS`。入口：[资产](https://sd2.youdooart.com/assets)、[模板工作台](https://sd2.youdooart.com/template-studio)，其他接入入口见下表。[统一代码差异](https://github.com/goukiyang/seedance-api-debugger/compare/4cd48b5cb0db00d545002d9759fc696cedb023ba...697e2c3880bf89ccd42caaa590af63d540d50f3b)。29个文件，未增加依赖或更改数据库结构。
- 发布检查：本地TypeScript/diff通过，服务器独立候选`NEXT_DIST_DIR=.next-prod-candidate npm run build`退出0（保留既有非阻断img/CSS等警告）。本地源站与公网release均0.28.0，config/login均200，公网来源server-42-193；共享chunk `9382-8936414ff21b0573.js`公网200并与服务器文件SHA-256一致，包含图片/视频两种新查看器标记。四个服务active/running，NRestarts=0，三个运行媒体目录软链接保持不变。切换时首次源站探测早于进程就绪、短暂连接失败，随后的有界重试成功；未回滚。沿用现有ReleaseNotice，未操作旧浏览器验证升级弹窗。
- 画布静态脚本未登录访问返回307到本站login，属于原有访问控制；已核对服务器app.js新预览消息与index.html缓存标识，未为检查放开权限，未执行已登录画布页面/功能验收。首轮发布检查脚本把该受保护地址误按公开资源期望200，已修正检查口径，不是应用构建或上线失败。
- 回退：已推送`rollback/2026-09-30-before-media-preview`，指向v0.27.0/f729a63；分支提交已推送并用ls-remote核对。服务器保留`/srv/video-api-debugger/backups/media-preview-697e2c3880bf89ccd42caaa590af63d540d50f3b`旧source/live-build及完整性通过的DB快照；构建使用快照，不写生产数据库；回退仅切代码和构建，不恢复整库。归档两端SHA-256一致`57e1661b6273e7fd54732c80a3e2905c817df14b681689df409df107b2a2d138`。发布窗口开始/完成已登记。
- 主控负责媒体读取、整合、版本与发布；GPT-6 Luna XHigh三个内部执行子任务分别完成共享预览、普通入口、任务/画布适配。不开独立新后台、不新增依赖。代码交接仅静态核对，统一构建在全范围完成后执行，不做浏览器/付费生成/自动功能验收。
- 任务/超分：舞台按稳定可视窗口预算适配，不根据当前滚动位置把屏外结果压成零；保留同步播放/暂停/定位与原全屏。单视频另有共用预览入口，打开前暂停页内视频。
- 画布：已入库图片与视频任务的更多菜单新增预览，保留明确的新标签/原图/任务详情等入口；同源且当前iframe消息只携带真实内容ID，父页重查权限并核对归一编号及受限预览路由。未动画布坐标/拖动/缩放/撤销/保存。没有持久编号的临时图片保留旧入口，当前无独立音频节点，不伪造音频工具。
- 后端：参考媒体新增preview用途；图片无原件下载权限时保持既有缩略图可见度，视频/音频仍需既有使用或下载权限。无视频封面返回暂无封面，不把整个视频伪装成缩略图。共享流式读取用于本地任务视频及参考媒体，支持HEAD/206/416和取消；远端逐跳公网DNS校验及固定地址、无凭据转发、响应类型检查。远端单响应上限2GiB、DNS10秒、等响应30秒、无数据60秒、总限10分钟；不改变生成上传限额或上游结算，远端IPv6-only地址暂不支持。
- 首轮统一静态检查发现两处类型错误（旧尺寸setter残留、选择DTO空值），以及预览翻页改变底层列表、连续跨无媒体页面请求无界的问题，整批修正后再统一检查。图片模板仍复用已有受保护的studio媒体地址，保留高清/完整原图切换，不因统一入口退化为只能查看2048预览。
- 修正后`npx tsc --noEmit`和`git diff --check`均通过。资产使用独立预览序列与分页，不改主列表页码/选择；资产和收藏每次最多检查3页，保留游标供继续查找，读取中/失败提示常显并在成功时清除。已有图集选择、项目任务入口提供单项预览，未新增跨图集/项目连续导航；模板连续导航限当前已加载结果，不自动跨模块。
- 文件分工：`src/components/MediaPreview.tsx`及样式负责共享媒体舞台；`ZoomableImagePreview.tsx`及样式负责缩放/双指/对比/防误关；`src/lib/hooks/use-media-preview-state.ts`负责安全状态保存；`src/lib/media/preview-response.ts`及三个媒体route负责用途、鉴权后的流式读取，`src/lib/content-reactions/content.ts`选择现有有权使用的图集引用。资产页、ContentCollections、GenerationComposer、ReferenceThumb、ReferenceAlbumPicker、UploadedImagePicker、图集详情、image-studio/studio、VideoTemplateWorkbench、项目页逐一接入；任务详情及globals.css适配单视频/双视频；CanvasFrame和画布app.js/index.html适配持久产物预览并更新缓存标识。package两个版本字段、release摘要及本todo记录交付；未改依赖。

#### 同类问题盘点与合并处理

以下“代码确认”只确认源码路径/条件，不代表已在生产逐项复现；视觉溢出、网络耗时和历史数据命中率交手动核对。不把所有固定比例缩略图当成缺陷。

| 范围/位置 | 证据与问题 | 合并处理及归属 |
|---|---|---|
| 资产详情：`src/app/assets/page.tsx`、`src/app/globals.css` | 代码确认440px窄栏、16/10外框、图片用thumbnailUrl；实际宽高未参与外框适配 | AV02/03：主预览完整显示、高清按权限加载；保留网格及详情字段 |
| 任务详情/超分对比：`src/app/tasks/[id]/page.tsx`、`.task-result-stage` | 单视频固定16/9且min-height300；双视频面板有独立最小高度，全屏另有规则；竖片和矮窗口存在适配风险 | AV02/07：共用可用空间计算，双视频各自contain；保留同步与全屏，不硬套单播放器 |
| 图集选择弹窗：`src/components/ReferenceAlbumPicker.tsx`、`.album-media-preview-modal` | 视频宽100%，容器限宽但未限高；竖视频可能超出屏幕，图片和视频使用不同弹窗 | AV02/06：统一舞台高度与操作区，视频不按宽度无限撑高 |
| 参考媒体地址：`ReferenceThumb.tsx`、`ReferenceAlbumPicker.tsx`、`collections/[id]/ReferenceAlbumDetailClient.tsx` | 代码确认视频预览存在thumbnailUrl优先；ReferenceThumb内嵌播放用originalUrl，但打开预览传thumbnailUrl优先的地址。有封面时可能把图片当视频 | AV05优先：poster仅作封面，播放地址必须对应可播放资源；音频同查，不靠后缀猜类型 |
| 参考内容接口：`src/app/api/reference-images/[id]/content/route.ts`及图集DTO | thumbnail分支优先返回封面，却以原资产mime_type响应；无封面时回退原媒体。原图与预览有不同权限，不能只把前端全部改成original地址 | AV05：按实际返回内容给MIME，区分用途和允许动作；保留view/use/download边界，不新增下载权限 |
| 同一参考内容接口的传输 | 本地readFileSync、上游arrayBuffer整文件读完再返回，未处理Range；存在起播/拖进度等待和内存风险，本次未测量耗时 | AV05：复用`api/video/play/[id]/route.ts`已有流式/Range逻辑，核对206/416/HEAD、取消与资源释放；继续鉴权及公网地址安全校验 |
| 上传素材选择：`src/components/UploadedImagePicker.tsx`、图集详情 | 图片有放大入口，视频/音频点击为选中；图集详情也存在预览外观但实际选择的按钮 | AV06：明确分开预览与选择，保留多选/配额/已在工作区状态，不能把原选择动作暗改成打开弹窗 |
| 普通生成/收藏弹窗：`GenerationComposer.tsx`、`content-reactions/ContentCollections.tsx` | 各自容器/媒体/关闭规则，视频有autoPlay且部分无playsInline；收藏刷新处理会setPreview(null)，焦点恢复或点赞事件可打断查看 | AV03/06：明确用户点击播放与恢复暂停，统一关闭/焦点/键盘；刷新列表不关闭仍有效的当前内容，撤权删除则安全关闭 |
| 模板图片预览：`src/app/image-studio/studio.tsx` | 代码确认预览onClose同时清空selected和downloadMode，关图会丢批量选择 | AV03/06：关闭只结束预览，选择与下载模式由显式退出操作结束 |
| 图片查看器：`src/components/ZoomableImagePreview.tsx` | 已有鼠标轴心缩放、拖动阈值和焦点管理；当前单指针拖动未见双指缩放，工具栏换行与固定高度扣除存在遮挡风险 | AV03/07：保留已有能力，补双指/触屏边界、实测工具栏高度、真实像素倍率语义；不是直接宣称现有组件已覆盖手机 |
| 项目/生成卡片：`src/app/projects/[id]/page.tsx`、`TaskVideoThumbnail.tsx`、`VideoTemplateWorkbench.tsx` | 项目卡片直接使用local_video_path/result_video_url；归档、地址过期时有风险。部分列表封面固定16/9 cover属于缩略图策略，不等同主预览错误 | AV05/06：任务ID解析当前可用播放资源；卡片保留稳定尺寸，检查关键画面裁切和明确放大入口，不全站取消缩略图比例 |
| 无限画布：`public/tools/ultimate-canvas/app.js`、`CanvasFrame.tsx` | 生成视频预览目前用新标签链接；画布有自身拖动/缩放和专用场景容器 | AV07：为已入库产物适配共用查看器，不动画布坐标/撤销/保存；若用父子页面消息，验证origin/source/消息类型及内容ID，父页重新核权，不接受任意URL |

#### 最小统一方案与实施顺序

1. **先修正确资源，再修显示（AV05）**：定义一个轻量预览描述，使用稳定内容ID、媒体种类、宽高、封面和受保护的预览/下载入口。沿用现有业务编号与权限，不新增媒体数据库。尺寸缺失按加载事件补齐，不批量读全库。核对请求取消、超时、重定向/内网拦截、范围与总大小限制；不把任意远程地址变成开放代理。参考[MDN Range说明](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Range_requests)，实现优先复用项目已有视频流式路径，不改上游生成下载/结算逻辑。
2. **一个外壳、分媒体能力（AV02/03）**：共用舞台、操作栏、详情区、焦点/关闭与前后切换；图片保留现有缩放/对比能力，视频使用原生播放器，音频只复用弹窗外壳和生命周期。读取到真实尺寸后适配，尺寸未知时不闪大图；旧加载请求不能覆盖新打开内容。无需为统一外观同时安装多个查看器。
3. **普通入口逐一适配、统一交付（AV06）**：资产普通/项目/收藏/赞过 -> 生成参考素材与图集 -> 图片/视频模板已有产物 -> 项目和任务单媒体入口。每处记录打开、选择、下载、点赞、返回的行为，保留原业务操作和侧栏独立滚动；跨页不按URL认同一内容。仅在本来有序的结果集提供上一项/下一项，不跨权限或私自扩大检索范围。
4. **专用交互保留（AV07）**：超分双视频只适配尺寸/生命周期，画布仅适配持久化产物的查看入口。图片双指缩放若复用panzoom，先核对当前维护、许可、依赖和任意拖动需求，只保留一个手势内核；YARL可作为完整替代候选，但不能解决地址、鉴权和分段传输问题，不能只装库就算完成。裁切编辑、3D/导演场景、头像、banner装饰裁图不属于本次统一预览；工具明确的“新标签打开”保留为独立操作。
5. **性能与状态闭环（AV03/05/07）**：列表优先封面/懒加载，不同时下载全部视频；普通查看仅激活当前媒体，对比才允许两路；关闭暂停、释放临时对象/监听、终止请求。加载/无权限/已删除/暂时离线/不支持格式分别提示，重试只重新读取，不触发生成、扣费或转码。恢复按账号/内容版本隔离，尽量保留滚动、焦点、选择和暂停时间；失效内容不保留敏感预览，显式链接优先。错误退回可用入口，不恢复自动播放。
6. **统一发布交接（AV04）**：上述修改完成后执行候选构建及内置检查、版本/回退/健康/公网资源检查，沿用现有更新提醒。发布不等于功能验收；最终列出各入口是否接入和未验证项，交用户一次性手动验收，不只修资产页就关闭整项计划。新增权限或数据库变更不在此规划授权内，若实施确有需要应先停止受影响步骤说明。

手动验收清单：16:9、9:16、1:1、4:3、3:4、超长图、超宽图、尺寸暂缺；桌面宽/矮窗口和手机横竖屏；鼠标轴心缩放/双指/拖图、防误关闭、工具栏不遮挡；视频进度/全屏/双视频同步、关闭不继续出声；有封面与无封面视频、音频、归档/过期地址、Mac离线、大文件范围响应；有查看无下载、有使用无下载、撤权/删除；多选后开关图、点赞刷新不中断查看、刷新与返回恢复暂停状态。以上为待用户验收项，不代表已通过。

范围不含重新生成、转码、批量修复历史元数据、数据库迁移或对既有公开直链作可撤销承诺。无新增媒体附件；以上源码路径和公开链接为参考入口。守门员：本次按用户明确授权修改共享UI与媒体读取路径；沿用已有查看/使用/原件权限，无新增权限、生产数据覆盖或依赖变更；未发现归类越界。功能与画面仍交用户手动验收，源码判断不冒充真实运行效果。

### DT01–DT03 图片下载超时与状态提示（2026-09-30）

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| DT01 | 下载超时根因 | 核对代码与线上记录，按证据修复 | 已修复部署；历史网络卡点证据缺口保留 |
| DT02 | 状态颜色与提示 | 正常等待不报红，真实失败保留明确提示 | 已部署，待用户手动验收 |
| DT03 | 发布 | 构建、Git、回退保护及线上检查完成 | 已完成 |

- 用户要求排查 download_timeout 和正常提交报红。线上 v0.26.0：任务 `14d76a2510c8…-0`，img2.5-S，2880x2880，20:10:57 创建；worker 记录下载阶段超时，总耗时 288301ms。旧日志没有连接、响应与字节进度，无法断言历史那次具体卡在上游哪个网络环节；历史返回链接未持久保存，本轮不能凭空恢复图片，也不付费重生成。
- 代码根因：每次下载有固定60秒墙钟中断，即使持续有数据；生成和下载还共用5分钟信号。改为独立下载最多3分钟（含最多一次GET重试/重定向），DNS10秒、连接20秒、等响应60秒、传输无进展60秒；收到数据延长空闲时限但不延长总时限。整个worker网络处理最多8分钟，预留原10分钟租约内结算时间。重试只下载，绝不重新调用生成POST。
- 保留HTTPS、DNS公网地址校验与固定地址、防重定向内网、TLS和96MiB输出限制；重试可切换已验证公网IP。日志仅增加阶段、尝试次数、收到/预期字节及耗时，不含链接、提示词或凭据。不改积分/权限/schema，不修改历史失败状态或生产数据。
- 状态扫描覆盖图片模板、视频模板及普通视频生成器：图片提交/上传/保存/读取，视频文案排队/处理/配置读取改为明确progress状态；缺少输入为普通提示，需处理的条件为警告，真实错误保留红色。视频生成器按实际命中的阻塞项决定颜色，不按文字或无关并发上传状态猜测。保留禁用、防重复提交和原布局。执行线程Bacon使用GPT-6 Luna XHigh完成5个UI文件，主控复核并补齐普通生成器优先级及按钮旁提示。
- 参考并已读 [Undici HTTP/1下载实现](https://github.com/nodejs/undici/blob/main/lib/dispatcher/client-h1.js) 中按数据刷新body timeout的做法；独立实现，不复制代码、不引入依赖。只进行本次排查所需离线诊断及发布检查，不做付费生成或浏览器验收；上线后交用户手动验收。
- 统一检查：`npx tsc --noEmit`、`git diff --check`、`node --import tsx scripts/image-studio-provider-smoke.ts`及`image-studio-download-smoke.ts`通过。离线模拟真实下载函数的持续传输、断流、总时限、连接超时、重试IP切换及DNS内网拦截；检查生成/下载独立信号、单次生成POST及日志脱敏。不代表真实上游线路或付费生成已经验收。候选版本v0.26.1，复用现有ReleaseNotice及同源版本检查/稍后提醒，不另建升级机制。
- 发布完成：v0.26.1，源码`9477c462066a809c2c5842552cfca752b642eeef`，BUILD_ID `4zx1K8D1I6Vm7yv0TovRS`。服务器候选构建/内置检查通过，公网release=0.26.1、config/login=200且来源server-42-193；图片共享chunk `4369-b533fe409d1e5d07.js`、视频模板chunk `page-df3287851080be52.js`及视频生成器共享chunk `420-aed674b54916a69c.js`均可达并包含新状态标记。普通生成页入口chunk只加载共享组件，最初在入口chunk查标记未命中，按构建清单找到共享chunk后已核对，不属于线上漏发。四个既有服务均active/running、NRestarts=0；源站config=200。
- Git分支和回退tag `rollback/2026-09-30-before-download-status`已推送核对，回退指向兼容周期额度的v0.26.0 `cb9f66d`。服务器保留`/srv/video-api-debugger/backups/download-status-9477c462066a809c2c5842552cfca752b642eeef`的旧source/live-build及DB快照；回退只恢复代码，不恢复整库。归档SHA-256两端一致`3058605002549e01966ed1ded8912f49cc446baceedc930ec612d5b8149a1a12`，解压/同步排除.env和运行媒体；无数据库迁移或历史数据覆盖。发布窗口已登记开始/完成。
- 文件：`src/lib/image-studio/media.ts`分阶段下载/限时/安全诊断；`provider.ts`分离下载信号并传递诊断；`worker.ts`限定任务网络总时长及安全日志；`src/app/image-studio/studio.tsx`与`studio.module.css`图片状态；`src/components/template-studio/VideoTemplateWorkbench.tsx`与`template-studio.module.css`视频模板状态；`src/components/GenerationComposer.tsx`普通视频生成器；两个`scripts/image-studio-*-smoke.ts`离线诊断；`package.json`、`package-lock.json`和`src/lib/release.ts`版本/摘要；本todo留痕。依赖未变化。
- 入口：https://sd2.youdooart.com/template-studio 。[统一代码差异](https://github.com/goukiyang/seedance-api-debugger/compare/dfe719e724704a7b86c55e3b96f565c8cd0e1311...9477c462066a809c2c5842552cfca752b642eeef)。守门员：本次涉及共享外链下载与状态UI，保留网络安全、积分及数据边界；无越界，无分级/归类误判。未执行浏览器、付费生成或用户功能验收，历史失败图片未恢复；本次不能承诺所有上游网络超时彻底消失。

- [x] 周期额度模块 CQ02–CQ06 已部署 v0.26.0，待用户手动验收：[实施与发布记录](todo/2026-09-30-periodic-credits.md)。

### LF01–LF06 全站点赞收藏（2026-09-30）

2026-09-30续办：用户引用“备份后新增两张表并上线”的确认请求，明确“继续落地点赞系统”。本轮据此执行既有点赞+收藏范围的生产备份、两表新增与发布，不覆盖旧数据；“踩、每文件备注、Agent后台只读查询”为随后提出的新目标，目前仅研究，尚未定稿，不混入此版。开源研究已读Open WebUI反馈模型/许可与Langfuse评分接口/许可，后续设计优先扩展本体系，保留作者、内容版本及访问边界，不将个人意见视为团队定论，不把Agent读取权限等同管理员全权；新范围须另行形成实施计划。未安装上述系统。

本次从现网v0.26.1（下载/提示修复）及文档提交cee70f1上续接，保留周期额度。仅选入旧功能提交4c2fa2f，不整支覆盖；旧候选v0.26.0未发布，本次按新增功能升v0.27.0。执行分支`codex/content-reactions-live-20260930`，源码目录沿用下述路径；主控负责迁移发布，GPT-6 Luna XHigh/Bacon处理两个模板UI文件合并，其他改动由主控核对。无付费生成、无自动浏览器/功能验收。

目标：全站统一标记，资产页集中找回，不复制资产。点赞每人每内容一次、总数对有权访问者可见；收藏仅自己可见，不返回收藏总数或收藏人。不改点数、所有权、共享或保留期，不做排行榜/奖励/通知。项目与画布工作入口、失败/临时产物和内部上下文不是标记对象。

- 本轮追加工作现场恢复：遵循2026-09-30新规则，仅收藏/点赞页记住按账号隔离的分类、搜索、条目位置和有界加载数量；当前标签记录优先、关闭重开有本地备份，显式链接优先。图标重置不删收藏。资产通用入口仅恢复上次收藏/点赞页签，切出即清除该入口记忆，其他旧资产设置不做全站改造。共享滚动hook默认行为保持原样，仅新列表启用长期恢复。回载最多240项，正常下拉加载不受该上限限制；账号切换或旧请求迟到不回填原账号内容。不记录媒体URL/内部上下文、不恢复任何生成或写入动作；媒体播放位置不在本次增量实现范围。
- 预发布：本地Prisma客户端生成和TypeScript、差异检查通过；未改本地数据库。v0.27.0沿用既有ReleaseNotice，版本取自package.json，保留稍后、手动检查及刷新确认。服务器候选构建、生产副本迁移演练与正式备份切换已完成，见下方本次发布回执。

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| LF01 | 内容与入口清单 | 明确各类内容编号、权限和返回入口 | 已完成，清单见下 |
| LF02 | 统一后台记录 | 独立存储、幂等写入、取消与最小留痕 | 实施与生产迁移完成，待用户手动验收 |
| LF03 | 全站按钮接入 | 共用组件、状态同步、不干扰原操作 | 已部署清单内入口，待用户手动验收 |
| LF04 | 资产展示页 | 收藏/赞过可筛选、搜索、分批找回及使用 | 已部署，待用户手动验收 |
| LF05 | 权限与失效处理 | 撤权不泄露，失效占位可移除 | 权限代码核对及未登录拒绝检查完成，待用户手动验收 |
| LF06 | 发布交接 | 迁移授权、备份回退、发布检查及手动验收交接 | 已完成发布与交接记录 |

- 源码：`/Users/gouki-youdoo/.codex/worktrees/banana-image-channel/video-api-debugger`；分支`codex/content-reactions-20260930`，开始时线上v0.25.0/7391a07。生产入口保持sd2.youdooart.com。
- 存储：新增ContentReaction和ContentReactionEvent，只含用户ID、类型化内容编号、布尔标记、版本/时间、操作请求指纹，不存原图/原文/上下文。唯一约束防重复，明确设置true/false而非toggle，版本冲突与相同requestId核对；允许撤权后删除自己的标记，不允许凭收藏扩大访问。
- 迁移：使用已审阅的新增表SQL，不执行db:push或整库迁移。现已获本次授权，执行前数据库备份/完整性检查、校验仅新增两表；候选构建使用副本。回退恢复旧代码但保留新增表及新记录，不恢复整库覆盖运行期数据。
- 内容映射：图片生成每张已有asset_id，上传/工具入库产物用asset；reference_image带asset_id时归一到同一asset，不能按URL合并。视频统一video_task；图片模板分别image_template（共享preset）和image_module（个人模块）；视频模板video_template、video_draft（个人模块）、legacy_template；具体保存文案prompt（VideoStudioRun）。旧Seedance官方素材seedance_asset按现有内部权限，不抓上游数据。无稳定独立业务编号的临时节点不伪造资产。
- 访问：复用任务/项目权限、图集view/use/download差异、图片模板租户共享边界、视频模板与文案私有投影。收藏列表只显示当次授权的摘要，不持久化私密快照；不可用项不含标题原文/头像/媒体URL；媒体再次访问、下载、模板应用、文案交接均重新鉴权。网络/离线与删除区分，不自动取消收藏。
- 页面：统一React按钮用于卡片/详情/预览，隔离click/pointer/keyboard，列表/同页/其他标签页失效刷新。资产页加“我的收藏/我赞过的”，图片/视频/音频/模板/提示词筛选、全口径计数、批量加载、浏览恢复、取消撤销。画布复用同一后台协议及真实产物编号。
- 开源：采用已讨论的多态收藏与唯一约束思路，独立实现，不搬GPL/AGPL代码或引入完整书签服务。本轮web工具读取失败后，已通过公开源码地址实际读取Discourse的[bookmark.rb](https://github.com/discourse/discourse/blob/main/app/models/bookmark.rb)及[post_bookmarkable.rb](https://github.com/discourse/discourse/blob/main/app/services/post_bookmarkable.rb)：参考多态类型、用户/目标唯一约束、列表及创建时分别检查权限。未安装或运行Discourse；沿用项目现有Prisma、权限helper与lucide控件。
- 风险：历史公开直链无法因收藏权限自动撤销，不能承诺收回已下载文件；本功能不延长媒体寿命。必要静态/候选构建、迁移与发布安全检查保留，不付费生成，不主动浏览器/功能验收；最终交用户手动验收，未通过不标功能完成。

#### LF 内容及返回入口

| 内容 | 唯一编号 / 权限 | 已接入入口 / 找回后的入口 |
|---|---|---|
| 已保存图片、视频、音频 | `asset:id`；所有者/管理员或现有图集分享、模板素材可见权限 | 资产卡及详情、上传历史选择器、图片模板结果与大图、画布有assetId的节点；按原权限预览/下载/带到生成 |
| 参考素材 | `reference_image:id`，有asset_id先归一为asset；沿用图集view/use/download区分 | 图集详情、图集选择器及大图；返回`/collections/:albumId` |
| 成功视频任务 | `video_task:id`；任务/项目权限+保留状态 | 普通生成、模板生成、任务列表/详情、项目任务列表、视频卡任务、超分列表、后台产出、模板文案关联视频、画布视频节点；返回`/tasks/:id` |
| 图片共享模板 / 个人模块 | `image_template:id` / `image_module:id`；共享租户边界与个人所有权，来源撤权不可用 | 模板库/模块标题；收藏共享模板只打开当前模板库并置顶该模板，明确点击应用才创建个人模块；个人模块按moduleId打开 |
| 视频及旧模板 / 个人模块 | `video_template:id`、`legacy_template:id`、`video_draft:id`；内部用户+现有模板可见性/归属/状态 | 视频模板侧栏/详情、模块侧栏/详情、旧模板详情；返回原模板页，不自动生成视频 |
| 已保存文案结果 | `prompt:VideoStudioRun.id`；仅本人成功且安全投影的具体版本，原模板撤权/停用不可用 | 文案结果与历史详情；未保存编辑不可标记；从资产页重新鉴权后复制，或打开原结果继续编辑/带到生成 |
| 旧Seedance官方素材 | `seedance_asset:id`；现有内部账号边界，排除已删除 | 旧素材面板；只读本地保存记录，不为点赞收藏调用上游 |

边界：项目/画布本体、节点草稿、没有独立持久业务编号的画布文本不在首期内容对象范围内；后台点数/成本/审计列表不是收藏对象。画布已入库媒体使用原asset/task/reference编号，绝不按网址创建另一条记录。收藏保留记录不等于媒体备份。

#### LF 本次发布回执（2026-09-30）

- 已部署v0.27.0，源码`f729a634e2f9d2c5e433f2a4e84d88bce7197a1e`，BUILD_ID `xhlwd4y69M8N8B9atvP6f`。入口：[我的收藏](https://sd2.youdooart.com/assets?view=favorites)、[我赞过的](https://sd2.youdooart.com/assets?view=likes)。原卡片、预览和模板入口增加共用点赞/收藏控件；不另建独立网站，不复制资产。
- Git分支`codex/content-reactions-live-20260930`与回退tag `rollback/2026-09-30-before-content-reactions-live`已推送并ls-remote核对。回退指向v0.26.1/9477c46，保留下载及周期额度功能。源包SHA-256两端一致：`5ecb35df3e5cfe236855070040467cab4efe90fe2a3200fb1355ad4f9f40bbc4`。仅文档回执后续提交，不另升版本或重启。
- 数据保护：`/srv/video-api-debugger/backups/content-reactions-f729a634e2f9d2c5e433f2a4e84d88bce7197a1e`保留旧source、live-build、generated-client、正式切换前`pre-switch.db`与构建用副本。先在副本新增两表、检查完整性/旧schema未变/重复执行，再候选构建；正式切换时确认图片和文字running=0，停止四个服务后备份并事务新增两表。未执行db:push，未改旧业务记录、密钥或运行媒体。回退只恢复旧源码、构建、生成客户端和deployed-commit，保留新表与新记录，不整库恢复。
- 发布检查：`npm run db:generate`、`npx tsc --noEmit`、`git diff --check`、服务器隔离`NEXT_DIST_DIR=.next-prod-candidate npm run build`通过；候选包含新API、收藏页及之前的download_body_timeout/generationFeedback修复。仍有原有img/CSS等非阻断警告。正式库两表与批准结构一致；迁移前后完整性检查通过。
- 公网release=0.27.0，config/login=200且来源server-42-193，源站config=200；四个服务sd2-gray/image-studio/template-prompts/periodic-credits均active/running，NRestarts=0。未登录点赞收藏列表返回401。公网静态文件`app/assets/page-e9933bce3fd7f208.js`、`7826-b2139e940fb45db7.js`、`4369-2df8778c86aca12f.js`均200，含收藏/赞过/重置、共用API按钮和模板接入标记。重启期间健康探测首次连接未就绪，后续探测通过；发布窗口开始/完成均已登记。
- 本轮41个文件明细及职责见下方既有实现清单与[统一代码差异](https://github.com/goukiyang/seedance-api-debugger/compare/cee70f15bd0218af5099d82e9acfd81be6865f82...f729a634e2f9d2c5e433f2a4e84d88bce7197a1e)。新增增量：`src/lib/hooks/use-remembered-scroll.ts`仅opt-in支持长期安全位置恢复；`ContentCollections.tsx`与`assets/page.tsx`补本轮安全偏好恢复。package/lock只有版本变化、没有新增依赖；本次.gitignore无需变更，tsconfig只保留候选类型入口。
- 用户手动验收：点赞/收藏及刷新后状态、跨页与多标签、取消撤销、搜索筛选/位置恢复、深链接优先、账号切换、已删除或撤权内容、图片多张独立标记、手机键盘和画布拖动。未运行浏览器、付费生成或自动业务验收，不把发布检查冒充功能验收。
- 已知限制：超大个人收藏集权限逐条解析未压测；回载位置最多240项，之后可继续正常分批加载。旧公开直链不随收藏权限撤销，收藏不等于备份；未补全站旧页面及媒体播放位置持久化。踩/每文件备注/Agent只读后台仍未实施。守门员核对：本轮触及已获授权的两表新增及既有内容权限复用，无扩大权限/覆盖旧数据/付费，无分级归类误判。

#### LF 既有实现与历史候选检查（非本次上线结论）

- `prisma/schema.prisma`、`prisma/migrations/20260930120000_content_reactions/migration.sql`：两张独立记录表、唯一约束和列表索引。`scripts/migrate-content-reactions.mjs`：默认只输出计划；显式apply时先备份、校验完整性，再事务新增表；既有表结构不一致或部分存在即停止；重复执行只核对，不覆盖。仅在原库已有Prisma迁移记录表时登记本次迁移。
- `src/lib/content-reactions/types.ts`定义跨页协议；`content.ts`集中编号归一、权限及安全摘要；`service.ts`处理本人状态、精确列表计数、游标、显式设置/乐观版本锁/请求去重；`http.ts`负责会话、活动账号、同源写入和脱敏报错。
- `src/app/api/content-reactions/route.ts`为列表/写入；`state/route.ts`批量状态；`content/route.ts`重新鉴权后打开/复制；`media/route.ts`重新鉴权后预览/下载。所有新响应私有且no-store，不输出收藏总数/收藏人/上下文快照；旧公开直链仍有上述限制。
- `src/components/content-reactions/ContentReactions.tsx`共用按钮、批量请求、同页/跨页缓存和标签页失效更新，隔离点击/指针/键盘；不确定结果重试同一请求号。`ContentCollections.tsx`负责分类/搜索/完整计数/分批加载/筛选和浏览位置恢复/取消撤销/预览与再次使用，不持久保存私密内容。`CanvasReactions.tsx`在现有同源iframe节点挂载同一React控件，不另做后台；`reactions.module.css`为紧凑操作区与列表样式。
- 页面接入文件：`src/app/assets/page.tsx`、`src/app/image-studio/studio.tsx`、`src/app/template-studio/page.tsx`、`src/app/tasks/page.tsx`、`src/app/tasks/[id]/page.tsx`、`src/app/projects/[id]/page.tsx`、`src/app/projects/[id]/video-cards/[cardId]/page.tsx`、`src/app/collections/[id]/ReferenceAlbumDetailClient.tsx`、`src/app/admin/outputs/AdminOutputsClient.tsx`、`src/app/tools/ultimate-canvas/CanvasFrame.tsx`。分别新增当前内容的共用按钮/资产页页签/受控返回参数，保留既有生成与侧栏滚动流程。
- 组件接入文件：`src/components/generate/GeneratePageClient.tsx`、`src/components/generate/EnhanceVideoPageClient.tsx`、`src/components/templates/TemplateGenerateClient.tsx`、`src/components/templates/TemplateLibraryClient.tsx`、`src/components/template-studio/VideoTemplateWorkbench.tsx`、`src/components/template-studio/VideoPromptResult.tsx`、`src/components/UploadedImagePicker.tsx`、`src/components/ReferenceAlbumPicker.tsx`、`src/components/SeedanceAssetPanel.tsx`、`src/components/ZoomableImagePreview.tsx`。只关联真实持久编号，不改模型、点数或上传逻辑。
- `package.json`/`package-lock.json`只更新应用版本为候选v0.26.0，无依赖变动；`src/lib/release.ts`更新用户可见摘要，沿用已有升级弹窗/稍后/手动检查机制，未声称验证弹窗效果；`.gitignore`/`tsconfig.json`登记隔离候选构建目录；本todo维护同一任务清单。
- 检查进度：Prisma客户端生成、TypeScript与diff检查通过；离线迁移安全演练通过（临时库、原哨兵记录保留、两张新表、备份/数据库完整性、重复执行及外键结构核对）。首轮发现的Map/Set旧编译目标问题、普通函数误用use前缀、nullable预览字段和备份命令输入问题已整批修正。最终候选构建`NEXT_DIST_DIR=.next-reactions-candidate npm run build`退出0，BUILD_ID `hsUkStM5aqeF49VxOpjsU`；仍有img/CSS等非阻断警告。不确定写入期间锁住另一操作，只可重试原请求，避免断网后误写。未调用生成、未扣费、未执行浏览器或自动功能验收。
- 生产仍为v0.25.0/7391a07，已重新只读确认。本轮尚未修改生产数据库、服务或发布目录；不能把本地实现说成上线。待授权后先按release-window-coordination登记窗口并重新核对当前线上代码，再从本轮commit归档创建候选目录，复制依赖后在候选中生成Prisma客户端、仅在数据库副本应用新增表并构建；通过后备份生产库、执行指定新增表SQL、同步源代码与生成客户端、保留旧构建并切换服务，核对公网release/config/login与新静态产物。失败恢复旧代码/构建/客户端，不恢复整库、不删除已产生的点赞收藏。
- 待手动验收：跨页面/多标签同步、多图逐张标记、取消撤销、搜索全口径计数、图集view/use/download差异、撤权删除占位和隐藏上下文、离线媒体提示、模板当前版本、编辑后文案版本、鼠标/键盘/手机与画布拖动、刷新位置恢复。列表按权限逐项解析，超大个人收藏集的服务端查询耗时未做压测；恢复加载上限当前为240项，超过时可继续分批加载但不保证回到原像素位置。

### M01 视频文案模型选择（2026-09-30）

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| M01 | 文案模型选择 | 下拉选择随任务传到后台，保留费用提示，部署后交用户手动验收 | 已部署v0.25.0，待用户手动验收 |

- 用户指定新增GPT-5.6 Luna/Sol与GPT-6 Luna/Sol/Astra，保留GPT-5.5；不包含Terra或图片模型。复用当前页面的原生select，不引入依赖、不新建页面、不修改后台全局默认。文案费用继续由平台承担，无付费测试。
- 前后端共用受控模型列表，选择进入请求、幂等核对和运行快照，worker使用任务中的模型；新任务排队后不跟随全局默认变化，旧任务兼容原逻辑。结果显示所选模型，不污染后续视频model参数。
- 模型选择按用户/模块保存本机临时草稿，刷新先默认、可点“恢复上次模型”；不覆盖模板默认值。请求结果不明时锁定模型并沿用原请求号核对，禁止换模型重投同一请求。
- 已部署v0.25.0：源码`7391a07e982dc21edf702c5bcf793868a0f484af`，BUILD_ID `00VuqIBYW9eo3OgHo1vS_`；`npx tsc --noEmit`、`git diff --check`、服务器候选构建及内置检查通过。公网release=0.25.0，config/login均200，模板chunk `page-fbe0b56a353e6653.js`可达且包含下拉控件及5个新增模型ID，源站config=200，三服务active。未执行浏览器、模型生成或自动功能验收，沿用文字调用45秒超时及JSON输出约束，各模型的实际兼容性由用户手动验收。
- 代码与`rollback/2026-09-30-before-text-model-select`已推送核对（回退到ea44dcb/v0.24.0）；服务器备份`/srv/video-api-debugger/backups/text-model-select-7391a07e982dc21edf702c5bcf793868a0f484af`保留旧source/live-build。上线前文字队列为空，无schema/配置/密钥/历史数据修改；回退前需停止接收新文字任务并处理排队任务，避免旧worker忽略新增模型选择，不恢复整库。
- 修改文件：`src/lib/template-studio/text-models.ts`集中受控列表和显示名；`capabilities.ts`下发选项及默认值；`types.ts`/`projection.ts`提供安全模型字段；`runs.ts`保存选择并核对重复请求；`worker.ts`按任务模型调用；`VideoTemplateWorkbench.tsx`下拉、临时恢复与请求传参；`VideoPromptResult.tsx`结果同行显示模型；`template-studio.module.css`复用现有控件布局；`package.json`/`package-lock.json`及`src/lib/release.ts`更新单一版本与摘要；本todo登记。无新依赖、无功能越界；未验证项不冒充通过。
- [统一代码差异](https://github.com/goukiyang/seedance-api-debugger/compare/851dac289f424e6d7ea526b5ed260281776dcdd2...7391a07e982dc21edf702c5bcf793868a0f484af)。入口：https://sd2.youdooart.com/template-studio?type=video ，模块“文案生成”区域的“文案模型”。

- 2026-09-30 VP01–VP06 视频文案模板已部署v0.24.0，待用户手动验收：[固定工单及逐项回执](../docs/handoffs/video-prompt-template-work-order.md#10-发布回执2026-09-30)。复用现有模板页、文字worker和配置存储；两层上下文安全投影、文案可编辑、最终文本交接；费用开关获用户明确授权启用，平台承担文字费用。源码ea44dcb、远端及回退tag已核对，候选构建/服务/公网版本检查通过，未做生成或浏览器验收。图片/视频结果头像姓名不独占一行。B11由本单实现，剩余风险见工单。

### B13–B15 草稿与浏览恢复（2026-09-30）

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| B13 | 临时设置草稿 | 不覆盖默认值；刷新先默认，点击恢复后可另存，草稿可生成 | 已部署v0.23.0，待用户手动验收 |
| B15 | 浏览位置恢复 | 模板页刷新恢复主页面和图片侧栏滚动位置，保留独立滚动 | 已部署v0.23.0，待用户手动验收 |

- B13用户确认恢复方式。图片参数/提示词/参考图保存在按用户及模块隔离的浏览器草稿；刷新默认不自动套用，恢复后“另存为”高亮，新模板仍走现有另存接口。结构信息（名称/分组/banner）仍即时保存，上下文仍明确手动保存。生成请求携带临时model/quality/ratio/resolution/count/references，后端验证模型与档位后按服务端价格处理，权限、来源有效性、修订/幂等和积分校验保留；不将参数草稿写回模板默认配置。
- B15参考并阅读[React Router ScrollRestoration源码](https://github.com/remix-run/react-router/blob/main/packages/react-router/lib/dom/lib.tsx)的sessionStorage/pagehide方式（MIT），为现有Next.js编写轻量适配，不安装额外路由框架。按用户、图片/视频页面分别记录，图片记住分组/活动模块及独立侧栏滚动；异步布局变化期间恢复最多10秒，主动滚动/点击/触摸即停止恢复。浏览器禁用存储时不阻止使用，内容删除或超出当前加载范围不承诺相同像素位置。
- 合并B14为v0.23.0；0.22.2仅中间代码提交、未发布。只执行发布必需构建和健康检查，用户手动验收；B11仍未实现，不借此次上传声明已完成。
- 发布：`5492284173c0516a20d67dd2dd38d2c92274ab13`，BUILD_ID `7DRPYjjuMaeWSu4ceoes5`。候选构建及内置检查通过，公网release=0.23.0，config/login/模板chunk均200，三服务active。代码和回退tag `rollback/2026-09-30-before-draft-scroll` 已推送；旧源码/构建留于服务器 `backups/studio-draft-scroll-5492284173c0516a20d67dd2dd38d2c92274ab13`。未执行功能/浏览器验收或付费生成，未迁移生产数据库。

### B14 设置读取失败误报（2026-09-30）

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| B14 | 排查生成设置频繁读取失败 | 找到原因，修复并部署 | 已部署v0.23.0，待用户手动验收 |

- 最近访问日志中55次GET及1次PUT均200，不代表所有历史请求都成功。代码确认settingsError混用了读取/保存异常与草稿保护提示，B12将其统一称读取失败；module.prices对象变化又会触发通用设置重读，模板自动保存会放大此问题。
- 去掉模块价格对象对重读effect的触发依赖，改ref保留后备值；草稿保护/保存中提示移到saveStatus，不伪装网络错误；全局草稿初值复用已读取设置，避免第一模块切换后空上下文误判脏稿。真实异常原文保留，按钮旁增加重新读取；重试仅GET，未保存草稿先确认，不再按settings存在与否擅自PUT。
- 前端状态修复已合并到v0.23.0发布（v0.22.2只是未发布的中间提交）；B13随后获得用户确认并同步落地，详见本页顶部。无付费生成/生产数据改写，用户手动验收。

### B12 生成受阻原因说明（2026-09-30）

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| B12 | 生成受阻原因说明 | 按钮旁明确显示原因和处理办法，完成后自动部署 | 已部署v0.22.1，待用户手动验收 |

- 图片模板按钮统一使用generationBlocker控制禁用和说明，覆盖服务/价格/上下文未配置、读取失败、设置未保存、上传/保存/提交中、比例待确认、无图片与提示词、数量无效、停止共享；服务器处理banner期间也不允许提前生成。未知提交沿用原请求重试，不改计费或放开服务端检查。
- 视频模板直接套用/AI整理分别显示具体字段及缺失素材名，不再只说几项未填；补充登录失效、草稿冲突、素材处理中、上次请求待核对原因。普通生成及模板转入的共享GenerationComposer在提交栏旁常显真实拦截原因，普通提及提醒不覆盖提交阻碍。
- 仅前端说明与按钮一致性，不重构生成/权限/扣点逻辑，不进行付费调用或自动功能验收；v0.22.1。B11上下文功能仍独立待办，本轮不宣称其已实现。
- 发布：`b138988426e397614adafdee500666065290cd9f`，BUILD_ID `tDtzx0rY5sJ3OP6de77ip`。候选构建与内置检查通过，公网release=0.22.1，config/login/模板chunk均200，三服务active。代码与回退tag `rollback/2026-09-30-before-generation-feedback` 已推送，服务器旧构建位于 `backups/studio-generation-feedback-b138988426e397614adafdee500666065290cd9f/live-build`。未执行功能验收或付费生成。

### B13 设置调整只保存临时草稿（2026-09-30）

- 用户明确：每次修改设置自动保存为临时草稿，不自动覆盖模板默认值；“另存为”在有修改时激活；刷新后草稿仍须保留。替代此前将生成参数自动写回默认值的解释，但生成不能被手动保存动作阻挡。
- 用户已确认：刷新先展示默认值，按钮显示“恢复上一次”，点击载入草稿后改为“另存为”。已随v0.23.0实现部署，详见本页顶部；不再沿用此前待确认状态。

### B11 视频模板上下文缺口（2026-09-29）

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| B11 | 视频模板上下文入口 | 可设置、保存并用于视频提示词，自动部署 | 由VP01–VP06实现并部署v0.24.0，待用户手动验收 |

以下为2026-09-29的历史缺口说明，已由2026-09-30 VP工单实现及发布回执替代；上方B12/B13中“B11未实现”同属当时发布状态，不代表当前状态。

- 用户反馈视频侧缺少上下文输入与通用上下文设置按钮。已证实：VideoTemplateWorkbench仅模板编辑/另存为模板有recipe.instruction（“固定要求”），草稿有prompt；不存在视频专用通用上下文配置。不能说只是入口隐藏。
- 必须沿用用户已确认的保密边界：通用上下文管理员编辑，不能随共享模板、普通用户DTO、历史记录、复制或handoff返回原文；模板上下文仅有编辑权限者修改，设置手动保存，不能借此次变更公开上下文。
- 当前runs.draftSnapshot将recipe.instruction直接拼入prompt，worker使用该prompt与instruction，handoff返回完整snapshot；因此不能简单把全局文本加进prompt或snapshot后直接返回。实施需同步划分服务端私有上下文与用户可见提示词、明确直接使用/AI整理/正式视频提交三条链路的注入点、冻结运行配置供历史复现，并核对所有返回/复制入口。
- UI目标：视频页顶部“通用上下文”（管理员），当前模板/模块附近“模板上下文”，使用与图片侧一致的编辑/保存交互，但视频与图片的通用上下文独立存放，不串用图片设置或计费。已有固定要求数据保留、不清空，需兼容历史模板。无付费生成、无生产数据写入；本轮只完成缺口说明，不宣称两个按钮已上线。

### B10 图片入口整合资产库（2026-09-29）

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| B10 | 图片入口整合资产库 | 可上传本地图片，也可分类选择已有图片，自动部署 | 已部署v0.22.0，待用户手动验收 |

- 参考图与banner点击添加/更换后先选“上传图片”或“从资产库选择”；本地上传、粘贴拖入及真实进度保留。复用视频参考素材的UploadedImagePicker，新增可选imageOnly/selectionOnly模式，不改变原视频入口默认行为。
- 选择器展示本人有效图片，按全部/已生成/已上传分页；生成来源按成功ImageStudioTask关联或既有metadata.source=image_generation_api/workspace_generation判断，不猜文件名。未标记来源的历史素材归已上传；不扩大共享权限。后端分类及分页总数一致，前端避免旧分类迟到响应覆盖。
- 支持预览、多选、已有参考图去重、剩余数量限制；banner单选。选择资产不重新上传、不生成、不扣点，不在选择器新增删除能力；沿用模板自动保存。无数据库迁移/新依赖，v0.22.0，用户手动验收。
- 发布：代码 `2eb15dd8849fb4b43a24d008a9c6282b250fb2ea`，BUILD_ID `Xyv5Wrs25dP-dYnzfAwIW`。候选构建与内置检查通过，公网release=0.22.0，config/login/模板chunk均200，三服务active。代码及回退tag `rollback/2026-09-29-before-image-source` 已推送核对，旧源码/构建保留于服务器 `backups/studio-image-source-2eb15dd8849fb4b43a24d008a9c6282b250fb2ea`。未做功能/浏览器验收，无生产数据迁移或付费调用。

### B09 图片上传真实进度（2026-09-29）

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| B09 | 图片上传真实进度 | 显示实际上传百分比，区分上传、处理和失败，自动部署 | 已部署v0.21.2，待用户手动验收 |

- 模板页参考图（选择/拖入/粘贴）及banner复用既有uploadFileAsAsset的XHR字节进度和UploadProgressIndicator；多图显示当前文件序号/总数及文件名。不模拟百分比，无可计算字节时只显示阶段；传完进入服务器处理，成功后加入图片并清理进度，失败仍显示既有错误反馈。保留已成功上传图片，不自动重投生成，无后端/权限/计费修改。候选v0.21.2，仅发布必需检查，用户手动验收。
- 已发布：代码 `a476a42719eac4fbb8ab92541ea584184a9235e6`，BUILD_ID `2bvAFk00WJZIP7WoP3jPL`。候选构建及内置检查通过；公网release=0.21.2，config/login/模板静态资源均200，三个服务active。代码及回退tag `rollback/2026-09-29-before-upload-progress` 已推送；旧构建保留服务器 `backups/studio-upload-progress-a476a42719eac4fbb8ab92541ea584184a9235e6/live-build`。未执行浏览器/功能验收，未改生产数据。

### B08 img2.5-S 图片下载失败（2026-09-29）

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| B08 | 修复图片下载链路 | 保留安全校验、明确失败原因，部署上线 | 已部署v0.21.1，待用户手动验收；历史具体根因仍无法追溯 |

- 只读生产日志确认两条gpt-image-2.5-sunburst任务（ID前缀652e8259、708ada1b）均为download / image_download_failed，outputSize=1632x2272，耗时110729/160137ms；httpStatus=200是生成接口响应，不是图片下载响应。相邻banana2任务成功，不能据此断言整个存储失败。
- 与此前banana pro的normalize错误不同；provider.ts捕获图片下载异常后统一替换为image_download_failed，worker.ts又统一显示“保存失败”，丢失具体网络/HTTP/超时原因，无法从现有记录证明具体根因。未获取或外传凭据、提示词、签名链接，未付费重试、未改生产数据。
- 下一步应先补下载原因的安全分类（HTTP状态、超时、DNS/TLS、大小/地址限制，不记录完整URL或凭据），区分用户文案，再依据真实原因修复；不可仅扩大图片大小限制或盲目绕过安全地址校验。原返回图片链接/原图未持久化，历史任务不能承诺无费用恢复。
- [用户截图](../../docs/materials/2026-09-29-image-download/codex-clipboard-14bb28f9-1ffc-4b55-8826-df6e6696eb6c.png)已归档登记。本轮仅诊断记录，不更改应用版本或部署；线上仍v0.21.0。
- 后续用户授权“修改”：v0.21.1补齐最多3次HTTPS重定向，每跳重新校验公网地址并固定DNS，无凭据转发；单跳下载60秒，继续受生成调用总signal限制。仅临时网络/DNS/超时/不完整响应/指定HTTP错误最多重试一次下载，不重发生成请求；大小限制、安全拒绝和TLS错误不重试。记录安全错误类别及真实下载HTTP状态，用户提示区分下载与转换/保存，不记录签名URL、凭据或原始错误内容。不恢复历史图、不生成、不改计费。
- 发布：`5ae18632ef13fe7dfe600452473cda1af14ea345` / BUILD_ID `y66xMp8V0pQexwFUR-n_o`。候选构建（含类型/lint）通过；公网release=0.21.1、config/login/模板chunk均200，三服务active。代码及回退tag `rollback/2026-09-29-before-image-download` 远端已核对，旧构建留在 `backups/studio-download-5ae18632ef13fe7dfe600452473cda1af14ea345/live-build`。未执行功能/浏览器验收或付费调用；这次兼容修复不等于已证实历史根因或实际新生成成功。

- [ ] 2026-09-29：模板工作台0.20.0已发布。后续0.20.1重做目录遭用户拒绝，已回退0.20.0；该候选与回退记录保留分支`codex/template-studio-20260929`（4bb7398），不得随本轮修复重发。正确目标是保留图片生成原结构，只在侧栏增加视频大类及折叠小类；共享项进入原列表，但不得公开内部上下文。该布局任务暂缓。
- [ ] P1：旧共享模板列表、套用副本和模块DTO仍可能返回内部context，回退不代表保密修复；模板管理的external+admin访问边界也存在既存契约失败。两项不属于P01手势修复，保持待办，不称安全闭环。

## M01 图片模型简称与生成者（2026-09-29）

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| M01 | 统一模型简称与头像 | 显示指定简称，生成者头像与资产库一致，上线可见 | 已完成 |
| M02 | 鼠标位置缩放 | 放大缩小围绕鼠标位置，拖动和关闭不受影响 | 已完成 |

- 用户指定结果卡模型简称为 `ba2`、`baPro`、`img2`、`img2.5-F`、`img2.5-S`，仅改显示映射，不改真实模型ID、费用或请求参数；模板图片结果与资产库共用简称字典，悬停模型仍可查看完整名称。
- 图片结果复用资产库 `UserIdentityBadge` 与卡片头像尺寸，显示实际任务生成者头像和姓名，缺失或加载失败沿用首字占位；保持侧栏、预览、下载和生成入口。任务查询依旧按当前获准owner过滤，仅增加该任务owner的安全展示字段，不新增跨用户访问、不返回邮箱或凭据、不改上下文。
- 实现/测试全部完成后统一跑简称与owner隔离测试、既有UI烟测、tsc/lint；随后从0.20.4接续发布0.20.5，保留回退点，核对公网正式页真实头像与模型简称。无新依赖、数据库迁移、付费生成。
- M02用户补充：缩放必须以鼠标为轴心。普通预览原来已有单次滚轮定位公式，但横/纵对比错误使用总stage中心，连续事件分离更新scale/offset还有旧值风险。使用同一view函数式更新，按鼠标所在pane中心换算；缩放按钮/键盘沿用最近画面指针位置，未指向画面才回退中心；移除transform延迟以免移动鼠标时追赶旧位置。保留拖动防误关、Esc/背景关闭、还原和对比联动。参考[anvaka/panzoom实际zoomByRatio实现](https://github.com/anvaka/panzoom/blob/main/index.js)，现有共享组件已具备行为，无需替换或新增依赖。
- 统一本地验证：`node --import tsx scripts/image-studio-result-identity-smoke.ts`通过，真实listStudioTasks配内存Prisma验证五简称/模型ID不变、owner查询隔离、DTO仅id/name/avatar_url、失去owner时null；未连接真实DB。`image-studio-ui-smoke.ts`、`npx tsc --noEmit`、`npm run lint`通过（仅既存警告）。
- 扩展`image-preview-drag-browser-smoke.ts`使用真实组件、CSS和Chrome鼠标wheel，单图及横/纵对比两侧的放大/缩小、键盘/按钮、同批次滚轮、0.5x/6x极限均保持鼠标下像素误差<0.25px；拖动/背景轻点/Esc/按钮关闭回归通过，无外网/生成调用。首轮测试误把小数坐标当成MouseEvent整数坐标，最大倍数时出现3px测试误差，校正测量点后通过，未为此改业务代码。旧884d81a组件相同测试在键盘轴心环节失败，证实回归脚本能识别旧行为。
- 固定审核001发现鼠标捕获拖出stage后会保存区域外坐标（回执将M01/M02编号写反，实际属于M02）；新增命中区域校验，离开预览区域保留最后有效缩放点，并补真实拖出后按钮缩放回归。首个5624a83候选已构建但未上线，待此修正统一复测后用新提交替换；不重复抬版本，不覆盖生产数据。
- 修正后完整缩放/拖动浏览器脚本通过；同一脚本对5624a83在“outside drag must retain last in-stage y anchor”失败，确认新增回归能复现审查问题。固定审核001已静态复核防护通过，M01 owner隔离结论也通过；不把静态审查冒充页面验收。
- 最终发布：`f314b0b3103a2e07babe719ee0daf6da1847d2ac`远端分支可见，`rollback/2026-09-29-before-result-identity-zoom`指向884d81a(v0.20.4)。修正后tsc和指定文件lint通过（既存img警告），候选构建通过，归档SHA256 `7570d085eb6a568ff8b00f606a3ce3906cda753c80ae602ba7c0004d038d31a8`两端一致；正式v0.20.5、BUILD_ID `GGKNIF_UU4P5wF28oBjxA`。发布窗口已认领/复核/完成，三服务active、源站config200、公网release/config/login200、13/13登录页静态资源200，0.20.4回退构建保留`backups/result-identity-f314b0b3103a2e07babe719ee0daf6da1847d2ac/live-build`。切换尚未就绪时曾短暂502，启动后统一复测全200；无迁移或生产数据覆盖。
- 正式登录态Chrome v0.20.5：5张结果卡都有头像，前三张实图naturalWidth>0、头像宽22px、姓名浅色可读，历史数据可见img2.5-S和img2.5-F，五模型精确映射另由本地测试证明，无为验收付费生成。截图`/tmp/sd2-m01-result-identity.png`已查看（临时证据，不作为永久资料入口），卡片信息无重叠，原侧栏保留。正式加载JS有2个chunk含新简称、失败静态请求0，真实点击预览、键盘+后scale1.2、还原/Esc关闭通过。
- 证据边界：线上bsk合成wheel被工具的BROWSER-SKILL-OVERLAY命中层拦住，宽度未变，不将其0偏差当作缩放成功；CUA连接该tab超时。正式原生滚轮没有另证，完整轴心行为依据相同产物源码的隔离Chrome真实wheel/拖动回归。旧客户端会话在构建期间停止，未重演本次旧版更新弹窗；ReleaseNotice实现未改，复用S01既有手动提醒/稍后验证，当前release摘要和加载版本一致。正式浏览器自有会话已停止，未操作用户原页/输入/提交。

## S01 分组侧栏整理（2026-09-29）

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| S01 | 整理左侧分组栏 | 不遮挡标题、滚动条弱化，原有上下滚动和导航保持可用 | 已完成 |

- 用户确认保留侧边与页面上下翻动；只整理标注侧栏，不重做模板目录、不修改上下文、分组选择或生成接口。原图与来源见[资料索引](../docs/materials/index.md)。
- 原因：侧栏固定top73px与实际顶部导航48px不一致，模板工作台标题没有为236px侧栏留位，原生白底滚动条未按深色侧栏适配。修正为复用导航高度变量、仅图片模式标题左侧留268px（与原内容起点一致），侧栏细灰滚动条及小幅组间距调整。不添加滚轮拦截、页面滚动锁或新依赖，保留滚动条可拖动。窄屏保留既有横向导航，仅避免粘性导航被顶部栏挡住。
- 复用现有原生overflow滚动，参考[MDN scrollbar-color](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/scrollbar-color)及WebKit兼容样式；不用新滚动库，不隐藏滚动条。
- 0.20.3生产接续候选0.20.4；统一验证原CSS的真实wheel侧栏/页面独立滚动、首尾可达、标题无重叠、手机不被桌面留白挤窄，关联banner/UI回归、类型/lint、候选构建、正式页只读DOM/滚动验收。不付费、不写生产数据，保留0.20.3回退。
- 两份真实CSS Module隔离编译的Chrome测试通过：1617×873侧栏与页面真实wheel互不影响，侧栏末项可达；1294×698标题不重叠、侧栏高度随窗口适配；390×844保留既有横向导航，标题没有桌面缩进残留。banner 9项与旧UI smoke通过；[合成布局图](../docs/materials/2026-09-29-sidebar/sidebar-layout-fixture.png)已查看。不读取私有上下文，不把合成DOM称为生产截图。
- 发布：`npx tsc --noEmit`、`npm run lint`、`git diff --check`通过（lint只有既存警告）。产品提交`884d81af3f7e8430efdc0bd42b8d4a48c64e09e7`与`rollback/2026-09-29-before-sidebar-scroll`→`ca6b417`远端可见；归档SHA256 `153fa5f5903485c8963e8d16959b08a02e938e3c7136c91f681299344b375a73`本地/服务器一致。候选数据库副本构建通过，v0.20.4 / BUILD_ID `Y-OqOk0NnSCyINO2So0Lm`上线；三服务active，源站/公网config、release、login、登录页13资源200；0.20.3回退构建保留于`backups/sidebar-scroll-884d81af3f7e8430efdc0bd42b8d4a48c64e09e7/live-build`，未迁移/覆盖数据库或媒体。
- 正式登录态Chrome 1200×753：顶部栏bottom48，侧栏top48/width236/height705，模板标题x302（侧栏right236），scrollbar-width thin、灰色透明轨道。侧栏PageDown后scrollTop134、window.scrollY0且末项可见；右侧PageDown后window.scrollY713、侧栏仍134/top48；点击第二子模块后对应activeLabel正确、目标标题进入视口，分组仍正确。无输入变更、无生成；临时聚焦标题编辑后已离开且nameEditing=false。自有浏览器会话已停止，用户原标签页未改。
- 旧客户端v0.20.3手动检查更新真实出现v0.20.4、正确摘要和20px/700字重的5字标题；“稍后”关闭后仍为旧版，手动检查可再次打开；新页面DOM显示v0.20.4。复用既有自动检测与刷新前确认代码，无新增机制；周期/自动前台触发本轮未等待重测。此项未读取上下文或整页截图，生产以目标DOM与键盘滚动行为为证，合成截图承担布局视觉核验。

## B01 模块 banner 高度（2026-09-29）

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| B01 | 修复 banner 过大 | 横幅高度受控，不挤走下面内容，验证上线 | 已完成 |

- 用户在`/template-studio?type=image`标记模块banner过大；浏览器标记截图仅在会话中可见，无可访问附件路径，未声称已归档原文件。来源为本轮浏览器标注，主题：横幅过高，后续可按B01检索；证据中的私有内容不复制到公开资料。
- 原因：图片100%宽度、auto高度且无上限，横幅高度随容器宽和图片比例增长。只把已有图片横幅限制为桌面180px、手机120px，使用原有contain完整等比显示（[MDN依据](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/object-fit)）；空态保持96px，图片、模板、上下文、上传/删除逻辑与页面结构不改。不引入新库。
- 从0.20.2生产代码接续，候选0.20.3；统一验证真实CSS下桌面/宽屏/手机的横竖方图、按钮边界和工作区位置，旧UI脚本、类型/lint、候选构建、公网资源及登录态DOM。保留0.20.2回退，不改生产数据库或调用模型。
- 统一测试首轮发现新脚本的TS类型缺失和tsx回调序列化`__name`问题，集中修正脚本后布局9/9通过：桌面1617/2560横幅180px、手机390横幅120px，图片contain、两按钮容器内无重叠、无横向溢出、工作区间距24px；[合成截图](../docs/materials/2026-09-29-banner/banner-layout-fixture.png)已查看。旧UI smoke和lint通过，lint仅既存警告；未改产品行为去迁就测试。
- `npx tsc --noEmit`复测通过；产品提交`ca6b4176e37c87bd3cc8c5bb6103f2cf1a7dd374`及回退标签`rollback/2026-09-29-before-banner-height`→`f2f6558`远端已核对。归档SHA256 `b639b052da1614bae3ad34608773dfe0e5f991cc5dc7be0281415d1b8f50ec2a`两端一致；隔离数据库副本构建成功，v0.20.3 / BUILD_ID `IqD4sIESqRrsbQn9GBDLc`已上线，三服务active，源站与公网config/release/login及登录页13静态资源通过。旧构建保留于服务器`backups/banner-height-ca6b4176e37c87bd3cc8c5bb6103f2cf1a7dd374/live-build`；更新通知复用原ReleaseNotice（代码核对），未新增提醒机制，真实旧客户端弹窗本轮未单独复测。
- 登录态Chrome独立窗口实测用户标记模块`module-default-cmpipakyk001nmt1wx4t7wxzg`：桌面1200×753 banner180px/图片178px，contain，workspace top502px、banner bottom478px；手机390×844 banner120px/图片118px，contain，workspace top730.8px、banner bottom706.8px，均留24px间距。浏览器release API200/0.20.3与真实新尺寸相符；未单独读页面内版本标记。因局部截图工具需要整页语义快照，避免采集私有内容，本轮视觉截图仅用真实CSS合成图，线上以目标DOM尺寸为证，不声称已有生产截图。自有会话已停止，无业务写入或付费调用。

## P01 图片拖动误关闭（2026-09-29）

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| P01 | 修复图片拖动误关闭 | 放大后拖动不关闭，正常关闭操作保留，上线验证 | 受阻：修复已上线，本地实测通过；线上真实拖动复验未完成 |

- 从正式a9d913c/0.20.0建立`codex/image-preview-drag-20260929`，不带入撤回目录。候选0.20.2，保留0.20.0回退构建和代码，不改DB、模板字段或模型调用。
- 根因：共享ZoomableImagePreview在stage捕获pointer，松手后的click可能指向stage，原处理仅按target等于currentTarget就关闭，误把拖动判作背景点击；单图和对比面板共用此链路。
- 最小修正：记录手势起点/移动及取消状态，抑制拖动后的关闭，普通背景点击、Esc、关闭按钮继续有效。保持原缩放、对比、导航、布局与内容边界，不替换库。
- 复用现有组件和Pointer Events，不新增依赖；依据[MDN pointer capture](https://developer.mozilla.org/en-US/docs/Web/API/Element/setPointerCapture)与[W3C事件派发](https://www.w3.org/TR/pointerevents3/#event-dispatch)。固定审核检查手势与范围；完整代码/测试写齐后统一验收。隔离真实浏览器拖动覆盖旧版失败、新版不关闭、背景关闭、对比、取消/丢失捕获与键盘退出，随后生产构建及线上相同动作验收。
- 隔离Chrome真实组件测试：`BASELINE_REF=a9d913c`在放大后从图片拖至背景时复现关闭（退出1，`/tmp/sd2-p01-baseline.log`）；相同脚本测试当前组件退出0（`/tmp/sd2-p01-browser.log`），验证移位后仍打开、随后背景轻点能关、图片本体轻点不关、Esc/关闭按钮、横/纵双图拖动均通过。只有合成图片，外网HTTP/Provider调用0。`node --import tsx scripts/image-studio-ui-smoke.ts`通过；此旧静态检查不代表上下文权限已修复。
- 固定审核001静态复核通过，没有阻塞问题或布局越界；pointercancel/lostcapture与其他pointer结束按ID隔离已读代码，未冒充真实触摸/取消事件实测。测试harness复用已安装esbuild和Playwright，不安装依赖；`npx tsc --noEmit`、`npm run lint`通过（lint仅既存img警告）。
- 2026-09-29发布：产品提交`f2f65588875f6672bdbee611489d991b0c53b826`和`rollback/2026-09-29-before-preview-drag`已推送核对；归档SHA256 `f7e9281f2efae1eb684e4632b7bd5c557277b7d67b2dd2f4a1d005a9a2401b27`服务器一致。隔离数据库副本候选构建通过，正式v0.20.2 / BUILD_ID `_9fK7s3pg8k4-7e-q5XCD`；三服务active，源站/public config、release、login 200，登录页13/13静态资源200。图片studio原页面源码与0.20.0逐字节一致，数据库schema未改、媒体未覆盖，保留服务器`backups/image-preview-drag-f2f65588875f6672bdbee611489d991b0c53b826/live-build`回退。
- 更新通知沿用已有ReleaseNotice及唯一package版本来源，未重写提醒；真实旧客户端升级弹窗未在本次重新验证。线上独立登录态页已恢复连接：DOM版本0.20.2，预览dialog打开、图片加载、缩放transform为scale(1.2)，22个静态JS请求200。线上真实拖动复验仍受阻：bsk不支持真实drag，native CUA受用户无关保存窗口阻挡，独立tab重新连接仍超时，未操作或关闭用户窗口。不以本地测试冒充线上鼠标实测；待浏览器可控或用户刷新实测后补齐最后证据。

- [ ] P1 / 2026-09-28 Seedance 2.5普通生成4–30秒：当前用户在三国全动作试验明确授权同步修改共享平台。线上97d48e8/v0.16.0为起点，独立工作树`worktrees/seedance25-duration30-20260928`、分支`codex/seedance25-duration30-20260928`，保留其他工作树脏改；v0.17.0已被未发布动画工作台候选占用，本次候选v0.18.0，不合入工作台功能。核对线上未变化后聚焦推送、回退点、候选构建、发布及真实页面验证；失败不切换线上。
  - 范围：模型感知时长单一规则，类型/普通创建/provider/估价/配置/下拉/偏好/复用/文档及Draft防少计时；2.0/IP/H3维持15，费率不变。Codex估价复用真实认证，普通web权限不扩大。参考输入逐条15及edit试点均不放宽；无线画布保留默认2.0入口，能力表按模型另列，不宣称画布可选2.5。无DB迁移、依赖变更或管理员生成。
  - 依据：[官方2.5模型页](https://seed.bytedance.com/zh/seedance2_5)30秒能力；既有`seedance-models.ts`注册表、`pricing.ts`/`pricing-client.ts`3×1.5/秒、mock provider脚本，复用已有实现不引新包。实际上游30秒/两段参考总30接受与否必须由授权真实试验另证，非本地mock证明。
  - 统一验证：修改整批完成后跑duration/model/edit/reference/draft/preference关联smoke、tsc/lint/build；严格检查3/4/15/16/30/31、小数/字符串、模型/provider隔离、135积分一致与cap134拒绝、两参考顺序。UI检查选2.5→30→切回2.0保留值但禁止提交、偏好/复用不丢模型；复用ReleaseNotice更新通知，不另造机制。
  - 固定审核为`019f44c6-64d3-7753-acd0-f31fc16763fb`，当前工具缺任务消息入口；未提交，不能用内部执行回执冒充。三国媒体审核另归其审核01。
  - 2026-09-28统一本地检查：新增duration及model/edit/draft/upload/provider-error共6项通过，TypeScript未报错，构建完成。reference-media-resolution-guard在`fillMissingAssetDimensions`源码断言失败、IP模型smoke在旧`VolcengineIpModelOption`类型名断言失败，两者已在未改的97d48e8工作树复现；不删断言假装全绿，不在本任务重写上传或IP模型。嵌套worktree导致ESLint读入父仓配置冲突，补本仓`.eslintrc.json`的`root:true`隔离；无规则关闭、依赖升级。待复测lint/tsc、服务器候选构建及页面确认。
  - F1素材任务、原件与批准身份图、全216条/1340ticks统计、费用授权及产物入口见`/Volumes/Data/Projects/三国/tasks/work-order-guanyu-replacement.md#f1-全动作长片识别与复刻试验2026-09-28`。本地代码/线上能力/真实生成/视觉复刻四层分别验收，不因时长入口完成即关闭F1。

- [ ] 2026-09-22：Seedance 2.5 Draft 到 1080p 直出，正文见 `tasks/todo/2026-09-22-seedance-draft-1080p.md`。

## 最近状态

### B05 删除模板（2026-09-29）

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| B05 | 删除模板按钮 | 可确认删除，左栏同步移除，刷新不再显示 | 已部署，待用户手动验收 |
| B06 | 生成参数无需手动保存 | 更换模型、质量、分辨率后可直接生成 | 已部署，待用户手动验收 |
| B07 | 复制上下文仅管理员可用 | 普通用户无按钮，历史任务API不返回受限上下文 | 已部署，待用户手动验收 |

- 模板标题工具栏新增删除按钮，确认提示说明移除个人模块配置，不删除生成任务/资产、不退点、不删除模板库共享原件。默认模块是系统保底入口，不允许删除；有排队/运行任务时拒绝删除。
- 后端沿用会话及公司模板准入，事务内按owner和revision限制删除；不会删除他人模板或任务。前端互斥自动保存/删除，成功清理本模块浏览器草稿及目录；过滤删除前发起的迟到列表响应，避免再次显示。无数据库迁移，不自动执行生产删除测试。
- 用户补充确认B06：模型/质量/分辨率是本次生成参数，不属于需手动保存的后台设置；改为随模板内容自动保存，点击生成仍复用原有保存最新修订后提交链路。仅模块上下文、通用上下文及积分规则手动确认。此条替代B02中模型/质量/分辨率手动保存的旧解释。
- B07用户明确权限收紧：图片结果的复制上下文按钮及处理函数均要求管理员；历史任务DTO的globalContext/moduleContext仅按服务端会话role返回，非管理员为空；保留历史复现标志及服务端按任务ID复现，不将角色判断交给请求参数。普通用户自己编辑的模块上下文权限保持原样，不扩大本次范围。
- 参考：[本轮截图](../../docs/materials/2026-09-29-generation-save/codex-clipboard-dff3e760-f727-4220-95d1-909b0ee4ca91.png)，固定资料索引已登记。删除功能与B06合并为v0.21.0；早期0.20.8候选未构建/未部署，不作为已发布版本。仅必要构建与发布健康检查，用户手动验收。
- 发布完成：v0.21.0，代码 `fda91430cb050b32ab2365858276e124ca5b62b9`，BUILD_ID `a0sE_bKbU3BCiU-BJ8Tqi`。服务器候选构建及内置类型/lint检查通过（既存告警）；公网release为0.21.0，config/login/模板静态chunk均200，三个服务active。未执行浏览器、功能验收、付费生成或生产删除测试。
- 代码及回退tag `rollback/2026-09-29-before-template-delete` 已推送核对；tag指向v0.20.7 `f070b75`，服务器旧源码/构建及构建用DB快照保留于 `/srv/video-api-debugger/backups/studio-delete-fda91430cb050b32ab2365858276e124ca5b62b9`。无生产DB迁移或覆盖；上下文限制仅本轮结果复制/历史任务DTO，不代表顶部既存共享模板保密待办全部解决。

### B04 新建分组与模板刷新后消失（2026-09-29）

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| B04 | 新建分组、模板刷新后消失 | 数据写入服务器，刷新后仍能读取 | 修复已部署，待用户手动验收；生产DB已确认数据仍在 |

- 已证实根因：生产账号已有19个模块，“写实”分组及新建模块均已写入DB；原GET按创建时间正序只取首12条，前端用这一页推导完整侧栏，导致较新的分组和模块刷新后被漏掉。不是数据删除或本轮需要重新写入。
- 修复：首次读取同时返回当前用户的完整轻量目录（仅id/名称/分组，不含上下文或素材）；内容保持每批12条，通过带现有鉴权的ids读取按需补齐。分组入口、模块定位、加载更多与删除分组成员范围一并处理，防止只操作已加载成员；不修改账户权限和数据库结构，不写生产数据、不新增依赖。
- 候选v0.20.7；继续沿用模板自动保存、设置手动保存和侧栏独立滚动。只做发布必需构建/健康/版本/静态资源检查，不派审核、不做自动功能验收或付费生成。
- 发布完成：v0.20.7 / `f070b75b36e923fa75813fe66458c9bd174ea78d` / BUILD_ID `7swbhEzNXX6eNvU0q70Wm`。首个候选因Set迭代不兼容既有编译目标而未发布，改用Array.from后服务器候选构建成功。公网release为0.20.7，config/login/模板静态chunk均200，三个现有服务active；未执行浏览器或功能验收。
- 代码与回退tag `rollback/2026-09-29-before-studio-directory` 已推送；回退指向0.20.6代码 `36be75f`，服务器旧源码/构建保留在 `/srv/video-api-debugger/backups/studio-directory-f070b75b36e923fa75813fe66458c9bd174ea78d`。未改生产数据。

### B01–B03 图片交付与模板保存（2026-09-29）

用户确认：模板内容自动保存；设置更新手动保存；创建分组立即显示在左栏。沿用本日项目规则：实现后自动部署，用户手动验收，不派审核、不跑功能验收、不进行付费生成。

| 编号 | 任务 | 完成标准 | 当前状态 |
|---|---|---|---|
| B01 | banana pro 图片保存失败 | 找到失败环节并修复 | 尺寸限制修复及诊断已部署，待用户手动验收；定位 normalize，历史异常细分原因未留存，不能宣称唯一根因已证实 |
| B02 | 新建模板自动保存 | 新建自动保存，仅设置更新保留手动操作 | 已部署，待用户手动验收；名称/分组/参考图/补充内容等500ms自动保存；上下文、模型/质量/分辨率及通用设置手动保存 |
| B03 | 左栏实时更新 | 创建分组后立即显示，无需刷新 | 已部署，待用户手动验收；导航使用即时名称/分组，隐藏而非卸载编辑器，保留待保存内容 |

- 证据：生产两条任务 `294d8880ac0d6e8e1751b51b2b54bc5950bf7ebde609dcb5bc2a271b982edc3e-0/-1` 均为 `gemini-3-pro-image-preview`、4K，worker记录阶段 `normalize`，约55.7/57.2秒。数据盘剩余约1.8TB。日志没有原始异常、图像字节数，不能断言历史两次一定是超限或解码失败。
- 代码问题：输出原先受28MB base64及参考图20MB读入/PNG转换限制；改为独立96MB生成输出边界，像素上限仍40MP，保持原分辨率及无损PNG。参考图转换仍20MB，不扩大上传权限。记录固定错误码、模型、尺寸、字节数，不记录图片、提示词、URL或密钥。旧失败图没有持久化原响应，本轮不自动重投生成、不重扣积分、不伪造恢复。
- 自动保存不提交设置草稿，保存串行、修订号防覆盖、失败明确保留重试；首次读取浏览器草稿后不在每次保存时反复恢复旧草稿。切换分组保持编辑器，离开页面仍有未保存内容时提醒。原侧栏与页面独立滚动不变。
- 参考：[用户原图](../../docs/materials/2026-09-29-banana-delivery/codex-clipboard-9d91fe74-e132-4ec2-a2cc-8b23064f474e.png)，已登记固定资料索引。只复用既有sharp与模块API，无新增依赖、无DB迁移、无计费和权限变更。候选v0.20.6，复用现有ReleaseNotice更新提醒。
- 发布：v0.20.6，代码 `36be75fa65f1c129b1b4e55b7bcd1caa1693ac4f`，BUILD_ID `j1-ATpRDZTy46Ojtr9QFQ`。服务器候选构建（含内置lint/类型检查）成功；sd2-gray、sd2-image-studio、sd2-template-prompts均active；公网release为0.20.6，config/login及模板页静态chunk均200。原有CSS/img告警未扩大处理。仅做必要发布检查，未运行功能回归、浏览器验收或付费生成。
- Git与回退：代码已推送；远端tag `rollback/2026-09-29-before-banana-autosave` 指向 `f314b0b`。服务器旧代码/旧构建保存在 `/srv/video-api-debugger/backups/banana-autosave-36be75fa65f1c129b1b4e55b7bcd1caa1693ac4f`；构建使用DB快照，不迁移或覆盖生产DB，运行媒体目录保留。

- 2026-07-28：原主 todo 完整迁移到 `tasks/todo/archive-2026-07-28-main.md`；备份见 `tasks/todo/backups/todo-20260728-232548.md`。
- 迁移前大小：7667 行，546944 字节。未直接删除原文内容。

## 历史归档索引

- `tasks/todo/archive-2026-07-28-main.md`：主 todo 瘦身前完整原文，7667 行，546944 字节。

## Todo 子文档索引

- `tasks/todo/2026-07-29-audio-upload.md`：音频素材上传统一链路
- `tasks/todo/2026-07-29-share-button-fix.md`：分享按钮失效修复
- `tasks/todo/2026-08-03-admin-dashboard-trend-redesign.md`：后台趋势图展示重做
- `tasks/todo/2026-08-05-upload-root-cure.md`：上传链路根治收口
- `tasks/todo/2026-08-07-reference-media-resolution-guard.md`：参考素材分辨率提交前拦截
- `tasks/todo/2026-08-07-stuck-video-polling-status.md`：长任务状态卡住修复
- `tasks/todo/2026-08-07-upload-provider-rules.md`：上传限制分层与生成准入收口
- `tasks/todo/2026-08-08-asset-library-integrity.md`：资产管理失败项、缩略图与用户归属彻查修复
- `tasks/todo/2026-08-11-sd2-video-download-delivery.md`：提交生成到稳定下载就绪优化
- `tasks/todo/2026-08-12-admin-cost-audit-p2029.md`：后台成本审计 P2029 崩溃修复
- `tasks/todo/2026-08-12-sd2-server-migration.md`：sd2 从 Mac 迁移到服务器闭环计划
- `tasks/todo/2026-08-13-assets-interaction-performance.md`：2026-08-13 资产管理页面切换与点击卡顿优化
- `tasks/todo/2026-08-13-seedance-25-video-model.md`：Seedance 2.5 视频模型线上接入规划
- `tasks/todo/2026-08-15-h3-api-integration.md`：H3 API 接入现有视频生成链路
- `tasks/todo/2026-08-15-stable-video-thumbnails.md`：视频截图稳定固化与历史补偿
- `tasks/todo/2026-08-16-h3-lora-selector.md`：H3 LoRA 下拉选择闭环
- `tasks/todo/2026-08-16-reliable-task-thumbnails.md`：任务卡片缩略图可靠显示修复
- `tasks/todo/2026-08-16-seedance-25-pricing-multiplier.md`：Seedance 2.5 按 2.0 的 1.5 倍扣费
- `tasks/todo/2026-08-22-external-access-guard.md`：外部用户权限收口与风险闭环
- `tasks/todo/2026-09-15-credit-applications.md`：积分申请与飞书审批
- `tasks/todo/2026-09-16-reference-picker-selection.md`：参考素材选择入口修复
- `tasks/todo/2026-09-19-assets-bulk-download.md`：资产管理批量下载无反馈
- `tasks/todo/2026-09-20-gpt-image-studio.md`：GPT Image 独立生图页与固定上下文
- `tasks/todo/2026-09-22-canvas-toolflow.md`：画布工具流基础能力
- `tasks/todo/2026-09-22-seedance-draft-1080p.md`：Seedance 2.5 Draft 到 1080p 直出
- `tasks/todo/2026-09-29-unified-image-video-template-workbench.md`：图片与视频模板工作台：上下游闭环规划
- `tasks/todo/wallverse-audio-20260715.md`：WallVerse 第一组「世界迁移」声音闭环
# 模板体验整合（2026-09-30）

用户确认：固定参考图属于模板上下文，每次生成都附带；每张独立备注，可添加、移除、重排。外部另加本次参考图。固定图在前、本次图在后，服务端按真实发送顺序统一编号，备注绑定图片而非旧编号。总数超限或固定图失效必须明示，不静默截断。历史复现使用当时固定图与备注。模块设置仍手动保存，本次参数仍临时草稿，不覆盖模板默认。

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| UI01 | 结果卡片排版 | 尺寸悬停显示、头像和时间同行、红色点赞收藏固定在图左上 | 已部署v0.29.0，待用户手动验收 |
| RF01 | 模块参考图与图库 | 固定图/备注持久化与生成编号一致；上传、粘贴、选库及个人相册管理闭环 | 已部署v0.29.0，待用户手动验收 |
| RF02 | 参考图拖动排序 | 顺序可保存，与生成时编号一致 | 已部署v0.29.0，待用户手动验收 |
| UI02 | 紧凑上传弹窗与预览工具栏 | 上传菜单上下排列，空白关闭；预览不显示提示词，对比按钮居中 | 已部署v0.29.0，待用户手动验收 |
| NV01 | 入口隐藏与上次现场恢复 | 隐藏视频卡相关入口，移除独立图片生成导航，模板工作台按账号恢复上次类别与位置 | 已部署v0.29.0，待用户手动验收 |
| AP01 | 资产非横屏预览与侧栏 | 资产卡片、播放及右侧详情栏完整显示竖/方图；恢复点卡片查看详情、点媒体放大 | 已部署v0.29.0，待用户手动验收 |
| UP01 | 上传取消与大图读取进度 | 上传进度删除含义待确认；大图按真实字节显示进度，无总长度不造百分比，关闭取消读取 | 大图进度已部署；上传删除含义受阻待确认 |
| RL01 | 发布 | 聚焦提交推送、回退保护、必要构建与健康检查、自动部署；用户手动验收 | 发布检查完成；功能待用户手动验收 |

资料：[本轮四张界面反馈](../docs/materials/index.md)。复用现有上传进度、资产选择/私人参考相册、指针排序模式与模板权限；不新增第三方依赖，不迁移数据库，不付费生成，不删除视频卡历史数据。功能效果交用户手动验收，不用构建或发布健康代替功能验收。

范围补充：用户随后反馈 `/assets` 非横屏视频仍裁切、侧栏缺失，追加 AP01；截图为浏览器内联标注，无可访问本地原件路径，已阅但不声称已归档。模块固定参考图新增逐图备注，跟随图片增删/排序，不沿用旧编号。
2026-10-01 用户确认侧栏指右侧资产详情栏，撤回未上线的额外左导航改动；追加大图真实读取进度。用户尚未确认上传进度条删除是取消上传还是隐藏进度，先不擅改。
2026-10-01 AP01 根因：v0.28.0 提交 `697e2c3` 将右侧抽屉中的媒体预览移到统一 `MediaPreview`，并把抽屉条件改为 `activeItem && !activePreviewSrc`；有预览地址时抽屉被隐藏，卡片点击因此直接进入大预览。

#### 实现与边界

- 固定图和逐图备注复用 `PlatformSetting` 键值存储，不新增表；模块修订号和固定图在同一事务内保存。发送时固定图在前、本次图在后，逐图说明按实际顺序形成；最大合计10张，失效或超限在冻结积分前报错，不静默截断。历史复现使用原任务快照，工作区临时草稿不覆盖模板默认值。
- 共享上下文保密补齐：共享预设列表及由别人预设创建的模块不向普通使用者返回内部上下文或固定图备注；服务端仍可用于生成。`contextEditable=false` 时禁止改写这些字段，省略字段保持原值；管理员和原创建者仍可维护。来源预设缺失默认隐藏，历史任务正文及备注继续按权限脱敏。此改动不能收回过去已下载或已缓存的内容。
- 图库沿用本人资产和私人参考图集，可创建/加入/选回/进入管理；每批40项核对本人有效图片，history限定ID查询最大80项，不扫描全部上传历史；不放宽他人素材权限。嵌套弹窗隔离Escape，打开大图前暂收父dialog，关闭后恢复。
- 预览复用现有图片缩放、鼠标轴心和防误关闭逻辑，参考既有YARL VideoSlide比例适配方案，不安装新包。卡片/详情媒体绝对定位在稳定比例框内，避免内在尺寸撑破grid；旧图片缩略图比例不符时回退现有预览接口。没有浏览器证据，不能断言原截图的裁切只有一个原因；不批量重建旧封面。
- 大图用Fetch流读取真实字节，总长可信才显示百分比；没有总长显示读取量，完成传输后仍区分解码。关闭/切换/重试中止旧请求并释放Blob；跨域或超64MB缓冲限制改浏览器原生读取，不造进度。原图像素与预览像素不混淆，尺寸仅在档位提示中展示。
- 隐藏视频卡管理入口、详情直达及相关跳转，保留生成流程必要归属选择/创建，不删除卡数据。只保留模板工作台导航，旧图片入口保留兼容跳转；按账号恢复最近类别/条目，显式链接优先。清除入口复用现有页面控件。
- GPT-6 Luna XHigh内部执行线程完成导航、后端、图库、预览和资产部分；主控完成模块UI、图号关联、隐私判断及整合。线程归属记录一度混淆，已纠正并冻结收口，没有因此发布重叠版本。功能/浏览器/付费生成均不执行，仅统一发布必需检查；最终交用户手动验收。
- 发布前核对远端仓库为PUBLIC，本轮四张用户原始截图含私密提示词，因此只本地归档并Git忽略，不进入源包；未改变仓库权限或重写历史。历史已公开文件不在本轮回收范围，不能承诺历史副本撤销。

#### 发布回执（2026-10-01）

- 已部署v0.29.0，源码`07ace35bf6bd80ceab7079b3fbc8cb39211b8a02`，BUILD_ID `xTV61MMDXN797AjCO62oH`。入口：[资产](https://sd2.youdooart.com/assets)、[模板工作台](https://sd2.youdooart.com/template-studio)。[38文件统一差异](https://github.com/goukiyang/seedance-api-debugger/compare/b08a00a21fd813cc0c5afdb68b986a596e401368...07ace35bf6bd80ceab7079b3fbc8cb39211b8a02)。资料和回执后续提交不再升级版本或重启。
- `git diff --check`通过；统一TypeScript检查首次发现任务页三处JSX括号错误，修正后汇总4处Set展开及2处正则标记与旧编译目标不兼容，一并改为兼容写法后通过。服务器首候选Lint发现3个保留变量名`module`，未切换，统一改名后同版本重建成功。最终候选`NEXT_DIST_DIR=.next-prod-candidate npm run build`退出0，保留既有img/CSS等非阻断警告。没有降低编译规则，没有新增依赖或数据库迁移。
- 本机请求公网release=0.29.0；服务器源站/公网config及login=200，来源server-42-193；四服务active，运行媒体三个软链接保持。模板chunk `app/template-studio/page-8fce2aac3c8b9580.js`、预览chunk `9382-7d9c7bdeccba988a.js`、资产chunk `app/assets/page-ac646cbf8d1d79be.js`、资产CSS `c1433d02cf72f1df.css`公网200且SHA-256与运行构建一致。重启后第一次健康探测早于端口就绪，随后有界重试通过；未回滚。
- Git：实现提交`2ab9c4b`及兼容修正`07ace35`已推送当前分支。回退标签`rollback/2026-10-01-before-template-ui`已推送，指向旧运行版0.28.0/697e2c3。源包两端SHA-256一致`8a8b7df481f2372cff12ec2f1696c5fc003fa39b41444f7c49dac566c5657ae6`，用户原始反馈图不在归档中。服务器`/srv/video-api-debugger/backups/template-ui-07ace35bf6bd80ceab7079b3fbc8cb39211b8a02`保留旧source/live-build及完整性通过的DB快照；构建使用快照，不写生产数据。回退仅切代码/构建，不整库覆盖。发布窗口开始、失败重建、完成均已登记。
- 版本来源仍为package.json，现有ReleaseNotice提供自动发现、稍后提醒去重和账户页手动重查；本轮摘要更新，无自动强刷。未用浏览器验收旧客户端弹窗或页面交互，所有功能效果待用户手动验收。上传进度条“删除”尚未确认是取消移除上传还是隐藏进度，所以该部分原样保留；大图真实读取进度已上线。
- 手验重点：固定图备注随拖动准确编号、固定+临时总数与历史复现；共享模块普通账号不泄漏上下文；私人图集创建/加入/选回；右侧详情与竖/方媒体、缩放与关闭返回；已点赞收藏红色常显、鼠标和键盘尺寸提示；模板上次类别/位置和旧图片入口。未付费生成、未做业务回归或浏览器验收。
- 守门员：涉及现有共享上下文的保密收紧，静态核对列表/模块/任务/素材返回，不扩大权限。曾误把缺失侧栏理解为左侧及执行线程归属映射混淆，已纠正、记录既有误判日志，错误左导航改动未发布。资料含提示词的公开发布风险已通过本地归档/Git忽略处理。

| 文件组 | 本轮作用 |
|---|---|
| `src/app/image-studio/studio.tsx`、`studio.module.css`、`reference-grid.tsx` | 卡片位置、固定图/备注、图号、排序、紧凑上传菜单与模块编辑保护 |
| `src/lib/image-studio/fixed-references.ts`、`modules.ts`、`presets.ts`、`tasks.ts`、`src/app/api/image-studio/template-assets/[assetId]/route.ts` | 固定图存储、事务修订、共享复制、历史快照、发送顺序与上下文保密 |
| `src/components/UploadedImagePicker.tsx`、`UploadedImagePickerAlbums.tsx`、`UploadedImagePickerAlbums.module.css`、`src/app/api/assets/history/route.ts` | 私人图集、有限ID查询、分页选择、嵌套弹窗返回 |
| `src/components/ZoomableImagePreview.tsx`/`.module.css`、`MediaPreview.tsx`/`.module.css`、`src/lib/hooks/use-image-read-progress.ts` | 安全标题、居中对比、真实读取、尺寸提示、原生读取回退 |
| `src/components/content-reactions/ContentReactions.tsx`、`reactions.module.css`、`ContentCollections.tsx` | 红色浮层、选中常显、收藏媒体不裁切 |
| `src/app/assets/page.tsx`、`assets.module.css` | 恢复右侧详情，比例容器、老图片封面回退，原导航不动 |
| `src/lib/navigation.ts`、`src/components/template-studio/TemplateStudioShell.tsx`、`src/app/image-studio/page.tsx` | 统一入口、账号隔离恢复、旧地址兼容 |
| `src/app/projects/[id]/page.tsx`、`video-cards/[cardId]/page.tsx`、`src/app/tasks/[id]/page.tsx`、`src/app/approvals/page.tsx`、`src/components/generate/GeneratePageClient.tsx`、`src/components/templates/TemplateGenerateClient.tsx`、`src/lib/notifications/display.ts` | 隐藏视频卡管理和直达，保留生成归属和原数据 |
| `package.json`、`package-lock.json`、`src/lib/release.ts`、`.gitignore`、`docs/materials/index.md`、`tasks/todo.md` | 版本/升级摘要、敏感截图本地归档与完整交接 |


### GEN-UX21–UX25（2026-10-29）

| 编号 | 任务 | 完成标准 | 状态 |
|---|---|---|---|
| UX21 | 页面去重与归属收拢 | 项目单一入口，视频卡无独立空面板，素材与底部归属不重复 | 已完成工程/推送/部署v0.116.2；B01–B09待用户手验 |
| UX22 | 紧凑输入与添加入口 | 初始输入紧凑且可增长，素材和提示词组入口可区分，旧能力保留 | 已完成工程/推送/部署v0.116.2；B01–B09待用户手验 |
| UX23 | 底栏与设置归位 | 高频参数常显，低频设置可达，飞书/费用/生成稳定对齐 | 已完成工程/推送/部署v0.116.2；B01–B09待用户手验 |
| UX24 | 提示时机与报价状态 | 空白不提前报错，实际阻塞就近单条反馈，旧报价不冒当前费用 | 已完成工程/推送/部署v0.116.2；B01–B09待用户手验 |
| UX25 | 连续创作及工程交付 | 原号未知保护、受理后继续创作及草稿连续性保持；按授权工程交付，用户手验 | 已完成工程/推送/部署v0.116.2；B01–B09待用户手验 |

- 仅普通生成页上方创作区；最近任务和后端请求/计价合同不重写，飞书沿原偏好。AGENTS仅同步三段现行部署授权。
- 实际效果B01–B09由用户手验，不自动浏览器、收费生成、真实消息或独审。正式完整工单与截图、证据保留在项目正式根，不随公开Git外发。


| MV-BTN01 | 两个动作视频按钮归位 | 编辑提交键在右侧参数费用下；选帧入口在拼图预览标题右侧、避让进度；构建部署后用户手验 | 已完成工程/推送/部署v0.116.2；两个位置待用户手验 |

用户追加明确一起交付，仅移动既有操作入口；既有错误/权限/费用/原请求保护不改，不自动生成，原图及完整记录私有留正式根原工单§23.4。


- 本批已部署v0.116.2，实际应用源29cfd72a4ee3de02301872520264a36b0a0a2f69，BUILD ygNP6KmyZ_7w1WHD-nScc。完整Next/类型/lint、自身Review、6启动门、7服务及两页公网JS一致；B01–B09和MV-BTN01位置由用户手验。程序恢复复用531938fd/0.116.1，不回业务数据。详细私有证据沿正式根`docs/materials/2026-10-29-generate-ux21-25/implementation/`。


### NAV-PERF01 全站跳转与封面根因（2026-10-31）

- v0.124.3/e7506709已提交推送并保护部署，含449961ae报表/超分按需读取、23757988 CSV事务与任务筛选；完整Linux类型/lint/Next及数据保护有证。已部署，待用户手动验收。
- [完整统计与限定Ego观察](../docs/materials/2026-10-31-navigation-performance/index.html)、[根因与未核项](../docs/materials/2026-10-31-navigation-performance/root-cause/findings.md)：原66类基线保留，新增16条定向记录；不冒全站复测或并发容量通过，640已显示但整体仍慢。
- 纯读报表仍占写锁，沿ARCH03 A03/A05安排独立一致只读快照工程，原条件包不冒完成。额外余额GET一次及影响未知的更正单列原证，不声明浏览器全流程零写。完整资料本机私有，公开仅本摘要与入口。


#### NAV-REQ01 / NAV-RO01 / BR-QUEUE01 接续（2026-11-01）

- 请求关联已随v0.125.0/341c3b1c上线：目标API、SSR、中间件与事务分段共用请求ID及固定操作标签；事务入口包含连接池、锁和调度，不把进程窗口ELU当请求独占CPU。
- 管理报表只读一致快照已随v0.125.1/59fb8760保护部署（BUILD `ovbcd8r72pb8RAiprIbYA`），保原权限、金额、排序、asOf及取消清理；结束快照后再归并/发送。实际历史副本的五组完整结果、指纹与完整CSV等价；独立写入可在只读快照未关闭时COMMIT。该工程不证明线上页面提速、同一Web进程容量或人数上限。完整构建、六启动检查、七服务/四timer、公网资源及原价格保护有证，本阶段无DDL。
- 用户追加的42c64cc0deb4已合入发布线；仅新增BridgeQueuePreset、BridgeQueuePresetLike与5个显式索引，原表结构和行指纹保持。已查版本、匿名组合GET 401、真实登录初始列表为空；唯一测试组合只创建一次、按原ID删除一次，API与只读数据库确认两表无测试残留。原接口保护与静态资源保持。程序恢复保留两新表及用户组合，不自动删表或恢复业务数据。
- [完整统计](../docs/materials/2026-10-31-navigation-performance/index.html)继续保留原66类路由、此前16条定向观察，并追加请求关联及隔离竞争记录；[本轮事实、失败与发布证据](../docs/materials/2026-11-01-admin-usage-read-snapshot/findings.md)为接续入口。v1243后的慢设置GET已定位到计价readiness callback内部，纯读报表不冒已修该慢点。
- 四方向核查与统一架构判断已完成，三项已随v0.125.2/88a73464保护部署（BUILD `F-YL2MSYdalvJRR3Um4MH`）：展示计价按一致输入快照在写事务外计算并复用同次数据；精确区分回执与内容失效；明确版本失效后不先带旧版查询。实际收费鲜核、真实内容失效、合法恢复顺序均保持。[统一方案](../docs/materials/2026-11-01-admin-usage-read-snapshot/implementation-plan.md)与同主题A/B/C/D报告为入口。Ego补测及独立B暖态已归档、原用户页保留：原六项不改写，新B已闭合媒体分段与服务端同请求，handler外等待仍未知。正向profile主体与cleanup-only通过分开，原总FAIL保留。跨域目录故障影响面、全局版本fanout、report Node CPU及跨bundle实例范围作为条件残留，不冒已修。旧SAVE500/飞书/角色工具/弹窗仍待手验；SUNBURST新4K暂停、上游原因未知，保原图、不放大或换贵通道；CHAR02仅规划，ARCH03其他条件包不冒完成。

- 本批Linux原生/定价/types/lint/Next、真实非零菜单与原事务DTO等价/fresh charge、30断言有效consumer及C0/C1按key索引SEARCH已证；采集原FAIL与writer未重叠保留。本批无DDL，[三修部署回执](../docs/materials/2026-11-01-admin-usage-read-snapshot/release/stage3-attempt01/deployment-result.json)为当前运行入口；59fb原产物仅程序回退，保表/数据/配置。部署后仅设置+B的自然观察已完成并归还原用户页：设置正文1.424s、Node0.531s且无旧计价事务；目录主区仍7.380s；B点击7.097s、媒体首字节3.578s/handler61.5ms，外段仍待查。其余功能待用户手验。

应用源码已推送并部署；本段为脱敏进度记录，后续文档提交不作为运行源。

- 本轮额外发现已登记到[统一发现清单](discoveries.md)：D-20261101-01 至 04 分别保留生产 bundle 共享身份待核、目录全局失效放大、报表 Web 计算量和跨能力计价故障范围；均未实施额外重构，原任务与手验边界不变。

- 封面媒体定点接续仅增短时日志并已恢复原配置；同一B/640/revision2自然点击5.256s、媒体TTFB2.390s，对应Nginx上游头/完整响应均113ms、总时长888ms，Node响应构造89.7ms。已把主要等待缩到观察的上游处理区间之外，公网/前置代理/浏览器等细因仍未证；不冒新修复或全站改善。[原代理计时](../docs/materials/2026-11-01-admin-usage-read-snapshot/media-edge-diagnostic/attempt02/timing-snapshot.jsonl)、[配置恢复证明](../docs/materials/2026-11-01-admin-usage-read-snapshot/media-edge-diagnostic/attempt02/automatic-restore.json)保留；App未重启、源88/v0.125.2不变。

<!-- RESULT-MENU01-20261106 -->
### RESULT-MENU01 图片结果右上角更多菜单与底部精简（2026-11-06）

- 用户明确要求：右上图钉换成省略号，点击后有详细信息和置顶；下方不要卡内滚动条，删除用作主图按钮。按实际生产9ee22969f/v0.134.11/BUILD IpZ4sqJsRBpDm7vqeO5TF建立同一工作树新分支codex/result-card-more-menu-20261106，保护原分支/数据。
- 仅compactInformation图片模板/批次结果采用新入口，非compact消费者保原详情入口。复用现有ImageResultStatusDetails、Radix Popper与useDialogDismiss；省略菜单内选择详细信息后显示原完整信息，置顶显示原状态/权限/费用可见范围提示，关闭菜单或进入详情仍保原pin组件挂载，不丢在途锁及未知原操作。底部保原下载/删除/复制参数/恢复/飞书，不改变双击直接输入主图回填、上下文菜单或其他页面。
- 解除compact工具栏的高度上限与auto滚动，按原图标/触控尺寸自然换行；移除详情入口与用作主图后避免拥挤，不把信息搬到图下。默认作品与原操作优先、右上更多常显，错误说明仍可达。支持外点/Esc与键盘，真实菜单与详情呈现仍用户手验。
- 已有工程证据：原结果布局合同通过，7项原置顶/发布/未知同号操作检查通过；更新原布局脚本加入菜单开关/详情/保挂载、compact顶部归位与非compact保留、无卡内滚动合同。完整类型及定向lint进行中。计划v0.134.12及同源相容guard，沿既有attempt05机制在独立result-card-menu-20261106/attempt01构建发布；不改DB/schema/模型/费用，不自动浏览器或收费验收。
- 前项VIDEO-SUBMIT01原视频按钮现场缺口保持，不以本UI修改冒已闭环。本轮未新增范围外问题。
<!-- /RESULT-MENU01-20261106 -->

<!-- CHARACTER-INDEPENDENT-CONTEXT-20261107 -->
**已部署，待用户手验。** 2026-11-07 01:12（洛杉矶）v0.134.16 / 16c57e550 / RfviUaNpEBzDe5Tdvrg-L上线；正脸、侧脸、前后身补充/历史恢复/风格/预览/生成独立，旧共用原文只读保留。新guard2d3ab523 / yB9pJkJEDy0F4ZeLa1cvZ保持新字段；两版各18组隔离、fresh原生/价格、完整Next/types/lint及七服务/四timer/公网JS+11CSS/health通过。首轮fixture类型错误已修，实际最终attempt02；旧原号/数据保持。原单[§15](todo/2026-10-31-character-reference-replan.md#15-正脸侧脸与前后身上下文独立2026-11-07)含发布/手验/恢复入口，侧脸4/9仍设计项。
<!-- /CHARACTER-INDEPENDENT-CONTEXT-20261107 -->


<!-- SHARE-COLLEAGUE01-20261107 -->
### SHARE-COLLEAGUE01 同事共享模板打开与正常风格生成

已部署v0.134.22 / 9a116be26 / a11zrypusif8s0CqQWHY8，待用户手动验收。原共享单§16.3–16.5：20修空live工作区503、普通风格409与明确拒绝回执；21统一默认模板编号、任务私密来源/原冻结快照跨加载，新建相容guard a3eb7d518/LmuG-gXhGygd9yW5-bBSt；22补API漏StudioStyleError及worker5＋provider1处跨加载私密错误漏认。42模板/41工作区来源编号新规则拒0，旧拒1；生产同源快照过度帧503→200、技能03200→200，同事原文0字。15回执/18私密、完整types、fresh native/pricing/Next通过；6启动门/7服务4timer/1公网JS/3匿名401与health200。管理正常两次保存使价6c9更新14260367，停服前旧价检查拒绝后只读核history/回执并继承新价，未写业务价；最终两键SHA7d8e及源/工作区四字段保持，无新生成/费用或schema/迁移。guard原完整产物/时间复用，只回程序不回数据。旧截图原号归属、视频现场及同事手验仍缺，不自动结束或重发。原失败/环境误配与最终证据在docs/materials/2026-11-07-template-colleague-open、template-sharing-generation、template-sharing-similar，范围表见后者audit-scope.md。已有D-20261107-SHARED-CPU待核，不冒本模板根因；尾批未新增范围外线索。
<!-- /SHARE-COLLEAGUE01-20261107 -->


<!-- TPL-OWNER-CARD02-20261107 -->
### TPL-OWNER-CARD02 作者保存边界与全状态结果卡（原规划；后续实施见下）

用户本轮要求合并重新设计：原模板作者可保存默认；非作者（含管理员普通使用）只另存自己的参数模板，不以拥有live工作区当作者，不扩大原文/素材权限或绕撤权。现“保存本次设置”确为个人工作区持久化，未证越权改写原定义；另存又被contextEditable和publisher gate拒绝，须同步接合法另存，不能只藏按钮。图片成品已按需详情，无media分支仍直出metadata/primaryActions/supplement，造成排队/生成/重试图下多行；统一卡壳，信息/取消/停止/尝试记录进“⋯”及详情，异常图标保可达，图下新增高度0。原共享合并单§16.6列角色、全部状态、源码映射、根来源关联/相容读取、验收及回退要求；与UIH01衔接。基实际生产v0.134.22/9a116be26，仅保存规划及两张问题图，未改业务代码、测试功能或部署。
<!-- /TPL-OWNER-CARD02-20261107 -->


- TPL-OWNER-CARD02 / GALLERY03 / RATE-READ01：已部署v0.134.25 / 3516a22ee / WuPPvlzZS71IUIxEaLQ7J，待用户手动验收。继承正式24与首页限高CSS；作者保存、非作者来源关联私有参数另存、全状态卡片图下零增高、模块封面完整三行、共享常显缩小30%/有限原号核对、通用模型积分规则按费率页只读折叠均在同一批。两版各6组SQLite/13组hook/30组native+计价/完整Next types lint通过；7服务4timer、33公网资源同SHA、3匿名401、内外health及8个worker reader通过。原价/数据/策略不改，无新DDL或收费生成。新相容guard 200544768 / ymCCwzq0anLlN0zkh5tbq；仅回程序，不回数据，不可回旧21reader。原失败证据与回退入口见联合原单§16.7及2026-11-07-template-owner-card/attempt05。旧未知、视频现场缺证及CPU待核保持。

- PIN-CONSIST01 / WORKS-WIDE02：已部署v0.134.27 / d0c1b3169 / cqHwJ1BrxECXfOkCNFins，待用户手动验收。图1精确匹配9ecf：9宫格工作区合法复用表情历史配方，原source被误当发布归属；按可信冻结复现证明统一菜单、置顶写及读，不改原快照/费用/权限。v26广场全宽动态增列/370px上限/scale-down及info hover/focus/触摸保持。原42空模块计数实为20头像+22角色，普通模板0，误记已纠正。主/guard各9 SQLite/9按钮及完整Next types lint、原生/计价通过；7服务4timer、6启动检查、2资源同SHA、3匿名401+置顶PUT401、44后台文件同源（其中设置子集8）、health200通过。最终stage03复用02原成功构建，只补运行链接准备，原失败及原时刻保留。guard c57681596/phBaNJOYNUJyPtNdI9bVE，恢复只回程序，不回数据；详见联合原单§16.8.1及私有pin-wide-gallery/reproduction。新增D-20261107-PIN-MEDIA-SCOPE待测，旧未知/视频缺证/CPU线索保持。 后续只读复核另有6条无来源旧图、可见状态、整组并发与刷新恢复边界，见§16.8.2；未计作已修复。
  - PIN-RECOVERY01 / DELETE-FAST01：已部署135.4 / 38fc52f1a / tbnrYXNkjO59pkM8oPhi3，待用户手验。目录有界恢复、本人置顶独立管理/取消、可信旧图显式发布、单图定向鉴权和个人工作区快速删除已同批上线；已受理任务/图片/历史/费用保留，未知仅查原号，用户明确继续才沿原id/revision执行。完整22聚焦/types/native/Next、7服务4timer/6启动/2资源/5匿名401/health通过；F0原guard1469及原完成时间复用，恢复首段只读通过、未实际回退。价/私有策略不变，未真实生成或生产删除；详原联合单§16.8.4。全局坏行失败关闭、整组CAS、旧未知与CPU等残留保留。
  - NAMED-SETTINGS01：同模板另存设置已保护部署135.8/4891252，12项隔离检查与完整构建/健康通过；不新建模板/工作区、不改共享默认，功能待用户手验，详原联合工单§16.9。
  - SHARE-VERSION01：共享保存版本链修复已保护部署135.11/a50be1，BUILD ZZDh6VfwPFr1Wqr44VKk6；17项隔离与完整fresh native/pricing/model-access/Next typeslint通过，7服务/4timer/6启动、两页chunk与匿名401正常。保原权限/费用/未知请求、原图与草稿，实际共享与同事实页待用户手验；详原联合工单§16.10。
  - SHARE-CHAIN01：共享全链路审计完成，新增旧读覆盖确认状态、共享回执漏revision、普通保存刷新丢原号、只读正文返回密文4项缺陷，另有展示/生成token耦合与目录故障隔离风险；新增隔离复现、真实React及生产只读统计已归档。R1–R5已沿SHARE-CHAIN-FIX01部署v0.138.0，功能待用户手验，不冒全站验收；详原联合单§16.11及docs/template-sharing-chain-audit-2026-11-08.md。 后继实际收口见§16.13/审计§8。

<!-- CHARACTER-SINGLE-WORKBENCH-DESIGN-20261107 -->
- [x] 角色三栏工作台已部署v0.134.31 /3654ea83f /iTiWbFUml0X1fllspLErl，待用户手动验收。三栏手柄换位、两处分隔线调宽/复位/账号记忆；右制作栏集中候选、独立补充与其下生成、提示词/版本来源，提示词打开定位/关闭回焦点；历史批次/原提示词、未采用细调和正侧4/9/身体整组沿原合同。完整保留实发179f桥上传修复，主fresh19/native/Next、F0原1469编译证据、6启动/7服务4timer/8唯一资源/3匿名401/health200过，cutover0无恢复，切版价d03/private35fc与原数据保持。最终恢复固定角色movable attempt04，只回程序不回数据，01/02/03原证保留；[原单§18.8](tasks/todo/2026-10-31-character-reference-replan.md#188-保留上传热修的31封源与最终交付2026-11-07)。
- [x] 角色预览铺满/候选状态已部署v0.135.3 /cbaf2390e /VFqcM3XS-0vUU6QIqpZ0a，待用户手动验收。随栏宽自然铺开，蓝色“已选中”/绿色“已采用”，新PNG同步800/1600排版，旧成品/裁切/读者保留；继承实发135融合。fresh19/native/计价/完整Next types lint、F0原1469编译文件、6启动/7服务4timer/8资源/3匿名401/health200通过，cutover0无恢复，价d03/private35fc及原数据保持。新恢复入口自身首段只读通过，原31两锚点已补正，未恢复服务或业务数据；[原单§19](tasks/todo/2026-10-31-character-reference-replan.md)。
<!-- /CHARACTER-SINGLE-WORKBENCH-DESIGN-20261107 -->

<!-- MODEL-ACCESS01-20261108 -->
## MODEL-ACCESS01

[模型开放统一由费率页控制](todo/2026-11-08-model-availability-pricing.md)：实现完成，工程检查/正式源集成中。图片/视频/增强/H3沿原pricingEnabled，文字/抠图补同页开放控制；关闭从新选择隐藏并拦新受理，历史/草稿/原号与冻结合同保留。17项范围断言及真实隔离SQLite保存/关闭/重开/CAS/原回执/撤权/价格保护已过；类型复查、最终主/新相容guard完整构建与保护部署待完成。无金额调整或真实模型调用，按实际后继正式源接续，功能用户手验。
<!-- /MODEL-ACCESS01-20261108 -->
<!-- CHARACTER-UNIFIED-STYLE-20261108 -->
- [ ] 角色风格独立入口/统一弹窗：一份风格覆盖各部位新生成，内容弹窗不混风格；清除硬编码摄影锁，style/content保存互不覆盖，旧字段镜像保读者及历史原词。5文件实现及隔离19已完成，类型/最终构建与接续保护部署进行中；预留135.6，先继承实际发布基线。[原单§20](tasks/todo/2026-10-31-character-reference-replan.md)。
<!-- /CHARACTER-UNIFIED-STYLE-20261108 -->


## CHAR-FUSION01 角色融合提示词（2026-11-07）

- 已部署 **v0.135.0**，待用户手动验收；应用源9b2eccae8 / BUILD u_Nz4s0rvT7Lzfs9T5Op8，独立分支 codex/character-fusion-20261108 已推。开工正式29，最终完整继承实发31/3654及上传修复；本地规则¥0、本人服务端配方、复制/TXT/CSV、复制并打开生图/角色参考图（需粘贴，不提交）。32种子规则、全量types/lint/完整构建、保护发布及健康通过；手机/配方跨号等功能仍用户手验。原stage attempt03切版0，同F0兼容guard只回程序，数据与费用保持。完整范围、工程证据及手验入口见[原工单](todo/2026-11-08-character-fusion.md#最终-result-与-review2026-11-08)。


<!-- FUSION-UX02-20261108 -->
## FUSION-UX02 角色融合卡片与对话新增（2026-11-08）

已实现并推送57ff4f030 /0.135.10，尚未部署。广场侧栏、固定要求开关、默认折叠/顶部拖动排序、加入状态、通用角色定位与对话新增中英卡片已完成；纯规则及隔离全量types/局部lint通过，待最终候选构建及用户手验。完整继承实发135.9；原持窗者的新模型权限相容guard尚未通过必要检查，等待有效包与交窗，旧F0/77不用于本批恢复。原单：[UX02接续](todo/2026-11-08-character-fusion.md#ux02-候选已推送保护发布暂缓2026-11-08)。
<!-- /FUSION-UX02-20261108 -->

- [x] **SHARE-CHAIN-FIX01 共享链路整改**：R1–R5、飞书冻结名称及503/403分类已部署v0.138.0 /88899/iyT，20:19公网、20:20健康；39组专项、完整native/计价与Next有证，48资源/2 protected、匿名GET3/写2均401。04同产物接续及03保护回退有原证，无DB/费用回滚。功能待用户手验，详原联合单§16.13/审计§8。

- [ ] **SHARE-CHAIN-FIX01 用户手验**：更新到0.138.0后核作者共享/关闭/同事打开、保存后继续编辑、刷新核对原保存、正文权限、改名/封面报价和真实飞书名称；旧生产模板逐项与多人吞吐未冒已验。
- [ ] **RELEASE-PAGE-PREFLIGHT 通用发布准备**：把实际编译目录中页面/资源存在性核对固化在停服前，缺项先拒绝；不能删掉公网核对。04本轮已前置核对并成功，通用工具尚未改，详D-20261108-RELEASE-PAGE-PREFLIGHT。

<!-- CAP-REPORT-HD01-20261109 -->
## CAP-REPORT-HD01 容量、报表增长与高清一秒（第二批已部署，高清总目标开放）

[统一工单§12](todo/2026-11-08-capacity-report-hd-closure.md#12-第二批交付与逐项验收utc-2026-11-09)为当前状态，§9–10保历史。v0.139.7 / e91b536a0 / BUILD qIU5W8D7umyumqp2Ir2VO已保护部署：现金10x批量来源核对后SQL6501→2850、全部金额/事件等价，整体CPU单次仅改善1.7%；报表计算1运行+1等待，导出后不再重算。原182次登录HTTP及1397真实8actor四个10秒窗口127/127成功，重复源码读取592→296，不外推长期全站人数。Works鉴权计时有线上200 HEAD，HD hard_pause接现有管理员通知，10项离线故障/权限检查有证，UI待手验。原27张HD恢复继承，旧4.11MB冷开仍超标、正常Chrome/手机/未就绪完整矩阵未闭；固定新样本任务15:44已删除，18:00两入口404符合保护，不恢复凑测速。proof/ref/IPC/fold、目录剩余源码核对及个人/项目增长待核均继续登记。


架构补查见原单§13：下一批优先处理分页项目列表→完整个人报表→共享写准入队列及取消链，随后费用关联/计算隔离；目录能力解耦前先补运行源码只读封存。仅确认机制/前置条件，等待时长、目录失效放大与主机并行争用仍待对应证据。高清原矩阵保持开放；当前140.2恢复须沿新相容guard，不能沿旧674。


§14已补立即排查原证：纯读事务实际BEGIN IMMEDIATE、1.16秒报表关联五笔排队、两个active查看者目录重读，以及无HD编码的被动资源边界。最小RO用量+取消/清理+共享计算预算修复a9f58已推、7项工程/7子进程过，待继承后继实际健康源发布；原高清总目标不关闭。
<!-- /CAP-REPORT-HD01-20261109 -->

<!-- TPL-CURRENT01-20261109 -->
**TPL-CURRENT01 / TPL-EDITOR05（2026-11-10，用户实测纠偏，修复待部署）**：1421封面无响应和上下文缺编辑控件已在指定页面复现，E04效果结论撤回。确认失效方法草稿丢标记被父解析误当原件；现修原件解析/标记、本人完整设置入口及点击处反馈，18项真实父函数工程通过且1421同夹具失败。保旧pin/草稿/历史，不保存业务定义或新生成；等1422健康交窗后继承部署，实际业务仍手验。详[原单§12](todo/2026-11-09-template-current-input.md#12-tpl-editor05-用户实测未闭环原件解析及真实编辑入口2026-11-10)。
追加TPL-CURRENT02：同类扩查补修异步恢复盖新输入及3D多视图规则保存后误关窗，14项生产函数隔离检查通过；已推0cdc8611a，新相容guard06c08069，候选v0.140.3完整构建中，沿原单§9，不自动生图/浏览器验收。
<!-- /TPL-CURRENT01-20261109 -->

<!-- FUSION-UX03-TODO-20261109 -->
## 角色融合 UX03 综合落地（2026-11-09）

已实施审计A01–A08与信息精简，保留现有功能及可识别折叠入口。锁定用于批量/重组，保已选与追加/撤销，真实规则检查，英文就地补齐/模型入口，复制所选、纯提示词/资料导出和保存范围已明确；生成栏前移，低频操作归位。冻结源码3199e0a81已推远端核同；纯规则、受影响类型及依赖、最终lint通过，全局tsc共享旧Prisma缺件不冒通过，待最终候选完整Next补核。当前未部署，等2的140.3实际健康后继承接窗，保持唯一Next/切换；用户手验保留，无浏览器/真实AI/出图。详见[原单UX03](todo/2026-11-08-character-fusion.md#ux03-综合审计落地与信息精简2026-11-09)。未新增范围外问题。
<!-- /FUSION-UX03-TODO-20261109 -->


<!-- FUSION-UX06-TODO-20261110 -->
- 角色融合 UX06已部署，待用户手动验收：v0.141.6／e0c216c1d／lsPdfmtGbxJCrfijCOPoN。R03结构、广场色板与hover/focus次要图标落地，锁定常显、触屏可达，合并维度卡并精简默认信息，原能力保菜单。完整Next/types/lint及12:40:55Z七服务四timer、58资源/4匿名401通过；guard79ab、私有policy/数据/价格保持，未收费或自动功能验收。详见[原单UX06](todo/2026-11-08-character-fusion.md#ux06-r03方案落地与按需图标2026-11-10)。
<!-- /FUSION-UX06-TODO-20261110 -->

<!-- FUSION-UX07-TODO-20261110 -->
- 角色融合UX07已部署，待用户手动验收：v0.141.7／3d32f549a／kZ9Q8IQHJzXgm99agJDVN。锁头紧邻类别名，启用卡片独立×移出，保规则与再次加入，沿原hover/focus/touch。目标lint及完整Next/types通过；13:10:12Z七服务四timer、58资源/4匿名401、controller0。guard79ab/数据/policy/价格保持，无收费／自动功能验收。详见[原单UX07](todo/2026-11-08-character-fusion.md#ux07-锁头紧邻类别与独立移出按钮2026-11-10)。
<!-- /FUSION-UX07-TODO-20261110 -->

<!-- FUSION-UX08-TODO-20261110 -->
- 角色融合UX08先交设计预览：用户追加看设计并偏好原图，D01保四行35项直接点选和即时组合结果，增加名称右侧锁头、移出与明确中英复制。V1已生成并查看，1624×969，私有资料沿原单。已有eaa4f2b工程候选/纯函数/类型/lint成果保留；四卡呈现不冒最终设计，未启动Next/切版，未上线，发布窗已释放，线上本轮最后核仍0.141.7/3d32。后续四行UI按新方向接续。详见[原单D01](todo/2026-11-08-character-fusion.md#d01-按原图交互出预览用户追加2026-11-10)。
<!-- /FUSION-UX08-TODO-20261110 -->

<!-- FUSION-UX09-TODO-20261110 -->
- 角色融合UX09整工具方案已梳理并出整页推荐图V2：配置分融合/身形/扩展三组，组内直接点选；批量勾选与保留图钉分离、固定要求明确作用于下批/显式应用，配方与方案分别保存设置/结果，复制/出图/导出按任务整合。已核实际1417/3d32源码；方案长期保存属于新增建议，未改应用或上线。原身形35项数据候选保留待按整工具方向接续。[整体方案UX09](todo/2026-11-08-character-fusion.md#ux09-整工具优化与整合方案2026-11-10)。
<!-- /FUSION-UX09-TODO-20261110 -->

<!-- FUSION-UX10-TODO-20261110 -->
- 角色融合UX10类目/选项审计已完成：核8组96项、50母体、24主题、角色定位及未上线身形35项；表列9项语义/数量错配、12项分类层级问题、11项身形/抽卡关联问题。建议保留原选项并改归属/拆属性，允许创意反差；未改词库/生成逻辑或部署，后续实施未启动。[完整表格UX10](todo/2026-11-08-character-fusion.md#ux10-类目与选项关系审计2026-11-10)。
<!-- /FUSION-UX10-TODO-20261110 -->

<!-- FUSION-UX11-TODO-20261110 -->
- 角色融合UX11已部署，待用户手动验收：v0.142.0／08a49383b／Q0zJv8zHIeYwdY2etawpO。原96项/身形35项保兼容，38独立属性217中英条目，具体选项可锁，手选/抽卡/单条调整共源；主体数量、角色职能、职业和身形分轴，旧功能保折叠入口。最终全类型/目标lint/完整Next通过，resume-build0/cutover0；16:28:37Z七服务四timer/controller0、58公网资源及融合32引用字节匹配、4匿名401。guard79ab/价格/私密策略/数据链接保持，无收费或浏览器功能验收。[原实施单UX11](todo/2026-11-08-character-fusion.md#ux11-按类目审计统一落地2026-11-10)。
<!-- /FUSION-UX11-TODO-20261110 -->

<!-- FUSION-UX12-TODO-20261110 -->
- 角色融合UX12已部署，待用户手动验收：v0.142.4／94321fd71／0NgpOiaXpx1ldem_cu1Kf。默认原折叠/拖动卡片，卡片与分组共源并记住本人视图，保旧规则/手选/抽卡和新增定位。继承健康5c/1423；最终完整类型、目标lint、Next、17+17证据复用及鲜计价通过，build0/cutover0；18:18Z七服务四timer/controller0、58公网资源/融合32引用、4匿名401。guard/价格/策略/数据链接保持，无收费/浏览器功能验收，索引同步超时缺口如实保留。[原单UX12](todo/2026-11-08-character-fusion.md#ux12-保留原卡片呈现并可切换2026-11-10)。
<!-- /FUSION-UX12-TODO-20261110 -->

<!-- FUSION-UX14-PLAN-TODO-20261111 -->
- [x] 角色融合 UX14 双线规划已完成；后续用户明确授权的词库/LLM实施与 v0.145.0 保护发布见[原单 UX15 收口](todo/2026-11-08-character-fusion.md#fusion-ux15-release)。历史规划保留，A01–A14仍待手验。
<!-- /FUSION-UX14-PLAN-TODO-20261111 -->

<!-- FUSION-UX15-EXEC-TODO-20261111 -->
- [x] 角色融合 UX15 CATALOG01/AGENT01 已实现并保护部署 **v0.145.0**（代码 b2a4afa63，基线 v0.144.2）。原卡片操作保留，扩库/多选/LLM共用执行并进入真实提示词；11组隔离工程检查、双候选完整类型/构建、服务/资源/鉴权及纯新增5表保护完成，代码/回退分支已推送。闭环风险复核与原证见[原单收口](todo/2026-11-08-character-fusion.md#fusion-ux15-release)；**待用户手动验收**A01–A14/真实模型质量，不冒功能通过。
<!-- /FUSION-UX15-EXEC-TODO-20261111 -->

<!-- FUSION-UX16-LIVE-TODO-20261111 -->
- [x] 角色融合UX16：已修复真实LLM暴露的枚举/卡片场景/上下文/主题大类及单条修改问题，保护部署 **v0.145.3**（ffafd6ed1）。当前账号gpt-6.1-sol真实验收通过双语抽卡、多选入每条结果、保留/单条主题、LLM草稿经预览确认入库再用于新结果，以及刷新/双视图一致性；14组工程与完整构建/健康通过。原证及未覆盖范围见[原单UX16](todo/2026-11-08-character-fusion.md#fusion-ux16-live-acceptance)。一次未复现文档切换另记待核；触屏/其它型号未冒验收。
<!-- /FUSION-UX16-LIVE-TODO-20261111 -->

<!-- FUSION-UX17-PERSISTENT-DOCUMENTS-TODO-20261111 -->
- [x] 角色融合UX17：常驻输入、新建/继续、跨文档草稿与结果隔离及刷新已按用户本轮要求真实测通；原话“大只佬，马里奥身型”由gpt-6.1-sol自动落实六项身型卡片，8条中英结果逐条验证，继续只改第2条且其余7条/身体/全局设置保持。已部署v0.145.5 / d339d3d3，15组工程及构建/健康通过；仅本轮指定流程实测通过，其它模型/实机与原历史清单仍按手验边界。见[原单UX17](todo/2026-11-08-character-fusion.md#fusion-ux17-persistent-documents)与[实测8方案](https://sd2.youdooart.com/tools/character-fusion?doc=cmwcdio7w005kba2ooordwlpb)。
<!-- /FUSION-UX17-PERSISTENT-DOCUMENTS-TODO-20261111 -->
<!-- FUSION-UX18-SCENARIOS-TODO-20261111 -->
- [x] 角色融合UX18：8类原句场景/32条初始方案及5种续聊实测通过；实际发现问题已局部修复，v0.145.9已部署，卡片/分组及刷新保持，多选进入实际中英提示词。其它模型/实机触控仍未验。见[原单与逐组方案](todo/2026-11-08-character-fusion.md#fusion-ux18-eight-scenarios)。
<!-- /FUSION-UX18-SCENARIOS-TODO-20261111 -->

<!-- FUSION-UX19-EXPERIENCE-TODO-20261111 -->
- [x] 角色融合UX19使用体验复盘已记录：重复母体/同名方案、新建继承不透明、等待/完成反馈、上下文与聊天撤销边界；仅评估，优化未实施，保留现有卡片与已确认合同。见[原单体验复盘](todo/2026-11-08-character-fusion.md#fusion-ux19-experience-review)。
<!-- /FUSION-UX19-EXPERIENCE-TODO-20261111 -->

<!-- FUSION-UX20-REDESIGN-PLAN-TODO-20261111 -->
- [x] 角色融合UX20架构/用户体验联合重规划已完成：原卡片＋常驻对话＋批次结果，三文档入口、持续/本批/单条范围、服务端差异分配、稳定身份、真实反馈、同源撤销、长聊及扩库接续已闭环设计；旧卡/冻结配置/相容writer风险与三批实施、A01–A13见[原单UX20](todo/2026-11-08-character-fusion.md#fusion-ux20-redesign-plan)。本轮仅规划记录，应用未改，实施/发布/新体验验收均未开始。
<!-- /FUSION-UX20-REDESIGN-PLAN-TODO-20261111 -->

<!-- FUSION-UX20-IMPLEMENTATION-TODO-20261111 -->
- [x] 角色融合UX20三批已整合并部署 **v0.146.0**，待用户手动验收：主299b23305/3bx2WwtUhmnJqcUOd8sp8，同源9门保护432d73139/hef-UaX18nry02e07nlE0；26组隔离工程、双版完整类型/Next、54资源/10匿名401/7服务4timer与健康通过。保原卡片、多选和历史，持续/本批/单条共用引擎、批次身份、常驻聊天/撤销/长聊与词库接续已落地；无DDL/回填/真实LLM或浏览器验收。Review、恢复和A01–A13待手验边界见[原单最终交付](todo/2026-11-08-character-fusion.md#fusion-ux20-implementation)。本轮未新增范围外问题。
<!-- /FUSION-UX20-IMPLEMENTATION-TODO-20261111 -->
<!-- WORKS-VIDEOREF01-20261112 -->
## WORKS-VIDEOREF01 视频详情一键参考（v0.148.13已部署，待用户手验）

作品广场打开视频后显示“一键参考”，直接进入对应视频生成页并沿原任务复用链恢复提示词、参考素材和设置；补齐样片开关及返回作品广场。普通/IP路由、原任务/素材权限、原号未知只查、草稿恢复与收费门保持。源码`de5a990fb`已推送并核同远端，基线7bd03a42f，隔离分支`codex/works-video-reference-20261112`；后续暂停已解除，已随55feb1a13/v0.148.13/BUILD I3oEN80S2VNYtT5MwMdaP无感上线；无浏览器/真实生成验收，功能待用户手验。[原作品单](todo/2026-11-02-team-works-implementation.md#works-videoref01-视频详情直接参考原输入2026-11-12)。
<!-- /WORKS-VIDEOREF01-20261112 -->


<!-- MV-ACTION-LLM02-20261112 -->
## 2026-11-12 MV-ACTION-LLM02：修改动作后的 AI 整理

- 已实现并推送 v0.148.12 / `6f9856ab4`：多视图整理等待90秒、发送租约135秒、原号查询约120秒；未收到结果明确保留原文，旧未知不重发。22项实际函数/SDK、34项native/linked、鲜计价及Linux完整类型/Next通过。正常run `4d0936de` 已部署，BUILD `oy4p4VqBNZelnkJjuYwnI`；7服务/两公网同版、3旧unknown未变，待用户手动验收。
- 真实模型效果待用户手验；工作流中途修改/返回动线另按原审查接续。[原多视图单§23.10](todo/2026-10-25-multiview-page-ux.md#2310-mv-action-llm02修改动作后-ai-整理没有新结果2026-11-12)。
<!-- /MV-ACTION-LLM02-20261112 -->


<!-- MV-ACTION-REF01-20261113 -->
## 2026-11-13 MV-ACTION-REF01：AI整理参考当前拼图

- 已实现并推送v0.148.14 / fb01985a7：动作区可勾选把当前拼图随文字交给GPT，按账号/作品记住选择；改图或改字后不自动覆盖。图文新入口/用途保旧consumer和原号，文字旧路径不变。
- 47项专门工程、34项native/linked、鲜计价、完整类型/Next通过。run957b9930已部署，BUILD brNCma-eUKE3ydjlIPHj3；7服务/两公网/目标JS正确，旧unknown未变。真实模型效果/页面待用户手验。原多视图单§23.11及私有资料2026-11-12-multiview-ai-reference，完整动线改版仍暂缓。
<!-- /MV-ACTION-REF01-20261113 -->

<!-- MV-FLOW01-20261113 -->
## 2026-11-13 MV-FLOW01：预览视频输入同步与编辑返回闭环

- 已部署v0.148.16 / 151c4be15 / BUILD S-WgZXLDvd8Pg_ozKTPMC，基于原线上.148.15。切换预览还原该版输入；修改草稿可主动接续；换帧应用回同一方案且保原八视图；换原图直接选图并可返回；记录/任务保来处。补账号、迟到结果、旧配方/失效选项/仅看视频及参考拼图偏好。
- 25项专门工程、原整理/图文检查、完整Linux类型/34项原生关联/fresh计价/Next通过；run952ab692-e865-4aa3-9673-2b21866e5fb8八阶段完成，双域/七服务/目标资源一致，价格/原三条unknown不变，无强杀、无DB回退。固定46907保护版保留。
- **已部署，待用户手动验收**。先前失败原文/角色拼图与12秒/4秒历史切换保留作验收样本，无本轮真实生成或浏览器验收。[原多视图单§23.12](todo/2026-10-25-multiview-page-ux.md#2312-mv-flow01预览版本还原与修改动线闭环2026-11-13)。
<!-- /MV-FLOW01-20261113 -->

<!-- MV-RECORDS02-20261113 -->
## 2026-11-13 多视图记录排版、作品列表首屏与 Delete 移图

- 已部署v0.148.18 / 4954f122d / BUILD WEaHgvldNo3OtkJX5MvxD，继承实际v0.148.17和1.1.2自然收尾发布。记录全部封面状态统一网格，主操作靠底；动作作品先看缩略图，显式作品链接保持；Delete/Backspace移除选中画布图像并可撤销，文字输入不拦截，全空画布不生成。
- 34项实际函数/服务端PNG专项、完整Linux类型/34原生关联/fresh计价/Next通过；runb209a5f5-ceca-44bd-bfd6-f35fe42df5f2八阶段完成。双域/七服务/目标JS正确，旧三条unknown及价格不变，下载timer active与2h保留，无强杀/DB回退/新生成。
- 用户指定的桌面排查已核v18：21条卡片统一宽高、0跨整行；动作作品无workId入口显示4张缩略图，只有动作作品页签选中。**已部署，待用户手动验收**；Delete/撤销/刷新/保存/手机及完整流程未代验。[原单§23.13](todo/2026-10-25-multiview-page-ux.md#2313-记录排版动作作品入口与-delete-移图2026-11-13)。

- 最终追加已部署v0.148.19 / 6766547cd / BUILD Nu4W4381UImPVWbQe9mgE，run f1bb7bbe-03c7-4817-967a-38f94229d89d。历史视频改上图下文自适应网格（修正父级按钮覆盖、取消150px横向挤压），保留选中/恢复/分页/实际费用；补齐Delete后换帧恢复新图且保其它布局。36项实际实现/PNG、完整Linux/计价/Next通过，双域JS及历史CSS实际SHA一致，价格/3unknown不变，原1.1.2与guard保持。原v18记录/作品排查原证保留，v19历史布局、手机、Delete及完整操作仍待用户手验。已部署，待用户手动验收。
<!-- /MV-RECORDS02-20261113 -->


- GPT验收后台I1美术自动流0.151.0已保护部署：准确源71ea8e565 / BUILD d_gTKdW48NfIpvCQgxAA9，完整12文件/17组美术工程/全量类型-lint-Next及准入通过；七服务双域健康、OAuth双发现/两工具/合法回调核同，价格与三旧未知请求保留。attempt06旧封装失败保留、接续0且未重编译；原0.150.1及旧失败记录不动。Windows0.21.0实装与真实成图/独立图审、原R1–R3仍待Windows手验；单次原CX回执请求超时，送达unknown未重发。见 [发布原单](tasks/todo/2026-11-20-gpt-background-review-release.md)。

- GPT验收公共链路0.151.1已保护部署，待Windows真实验收：donor2755206聚焦合并源9615c566315e9c5aecc057970df0a2871348a8df / BUILD S5apHEsgkwm2yI0I3mizD；attempt07完整文字/17组艺术/全量类型-lint-Next与最终准入exit0，原seamless1.1.2八步complete，七服务双域健康、OAuth双发现/两工具/精确回调通过，价格和三旧未知请求核同。旧attempt与本次准备/探针失败保留，原图私有；R1 latest仍0.6.32且hash不变。Windows0.21.2安装、真实文字及原图闭环仍待其原负责人继续，不冒功能通过。[原发布工单](todo/2026-11-20-gpt-background-review-release.md#01511-最终发布与公网核对)。

- GPT验收公共断链0.151.2保护发布接续：准确源387145889ca78892cba4b86a545212b43f5b6f3a已从原origin取得、六文件核同，attempt08冻结输入上传核同，无构建预检中，旧站仍0.151.1。本源按20组艺术/7类存储及文字、全量类型/lint/Next、相容准入统一验证后沿原seamless发布；Windows真实文字闭环已通过，原图服务拒绝不重试，成品未通过。R1 latest0.6.32继续hold，0.21.1五候选保留，R1–R3/I1未完成项不删。[原单](todo/2026-11-20-gpt-background-review-release.md#01512-mac保护发布窗口与准确输入)。

- GPT验收0.151.2已保护部署，待Windows原唯一任务终态反馈：准确源387145889ca78892cba4b86a545212b43f5b6f3a / BUILD HXp7sptwsqY7VINWiKUKI，attempt08预检/20图审/文字/全量类型-lint-Next/最终准入和原seamless八步均exit0。七服务双域健康、静态资源、OAuth双发现/两工具/精确回调通过；价格/三旧未知请求核同，无DB恢复/新DDL/付费图片请求。桌面latest0.6.32继续hold，0.21.1五签名候选完整私有上传核同，R1–R3/I1未完成项保留，原图拒绝不重试，不冒成品通过。[发布原单](todo/2026-11-20-gpt-background-review-release.md#01512-最终保护发布与公网核对)。

- GPT验收后台0.151.3保护发布进行中：准确源与attempt09输入预检通过，旧站0.151.2持续服务；工程/切换/公网结果沿[原固定发布工单](todo/2026-11-20-gpt-background-review-release.md#01513-mac保护发布准确源与构建窗口)，原R1–R3/I1及桌面正式hold不变。

- GPT验收后台0.151.3已保护部署，七服务实际进程与双域版本/健康、OAuth/MCP核对通过，原任务/价格/三旧unknown/回退保持；真实原流程待Windows验收，桌面正式继续hold。完整结果沿[原发布工单](todo/2026-11-20-gpt-background-review-release.md#01513-最终保护发布与公网核对)。

- GPT验收后台0.151.4保护发布进行中：准确队列接续源已冻结，attempt10输入预检通过并启动唯一构建；原清单/数据/费用/许可/回退和桌面hold保持，详细结果沿[原GPT发布工单](todo/2026-11-20-gpt-background-review-release.md#01514-mac保护发布准确队列接续源与唯一构建)。

- GPT验收后台0.151.4已保护部署，七实际进程/双域健康与版本、OAuth/MCP新队列说明核对通过；数据/费用/许可/旧请求/回退保持。真实队列业务待Windows验收，正式桌面继续hold；详情见[原发布工单](todo/2026-11-20-gpt-background-review-release.md#01514-最终保护发布与公网核对)。


## UIUX-ART-API01 分享系统下载与 API 接入评估（2026-11-22）

已接受 `zhouh231-lang/uiux-art` 分享、下载完整源码归档并核 SHA-256，原仓库本地分支 `codex/sd2-api-assessment-20261122`。已对照明确版本源码完成分析／生图／登录／素材／原号与归档的接入映射；推荐保留结构库和设计规范，以本站服务替换本机 Codex、Lovart 和手工 Youdoo 交接。评估阶段尚未接入业务，未运行收费生成或部署；本轮实施与自测见下方API02，后续步骤与协议差异见[本次评估](todo/2026-11-22-uiux-art-integration-assessment.md)。本项目支线 `codex/uiux-art-api-assessment-20261122`，已有本站原创适配、工程脚本及本任务记录，未带原根脏改或外部私有源包。

**API02 / AUDIT01 支线补验与条件上线**：原五项已修。最终代码 a1a3e5238 在 Ubuntu x64 标准构建通过，BUILD_ID `NY6CMCnfMM68EoXmTH7PK`。同机隔离 x64 工作台、私有 PDF 和真实供应商原号恢复补验通过，独立账务只结算一次，0 新生成。故障提示、标题屏和窄屏浏览器触摸已有证据。实体机和无感相容准入待完成，现网未切流。详见[原单§13](todo/2026-11-22-uiux-art-integration-assessment.md#uiux-art-release-acceptance)。

**API02 v1.1 复核补正**：按用户“查缺补漏、查风险、查闭环”定向核源码，补齐 10 处方案缺口，含私有运行包边界、分析多轮协议、30k→20k 生图说明、默认上下文／附图角色隔离、同号变内容及拒绝／封口、整批确认与停止、共享 use 权限、分页保存／导出／归档、输入依赖及私有候选重建。修法和检查均归原 W1–W7，见[复核原证及闭环](todo/2026-11-22-uiux-art-integration-assessment.md#uiux-art-api02-review)。该复核批次仅修订工单；后续业务实施及未验边界见上方落地状态；不是线上漏洞或效果验收结论，无范围外派工。


## WORKS-IMAGEREF01 图片详情一键参考原输入（2026-11-23）

图片详情进入原生图工作区，恢复有权读取的提示词、主图、参考图和生成设置，保原权限与手验边界。详见[作品原工单](todo/2026-11-02-team-works-implementation.md#works-imageref01-图片详情一键参考原输入2026-11-23)。

## MODEL3D-API01 续修候选（未部署，收费暂不开放）

从正式0.157.0 / 1abfecdc8 新开 codex/model3d-member-api-closure-20261210。已修受理异常丢原号、无凭证按报价结算，默认只演练；隔离故障/账务、Linux兼容迁移、最终构建及真实 Mac 零扣费演练通过。原调度目录只读，候选待部署。仍缺自动绑定上游原号的实扣凭证采集，不报真实收费闭环。[续修原单](todo/2026-12-10-model3d-member-api.md#续修交付原号保护与凭证结算)。
## APIKEY-COPY01 个人 Key 一键复制

视频、图片、3D及未来个人类型共用复制入口，方案一已确认；加密留存及旧Key原号补录已实施，定向权限/账务/路由工程、类型和页面lint通过。候选0.166.0待发布交接，页面效果待用户手验。[原工单](todo/2026-12-12-member-api-key-copy.md)。

## API-CONTRACT01 API 地址直接读取接入协议

视频、图片和3D API基址及旧协议链接改为公开读取同一OpenAPI，数据/生成接口继续鉴权；候选0.167.0。只做无生成、无扣费检查，沿原无感发布。[原工单](todo/2026-12-12-api-contract-discovery.md)。

## Tripo 自动核对

[原单](todo/2026-12-10-model3d-member-api.md)记录提交前自动解冻、原号恢复与异常通知。

- FormLab 0.171.2 取回原单 GLB 时按 4 MiB 分段，校验响应范围、版本和整件 SHA-256。服务端原有 Range、本人鉴权和审计保持不变。

- [Youdooart 接入 SD2](todo/2026-12-16-youdooart.md)　双向入口已部署。第四步对齐默认路由、模型目录与可选规格。短对话实扣为 0，跨浏览器待本人扫码。
