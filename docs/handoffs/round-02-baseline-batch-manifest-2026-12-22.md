# 第 2 轮：1.0.0 候选基线批次清单与分批提交方案（待负责人确认）

> 本清单在**完全不改动 120 条未提交基线改动**的前提下建立，用于「冻结交接批次」与后续分批提交核对。本轮仅新增本文档；未执行 `git add`/`git commit` 任何基线文件，未运行 `npm run build`，未升版本。**分批提交方案仅为提案，须负责人确认后方可执行。**

## 1. 冻结基线标识

| 项 | 实测值 |
|---|---|
| HEAD | `d53415441bc9a53cab36d51dab86aa6ba370e9ed`（`docs: 补录发布 SHA 复跑结果`） |
| 分支 | `codex/ux-workbench` |
| 提交链 | `2d362f0` → `b467ff7`（统一验证记录 + 第 1 轮交接 + ROADMAP）→ `d534154`（补录发布 SHA 复跑） |
| `git status --porcelain` | 120 条：100 M + 20 ??（未跟踪目录 `src/` 在 status 中折叠为 1 条） |
| `git diff --stat` | `100 files changed, 34586 insertions(+), 26063 deletions(-)` |
| `git diff \| shasum -a 256` | `66b42bfb16f6b88de60faaceef413cf1cb1409eb641f9d1a07b3a05954c29e2a` |
| `git diff --check` | 退出码 0 |
| 版本载体 | `package.json:3`、`package-lock.json:3,9`、`src/client.ts:4`、`client.js:5` 均为 `1.0.0` |

**SHA 语义**：HEAD `d534154` 与磁盘内容并非一一对应；上述 `git diff` SHA-256 与 120 条状态共同界定**已跟踪文件**的基线，不覆盖未跟踪文件内容（完整 204 文件内容指纹见第 4 轮 [基线文件清单](round-04-baseline-files-2026-12-22.tsv)）。第 1 轮 `b467ff7` 的复跑证据针对的是同一 120 条脏树状态（详见 [统一验证记录](../verification-record.md) 第三/四/六节），不得冒充未来提交后 SHA 的验证，也不得用提交后 SHA 冒充本基线。

## 2. 完整文件清单（100 M + 20 ??）

### 2.1 已修改（100 个，按目录分组）

| 分组 | 数量 | 文件 |
|---|---:|---|
| 顶层 | 5 | `README.md`、`client.js`、`index.js`、`package.json`、`package-lock.json` |
| `docs/` | 2 | `docs/development-room-composer-compat.md`、`docs/development-workflow.md` |
| `lib/` | 54 | `lib/agent-registry-panel.mjs`、`lib/agent-registry-store.mjs`、`lib/agent-registry.mjs`、`lib/agents.mjs`、`lib/atomic-replace.mjs`、`lib/attachment-gateway.mjs`、`lib/context-delivery-store.mjs`、`lib/discovery.mjs`、`lib/discussion-routing.mjs`、`lib/host-reclaim.mjs`、`lib/host-stop-evidence.mjs`、`lib/m6-candidate-authority.mjs`、`lib/m6-host-approval-adapter.mjs`、`lib/m6-plan-dag.mjs`、`lib/m6-plan-ledger.mjs`、`lib/m6-plan-preview.mjs`、`lib/m6-plan-service.mjs`、`lib/m6-result-review.mjs`、`lib/m6-review-ledger.mjs`、`lib/m6-worker-candidates.mjs`、`lib/notify.mjs`、`lib/project-discussion.mjs`、`lib/room-attachment-ledger.mjs`、`lib/room-attachment-service.mjs`、`lib/room-attachment-sync.mjs`、`lib/room-blob-protocol.mjs`、`lib/room-blob-store.mjs`、`lib/room-context-protocol.mjs`、`lib/room-context.mjs`、`lib/room-lifecycle.mjs`、`lib/room-message.mjs`、`lib/room-preferences.mjs`、`lib/room-projects.mjs`、`lib/rooms.mjs`、`lib/runner-reclaim-evidence.mjs`、`lib/runner-resources.mjs`、`lib/runner-workspace.mjs`、`lib/service.mjs`、`lib/shared-doc-coordinator.mjs`、`lib/shared-doc-merge.mjs`、`lib/shared-doc-protocol.mjs`、`lib/shared-doc-service.mjs`、`lib/shared-doc-state.mjs`、`lib/shared-doc-store.mjs`、`lib/shared-doc-tools.mjs`、`lib/static-peers.mjs`、`lib/store.mjs`、`lib/task-result-context.mjs`、`lib/team-coordinator.mjs`、`lib/team-protocol.mjs`、`lib/team-state.mjs`、`lib/team-store.mjs`、`lib/team-tools.mjs`、`lib/transport.mjs` |
| `scripts/` | 14 | `scripts/build-client.mjs`、`scripts/host-reclaim.test.mjs`、`scripts/inbox-read.test.mjs`、`scripts/m6-candidate-authority.test.mjs`、`scripts/panel-check.mjs`、`scripts/room-invite.test.mjs`、`scripts/room-message.test.mjs`、`scripts/runner-reclaim-evidence.test.mjs`、`scripts/runner-reclaim-recovery.test.mjs`、`scripts/runner-reclaim-retry.test.mjs`、`scripts/runner-reclaim.test.mjs`、`scripts/schema-check.mjs`、`scripts/shared-doc-store.test.mjs`、`scripts/team-m6-schedule.test.mjs` |
| `ui/` | 25 | `ui/inbox/inbox-workbench.mjs`、`ui/models/inbox-workbench.mjs`、`ui/models/message-body.mjs`、`ui/models/owner-plan-panel.mjs`、`ui/models/owner-result-panel.mjs`、`ui/models/project-navigation.mjs`、`ui/models/room-composer-drafts.mjs`、`ui/models/room-history.mjs`、`ui/models/room-message-model.mjs`、`ui/models/room-task-board.mjs`、`ui/models/room-timeline.mjs`、`ui/models/workbench-identity.mjs`、`ui/models/workspace-navigation.mjs`、`ui/models/workspace-surfaces.mjs`、`ui/network/network-workbench.mjs`、`ui/room/message-body.mjs`、`ui/room/room-tabs.mjs`、`ui/shell/discover-projects.mjs`、`ui/shell/workbench-header.mjs`、`ui/shell/workbench-navigation.mjs`、`ui/shell/workbench-shell.css`、`ui/shell/workspace-surfaces.mjs`、`ui/tasks/owner-plan-panel.mjs`、`ui/tasks/owner-result-panel.mjs`、`ui/tasks/room-task-board.mjs` |

合计 `5 + 2 + 54 + 14 + 25 = 100`。逐项核对命令：`git diff --name-only`。

### 2.2 未跟踪（20 条 status 条目）

| 分组 | 条目（status 显示） | 展开/说明 |
|---|---|---|
| `docs/` | `docs/acceptance-090.md`、`docs/acceptance-100.md`、`docs/solution-design.md`、`docs/work-center.md` | 4 个新文档 |
| `lib/` | `lib/read-receipts.mjs`、`lib/work-center.mjs` | 2 个新运行模块 |
| `scripts/` | `scripts/build-typescript.mjs`、`scripts/compose-client.mjs`、`scripts/host-web-smoke.mjs`、`scripts/mesh-reconnect.test.mjs`、`scripts/mesh-web.command`、`scripts/prepare-mesh-web.mjs`、`scripts/reclaim-report.test.mjs`、`scripts/typescript-migration.test.mjs`、`scripts/work-center.test.mjs` | 9 个构建/验收/测试脚本（含 4 个 `*.test.mjs`） |
| `src/` | `src/` | 物理 87 个文件：82 个 `.mts` + `src/client.ts`、`src/index.ts`（2 个 `.ts`）+ `src/runtime.d.ts`（1 个 `.d.ts`）+ 2 个被 `.gitignore:4` 忽略的 `.DS_Store`（`src/.DS_Store`、`src/ui/.DS_Store`）；可提交源文件 85 个 |
| 顶层 | `tsconfig.json` | TypeScript 配置 |
| `ui/` | `ui/models/work-center.mjs`、`ui/shell/work-center.css`、`ui/shell/work-center.mjs` | 3 个新面板产物/样式 |

合计 `4 + 2 + 9 + 1 + 1 + 3 = 20` 条 status 条目；基线 20 条展开为 104 个可提交文件（含 `src/` 下 85 个），加上本轮新增清单后当前 `git ls-files --others --exclude-standard` 为 105 个。工作树总量核对：`lib/` 56 个 `.mjs`（54 修改 + 2 新增）、`ui/` 26 个 `.mjs`（24 修改 + 2 新增：`ui/models/work-center.mjs`、`ui/shell/work-center.mjs`）；`ui/` 11 个 `.css`（1 修改 `ui/shell/workbench-shell.css` + 1 新增 `ui/shell/work-center.css` + 9 未改）；`scripts/` 92 个 `*.test.mjs`（88 跟踪 + 4 新增）。

## 3. 源码 ↔ 生成产物映射

依据 [开发协作规范](../development-workflow.md)「TypeScript 源码与 DSH 加载入口」：

| 修改内容 | 源码 | 生成产物 | 当前核对 |
|---|---|---|---|
| 插件注册、工具与面板接口 | `src/index.ts` | `index.js` | 两者均在本批次；`npm run check:ts` exit 0 |
| 浏览器入口与宿主适配 | `src/client.ts`（`PLUGIN_VERSION = 1.0.0`） | `client.js`（`PLUGIN_VERSION = 1.0.0`） | 同步；`npm run check:ts`、`npm run check:client-build` exit 0 |
| 协作服务、通信与账本 | `src/lib/*.mts`（56 个业务 TS；含 `read-receipts.mts`、`work-center.mts`） | `lib/*.mjs`（56 个，含 2 个新增） | `check:ts` 通过 |
| 面板组件与模型 | `src/ui/**/*.mts`（26 个） | `ui/**/*.mjs`（26 个，24 修改 + 2 新增）并嵌入 `client.js` | `check:client-build` 输出 `client UI blocks match source` |
| 样式 | `ui` 下 CSS（11 个，含 `ui/shell/work-center.css`） | 嵌入 `client.js` | `check:client-build` 通过；`scripts/style-reload.test.mjs` 通过 |
| 构建与校验 | `scripts/build-typescript.mjs`、`scripts/compose-client.mjs`、`scripts/build-client.mjs`、`tsconfig.json` | `npm run build` / `npm run check:ts` / `npm run check:client-build` | 未运行 `npm run build`，避免重写生成产物 |

**结论**：四载体版本与生成产物同步性均已通过只读校验；本批次提交时必须保持同一逻辑的源码与生成产物同批，禁止只提交其一。

## 4. 验证证据与口径

- 统一验证记录：[docs/verification-record.md](../verification-record.md) 第三节（命令块）、第四节（实测计数）、第六节（`b467ff7` 上同一 120 条脏树状态的复跑结果）。
- 当前基线复验（2026-12-22T22:41:09+0800，`TMPHOME=/tmp/dsh-mesh-verify-uDdmQa`，全部 exit 0）：
  - `npm run check:ts` 0（无输出）；`npm run check:client-build` 0（`client UI blocks match source`）
  - `node --test scripts/version-consistency.test.mjs` 2/2 pass
  - `DSH_HOME="$TMPHOME" node --test --test-concurrency=4 --test-force-exit scripts/*.test.mjs` 933/933 pass（duration 12693.3835ms）
  - `DSH_HOME="$TMPHOME" node scripts/schema-check.mjs` `schema check ok — 82/82`
  - `DSH_HOME="$TMPHOME" node scripts/panel-check.mjs` `panel check: 315/315 assertions passed`、`panel check ok`
  - `DSH_HOME="$TMPHOME" npm run test:team:smoke` 3 行（stub model runtime）
  - `DSH_HOME="$TMPHOME" node --test scripts/team-m6-schedule.test.mjs` 18/18 pass
  - `git status --short docs/ux` 空；命令前后 `git diff | shasum -a 256` 均为 `66b42bfb...`；`git diff --check` 0
- 自动化通过不等于真机验收；`NOT RUN` 边界（真实双机、真实浏览器、真实模型/Worker、R2 宿主后代进程退出证明与显式回收、M6 真机开关与重放）仍以 [统一验证记录](../verification-record.md) 第五节与 [双机验收](../acceptance-100.md) 为准。

## 5. 异常与风险清单

1. `README.md:194-201` 验证命令与计数（54/11/82/287）在**第 2 轮时点**为历史口径，与当时 933/315/82 不一致；本轮按计划未改，统一口径以 `docs/verification-record.md` 为准。（第 3 轮已在工作树对齐 README「验证」小节为 933/315/82/18 并链接统一验证记录，详见 `docs/handoffs/round-03-summary-handoff-2026-12-22.md`；README 未提交，待负责人确认批次后提交。）
2. `docs/acceptance-100.md:12-21` 双机验收表仍为「待验」；0.9/1.0 只在本地两个 HTTP 节点/回环地址模拟重启，真实局域网广播、浏览器交互与模型未实测。
3. R2 生产宿主缺确认后代进程退出的后端（`lib/host-stop-evidence.mjs:18-27`、`docs/architecture/codebuddy-handoff.md:22`），现有回收入口 fail closed；M6 生产多机派单仍 `NOT RUN`（`docs/architecture/m6-candidate-scope.md:28`）。
4. `scripts/panel-check.mjs` 默认断言模式不写文件；仅当 `MESH_ROOM_TABS_CAPTURE`、`MESH_BODY_CAPTURE`、`MESH_ROOM_CAPTURE`、`MESH_DRAFT_CAPTURE` 任一为 `1` 时，才向 `docs/ux/ux1e-drafts-preview`、`ux2a-message-preview`、`ux2b-body-preview`、`ux2c-room-preview` 导出预览 HTML（开启全部开关时为 9 个命名 HTML + 3 个 `index.html`，共 12 个）。本系列复跑未设导出开关，`git status --short docs/ux` 为空，后续提交仍需复核。
5. `.test-tmp/` 与 `.DS_Store`（含 `src/.DS_Store`、`src/ui/.DS_Store`）已被 `.gitignore` 忽略；不得 `git add -A` 或 `git clean` 处理。
6. 脏树高危操作禁令：禁止 reset、clean、stash、rebase、merge 或运行 `npm run build`；任何检查若造成 diff，保留首次失败日志并停止。

## 6. 提交方案（原 3 批提案已撤回，现为原子提交提案，待负责人确认）

**原 3 批提案已撤回，未执行**：其把 `src/**` 与版本载体放在批次 1、把 `index.js`/`client.js`/`lib`/`ui` 生成产物放在批次 2，违反本节「源码与生成产物同批」要求，中间提交无法独立检出并通过版本/构建一致性检查。

**现行提案**：在负责人确认后，**一次原子提交全部 204 个基线文件**（100 个已修改 + 104 个未跟踪可提交文件，含第 3 轮 README 定向编辑与全部源码、生成产物、版本载体、测试与文档），不拆批、不打散源码与产物。精确内容以 [204 文件清单](round-04-baseline-files-2026-12-22.tsv) 为准：

- 清单文件 SHA-256：`9839cf9a0a986eb177e911b4365140a1400f6249984e4cd05a2ca838cf6417f7`
- 校验方式：逐行比对 `路径<TAB>SHA256` 与磁盘文件内容；提交后须在候选代码 SHA 上用独立临时 `DSH_HOME` 重跑 [统一验证记录](../verification-record.md) 第三节命令块（933/933、315/315、82/82、18/18、team:smoke 3 行，全部 exit 0），真机项继续 `NOT RUN`。

**门禁**：按 [开发协作规范](../development-workflow.md)「未确认前不得开始交接批次」，负责人确认前 lead 不 `git add`/`git commit` 任何基线文件；本清单与确认问题详见 [第 4 轮交接](round-04-summary-handoff-2026-12-22.md)。

## 7. 保留性声明

- 本轮仅新增本清单文档（`docs/handoffs/round-02-baseline-batch-manifest-2026-12-22.md`），未改 `ROADMAP.md`、`docs/verification-record.md`、`README.md` 或任何 `src/**`/`lib/**`/`ui/**`/`scripts/**`/`package*.json`。
- 源码与生成产物 0 改动；版本号保持 `1.0.0` 四载体一致；未运行 `npm run build`，未提交基线 120 条改动。
- 新增本文档后预期 `git status --porcelain` = 121 条（100 M + 21 ??），`git diff --stat` 仍为 `100 files changed, 34586 insertions(+), 26063 deletions(-)`，`git diff | shasum -a 256` 仍为 `66b42bfb...`。

## 8. 提交后复跑记录

- 验证提交 SHA：`a14f06ff4e6b691e14c6a8c9ae0323235fa4d5aa`（`docs: 冻结 1.0.0 候选基线清单与第 2 轮交接`；仅提交本清单与第 2 轮总结交接文档，基线 120 条未提交）。
- 复跑时间与临时宿主：2026-12-22T22:46:49+0800，`TMPHOME=/tmp/dsh-mesh-verify-postcommit-8i8yGu`；Codex 第 2 轮计划第五节命令全部 exit 0：`check:ts` 0、`check:client-build` 0、`version-consistency` 2/2、全量 `node --test` 933/933（13026.428ms）、`schema-check` 82/82、`panel-check` 315/315、`team:smoke` 3 行、`team-m6-schedule` 18/18、`git diff --check` 0。
- 复跑时工作树：`git status --porcelain` 120 条（100 M + 20 ??），`git diff --stat` `100 files changed, 34586 insertions(+), 26063 deletions(-)`，`git diff | shasum -a 256` = `66b42bfb16f6b88de60faaceef413cf1cb1409eb641f9d1a07b3a05954c29e2a`，`git status --short docs/ux` 空；与冻结基线指纹完全一致。
- 历史记录说明：本节的 `TMPHOME=...8i8yGu` 与 [第 2 轮总结交接](round-02-summary-handoff-2026-12-22.md) 第 6 节所记 `...uDdmQa` 存在差异（后者也出现于第 2 轮提交前复跑）；该冲突**未核实**，按原始记录保留，不静默覆盖或猜测。两次复跑的退出码、计数与树指纹一致。

本节补录为纯文档追加，不改变任何源码、脚本或生成产物。
