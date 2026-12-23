# dsh-lan-mesh 路线图

当前为 1.0.0 本地候选版，见[启动、双机验收及回滚](docs/acceptance-100.md)。

0.6.0 开发版新增[工作台、任务发起与详情、待办中心和 SQLite 已读记录](docs/work-center.md)。

0.6.0 本地开发版基于 `2d362f0`。插件运行源码已迁移至 TypeScript，保留原 DSH 入口和协议。新增本机回收报告与跨进程写入保护。见[构建流程](docs/development-workflow.md)和[整体设计及双机验收清单](docs/solution-design.md)。

## 当前状态

- M6 已接入候选预览、批准版本、固定成果评审及可选派单工具。D6 的代码实现采用 Leader 授权范围内的远端 Worker，生产多机派单仍为 `NOT RUN`。见 [候选授权与验证边界](docs/architecture/m6-candidate-scope.md)。
- R2 已记录宿主实例和唤醒生命周期。生产宿主缺少确认后代进程退出的后端，现有回收入口会拒绝缺少证明的操作。见 [CodeBuddy 交付记录](docs/architecture/codebuddy-handoff.md)。
- UX 已完成房间文档双栏、归档确认和刷新状态等交互调整。真实 DSH 客户端和物理节点的联合验收待记录。见 [UX 改版记录](docs/ux/interaction-optimization-proposal-v1.md)。

## 接下来的开发与验收

| 优先级 | 工作 | 完成判据 |
|---|---|---|
| P0 | 持续回归已审批任务的规格绑定。已有 TASK_SPEC_CONFLICT 保护。 | scripts/team-m6-schedule.test.mjs 覆盖同 ID 的规格变更和拒绝后无新增派单。 |
| P0 | 为候选发布提交建立统一验证记录。 | 已完成：204 文件原子提交 `35ceac1`，并在该干净候选 SHA 上复跑全量测试（933/933）、客户端构建检查、面板（315/315）、schema（82/82）、Team HTTP smoke 与 M6 规格绑定（18/18），全部 exit 0，见 [统一验证记录](docs/verification-record.md) §8。P1 真机验收仍待执行。 |
| P1 | DSH 真机和多节点验收。P0 通过后在隔离 Room 手动开关 M6。 | 验证发现、批准、派单、成果确认、撤权、断连恢复及重放，记录设备、版本和结果；尚未运行的用例保留 `NOT RUN`。软件侧本地回环与 DSH Web 单实例取证已记录于 [双机验收](docs/acceptance-100.md)「本地自动化与回环取证」，物理双机仍待执行。 |
| P1 | R2 接入宿主后代进程退出证明，可与 M6 真机准备并行。 | 对当前执行及其后代确认退出；补进程未退出、身份不符、证明撤回及宿主重启测试，再用专用临时工作树验证回收。 |
| P2 | 整理发布说明及升级回滚步骤。 | 真机结果齐备后决定发布范围，记录 M6 开关和旧账本升级行为。 |

## 文档入口

- 产品与安装：[插件指南](docs/plugin-guide.md)、[离线安装和升级](docs/offline-install-and-upgrade.md)、[1.0.0 发布说明](docs/release-notes-1.0.0.md)、[1.0.0 升级与回滚](docs/upgrade-rollback-1.0.0.md)。
- 当前设计：[M6 接入顺序](docs/architecture/m6-integration-sequence.md)、[房间契约](docs/rooms-contract.md)、[面板契约](docs/ui-contract.md)。
- 工程验证：[开发流程](docs/development-workflow.md)、[多设备验收用例](docs/handoffs/m1-three-device-acceptance.md)。
- 历史资料：[文档归档索引](docs/archive/README.md)。
