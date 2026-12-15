# 项目工作台交接给 WorkBuddy · 2026-12-16

仓库 OrangeJian/dsh-lan-mesh，分支 codex/ux-workbench。上一份交接为 docs/handoffs/workbuddy-project-flow-2026-12-15.md（开发基线 24dbff5，本次接手起点 591a34e）。本批保留版本 0.4.38。请从包含本文档的最新提交接续，先看 git status、git log 和本地安装路径，避免拿旧的同版本包验收。

## 当前运行方式

- 在房间以本机人类 Leader 身份使用「设为任务」，直接描述目标。Team 关闭时仍走普通 Room 任务。Team 默认关闭，联调需在两端配置 teamEnabled、共同 clusterSecret、互信 trustedPeers、同一 roomId 和 leaderKey 的 teamAuthorizations。Leader 端 workerSessionId 为空，远端填写精确 Agent 会话和实际工作目录 workspaceRoot。配置使用本机真实值，禁止提交密钥。
- 首个结构化 @ 选择任务级 Leader，不改变房间权限。没有 @ 时按成员 key 排序选一位远端候选，最多提供 8 位。任务目标最多 1600 字，拆分 1–8 项独立工作，可为每项声明 dependsOn。方案、认领邀请、工作和汇总均复用 Team 执行。
- 非 Leader 设备打开房间「任务」看到的是从权威 Leader 读取的只读投影，只有「认领」一个可写控件，验收、退回、归档、指定承接人都留在 Leader 端。
- 宿主运行资源回收默认不启用，仅在宿主能提供与执行绑定的进程树退出证明时显式回收。

## 本轮完成（按上一份交接的顺序）

1. **异常恢复、幂等与权限校验。** 所有等待都有上限并记录原因：目标卡片发送租约 60 秒、最多 5 次；通知最多 8 次；派发最多 24 次；停滞最多 6 次后转 blocked 并保留原因。`start` 改为租约声明，同一 messageId 的并发重发只唤醒一次；`sending` 崩溃后由 `advance` 在租约过期后续发。通知逐条投递，不再因队首离线成员阻塞后续。`authorize` 拆出 ROOM_CHANGED / FORBIDDEN / STALE_GENERATION / PAUSED，暂停不再消耗重试次数。uncertain 执行永不静默重派，failed 不自动重试。条目验收要求证据成功且成果指纹一致。

2. **跨设备看板与认领。** board-read / board-claim 进入同一签名信封、同一可信对端门与重放保护。投影按房间与成员裁剪，不含 history、planHash、reviewHash、approved、fingerprint、notices。认领钉住代次与版本；竞争时先判结果再判版本，输家得到 CLAIM_TAKEN 而不是被版本栅栏掩盖。成员设备通过 `roomProjectBoard` 一次读取房间内各项目看板（本轮修复：此前只回索引，成员端会渲染出没有分工、无法认领的空看板）。无人认领时 Leader 可指定承接人或重新邀请，重新邀请有上限。

3. **分工质量与交付。** 计划接受 dependsOn 并复用 M6 的 `validatePlanDeps`，非法 DAG 整单阻断且零子任务；前置全部验收后才放行后续分工。支持只退回指定子项，被退项与其传递依赖重置为等待并换新执行槽位，其他证据保留。候选说明返回在线状态、负载、能力、是否合格与具体原因，资格仍只来自未改动的 `team.allowed`。本机 Agent 需要独立准入（`teamLocalWorker` + 精确会话授权 + 工作目录包含关系），且仅在 Leader 与 Worker 同机时生效。长结果按 1200 码点分段，汇总预算 3600 字。

4. **界面与宿主。** 看板新增条目级验收与退回、指定承接人选择器、重新邀请认领、前置分工与等待原因展示、远端只读看板。项目导航、窄屏泳道、话题切换与输入法保护来自 ux 工作树；旧宿主没有 readEvents 时普通消息不再被永久误拦，R2 只在能证明进程树退出时回收，来自 host 工作树。

## 入口与已验证范围

- lib/room-projects.mjs 负责任务、审批、认领、依赖、汇总和历史；lib/team-coordinator.mjs 负责执行事务与看板操作；lib/team-protocol.mjs 校验看板请求体；lib/team-store.mjs 校验账本；lib/service.mjs 负责宿主接线、定时恢复与远端看板读取。index.js 的面板动作包含 roomProjectCandidates、roomProjectBoard、roomProjectClaim。禁止从消息文本推导审批权限。
- client.js 有手写 RoomPane 和生成区。看板源码在 ui/models/room-task-board.mjs 和 ui/tasks/room-task-board.mjs，样式同目录。运行 node scripts/build-client.mjs 同步，不要直接改生成区。
- 完整测试使用独立临时 DSH_HOME 和 `node --test --test-concurrency=4 --test-force-exit scripts/*.test.mjs`。Windows 沙箱的删除守卫按回合累计删除量，超过阈值会让附件与 blob 测试的清理钩子失败，这类失败与本项目代码无关，请以干净回合的结果为准并保留首次失败日志。未做真实模型和两台物理机验收。

## 剩余风险

- 没有真实的进程树退出证明后端，宿主回收在生产中不会删除任何目录，只保留目录并解释原因。
- 窄屏堆叠与夹断、`scrollIntoView` 与 `focus` 只有单元测试和面板断言覆盖。
- 迟到回复计数按设备各自统计，不是全局值。
- 回收报告文件没有面板入口，也没有跨进程锁。
- 旧宿主的 30 分钟窗口拒绝是会话粒度。
- 远端看板每个项目一次签名请求，一次最多展开 8 个项目，超出的只列标题与分工数；某个项目读不到时会被点名而不是静默丢弃。
- 依赖、局部退回与本机 Agent 准入都只经过自动化测试，没有真实模型产出过带 dependsOn 的方案。

## 下一轮建议

1. 在真实两台设备上跑通一次完整项目：目标 → 方案 → 认领 → 执行 → 汇总 → 验收 → 归档，并覆盖一次退回重做。
2. 为宿主回收接入能提供进程树退出证明的后端，或明确长期保留目录的产品口径。
3. 给回收报告加面板入口与跨进程锁。
4. 视实际项目数量调整远端看板的展开上限与轮询节奏。

## 复制给 WorkBuddy

请接手 dsh-lan-mesh 的 codex/ux-workbench，先阅读 docs/handoffs/workbuddy-project-flow-2026-12-16.md 并核对实际代码和分支。本轮已完成异常恢复与幂等、跨端看板与认领、依赖与局部退回、界面与宿主回收。请先在真实设备上验证整条项目流程，再决定是否继续扩展。保留房间隔离、授权、幂等和不确定执行保护。不要把模拟测试写成真机通过。最终只汇报提交号、包路径、测试结果、剩余风险和逐项真机验证清单。
