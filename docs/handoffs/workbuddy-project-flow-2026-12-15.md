# 项目工作台交接给 WorkBuddy · 2026-12-15

仓库 OrangeJian/dsh-lan-mesh，分支 codex/ux-workbench。开发基线 24dbff5。本批保留版本 0.4.38。请从包含本文档的最新提交接续，先看 git status、git log 和本地安装路径，避免拿旧的同版本包验收。

## 当前运行方式

- 在房间以本机人类 Leader 身份使用「设为任务」，直接描述目标。Team 关闭时仍走普通 Room 任务。Team 默认关闭，联调需在两端配置 teamEnabled、共同 clusterSecret、互信 trustedPeers、同一 roomId 和 leaderKey 的 teamAuthorizations。Leader 端 workerSessionId 为空，远端填写精确 Agent 会话和实际工作目录 workspaceRoot。配置使用本机真实值，禁止提交密钥。
- 首个结构化 @ 选择任务级 Leader，不改变房间权限。没有 @ 时按成员 key 排序选一位远端候选，最多提供 8 位。仅能在远端确认精确会话授权。任务目标最多 1600 字，拆分 1–8 项独立工作。方案、认领邀请、工作和汇总均复用 Team 执行。勾选成员认领或写「大家认领」走认领流程。
- teamPlanScheduling 未显式打开时需要在看板确认方案。打开后默认自动派发，勾选「先给我方案」或在目标内写此句仍暂停。暂停时仅有规划执行。认领按有效报告到达顺序落账。已提交结果进入待验收，退回后用新执行编号重做本轮所有分工。已验收可归档。普通非 Team 任务沿用原状态。
- 房间看板入口在房间「任务」。本机人类 Leader 可看完整项目和 Team 明细，其他端目前主要通过房间通知看进度。话题继续使用主会话卡片和右侧讨论，Agent 回复按宿主当前回合识别。未开启自动工作树回收。

## 入口与已验证范围

- lib/room-projects.mjs 负责任务、审批、认领、汇总和历史，lib/team-coordinator.mjs 负责执行事务，lib/team-store.mjs 校验，lib/service.mjs 负责宿主接线与定时恢复。index.js 的 roomProjectStart 和 roomProjectAction 只走本地面板。禁止从消息文本推导审批权限。
- client.js 有手写 RoomPane 和生成区。看板源码在 ui/models/room-task-board.mjs 和 ui/tasks/room-task-board.mjs，样式同目录。运行 node scripts/build-client.mjs 同步，不要直接改生成区。
- lib/discussion-routing.mjs 识别回合。lib/host-stop-evidence.mjs 要求匹配消息、步骤与回合结束，仍须可信的子进程全部停止证明。仅有 followup 入队、idle 或归档不能删除工作目录。
- 本轮 845/845 自动化测试通过，面板 294/294，构建一致性与 Team HTTP smoke 通过。完整测试使用独立临时 DSH_HOME 和 node --test --test-concurrency=4 --test-force-exit scripts/*.test.mjs。Windows 沙箱可能拒绝 junction 和默认用户目录写入。请保留首次失败日志，单独调查未退出句柄。未做真实模型和两台物理机验收。

## 下一轮按顺序开发

1. **先补可靠性和可恢复性。** 检查 start 中 sending 持久化后崩溃、相同 messageId 并发重发、通知队首某个离线成员阻塞后续、权限撤销、规划输出无效和执行 uncertain。补有界等待与明确原因，允许安全恢复。失败与不确定执行不得静默重派。校验审批指纹、历史证据、执行代次和当前成员。用断点重启测试证明同一目标只唤醒一次且待确认时零子任务。
2. **跨端看板与认领。** 从权威 Leader 读取经过身份校验且按房间裁剪的只读投影，增加远端成员基于版本的认领和提交，保留本地验收权限。不可用 Room 消息或 LWW 状态替代 Team 账本。验证两端同时认领仅一人成功，掉线重连恢复，切房间不串数据，非成员看不到内容。增加无人认领时重新邀请或指定承接人的入口。
3. **完善分工质量和交付。** 选择 Leader 时结合可观测在线状态、负载及能力，显示缺授权的具体原因。明确支持本机 Agent 所需的独立准入，禁止跳过远端权限检查。复用已有 M6 依赖校验，实现有依赖任务按验收顺序启动。允许只退回指定子项，保留其他证据。补充长结果分段汇总、附件与成果引用、历史轮次展开。普通任务与 Team 模式在输入框明确说明差异。
4. **宿主与体验。** 对照 Agent Teams 检查项目导航、窄屏泳道、话题切换、输入法、键盘、迟到回复。旧宿主没有 readEvents 时验证普通消息不被长期误拦。R2 仅在宿主能提供与执行绑定的进程树退出证明时接入显式回收，无法证明则保留目录并解释原因。
5. **集中交付。** 每项先写失败回归，再实现。执行 node --test scripts/room-project*.test.mjs scripts/room-team-flow.test.mjs scripts/discussion-routing.test.mjs，node scripts/panel-check.mjs，node scripts/build-client.mjs --check，node scripts/team-smoke.mjs 和完整测试。复核 git diff --check，更新交接，提交到开发分支并提供独立安装包。真机测试留给用户最后一次集中进行，每次只问一项并等待明确选择。

## 复制给 WorkBuddy

请接手 dsh-lan-mesh 的 codex/ux-workbench，先阅读 docs/handoffs/workbuddy-project-flow-2026-12-15.md 并核对实际代码和分支。直接按文档顺序继续开发，先完成可靠恢复和跨端看板、认领，再补分工交付与项目界面。用户只需在房间说目标，Agent 自己拆分和报告进度，选择先看方案必须真正暂停，结果汇总回原房间供验收。保留房间隔离、授权、幂等和不确定执行保护。各独立任务可分工作树，统一集成后跑回归，提交代码、打包并更新交接。不要把模拟测试写成真机通过，不要因真机待测中断开发。最终只汇报提交号、包路径、测试结果、剩余风险和逐项真机验证清单。
