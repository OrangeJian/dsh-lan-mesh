# 第 1 轮总结与交接：候选发布统一验证记录

> 日期：2026-12-22（Asia/Shanghai）｜协作角色：Codex 制定计划与独立评审，lead 实施与自测｜本轮为纯文档交付，无业务代码改动。

## 1. 范围与结论

- **计划来源**：Codex 第 1 轮计划（ROADMAP P0 ②「为候选发布提交建立统一验证记录」）。P0 ①「已审批任务规格绑定」已有 `TASK_SPEC_CONFLICT` 保护且 `scripts/team-m6-schedule.test.mjs` 18/18 通过，无需改代码。
- **目标**：把同一树状态下的全量测试、构建一致性、面板、schema、Team HTTP smoke、环境限制与 `NOT RUN` 边界统一钉死，作为后续批次回归基线。
- **评审结论**：Codex 首轮复审提出 1 项文档自洽性问题（基线指纹为编辑 `ROADMAP.md` 前旧值），按建议 A 修复后复审 **通过**，无剩余修复项。

## 2. 提交信息

- 基线 SHA：`2d362f094aa85b0d8b4608dcf3ad1288b30c2d07`（分支 `codex/ux-workbench`）
- 版本：`1.0.0`（`package.json`、`package-lock.json`、`src/client.ts`、`client.js` 四载体一致；纯文档轮次按 `docs/development-workflow.md:5` 不升版本）
- 本轮提交文件清单：
  - `docs/verification-record.md`（新增：统一验证记录）
  - `ROADMAP.md`（`:20` P0 ② 行追加记录链接与状态说明；**范围偏差如实记录**：`b467ff7` 提交的是该文件相对 `2d362f0` 的完整工作树内容，含既有顶部候选版本/TS 说明与 P0 ① 改写，共 7+/-3 行，并非仅追加 P0 ② 链接）
  - `docs/handoffs/round-01-verification-record-2026-12-22.md`（新增：本总结与交接）
- **未触碰**：`package.json`、`package-lock.json`、`src/**`、`client.js`、`index.js`、`lib/**`、`ui/**`、`README.md`、`docs/acceptance-100.md`、`docs/solution-design.md`、`docs/development-workflow.md`、`scripts/**`；未运行 `npm run build`；源码与生成产物 0 改动。
- **未提交改动保留**：因 `ROADMAP.md` 已随本轮提交，b467ff7 之后剩余基线为 **100 个已修改文件 + 20 个未跟踪条目（120 条）**（TS 迁移、工作台、1.0.0 候选等）原样保留，未执行 reset、clean、stash、rebase 或 merge。

## 3. 命令与实测结果

环境与临时宿主：macOS、Node `v24.24.0`、npm `11.21.3`、`TMPHOME=/tmp/dsh-mesh-verify-qfN2qk`；复跑命令块见 `docs/verification-record.md` 第三节。

| 命令 | 退出码 | 关键输出 |
|---|---|---|
| `npm run check:ts` | 0 | 无输出 |
| `npm run check:client-build` | 0 | `client UI blocks match source` |
| `node --test scripts/version-consistency.test.mjs` | 0 | 2/2 pass |
| `node scripts/composer-compat-check.mjs` | 0 | `PASS composer compatibility: DSH 0.3.0-rc.4, 4 public client entry points; no private-import requirement` |
| `DSH_HOME="$TMPHOME" node --test --test-concurrency=4 --test-force-exit scripts/*.test.mjs` | 0 | 933/933 pass，fail 0，skipped 0 |
| `DSH_HOME="$TMPHOME" node scripts/schema-check.mjs` | 0 | `schema check ok — 82/82` |
| `DSH_HOME="$TMPHOME" node scripts/panel-check.mjs` | 0 | `panel check: 315/315 assertions passed`、`panel check ok` |
| `DSH_HOME="$TMPHOME" npm run test:team:smoke` | 0 | 3 行 Team HTTP smoke（stub model runtime） |
| `DSH_HOME="$TMPHOME" node --test scripts/team-m6-schedule.test.mjs` | 0 | 18/18 pass |
| `git diff --check` | 0 | 无空白错误 |

命令期基线为 121 条状态（101 M + 20 ??）、`git diff` SHA-256 `b50509bd5b6bfdfbed4e93d1142964b21fdf8f09672587f4e9d51d6c302cd6d7`（`+34592 -26065`）；命令执行前后一致，`panel-check.mjs` 默认断言模式不写文件（仅 `MESH_*_CAPTURE=1` 时导出 12 个预览 HTML，见 `scripts/panel-check.mjs:683`），本次 `git status --short docs/ux` 为空。交付基线为 122 条（101 M + 21 ??）、`9237abae05f5b9f5f6541b0a789ced53f31c8d530ca8125b922a2eb9bbb6fd05`（`+34593 -26066`），差异仅来自 `ROADMAP.md:20` 与本记录的新增；提交 `b467ff7`、`d534154` 后剩余基线为 120 条（100 M + 20 ??）。

## 4. 异常场景与处理

- **评审问题 1（已修复）**：`docs/verification-record.md` 初稿把命令期脏树指纹当作交付基线，与编辑 `ROADMAP.md` 后的实际树不一致。按 Codex 建议 A 更新 `:12-14`、`:18`、`:60`，明确区分命令期基线与最终交付基线，并说明差异来源；Codex 在 `9237abae...` 状态下独立复跑全部命令 exit 0 后确认通过。
- 无代码缺陷、无构建失败、无测试失败。

## 5. 设计差异与部署要求

- **设计差异**：无命令或判据调整；唯一范围偏差是 `ROADMAP.md` 随本轮一并提交了既有工作树改动（见 `:17`），已如实留痕；未升版本、未重建产物。
- **部署要求**：无新部署；仍为 `1.0.0` 本地候选版，两条机器安装同一发行包并重载后核对面板与服务端版本一致。真机验收需 Node 24.24.0、DSH 0.3.0-rc.4 与可信局域网双机，按 `docs/acceptance-100.md` 执行。

## 6. 未解决问题与下一轮门禁

- 发布提交后须在最终 SHA 复跑统一命令块；`docs/verification-record.md` 第六节的文档提交复跑结果已补录，但候选代码尚未进入发布 SHA，故发布 SHA 复跑仍待执行。
- 真实 DSH 真机、物理双机发现/白名单、真实浏览器交互、真实模型与远端 Worker 派单、R2 宿主后代进程退出证明与显式回收、M6 真机开关/断连恢复/重放均为 `NOT RUN`；`docs/acceptance-100.md` 表格仍为「待验」，不得据自动化结果宣称真机通过。
- `README.md` 验证一节在本轮时点仍为旧计数（54/11/82/287），按计划未改；第 3 轮已在工作树对齐，但 README 仍未提交，统一口径以 `docs/verification-record.md` 为准。
- 基线中的 100 个已修改文件与 20 个其他未跟踪文件仍未提交，提交方案见第 4 轮原子提交确认包（待负责人确认）。

## 7. 下一轮计划

按协作协议，提交并补录发布 SHA 复跑结果后，向 Codex 索取第 2 轮计划与方案。
