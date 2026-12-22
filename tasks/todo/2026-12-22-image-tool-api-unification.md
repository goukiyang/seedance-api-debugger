# 站内生图工具统一接入

用户要求：把所有已接入的生图工具查一遍，核是否使用网站已有API，未统一的统一，并写入项目规则。允许工具薄适配，不要求每页相同URL；不要求同事填写成员Key，不改非生图能力、旧未知请求或账务。默认由用户手验，无浏览器或收费生成验收。

## 基线与边界

鲜核生产sd2-gray实际cwd/.deployed-commit为f983228a9182d9d91e38ac538894f50184596c45 / v0.179.6，BUILD XtVVoZCkugoyRv-MNuubq；登记备版c9489410451e673502636762c1c49bf1b79483be，BUILD x1L3YsQvuKJZVzZfd7noZ。从该提交新建独立树image-api-unification-1797-20261222，完整保留并行上线的3D runner修复。仅合入本批0ed0899ae的生图改动及上一批已推纯记录eefb0d305；正式根其他未提交改动不打包。候选顺延0.179.7，未发布旧0.179.6候选。

初轮隔离树CodeGraph固定入口就绪，context/callers找到createImageGeneration原生产调用assets/generate及两处工程脚本，关键结论回源核对；未把宽泛查询无关结果当证据。新f983树的独立外置索引全量240秒及已有索引增量180秒均因读取超时，按同类两次停止，不用旧索引冒本树完成。实际业务差异逐文件回源码核对，保并行3D差量；除最后报价传参外，本批生图实现与原工程证据逐字节一致。

## 全站入口到真实执行

| 入口 | 实际公共服务与结论 |
| --- | --- |
| 普通生图、模板及批次 | 共享会话、ImageStudio目录/报价/tasks/batches；批次子项进入submitStudioBatch，统一冻结与结算 |
| 画布普通/风格 | images/generate与styles/generate薄适配，调用共享任务和原号查询 |
| 画布工作流 | toolflow-runtime业务适配创建共享imageStudioTask，沿父报价、公共费用分配和worker；不是直调供应商旁路 |
| 人物及随机/历史 | avatar-studio服务，共用prepareImageBillingQuote/submitStudioBatch，按本人原计划回读 |
| 角色实验室 | character-lab复用会话/生图权限、公共报价/任务及逐张错误 |
| 故事工作台 | 共享报价、总价确认后提交image-studio/tasks，刷新查询原号 |
| UI设计 | 已共用报价和headless任务；本次补创建漏传的报价pricingRevision |
| 造境KV | kvUser复用会话，有权项目/真实目录及公共报价/任务；冻结修订已传，旧23379c1b继续只读原号 |
| Youdooart聊天、改图、工具、画布直接编辑 | getSession/canUseCompanyTemplates，normalizeImageInput、prepareImageBillingQuote、submitStudioBatch与共享worker。站内picker/uploadFileToHistory、本人素材和同号查询已统一。专属URL是薄适配，不需要更换 |
| 成员API | 账号Key及scope合同；调用同一公共报价/headless任务、素材权限和费用链。不是供应商个人Key，保原合同 |
| FormLab view-sheet | 原为个人Ark Key同步生图，无公共报价/任务。改为站内session、真实目录、一次总价确认、共享耐久批次及同号逐项恢复 |
| assets/generate兼容API | 非目录legacy默认模型可能绕过quote:true进入同步provider调用。本次关闭新单旁路，合法目录型号仅走现有公共报价和耐久任务 |

工具菜单中的文本技能、角色融合文本、3D多视图视频/选帧、既有抠图处理及本地编辑不纳入生图改造。FormLab segment只产分割JSON，3D另有原合同；part-image网页/站内后端原已禁用，保持禁用，不开放个人Key生图口。

## 已确定改法与共享影响

1. FormLab新增image薄适配：GET当前账号与模型目录，POST quote/submit/result/cancel。引用现有shared图片桥uploadImageAssets，对当前像素raster后上传，不能拿旧sd2AssetId冒已编辑内容。独立formlab来源标记进入同一公共报价/任务事务；轻量原号/报价存既有PlatformSetting，无新表、上传、登录或账务平台。原个人Key未知项不迁移、不新发。
2. assets/generate新单先拒目录外型号，不自动映射。支持型号的所有线路统一进prepareImageBillingQuote/submitStudioBatch，创建须显式报价ID和确认上限；删除该路由的直接供应商调用及专用输出保存分支。保synchronous-admission模块、旧记录及原取件服务。引用超限明确拒绝，不截掉原输入。
3. 当前canvas普通链已不返回legacyRequired，旧前端fallback正常不可达；删除残留直发分支。bootstrap只发布与公共报价同一新型号集合，不再公布不支持的Seedream默认为新选项。历史model字段保原，不自动改用户选择。
4. UI设计只转发job.quote.pricingRevision，不回填旧记录；未知/已受理不重发。Youdooart只纠正服务瞬断时误导填写自己的Key/.env.local的帮助文案，保原共享生图服务和本地编辑能力。

改变的前提→消费者/状态→检查：FormLab从同步个人Key转共享耐久批次→新报价、明确确认、同号未知/晚到结果、素材当前像素和不同owner→实际适配与公共任务隔离工程；旧原号不迁移。资产兼容API关闭同步新建→现有canvas/原号读取→核当前正常公共路径、目录外明确拒绝、报价不执行、确认只入共享任务。UI报价修订→创建收费guard→新修订通过、变价/旧未知保持原保护。新headless来源及原号记录→实际备版消费者→发布主备同代码/关闭标记配对并核旧合同无迁移。

只读生产补证：image_generation_api_v1与banana_image_api_v1均disabled，旧默认为gemini-3.1-flash-image-preview；同步原号记录查询为空。此证不代表历史从未执行，也不修改配置。原库查询只输出上述非敏感字段，没有读取或输出凭据。

## 工程与交付状态

- [x] 鲜核生产新建隔离树，并核全站入口到真实执行清单。
- [x] 规则写回项目AGENTS和正式根固定入口。
- [x] 关闭资产同步新建与死fallback，目录与站内报价集合一致；补UI报价修订。
- [x] 完成FormLab目录、报价确认、原号任务及素材接入。
- [x] 整批工程验证及负责人源码/相容复核。
- [x] 聚焦提交推送、主备完整构建、无感发布和定时任务交接。
- [ ] 用户手验：FormLab新节点选择站内模型、真实总价确认，刷新查同号且成功图可用；另一个节点独立可操作；非生图和旧未知保持原状。

Git Plan：base为实际线上f983228a9；branch为codex/image-api-unification-1797-20261222，独立worktree同名。沿正常origin提交本批源/规则/工单，先核远端；发布后如有最终记录，只补文档提交，不为记录再升版构建。

风险按L3共享任务/费用入口处理：验证规范化输入与报价一致、本人素材、单次受理、未知/迟到原号及备版同协议；不改生产账务、旧请求或schema。复用既有工程入口，新增隔离工程只捕获本次已证旁路和漏修订，不自动派审核或功能验收。实际命令、结果和发布身份见下文；手验按上列入口由用户完成。

实现已锁范围。UI设计真实函数离线六组通过：旧版复现漏修订、当前报价通过、重新报价使用新修订、旧缺字段保持缺失、变价仍拒、unknown/accepted零新发送。无浏览器、收费或生产写。

资产实际路由隔离工程14组通过，目录外拒绝且不换型、报价零提交、确认单次公共受理、权限/本人素材及超限拒绝；UI真实函数6组通过。FormLab真实handler与controller隔离工程通过：同输入/总价/线路/费率冻结、单次受理、owner/source隔离、报价过期和迟到CAS、混批继续追运行图、空投影不完成、取消墓碑与迟到确认互斥、刷新后台有限原号查询释放全局busy，另一个独立节点可操作。旧缓存个人Key view-sheet明确409未提交，引导刷新；原已受理/未知不重新判断。

负责人已核实际源码差异及主备同协议；精确相容登记仅更新7个本候选源对，其余有效登记完全不变，未改发布程序/政策。无schema、账务或旧原号写入。完整主备构建与无感交接已完成，实际状态见下文。此单不把代码或构建当用户功能验收，当前为“已部署，待用户手动验收”。

首轮隔离树的整批 `tsc --noEmit --incremental false` exit 0；重接f983后，实际主备各自完整Next构建均覆盖类型/lint，没有重复独立tsc。8个FormLab mjs语法、画布语法及范围diff检查通过，最后报价传参修正另核语法和定向工程。Youdooart从原JSX重新生成workspace包成功。应用版本0.179.7，依赖锁仅根版本变化；原prebuild和主备完整Next构建均已通过。

补齐报价闭环：真实controller定向工程先复现明确未受理409后继续确认仍发requote=false，修后继续按钮强制新报价并再次展示新价；取消不提交，明确确认仅使用新quote一次提交；unknown不重新报价/重发，仅原号查询；正常报价不变。命令 `node scripts/formlab-image-quote-engineering.mjs` 修后exit0，真实请求0，mjs语法与差异检查通过。旧6d69ed053/a4a68bf5候选构建已停止且未切流；其原prebuild回执不用于替换主备，替换产物重新走原准入/prebuild/完整Next构建。

## 发布记录

0.179.7主版 `95c6a24e83fb8fc4ee1347794409703b0cad991e` / BUILD `EjFfPyNCSZ3TVYoYvA3XP`；备版 `752e8800c71847fe9b0c0903dcfc233b7cbfd293` / BUILD `J3yHCWFtGtWxcdbB2gwzd`。两版均完成各自原 `node scripts/check-image-recovery.mjs` 及回执复核、完整Next构建（含类型/lint），官方产物读取器与精确相容准入通过，sameSchema/unchangedPersistedContracts为true、SQL为0，无cold fallback。未跳prebuild、未改发布程序/政策。

Git经本机既有7897正常origin推送，远端逐条读回上述主备提交一致；未复制凭据到服务器。外置主备bundle已 `git bundle verify` exit0，基线f983228a9，SHA256 `399c3724322bf0f738ebd93a3fb7de81aa0f6727ed6cfb330da0dd74486276dc`。新stage为 `/data/video-api-debugger/release-staging/image-api-unification-1797-95c6a24e8`；发布计划 `8a2fc3f5-93b7-438c-a11e-a782fcd7fbec`。

已部署，待用户手动验收。2026-12-23 00:00完成交接：1.1.2/seamless/automatic-same-plan原8阶段全部complete，候选健康才切流；没有forcedKill或数据库回滚，旧资源保留。7个常驻服务active，12个固定工作目录指向主版95c6a24e8；Web及图片worker实际进程cwd/.deployed-commit/BUILD均匹配。登记备版为752e8800c，实际BUILD匹配；主备新FormLab文件哈希和gouki读取均通过。4个原timer全部active，共享.env/storage/uploads/videos别名保持；本机health200、两个正式域名release均0.179.7。工程/发布检查不冒功能验收；本轮无浏览器、收费生成、旧未知重发或账务修改。

[实际交接原件](../../docs/materials/2026-12-22-image-tool-api-unification/handover.json)与资料索引已同步；该文件从正式发布stage原样取回，无凭据或业务原图。
