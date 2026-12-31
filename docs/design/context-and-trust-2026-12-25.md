# 上下文汇聚与信任模型设计（借鉴 Muse 互联四点）

日期：2026-12-25
状态：MVP 已实现（上下文卡 + 设备配对）；异步回来汇总视图已实现（2026-12-26，见 §4.3）；待 Mac + Windows 双机真机验收
范围：1.0.0 候选之后的增量；不改现有签名分支，不改 Team/M6 授权模型

## 0. 背景与目标

公司代码不能出内网，模型自托管；同事各自在本地跑 OpenCode/DSH 等 AI 编程工具，
上下文、需求澄清和设计都困在各自本地，大需求协作要靠 Git 反复交换。
dsh-lan-mesh 的目标是把各人本地 Agent 会话拉进同一工作空间（房间）共同澄清需求，
leader 拆解并派任务。

Chen 确认借鉴 Muse 的 Muse 互联四个点，本文按四点完整框架对照现有实现，
标出每点已有什么、缺什么、优先级与落地顺序，并记录本次 MVP 的实现与验收方法。

四点：

1. **代表制**：每人有自己的 Agent 代表，先在本机消化本地上下文，带结构化摘要进房间，代码不出本机。
2. **分享规则**：什么可以自动分享、什么必须本人确认，提前说好。
3. **异步**：对方不在线时先接住排待办，人回来看到汇总，而不是未读堆积。
4. **配对信任**：双方确认配对后认设备身份，未配对不能投递/派任务。

## 1. 四点对照总览

| 点 | 已有 | 缺口（本次前） | 本次 MVP | 优先级/顺序 |
|---|---|---|---|---|
| 1 代表制 | 房间=项目、会话成员、mentions 唤醒、共享文档+固定版本引用、contextSelection/contextPacket（决策/问题标记解析）、Agent 文档工具 | 本地上下文不会自动汇聚；Agent 无提交结构化摘要的入口；房间消息不复制，离线成员看不到 | 上下文卡：Agent 工具提交本地草稿 → 本人确认 → 落共享文档 + 房间公告 pin 版本 | P0，本次落地 |
| 2 分享规则 | 派任务 M6 候选授权、文档 proposal（clean 自动合并）、冲突确认仅人类 | 分享本地上下文无确认门；什么自动/什么确认没有统一说法 | 草稿确认门（分享前本人确认、所见即所发）；规则表见 §3 | P0，本次落地（确认门） |
| 3 异步 | 收件箱、我的待办、工作台、autoWake 唤醒、附件 leader 历史回填、共享文档同步补齐 | 回来看到的是未读/待办列表，无“离开期间汇总”视图；房间消息离线不补 | 待确认卡在面板可见；回来汇总视图 2026-12-26 落地（见 §4.3） | P1，已落地 |
| 4 配对信任 | clusterSecret HMAC 签名、trustedPeers allowlist、Team/M6 fail-closed、开放模式警告 | 同网段默认可投递；nodeId 自称无密钥绑定；出站同步向所有发现设备 push | 设备配对：每对设备共享密钥 + 双方确认 + required 模式 fail-closed + 出站过滤 | P0，本次落地 |

落地顺序理由：配对信任是地基（先保证“谁能进来”），代表制+分享规则是价值闭环
（“进来之后怎么协作”），异步汇总依赖前两者的真实使用数据，后做。

## 2. 点 1 代表制：上下文卡

### 2.1 问题

现状共享是消息/文档级：谁本地聊出了结论，要人手动复制发送；本地完整上下文
（目标、已定决策、待澄清问题、相关文件）不会自动汇聚。房间消息没有
anti-entropy 复制，离线/后加入成员收不到旧消息，只有共享文档有同步与快照补齐。

### 2.2 借鉴点

Muse 互联不是把双方全部对话塞进群聊，而是各自的 Muse 先消化再带结论过去。
对应到插件：会话自己的 Agent 有完整本地上下文，由它生成结构化卡片；
插件内没有 LLM、也不读会话历史做摘要。代码与原始上下文不出本机，
进房间的只有本人确认过的摘要。

### 2.3 方案（MVP）

零新 wire 字段、零签名改动，复用现成载体：

- **载体 = 共享文档**：有同步/后来者补齐、revision 历史、固定版本引用；
  正文里的 `:::context-decision` / `:::context-question` 标记会被现有
  `buildRoomContextPacket` 解析进 packet 的 confirmedDecisions/openQuestions，
  被唤醒的 Agent 直接消费，也可用 `lan_mesh_document_read` pin 版本引用。
- **公告 = 房间消息**：确认后发一条摘要消息，contextSelection pin 住卡片文档版本，
  负责唤醒与可见性（消息 text 自带摘要，不依赖 packet 渲染）。
- **确认门 = 本地草稿**：Agent 经新工具 `lan_mesh_context_card` 提交草稿，
  只落本机 `context-card-drafts.json`（0600），确认前不进任何共享通道；
  面板内联卡展示全文（所见即所发）、可编辑，本人点“确认分享”才建文档+发公告。
  面板也可“请求生成”：唤醒选定的本地成员会话，指示它调用工具（异步，草稿稍后出现）。

卡片结构：目标 / 已定决策 / 待澄清问题 / 相关文件与引用（路径或文档 pin），
来源会话与工作区名写在正文首行（cwd 只放 workspace 名，不放绝对路径）。
限额：goal ≤2000 字、决策/问题各 ≤20 条×500 字、引用 ≤32、渲染 ≤8KB
（packet 上限 16KB，决策/问题标记放前面防截断）。

### 2.4 兼容与边界

- 旧版本对端看到的是一篇普通共享文档 + 一条带 contextPacket 的普通房间消息，完全兼容。
- 文档写路由到房间 canonical Leader：leader 离线时确认分享失败，草稿保留 pending 并明确报错，可重试。
- 每卡一文档（标题前缀便于过滤）；每房 100 篇上限，长期使用需复用/归档（后续：同会话复用一篇、revision 追加）。
- 生成不保证响应：Agent 可能不调工具，UI 显示“已请求、等待草稿”。

## 3. 点 2 分享规则

### 3.1 规则表（MVP 落地与现状）

| 内容 | 规则 | 依据 |
|---|---|---|
| 本地上下文卡草稿 | **本人确认后才分享**，确认前只存本机 | 本次新增确认门 |
| 房间消息/公告 | 本人或被唤醒 Agent 在房间内发送即分享给成员 | 现有房间语义 |
| 共享文档 proposal | clean 自动合并；冲突 resolution 仅人类（leader/maintainer）确认 | 现有 coordinator 规则 |
| 任务派发（Team/M6） | 候选授权 + 精确 grant（session+workspace），Agent 不能自授权 | 现有 M6 模型，不动 |
| 设备投递 | 配对后才可投递（required 模式）；配对本身双方确认 | 本次新增，见 §5 |
| 本地文件/代码 | 不自动分享；卡片只带路径引用，本体走附件需本人发送 | 代表制边界 |

### 3.2 后续

- 房间级分享策略（哪些文档默认全员可见、哪些需发的人确认）留后续，
  先用草稿确认门覆盖最高风险的“本地上下文外发”。
- 自动分享白名单（如决策标记自动同步）需真实使用数据后再定，避免默认过度分享。

## 4. 点 3 异步

### 4.1 现状（已部分覆盖）

- 收件箱 + 我的待办 + 工作台：任务与消息有落点，不要求对方同时在线。
- autoWake：消息到达可唤醒本地会话处理；Team 模式可关 autoWake 改人工确认。
- 共享文档同步 + 附件 leader 历史回填：后来者/离线回来能补齐文档与附件。
- 上下文卡草稿与待确认区：生成与确认本身异步，待确认数量在面板可见（本次小增量）。

### 4.2 缺口与增量（后续）

- **回来汇总视图**：已于 2026-12-26 落地，见 §4.3。
- 房间普通消息离线不补：重要结论应落文档/卡片（本次已引导），消息补齐机制（anti-entropy）留后续评估。

### 4.3 回来汇总视图（2026-12-26 落地）

左栏协作组新增「回来汇总」（工作台之后、我的待办之前，徽标=需要处理数），
按「需要我处理 / 只是知会」分组，每项可跳转到拥有它的界面：

- **需要我处理**（不受时间限制）：待确认上下文卡（跳房间文档页确认）、配对请求
  （跳网络总览）、工作台待办（审批/验收/分配/异常/待我完成）、共享文档冲突。
- **只是知会**（只看上次「标记已看」之后，首次打开看最近一天）：任务状态变化、
  共享文档更新（上下文卡文档单独标注）、未读房间消息按房间聚合（含附件名）。
- 数据全部复用现有通道：snapshot（房间/任务/待办投影/未读/待确认计数/配对）
  + 打开时按房间调现有 `documents` / `contextCardDrafts` 面板端点。零新协议、
  零签名改动，不改配对与上下文卡信任语义；「标记已看」只存本机 localStorage，
  不清需要处理项。模型 `src/ui/models/away-digest.mts` 纯聚合可单测，
  组件 `src/ui/shell/away-digest.mts`，测试 `scripts/away-digest.test.mjs`。
- 未做：决策/问题标记级增量（新决策逐条列出）依赖文档内容解析，留后续；
  当前以文档更新行呈现，点开即见全文。

## 5. 点 4 配对信任：设备配对

### 5.1 问题

现状同网段默认可投递（开放模式）：`clusterSecret` 为空不验签，`trustedPeers`
是对自称 nodeId 的 allowlist（无密钥可冒充），HTTP 明文，UDP 发现无鉴权，
且出站状态同步会向所有发现的设备 pull+push。公司内网里这不够。

### 5.2 借鉴点与方案（MVP）

Muse 互联是双方确认配对后才互通。对应实现：

- **配对产生每对设备共享密钥**（32 字节随机），复用现有 HMAC-SHA256 验签体系；
  只存 nodeId allowlist 可被冒充，不采用。
- 新路由 `POST /lan-mesh/v1/pairing`（绕过 #admit 自带校验：to=本机、形状/长度、
  pending 上限 16、10 分钟过期、时钟偏差 >10 分钟拒绝）。
  A 发起 → B 面板显示名称 + nodeId 全文 → B 接受后回 accept 并用 pairSecret 签名证明收到 →
  A 验签才落 paired。拒绝清 pending。解除本地先删立即 fail-closed，再 best-effort 发签名 revoke。
- 存储 `pairing.json`（meshRootDir(port) 下，version1、写队列、fsync 原子写、0600）；
  损坏降级 required + 空表，绝不降级 open。
- **鉴权收口**：required 模式下未配对且不在 trustedPeers 的 sender 得 403 `UNPAIRED`；
  验签密钥按 sender 取（paired→pairSecret，trusted→clusterSecret）；
  blob / attachment-sync / shared-doc 回复签名同步按 sender 密钥；
  出站统一过滤（状态同步、Agent 目录、房间扇出、派任务、直发、文档 flush、附件复制），
  被拒 peer 不 pull 不 push。UDP 发现与 `GET /info` 放行（info 广告 `pairing:1` 能力位）。
  Team/M6 不动，paired 不自动进 trustedPeers（配对不悄悄放大执行权限）。
- **默认策略**：新配置 `pairingMode: auto|required|open` 默认 auto。
  新装（身份新建且无 secret/trustedPeers）落盘 required；存量安装落盘 open 行为不变，UI 引导切换。
  panel 可切换，切 open 内联两步确认。`pending-pairing` 哨兵识别为等价 required 并剔除。

### 5.3 安全边界（诚实标注）

- 首次配对 pairSecret 明文过网一次（TOFU），与现有 clusterSecret 明文投递同级风险；
  UI/README 提示在可信网络完成首次配对。后续演进：Ed25519 密钥对 + 公钥指纹/短码核对。
- HTTP 仍明文：配对防冒充与未授权投递，不防同网段窃听；不要暴露到公网。
- trustedPeers 在无 clusterSecret 时仍是无密码学认证的旧语义，不等同配对。
- 对方离线时解除：本地立即生效，对方回来后需在对方侧也解除或重新配对。
- Windows 上 0600 权限位靠用户目录 ACL，语义与 POSIX 不同。

## 6. 验收方法：Mac + Windows 双机清单

前置：Mac 为现有机器（插件本地副本在此，DSH 已跑）；Windows 为第二台（DSH 未装，正在同步环境）。
两台接同一局域网（同一路由器/交换机网段），时钟自动同步（偏差 <10 分钟）。

### 6.1 Windows 侧准备

1. 安装 Node.js ≥22.19（建议 24 LTS），PowerShell 验证 `node -v`、`npm.cmd -v`。
2. 安装 DSH（与 Mac 相同版本线，如 0.4.0-alpha.1；按 Mac 上现有安装方式/内网源），能本地打开 DSH 面板。
3. 安装插件：与 Mac 同一版本。联网时按 DSH 插件加载流程指向插件目录；
   离线时用 tar 包方式（见 `docs/offline-install-and-upgrade.md`，PowerShell 示例，
   插件包与 diff 包要同时列出），把 DSH 加载目录指向 `plugin-install\node_modules\dsh-lan-mesh`。
   注意：验收的是含本次配对/上下文卡的版本，不要装旧 npm 版混测。
4. Windows 防火墙放行（专用网络配置文件）：
   - 首次启动 DSH/Node 弹出防火墙提示时勾选“专用网络”并允许；
   - 若没弹或已拒绝：设置 → 隐私和安全性 → Windows 安全中心 → 防火墙和网络保护 →
     允许应用通过防火墙 → 找到 Node.js / DSH 相关条目，勾选“专用”；
   - 或管理员 PowerShell 建入站规则：
     `New-NetFirewallRule -DisplayName "dsh-lan-mesh UDP" -Direction Inbound -Protocol UDP -LocalPort 45870 -Action Allow -Profile Private`
     `New-NetFirewallRule -DisplayName "dsh-lan-mesh TCP" -Direction Inbound -Protocol TCP -LocalPort 45871 -Action Allow -Profile Private`
   - 当前网络若被识别为“公用”，先改为“专用”（设置 → 网络和 Internet → 以太网/Wi-Fi → 网络配置文件类型）。
5. Mac 侧确认防火墙允许 node 入站（系统设置 → 网络 → 防火墙 → 选项）。

### 6.2 同网段确认

1. 两台分别查 IP：Mac `ipconfig getifaddr en0`（或系统设置网络页），Windows `ipconfig` 看 IPv4。
   前三段相同（如 192.168.1.x）基本同网段；公司网若有 VLAN 隔离，UDP 广播可能不通，需换同 VLAN 或用 staticPeers 兜底。
2. 互 ping 对方 IP 通；Windows 上 `Test-NetConnection <Mac IP> -Port 45871`（插件启动后）应 TcpTestSucceeded=True。

### 6.3 配对验收（顺序照做）

1. 两台都启动 DSH 并启用插件，打开局域网协作 → 网络总览。
   预期：彼此出现在设备列表（名称 + nodeId），徽标为“未配对”（Windows 新装应直接是需配对模式；
   Mac 存量大概率是开放模式，先在网络总览模式条切到“需配对模式”——配对请求不受模式限制，可先配对再切，或切完再配对）。
2. 未配对拒绝验证（两台都 required 时）：任一侧向对方发房间消息/派任务。
   预期：被拒，提示 UNPAIRED/对方未配对；对方收件箱无新消息。
3. Mac 侧选中 Windows 设备 → 发起配对 → 核对 nodeId 全文后确认。
   预期：Windows 侧出现 pending 横幅（Mac 名称 + nodeId 全文）。
4. Windows 侧核对后接受配对。
   预期：两侧徽标变“已配对”，身份区显示“需配对 · 已配对 1 台”。
5. 互发房间消息、建房间拉对方会话、派一个任务。
   预期：消息到达、房间同步、任务进对方待办。
6. 重启任一侧 DSH。
   预期：仍显示已配对，无需重新配对（持久化生效）。
7. 一侧解除配对（两步确认）后再发消息。
   预期：被拒 UNPAIRED；另一侧也解除或重新配对后恢复。
8. 冒充验证（可选）：改一台的 nodeId 或用未配对的第三进程投递，预期 401/403。

### 6.4 上下文卡验收

1. 两台已配对、同一房间、各自有本地会话成员。
2. Mac 侧在房间里请求生成上下文卡（选本地会话），或让该会话 Agent 调用 `lan_mesh_context_card` 工具提交。
   预期：Mac 面板出现“待确认上下文卡”，全文可见可编辑；此时 Windows 侧看不到任何新内容（确认门生效）。
3. Mac 侧编辑后确认分享。
   预期：房间出现公告消息；文档页多一篇“上下文卡”文档；Windows 侧能看到公告与文档全文。
4. Windows 侧引用该卡：打开文档核对目标/决策/问题/引用；让 Windows 会话 Agent 用
   `lan_mesh_room_context` 或 `lan_mesh_document_read` 读取，预期能拿到决策与待澄清问题。
5. 丢弃路径：再生成一张草稿并丢弃，预期对方无任何新内容、本地待确认区消失。
6. leader 离线路径（可选）：停掉房间 leader 节点后确认分享，预期明确报错、草稿保留 pending，leader 回来重试成功。

### 6.5 记录

验收时记录：两台 Node/DSH/插件版本、IP 网段、防火墙放行方式、每步预期与实际、
失败时的错误码（UNPAIRED/401/超时）。不要记录 pairSecret/clusterSecret。

## 7. 未做 / 后续

- 回来汇总的决策/问题标记级增量：新决策、新问题逐条列出（当前为文档更新行）。
- 配对短码核对、Ed25519 设备密钥对与公钥指纹（替代 TOFU 明文首配）。
- 上下文卡同会话复用一篇文档（revision 追加），控制文档数量；卡片结构化渲染（二期才考虑新 wire 字段）。
- 房间级分享策略与自动分享白名单。
- 房间消息 anti-entropy 补齐评估。
- prepare-mesh-web 脚本哨兵迁移（当前运行时兼容识别，未改脚本）。
- 真机双机验收通过前，不宣称 1.0.0 发布就绪；三机与真实模型 Worker 验收仍待做。
