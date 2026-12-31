# dsh-lan-mesh 1.0.0 本地候选版发布说明

> 状态：**本地候选版（未发布）**。候选代码 SHA `35ceac162f0aeec4de25ca359278084e3e9b50b1`（分支 `codex/ux-workbench`，仅本地提交，未推送 GitHub）。自动化验证结果见 [统一验证记录](verification-record.md) §8；真实双机/真机验收仍为 `NOT RUN`。

## 适用范围与版本载体

- 插件版本 `1.0.0`：`package.json`、`package-lock.json`、`src/client.ts` 的 `PLUGIN_VERSION`、`client.js` 四载体一致，`scripts/version-consistency.test.mjs` 2/2 通过。
- 运行环境：Node.js `>=22.19`（本地验证为 `v24.24.0`），DSH `0.3.0-rc.4` 兼容基线；依赖 `diff@9.0.0` 随包捆绑（`bundleDependencies`）。
- 本版为 0.4.38 `codex/ux-workbench` 之上的接续开发，保留原 DSH 入口、协议与离线安装方式。

## 本版内容

| 模块 | 交付 | 入口 |
|---|---|---|
| TypeScript 源码迁移 | 插件注册、服务与浏览器面板源码迁入 `src/**/*.mts`/`.ts`，`npm run build` 生成运行产物，`npm run check:ts` 校验同步 | `scripts/build-typescript.mjs`、`scripts/compose-client.mjs` |
| 工作台与已读 | 工作台、任务发起/详情、待办中心、SQLite 已读快照与收件回执、双机自检、快照超时与恢复刷新 | `lib/work-center.mjs`、`lib/read-receipts.mjs`、`ui/shell/work-center.mjs` |
| 本地候选版 1.0.0 | 启动时合并旧日志重复消息的已读证据，保留首次到达顺序；重放验收 | [1.0.0 双机验收](acceptance-100.md) |
| M6 候选授权与调度 | 候选预览、批准版本绑定、固定成果评审、可选派单工具 `lan_mesh_team_schedule`、`TASK_SPEC_CONFLICT` 规格绑定保护 | `lib/m6-*.mjs`、`lib/team-coordinator.mjs` |
| R2 宿主回收 | 运行实例身份、唤醒生命周期与停止证明源、本机回收报告与跨进程写入保护；缺少后代进程退出证明时全部 fail closed | `lib/host-stop-evidence.mjs`、`lib/host-reclaim.mjs`、`lib/runner-reclaim-evidence.mjs` |
| UX | 房间文档双栏、归档确认、刷新状态、窄屏与输入法保护；复用 DSH 原生组件，@本机 Agent 发送即唤醒 | `docs/ux/progress.md`、`ui/` |

## 自动化验证结论（SHA `35ceac1`）

在独立临时 `DSH_HOME` 下完整复跑 [统一命令块](verification-record.md#三统一命令块可整段复跑)：`check:ts`、`check:client-build`、version-consistency 2/2、composer-compat PASS、全量 `npm test` 933/933、`schema-check` 82/82、`panel-check` 315/315、`team:smoke` 3 行、`team-m6-schedule` 18/18，全部退出码 0，复跑前后工作树干净。

## 信任模型与网络边界

本插件为**可信局域网**设计，默认配置不做节点间认证。部署前请先确认你的网络属于哪一类：

- **发现无认证**：节点通过 UDP 广播（默认端口 `45870`）宣告自己，报文只做格式校验（标签、长度、端口范围），不带签名。同一网段内任何设备都能宣告为一个节点，也能看到其他节点的名称与端口。
- **投递默认不验签**：节点间消息走 HTTP（默认端口 `45871`）。配置项 `clusterSecret` **默认为空**，为空时不校验签名，同一网段内任何设备都可以向本节点投递消息、同步房间状态。
- **设密钥只防伪造，不防窃听**：给所有节点设置一致的 `clusterSecret`（插件配置，或环境变量 `DSH_LAN_MESH_SECRET`）后，节点间请求必须带 HMAC-SHA256 签名，不符返回 401；但传输仍是明文 HTTP，消息内容对同网段设备可见，密钥本身不提供加密。
- **进一步收窄范围**：`trustedPeers` 可限定只接受列表内 `nodeId` 的请求（其余 403）；Team 场景建议同时关闭 `autoWake`，避免普通消息唤醒扩大攻击面。

结论：家庭/个人可信局域网可直接使用默认配置；办公室、合租、访客 Wi-Fi 等**不可信网络必须设置 `clusterSecret`**（建议同时配 `trustedPeers`），且不要把节点端口暴露到公网——本插件没有为公网暴露做任何防护。信任旋钮的完整说明见 [插件指南](plugin-guide.md) §2.7。

## 已知边界与未验收项

- **真实 DSH 真机与物理双机**：`NOT RUN`，[双机验收表](acceptance-100.md) 仍为「待验」。
- **真实浏览器交互、窄屏与中文输入法**：`NOT RUN`；`panel-check.mjs` 为 DOM-free 模拟（315 项）。
- **真实模型与远端 Worker 多机派单（M6 生产启用）**：`NOT RUN`；Team HTTP smoke 使用 stub model 与回环地址，生产多机派单默认关闭。
- **R2 显式回收与宿主后代进程退出证明**：`NOT RUN`；生产宿主缺少确认进程树退出的后端，插件侧一律拒绝回收并保留目录，不会误删。
- **M6 真机开关、断连恢复与重放、撤权**：`NOT RUN`。
- **大规模历史消息内存/启动时间压测**：`NOT RUN`。

以上自动化通过仅代表软件侧回归基线，不作为发布批准或真机验收结论。升级与回滚步骤见 [1.0.0 升级与回滚](upgrade-rollback-1.0.0.md)。
