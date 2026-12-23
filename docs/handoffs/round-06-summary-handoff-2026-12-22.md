# 第 6 轮总结与交接：204 文件候选基线提交、候选 SHA 复跑与 P2 文档

> 日期：2026-12-24（Asia/Shanghai，承接 2026-12-22 被上游 429 限流中断的第 6 轮）｜协作角色：负责人授权不引入 Codex，由 lead 自行实施、自验收与交接｜纯文档交付，不升版本，不改源码与生成产物。

## 1. 目标与结论

- **授权来源**：负责人于「与Codex协作开发插件」会话之后明确「让它继续把活干完，这次不用让codex参与，先自己完成原定计划自我迭代几轮」，即批准 [204 文件原子提交确认包](round-04-summary-handoff-2026-12-22.md) §7 的精确基线提交，并按原定计划继续自迭代。
- **结论**：204 个基线文件已按 TSV 一次提交为候选代码 SHA `35ceac162f0aeec4de25ca359278084e3e9b50b1`；在该干净 SHA 上完整复跑 [统一验证记录](../verification-record.md) 第三节命令块，全部 exit 0，**ROADMAP P0 ①② 闭环**；P2 发布说明与升级回滚文档已落地；真机与双机项继续 `NOT RUN`。

## 2. 提交信息

- Base SHA：`35ceac162f0aeec4de25ca359278084e3e9b50b1`（候选代码原子提交 `feat: 原子提交 1.0.0 候选基线`；204 files changed, 76828 insertions(+), 26065 deletions(-)，仅本地提交，未推送）。
- 本轮文档提交仅显式暂存并提交以下 5 个文件：
  1. `ROADMAP.md`（P0 ② 标记完成并指向候选 SHA 验证；文档入口加入发布说明与升级回滚）
  2. `docs/verification-record.md`（新增 §8：候选代码 SHA 复跑环境与逐条实测）
  3. `docs/release-notes-1.0.0.md`（新增：1.0.0 本地候选版发布说明与已知边界）
  4. `docs/upgrade-rollback-1.0.0.md`（新增：升级/回滚/M6 开关/旧账本升级行为）
  5. `docs/handoffs/round-06-summary-handoff-2026-12-22.md`（新增：本总结与交接）
- **版本**：`1.0.0` 四载体一致；纯文档轮次按 [开发协作规范](../development-workflow.md) 不升版本、不重建 `client.js`。

## 3. 命令与实测结果

入口候选 SHA `35ceac1` 上独立 `DSH_HOME=/tmp/dsh-mesh-verify-candidate-OPNhFo`（macOS、Node `v24.24.0`、npm `11.21.3`、DSH `0.3.0-rc.4`）：

| 命令 | 退出码 | 关键输出 |
|---|---|---|
| `npm run check:ts` | 0 | 无输出 |
| `npm run check:client-build` | 0 | `client UI blocks match source` |
| `node --test scripts/version-consistency.test.mjs` | 0 | 2/2 |
| `node scripts/composer-compat-check.mjs` | 0 | DSH 0.3.0-rc.4 / 4 entries |
| `DSH_HOME="$TMPHOME" node --test --test-concurrency=4 --test-force-exit scripts/*.test.mjs` | 0 | 933/933，fail 0，skipped 0 |
| `DSH_HOME="$TMPHOME" node scripts/schema-check.mjs` | 0 | 82/82 |
| `DSH_HOME="$TMPHOME" node scripts/panel-check.mjs` | 0 | 315/315 assertions passed |
| `DSH_HOME="$TMPHOME" npm run test:team:smoke` | 0 | 3 行（stub model + 回环双节点） |
| `DSH_HOME="$TMPHOME" node --test scripts/team-m6-schedule.test.mjs` | 0 | 18/18（regression A/B 规格绑定） |
| `git status --porcelain` / `git diff \| shasum -a 256` | — | 复跑前后均空 / `e3b0c442...` |

本轮文档提交后仅追加纯文档，未重跑业务测试；历史实测只引用第 6 轮候选 SHA 结果，不计为本轮文档改动后的新增实测。

## 4. 异常场景、证据缺口与处理

- **上游限流**：2026-12-22 候选 SHA 复跑完成后，工具自动复核触发 `workbuddy 上游 429`（提示 2026-12-23 21:38:52 UTC+8 重置），导致文档写入中断；2026-12-24 恢复后接续补录，未影响已提交候选代码与验证结果。
- **R2 边界**：插件侧 `host-stop-evidence`、`host-reclaim`、`runner-reclaim-evidence` 及负向回归（未退出、身份不符、证明撤回、宿主重启）已在候选 SHA 内齐全；缺的是 DSH 生产宿主的进程树退出证明后端，不能用插件侧伪造，保持 fail closed 与 `NOT RUN`。
- **9/5 项口径不一致与第 2 轮临时目录冲突**：沿用第 5 轮结论，仓库内无原始验收输出可独立定位，保持未核实，不做推断归类。

## 5. 未解决问题、设计差异与部署要求

- **未解决问题**：真实 DSH 真机、物理双机发现/白名单/双向验证、真实浏览器与窄屏/输入法、真实模型/Worker 多机派单、R2 宿主后代进程退出证明与显式回收、M6 真机开关/断连恢复/重放均为 `NOT RUN`；大规模历史消息压测未执行。
- **设计差异**：无代码差异；按负责人授权不再等待 Codex 计划与评审，由 lead 自行验收闭环。
- **部署要求**：无新部署；仍为 1.0.0 本地候选版，未推送，未启用 M6 生产派单，未执行 R2 回收。

## 6. 下一轮计划（自迭代）

1. 在隔离环境推进本地双机自检与回环两节点验收取证，区分「本地自动化/回环」与「物理真机 NOT RUN」。
2. 核对文档台账与 README 计数、链接及版本一致性，补齐双机验收表的本地实测栏位。
3. 在最终自迭代 SHA 上复跑统一验证命令块，更新验证记录与交接文档，保持工作树干净。
