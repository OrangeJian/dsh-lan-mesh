# 统一验证记录（候选发布 P0）

> 本记录用于把同一树状态下的全量自动化验证、构建一致性、面板、schema、Team HTTP smoke 与环境限制逐条钉死，作为后续批次回归的基线。自动化通过不等于真实双机/真机验收；真机项状态见文末「验证边界」与 [双机验收](acceptance-100.md)。

## 一、批次标识

| 项 | 实测值 |
|---|---|
| 记录时间 | 2026-12-22T22:29:57+0800 起，22:30:24+0800 完成 |
| `git rev-parse HEAD` | `2d362f094aa85b0d8b4608dcf3ad1288b30c2d07` |
| 分支 | `codex/ux-workbench` |
| `git status --porcelain` | 122 条：101 M + 21 ??（严重未提交工作树，含本记录） |
| `git diff --stat` | `101 files changed, 34593 insertions(+), 26066 deletions(-)` |
| `git diff \| shasum -a 256` | `9237abae05f5b9f5f6541b0a789ced53f31c8d530ca8125b922a2eb9bbb6fd05` |
| `git diff --check` | 退出码 0 |
| 版本载体 | `package.json:3`、`package-lock.json:3,9`、`src/client.ts:4`、`client.js:5` 均为 `1.0.0`；`scripts/version-consistency.test.mjs` 2/2 通过 |

**SHA 语义警告**：本记录对应 HEAD `2d362f094aa85b0d8b4608dcf3ad1288b30c2d07` 的**脏工作树**，SHA 单独不足以唯一标识磁盘内容；上述 `git diff` SHA-256 与 122 条状态共同界定最终交付基线。禁止 reset、clean、stash、rebase、merge 或丢弃任何未提交改动。首轮自动化命令执行期基线为 121 条状态（101 M + 20 ??）、`git diff` SHA-256 `b50509bd5b6bfdfbed4e93d1142964b21fdf8f09672587f4e9d51d6c302cd6d7`（`+34592 -26065`），命令执行前后完全一致，`panel-check.mjs` 默认断言模式不写文件（未设 `MESH_*_CAPTURE` 导出开关，`git status --short docs/ux` 为空）；`ROADMAP.md:20` 统一验证记录链接追加发生在命令之后，属纯文档改动，不影响测试与生成产物，Codex 已在最终基线 `9237abae...` 状态下独立复跑同一命令块且全部 exit 0。

## 二、环境与限制

- 系统：macOS；Node.js `v24.24.0`，npm `11.21.3`。
- 独立临时宿主：`TMPHOME=/tmp/dsh-mesh-verify-qfN2qk`（`mktemp -d /tmp/dsh-mesh-verify-XXXXXX`），仅用于隔离测试状态，不含密钥/令牌。
- Composer 兼容基线：DSH `0.3.0-rc.4`，4 个 public client entry points，无 private-import 要求。
- `scripts/panel-check.mjs` 是 DOM-free React hook 模拟与断言（315 项），**不是真实浏览器交互**；默认断言模式不写文件，仅当 `MESH_ROOM_TABS_CAPTURE`、`MESH_BODY_CAPTURE`、`MESH_ROOM_CAPTURE`、`MESH_DRAFT_CAPTURE` 任一为 `1` 时，才向 `docs/ux/ux1e-drafts-preview`、`ux2a-message-preview`、`ux2b-body-preview`、`ux2c-room-preview` 导出预览 HTML（全部开启时为 9 个命名 HTML + 3 个 `index.html`，共 12 个）。本记录各轮复跑均未设导出开关，`git status --short docs/ux` 为空。
- `npm run test:team:smoke`（`scripts/team-smoke.mjs`）使用两台 HTTP MeshNode + **stub model runtime** + 回环地址，**不是真实模型或物理双机验收**。
- `node --test scripts/*.test.mjs` 全量 933 项为自动化/临时目录验证；Owner 路由等使用模拟宿主/真实 SDK 精确路由的本地测试，不代表真机部署。
- `README.md`「验证」一节的旧计数（54/11/82/287）为**第 1 轮时点**的历史数字；本记录及 `npm test` 实际结果优先。第 3 轮已在工作树定向对齐 README「验证」小节（933/315/82/18 并链接本记录），但 README 仍属未提交基线文件，待负责人确认批次后提交。

## 三、统一命令块（可整段复跑）

```bash
npm run check:ts
npm run check:client-build
node --test scripts/version-consistency.test.mjs
node scripts/composer-compat-check.mjs
TMPHOME=$(mktemp -d /tmp/dsh-mesh-verify-XXXXXX)
DSH_HOME="$TMPHOME" node --test --test-concurrency=4 --test-force-exit scripts/*.test.mjs
DSH_HOME="$TMPHOME" node scripts/schema-check.mjs
DSH_HOME="$TMPHOME" node scripts/panel-check.mjs
DSH_HOME="$TMPHOME" npm run test:team:smoke
DSH_HOME="$TMPHOME" node --test scripts/team-m6-schedule.test.mjs
git status --short
git diff | shasum -a 256
```

## 四、实测结果

| 命令 | 退出码 | 关键输出 / 计数 |
|---|---|---|
| `npm run check:ts` | 0 | 无输出（TS 生成产物同步） |
| `npm run check:client-build` | 0 | `client UI blocks match source` |
| `node --test scripts/version-consistency.test.mjs` | 0 | `tests 2` / `pass 2` / `fail 0` |
| `node scripts/composer-compat-check.mjs` | 0 | `PASS composer compatibility: DSH 0.3.0-rc.4, 4 public client entry points; no private-import requirement` |
| `DSH_HOME="$TMPHOME" node --test --test-concurrency=4 --test-force-exit scripts/*.test.mjs` | 0 | `tests 933` / `pass 933` / `fail 0` / `skipped 0`，`duration_ms 12707.301125` |
| `DSH_HOME="$TMPHOME" node scripts/schema-check.mjs` | 0 | `schema check ok — 82/82` |
| `DSH_HOME="$TMPHOME" node scripts/panel-check.mjs` | 0 | `panel check: 315/315 assertions passed`、`panel check ok` |
| `DSH_HOME="$TMPHOME" npm run test:team:smoke` | 0 | 3 行：`two Worker sessions woke once each; both results persisted for review.` / `pinned results survived transfer, worker input and delivery audit.` / `revoked local authorization prevents execution.` |
| `DSH_HOME="$TMPHOME" node --test scripts/team-m6-schedule.test.mjs` | 0 | `tests 18` / `pass 18` / `fail 0` |
| `git status --short` / `git diff \| shasum -a 256` | — | 命令执行期与基线一致（101 M + 20 ??，`b50509bd...`）；最终交付树为 101 M + 21 ??，`9237abae...`（差异仅来自本记录与 `ROADMAP.md:20` 的文档改动） |

### 规格绑定回归单列（ROADMAP P0 ①）

`scripts/team-m6-schedule.test.mjs` 18/18 通过，其中：

- `regression A`（`:327-388`）：同一 `taskId` 已重新批准 v2 规格后，title/detail/dependsOn 三种 v2 变更均不得派发 v1 规格，入队前以 `TASK_SPEC_CONFLICT` 明确拒绝且零新增 execution。
- `regression B`（`:390-447`）：v2 拒绝后既有 v1 executions、descriptors 与已接受 review 保持不变，零新增派单。

保护已实现并通过，无需本轮修改代码。

## 五、验证边界（自动化通过 vs NOT RUN）

| 项 | 状态 | 依据 |
|---|---|---|
| 全量自动化测试、版本/TS/客户端构建一致性、schema、面板模拟、Team HTTP stub smoke、M6 规格绑定回归 | 自动化通过 | 第四节实测，退出码全 0 |
| 真实 DSH 真机与物理双机发现/白名单/双向验证 | `NOT RUN` | [acceptance-100.md](acceptance-100.md):12-21 全为「待验」 |
| 真实浏览器交互、窄屏与中文输入法验收 | `NOT RUN` | `panel-check.mjs` 为 DOM-free 模拟；[solution-design.md](solution-design.md):71 |
| 真实模型与远端 Worker 多机派单（M6 生产启用） | `NOT RUN` | [m6-candidate-scope.md](architecture/m6-candidate-scope.md):28；Team HTTP smoke 用 stub model |
| 宿主后代进程退出证明与 R2 显式回收 | `NOT RUN` | 生产宿主缺确认后代进程退出的后端，现有回收入口 fail closed；[codebuddy-handoff.md](architecture/codebuddy-handoff.md):22 |
| M6 真机开关、断连恢复与重放、撤权 | `NOT RUN` | [ROADMAP.md](../ROADMAP.md):21，P1 未启动 |
| 大规模历史消息内存/启动时间压测 | `NOT RUN` | [acceptance-100.md](acceptance-100.md):37、[work-center.md](work-center.md):13 |

## 六、发布提交复跑门禁

本记录建立于上述脏树基线。按 [development-workflow.md](development-workflow.md) 完成本轮总结与交接文档（[第 1 轮交接](handoffs/round-01-verification-record-2026-12-22.md)）并提交 git 后，已在提交 SHA 上以第三节命令块复跑：

- 验证提交 SHA：`b467ff7b95b4d51b0be44bf0c17f472dde6842d1`（`docs: 建立候选发布统一验证记录与第 1 轮交接`；仅提交 `ROADMAP.md`、`docs/verification-record.md`、`docs/handoffs/round-01-verification-record-2026-12-22.md`）。
- 复跑时间与临时宿主：2026-12-22T22:36:09+0800，`TMPHOME=/tmp/dsh-mesh-verify-postcommit-ouJbUH`；全部命令退出码 0：`check:ts` 0（无输出）、`check:client-build` 0（`client UI blocks match source`）、`version-consistency` 2/2、`composer-compat` 0（DSH 0.3.0-rc.4 / 4 entries）、全量 `node --test` 933/933（duration 13253.8235ms）、`schema-check` 82/82、`panel-check` 315/315、`team:smoke` 3 行、`team-m6-schedule` 18/18。
- 复跑时工作树：`git status --porcelain` 120 条（100 M + 20 ??，保留基线的未提交改动，未 reset/clean）；`git diff --stat` `100 files changed, 34586 insertions(+), 26063 deletions(-)`；`git diff | shasum -a 256` = `66b42bfb16f6b88de60faaceef413cf1cb1409eb641f9d1a07b3a05954c29e2a`；命令执行前后指纹一致，`git diff --check` 0。

本节结果补录为纯文档追加，不改变任何源码、脚本或构建产物；任何真机项仍不得据此标记为通过。

## 七、当前状态说明（第 4 轮补注）

- **历史证据**：第四节与第六节的实测均针对 `2d362f0` 之上的 1.0.0 候选脏工作树（文档提交上的复跑），`git diff | shasum -a 256` 仅覆盖已跟踪文件，不覆盖未跟踪内容；完整 204 个基线文件的 SHA-256 清单见 [round-04-baseline-files-2026-12-22.tsv](handoffs/round-04-baseline-files-2026-12-22.tsv)（清单自身 SHA-256 `9839cf9a0a986eb177e911b4365140a1400f6249984e4cd05a2ca838cf6417f7`）。
- **当前检查**：真实 Codex CLI 于第 4 轮对文档与只读构建检查做过独立复核；其严格只读沙箱禁止临时目录写入，故未能重跑 `schema-check`、`team-m6-schedule` 等需要写临时目录的用例，这属于复验环境限制，不构成业务回归失败，也不应记为这些用例的本次通过。
- **未来发布验证**：`ROADMAP.md`「发布 SHA 复跑与真机验收仍待执行」指的是**候选代码进入正式发布提交之后**的验证；当前所有已完成的复跑均是在文档提交上对未提交候选代码的验证，不能替代发布 SHA 验证。全部真实双机、浏览器、模型/Worker、R2 后代进程退出证明与显式回收、M6 真机开关/断连恢复/重放继续 `NOT RUN`。

### 7.1 第 5 轮只读核对（2026-12-22）

入口 HEAD `af823d210815082ec84dd05a099c09bbe555d001`，分支 `codex/ux-workbench`；工作树 120 条（100 M + 20 ??），`100 files changed, 34607 insertions(+), 26065 deletions(-)`，`git diff | shasum -a 256` = `d8f663d9713a7010fb6c048e1f8c392930259ad18a05135a00a6823c671c2011`，暂存区空；204/204 基线内容与 TSV 自身 SHA-256 `9839cf9a...` 一致；四载体版本 1.0.0；`git status --short docs/ux` 输出为空（目录本身含 206 个既有文件，不得清理）。

第 5 轮仅做只读核对与文档证据补录，**未重跑**全量 933、schema 82、panel 315、team:smoke、M6 18 等业务测试；上述历史计数只引用第四节与第六节，不计为本轮实测。第 4 轮验收对象与证据层级见 [第 4 轮交接](handoffs/round-04-summary-handoff-2026-12-22.md) 第 10 节；「Codex 验收通过」「负责人批准基线提交」「发布验证通过」为三个独立状态。环境异常：只读沙箱曾拒绝临时缓存写入（heredoc 检查退出 1，改用 `python3 -B -c` 后退出 0），属复验环境限制而非业务测试失败或通过。

## 八、候选代码 SHA 复跑（第 6 轮自迭代，2026-12-22）

负责人已在「与Codex协作开发插件」会话之后授权继续完成原定计划，本轮起不引入 Codex，由 lead 自行实施与自验收。按 [204 文件原子提交确认包](handoffs/round-04-summary-handoff-2026-12-22.md) §7 的精确内容，把 TSV 所列 204 个基线文件一次提交为候选代码 SHA `35ceac162f0aeec4de25ca359278084e3e9b50b1`（分支 `codex/ux-workbench`，仅本地提交，未推送），提交后 `git status --porcelain` 为空。该提交补齐了此前「代码未进入正式提交 SHA」的缺口，使第三节命令块首次可在**干净候选代码 SHA** 上完整复跑。

- 环境与时间：macOS、Node.js `v24.24.0`、npm `11.21.3`、DSH `0.3.0-rc.4`；2026-12-22（Asia/Shanghai），`TMPHOME=/tmp/dsh-mesh-verify-candidate-OPNhFo` 作为独立 `DSH_HOME`。
- 版本四载体：`package.json:3`、`package-lock.json:3,9`、`src/client.ts:4`、`client.js:5` 均为 `1.0.0`；`scripts/version-consistency.test.mjs` 2/2 通过。

| 命令 | 退出码 | 关键输出 |
|---|---|---|
| `npm run check:ts` | 0 | 无输出（TS 生成产物同步） |
| `npm run check:client-build` | 0 | `client UI blocks match source` |
| `node --test scripts/version-consistency.test.mjs` | 0 | `tests 2` / `pass 2` / `fail 0` |
| `node scripts/composer-compat-check.mjs` | 0 | `PASS composer compatibility: DSH 0.3.0-rc.4, 4 public client entry points; no private-import requirement` |
| `DSH_HOME="$TMPHOME" node --test --test-concurrency=4 --test-force-exit scripts/*.test.mjs` | 0 | `tests 933` / `pass 933` / `fail 0` / `skipped 0`，`duration_ms 12972.5315` |
| `DSH_HOME="$TMPHOME" node scripts/schema-check.mjs` | 0 | `schema check ok — 82/82` |
| `DSH_HOME="$TMPHOME" node scripts/panel-check.mjs` | 0 | `panel check: 315/315 assertions passed`、`panel check ok` |
| `DSH_HOME="$TMPHOME" npm run test:team:smoke` | 0 | 3 行：两个 Worker 各唤醒一次、固定结果跨传输留存、撤销本机授权阻止执行 |
| `DSH_HOME="$TMPHOME" node --test scripts/team-m6-schedule.test.mjs` | 0 | `tests 18` / `pass 18` / `fail 0`（含 regression A/B 规格绑定保护） |
| `git status --porcelain` / `git diff \| shasum -a 256` | — | 复跑前后均为空，`e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` |

结论：**ROADMAP P0 ①② 已在候选代码 SHA `35ceac1` 上闭环**。自动化通过仍不等于真实双机/真机验收；第五节全部 `NOT RUN` 项继续保留，R2 只缺生产宿主的进程树退出证明后端，插件侧 fail-closed 保护与负向回归已在 `scripts/host-stop-evidence.test.mjs`、`scripts/host-reclaim.test.mjs` 中覆盖。

## 九、最终自迭代复跑（第 8 轮，2026-12-24）

第 6–7 轮纯文档提交后，在最终文档基线 SHA `2ab552fa90e7a5e23e3a251a59ca3c0687638835` 上以独立 `DSH_HOME=/tmp/dsh-mesh-verify-final-l3jyl2` 再次整段复跑第三节统一命令块（macOS、Node `v24.24.0`、npm `11.21.3`、DSH `0.3.0-rc.4`）：

| 命令 | 退出码 | 关键输出 |
|---|---|---|
| `npm run check:ts` | 0 | 无输出 |
| `npm run check:client-build` | 0 | `client UI blocks match source` |
| `node --test scripts/version-consistency.test.mjs` | 0 | 2/2 |
| `node scripts/composer-compat-check.mjs` | 0 | DSH 0.3.0-rc.4 / 4 entries |
| `DSH_HOME="$TMPHOME" node --test --test-concurrency=4 --test-force-exit scripts/*.test.mjs` | 0 | 933/933，fail 0，skipped 0，`duration_ms 12893.511958` |
| `DSH_HOME="$TMPHOME" node scripts/schema-check.mjs` | 0 | 82/82 |
| `DSH_HOME="$TMPHOME" node scripts/panel-check.mjs` | 0 | 315/315 assertions passed |
| `DSH_HOME="$TMPHOME" npm run test:team:smoke` | 0 | 3 行 |
| `DSH_HOME="$TMPHOME" node --test scripts/team-m6-schedule.test.mjs` | 0 | 18/18 |
| `git status --porcelain` / `git diff \| shasum -a 256` | — | 复跑前后均空 / `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` |

第 8 轮收尾交接文档与本节为纯文档追加，不改变任何源码、脚本或构建产物；最终文档提交 SHA 在交付回执中给出，不在文档内循环写入。第五节与 [acceptance-100.md](acceptance-100.md) 的 `NOT RUN` /「待验」边界不变。
