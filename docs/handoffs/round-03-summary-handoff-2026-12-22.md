# 第 3 轮总结与交接：对齐 README 验证口径

> 日期：2026-12-22（Asia/Shanghai）｜协作角色：Codex 制定计划与独立评审，lead 实施与自测｜纯文档轮次，源码与生成产物 0 改动。

## 1. 范围与结论

- **计划来源**：Codex 第 3 轮计划——消除仓库入口文档中最后一项已登记的过时验证口径，对齐 `README.md`「验证」一节与 `docs/verification-record.md` 第三/四节，并同步清单 §5.1 风险项。
- **交付物**：
  - `README.md`「验证」小节定向更新（**留在工作树，不提交**，属基线 100 M 之一，待负责人确认分批方案后提交）：新增「统一验证入口」命令块与计数（933/315/82/18、check:ts、check:client-build、version-consistency 2/2、composer-compat、team:smoke 3 行），将 `panel-check.mjs` 注释由 287 改为 315，并在末尾追加指向 `docs/verification-record.md` 与 `docs/acceptance-100.md` 的真机边界说明。
  - `docs/handoffs/round-02-baseline-batch-manifest-2026-12-22.md:78`（§5.1 风险 1）追加一句说明第 3 轮已对齐与对应交接文档。
  - `docs/handoffs/round-03-summary-handoff-2026-12-22.md`（新增：本总结与交接）。
- **评审结论**：第 3 轮原 Codex 角色曾返回「通过」复审消息，但该结论未落盘归档、仓库内无可定位的原始验收记录，**标记为未核实**；真实 Codex CLI 在第 4 轮复查中指出本节 `:29` diff 统计错误与 `:68` 章节引用不准，已在本轮修正，不补造历史批准。

## 2. 提交信息

- 基线 SHA：`722320e7dd5a38c70996e8090e1b48417655b46c`（分支 `codex/ux-workbench`）
- 版本：`1.0.0`（四载体一致；纯文档轮次按 `docs/development-workflow.md:5` 不升版本）
- 本轮提交文件清单（仅提交本轮文档，**不提交 README.md 或基线其他文件**）：
  - `docs/handoffs/round-02-baseline-batch-manifest-2026-12-22.md`（仅 §5.1 一行更新）
  - `docs/handoffs/round-03-summary-handoff-2026-12-22.md`（新增）
- **未触碰**：`ROADMAP.md`、`docs/verification-record.md`、`docs/acceptance-100.md`、`docs/solution-design.md`、任何 `src/**`/`lib/**`/`ui/**`/`scripts/**`/`package*.json`；未运行 `npm run build`；未 `git add`/`git commit` 基线 120 条。

## 3. 树指纹漂移记录

| 阶段 | `git status --porcelain` | `git diff --stat` | `git diff \| shasum -a 256` | 差异来源 |
|---|---|---|---|---|
| 编辑前冻结基线 | 120 条（100 M + 20 ??） | `100 files changed, 34586 insertions(+), 26063 deletions(-)` | `66b42bfb16f6b88de60faaceef413cf1cb1409eb641f9d1a07b3a05954c29e2a` | 第 2 轮冻结基线 |
| README 编辑后 | 120 条（100 M + 20 ??） | `100 files changed, 34607 insertions(+), 26065 deletions(-)` | `d8f663d9713a7010fb6c048e1f8c392930259ad18a05135a00a6823c671c2011` | 仅 `README.md`「验证」小节（+21 -2）：新增统一验证入口、panel 287→315、末尾真机边界链接；README 基线既有的头部/文档索引 diff 未动，排障与 M3 附件内容未动 |
| 清单 §5.1 编辑后（提交前） | 121 条（101 M + 20 ??） | `101 files changed, 34608 insertions(+), 26066 deletions(-)` | `7fadcff93fc2ce6643fce26a8e1bdc4db4a890dc94efe189db193da4b4056509` | 追加清单 §5.1 一行更新（跟踪文件）；该统计为 **2026-12-22T23:06:20+0800 历史时点实测**（当时 `git diff 722320e -- . ':!docs/handoffs/round-03-summary-handoff-2026-12-22.md'`），第 4 轮修正了初稿 `+34607 -26064` 的笔误。当前工作树已叠加第 4 轮文档改动，直接重跑会包含后续改动；如需复核**固定历史输入**，应基于 `722320e` 检出独立临时副本，恢复 [204 文件清单](round-04-baseline-files-2026-12-22.tsv) 对应的全部基线内容（100 个已修改 + 104 个未跟踪可提交文件，含第 3 轮 README 定向编辑），再叠加**第 3 轮时点版本**的清单 §5.1 一行更新（不含第 4 轮对清单与其他文档的改动），用相同 `git diff` 命令比对；真实 Codex CLI 第 4 轮已通过纯内存重建验证得到 `101 files changed, 34608 insertions(+), 26066 deletions(-)` 与指纹 `7fadcff9…`。 |
| 提交本轮文档后 | 120 条（100 M + 20 ??） | `100 files changed, 34607 insertions(+), 26065 deletions(-)` | `d8f663d9713a7010fb6c048e1f8c392930259ad18a05135a00a6823c671c2011` | 清单 §5.1 与交接文档已提交，仅余 README 定向编辑 |

**关键说明**：清单 §1 的历史冻结基线 `66b42bfb...` 原样保留，未改写；本轮 README 编辑造成的指纹漂移按上表留痕。计划第五节条件 4「120 条（100 M + 20 ??）」与条件 3「清单 §5.1 一行更新」并存时，通过先提交清单 §5.1 更新再在最终 SHA 复跑，同时满足两项判据。

## 4. 命令与实测结果

环境与临时宿主：macOS、Node `v24.24.0`、npm `11.21.3`、`TMPHOME=/tmp/dsh-mesh-verify-McfUOh`（提交前复跑）。

| 命令 | 退出码 | 关键输出 |
|---|---|---|
| `npm run check:ts` | 0 | 无输出 |
| `npm run check:client-build` | 0 | `client UI blocks match source` |
| `node --test scripts/version-consistency.test.mjs` | 0 | 2/2 pass |
| `node scripts/composer-compat-check.mjs` | 0 | `PASS composer compatibility: DSH 0.3.0-rc.4, 4 public client entry points; no private-import requirement` |
| `node --test scripts/rooms.test.mjs` | 0 | 54/54 pass |
| `node --test scripts/notify.test.mjs` | 0 | 11/11 pass |
| `DSH_HOME="$TMPHOME" node --test --test-concurrency=4 --test-force-exit scripts/*.test.mjs` | 0 | 933/933 pass（duration 12897.322125ms） |
| `DSH_HOME="$TMPHOME" node scripts/schema-check.mjs` | 0 | `schema check ok — 82/82` |
| `DSH_HOME="$TMPHOME" node scripts/panel-check.mjs` | 0 | `panel check: 315/315 assertions passed`、`panel check ok` |
| `DSH_HOME="$TMPHOME" npm run test:team:smoke` | 0 | 3 行 Team HTTP smoke（stub model runtime） |
| `DSH_HOME="$TMPHOME" node --test scripts/team-m6-schedule.test.mjs` | 0 | 18/18 pass |
| `git status --short docs/ux` | — | 空 |
| `git diff --check` | 0 | 无空白错误；命令前后树指纹稳定 |

## 5. 异常场景与处理

- **计划判据张力（已说明并处理）**：清单 §5.1 属已提交跟踪文件，编辑后 `git status` 临时为 121 条（101 M + 20 ??）；按提交边界先提交清单 §5.1 与本交接文档，再在最终 SHA 复跑，使最终树恢复 120 条（100 M + 20 ??）且指纹稳定为 `d8f663d9...`。未改写清单 §1 历史基线。
- 无代码缺陷、无构建失败、无测试失败；`panel-check.mjs` 默认断言模式不写文件（未设 `MESH_*_CAPTURE` 导出开关），`git status --short docs/ux` 为空。

## 6. 设计差异与部署要求

- **设计差异**：无。相对 Codex 第 3 轮计划未扩大 README 编辑范围，未升版本、未重建产物、未提交基线 README。
- **部署要求**：无新部署；仍为 `1.0.0` 本地候选版。README 定向编辑须随负责人确认后的基线批次提交，不得单独提交 README 或打散源码与产物。

## 7. 未解决问题与下一轮门禁

- 基线 120 条（含本轮 README 定向编辑）仍未提交，等待负责人确认第 4 轮 204 文件原子提交确认包。
- 真实双机、真实浏览器、真实模型/Worker、R2 宿主后代进程退出证明与显式回收、M6 真机开关/断连恢复/重放均为 `NOT RUN`，见 [统一验证记录](../verification-record.md) 第五节与 [1.0.0 双机验收](../acceptance-100.md)。
- 提交后复跑已完成并补录至本节：验证提交 `a5aad7df7676c2c0926bd761b5d21866257b6831`，2026-12-22T23:06:58+0800，`TMPHOME=/tmp/dsh-mesh-verify-postcommit-0Dc4JD`，Codex 第 3 轮计划第五节命令全部 exit 0（check:ts 0、check:client-build 0、version 2/2、composer-compat 0、rooms 54/54、notify 11/11、全量 933/933、schema 82/82、panel 315/315、team:smoke 3 行、team-m6-schedule 18/18、git diff --check 0）；`git status --porcelain` 120 条（100 M + 20 ??），`git diff | shasum -a 256` = `d8f663d9713a7010fb6c048e1f8c392930259ad18a05135a00a6823c671c2011`，`git status --short docs/ux` 空；补录本身为纯文档追加。

## 8. 下一轮计划

按协作协议，完成提交与提交后复跑后，向 Codex 索取第 4 轮计划与方案。
