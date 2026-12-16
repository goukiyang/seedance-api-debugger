# Youdooart 接入 SD2

线上基线 0bfedbd7（v0.171.2），独立分支 codex/youdooart-sd2-20261216。交接源码取自本地 imports/youdooart/source/app，保留华为云站点和主目录。
1. 工具菜单与 /youdooart 子页面复用内部图片工具可见性，独立加载原交接组件。修改 resources/youdooart 后运行 node scripts/build-youdooart.mjs 更新 public/youdooart。
2. 入口、直达和接口校验 SD2 当前账号，设备存储按账号隔离。文字沿站内 Musk 对话规则，无独立点数费率。图片走站内原任务报价、冻结和结算，编辑原件按本人素材上传。每次提交限一张，超时只查原号。新来源不继承模板，已有任务、数据表及原账务协议不改。
风险与检查：正式 Musk 图片线路关闭，未经同意不改供应商或全站开关。核对无感发布、桌面与手机宽度、登录与换号、真实扣费需单独授权。
