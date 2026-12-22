# 开发协作规范

## 交付版本号

每次有代码改动的交付必须更新版本号：修复递增 patch，新增功能递增 minor，不兼容变更递增 major。同步修改 package.json、package-lock.json 根包版本及 src/client.ts 的 PLUGIN_VERSION，并重新构建 client.js，交付回执注明版本与提交号；不得以同一版本号交付不同代码。文档单独修改不要求递增。

插件左侧显示实际已加载的界面版本及 snapshot 返回的服务端版本；版本不一致时提示重新加载。核对各机器时以该显示为准，磁盘上的包版本不代表进程已经重新加载。

负责人决定方向与重大取舍；Codex 负责现状核对、设计、任务拆解、审查和验收；DSH 或负责人指定的实施 Agent 负责业务实现与测试。本轮仅文档整理。

流程：Codex 方案 → 负责人确认 → 冻结交接批次 → DSH 实施 → 提交实际变更/测试/偏差 → Codex 独立复验 → 负责人确认 → 更新 ROADMAP。

- 未确认前不得开始交接批次、自动调用开发 Agent、合并、发布或修改协议。
- 实施者可自主决定非破坏性局部细节；涉及数据模型、协议、权限和核心架构时，记录建议与影响并等待确认。
- 保留现有分支、Worktree、未提交修改，不 reset、清理或擅自合并。
- 交付包含 base/head SHA、文件清单、测试命令及退出码、异常场景、未解决问题、设计差异与部署要求。
- 测试通过与实机验收分开记录；禁止把 stub runtime smoke 称为真实跨设备 Agent 验收。
- Codex 审查代码和独立回归，不仅采信报告；整改仍交实施者，复验后才关闭。
- `.superpowers/sdd` 是忽略的本地台账，正式交接不得只依赖该目录；关键状态必须同步到受版本管理的 ROADMAP 和交接文档。

## TypeScript 源码与 DSH 加载入口

0.5.0 从 2d362f0 接续。Node.js 最低版本为 22.19。开发时运行 npm ci，宿主安装发行包时只需运行依赖 diff。

| 修改内容 | 源码 | 构建产物 |
| --- | --- | --- |
| 插件注册、工具与面板接口 | src/index.ts | index.js |
| 协作服务、通信与账本 | src/lib/*.mts | lib/*.mjs |
| 浏览器入口与宿主适配 | src/client.ts | client.js |
| 面板组件与模型 | src/ui/**/*.mts | ui/**/*.mjs，随后嵌入 client.js |
| 样式 | ui 下的 CSS | 嵌入 client.js |

1. 修改源码，保留浏览器入口的 ux-shell 注释。新组件需要在 scripts/compose-client.mjs 登记。运行时片段不能依赖相对导入。src/runtime.d.ts 提供宿主及片段间的类型声明。
2. 运行 npm run build。编译器在内存中生成所有模块，严格类型检查通过后组装面板。生成的 JS 与源码一起提交，禁止只修改产物。
3. 运行 npm run check:ts 检查所有文件是否同步。npm pack 会执行相同检查。npm run build:client 与原检查入口仍可用。
4. 使用独立 DSH_HOME 运行 node --test --test-concurrency=4 --test-force-exit scripts/*.test.mjs 和 node scripts/panel-check.mjs。测试需要本地监听权限，Owner 路由集成测试需要可解析的 DSH SDK。运行 node scripts/composer-compat-check.mjs 检查客户端入口。
5. 两端安装同一发行包并重载，确认面板和服务端版本一致。按[方案设计](solution-design.md)完成双机验收。

类型边界仍包括宿主服务、面板回调和旧版消息中的动态字段，部分使用 any 与 MeshRecord。严格编译无法验证远端真实数据，保留运行时检查、签名验证和授权判断。测试、构建、预览工具继续使用 Node.js 脚本。
