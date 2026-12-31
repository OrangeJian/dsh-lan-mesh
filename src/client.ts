window.__ModuleLoader__.load({
  id: 'dsh-lan-mesh',
  factory(require) {
    const PLUGIN_VERSION = '1.0.0';
    const React = require('react');
    // Shared boundary for the shell and the composed room/workbench modules.
    function h(type: any, props: any = null, ...children: any[]): any {
      const classes = typeof props?.className === 'string' ? props.className.split(/\s+/) : [];
      if (type === 'button' && DshButton && classes.includes('lm-btn')) {
        const primary = classes.includes('lm-btnPrimary') || classes.includes('lm-workStart');
        return React.createElement(DshButton, {
          ...props, variant: primary ? 'primary' : 'outline',
          size: classes.includes('lm-btnSmall') ? 'sm' : 'md',
          className: classes.filter((c: string) => !['lm-btn','lm-btnPrimary','lm-btnSmall','lm-workStart'].includes(c)).join(' '),
        }, ...children);
      }
      if (type === 'input' && DshInput && classes.includes('lm-input') &&
          ['text','search','url','email','password'].includes(props.type ?? 'text')) {
        return React.createElement(DshInput, { ...props, className: classes.filter((c: string) => c !== 'lm-input').join(' ') });
      }
      return React.createElement(type, props, ...children);
    }

    // Room messages render as Markdown exactly like a conversation does, using
    // the shell's own renderer. It is a seed module, but a degraded boot could
    // still lack it — falling back to plain text keeps the panel readable.
    let MarkdownText: any;
    try {
      MarkdownText = require('@deepseek-ai/dsh-client-ui-primitives').MarkdownText;
    } catch (error) {
      MarkdownText = undefined;
    }

    // Try to load DSH native UI primitives for visual consistency. All of these
    // are optional: if the shell doesn't expose them, we fall back to our own
    // styled elements so the panel still works.
    let DshButton: any;
    let DshInput: any;
    let DshToast: any;
    let DshTabs: any;
    let DshModal: any;
    try {
      const primitives = require('@deepseek-ai/dsh-client-ui-primitives');
      DshButton = primitives.Button;
      DshInput = primitives.Input;
      DshToast = primitives.Toast;
      DshTabs = primitives.SegmentedTabs;
      DshModal = primitives.Modal;
    } catch (error) {
      // Not available — stick with our custom-styled elements.
      void error;
    }

    // The document's language decides the copy, but it must be read per render,
    // not once at module load: the locale service sets `lang` right after boot,
    // and a frozen choice leaves a Chinese user staring at English labels.
    const prefersChinese = () => {
      const lang =
        (typeof document !== 'undefined' && document.documentElement.lang) ||
        (typeof navigator !== 'undefined' && navigator.language) ||
        '';
      return /^zh/i.test(lang);
    };
    const COPY_ZH = {
      title: '局域网协作',
      self: '本节点',
      peers: '在线节点',
      noPeers: '还没有发现其他节点。确认对方机器上的 DSH 也开着，并且两台机器在同一网段。',
      inbox: '收件箱',
      noMessages: '还没有收到消息。',
      target: '发送到',
      targetHint: '节点名称、nodeId，或 * 表示全体',
      message: '消息内容',
      messageHint: '要请对方处理的事情',
      send: '发送',
      sending: '发送中…',
      sent: '已发送',
      markRead: '全部标为已读',
      openRoom: '打开房间',
      refresh: '刷新',
      unread: '未读',
      port: '端口',
      secured: '已启用口令',
      open: '开放模式：同网段设备可投递',
      openHint: '未设置共享密钥（clusterSecret）。可信局域网外请先设置密钥再协作。',
      securedHint: '已配对设备使用配对密钥，其他设备需符合白名单设置并使用共享口令。',
      pairingRequired: '需配对',
      pairingPairedCount: '已配对',
      pairingPendingCount: '待确认',
      pairingDevicesUnit: '台',
      pairingRequiredHint: '仅接受已配对设备或白名单内设备的投递。在网络总览中管理配对。',
      pairingPendingHint: '有设备请求与本机配对，到网络总览确认。',
      from: '来自',
      to: '发给',
      error: '出错了',
      empty: '请输入目标和内容',
      // identity + rail
      identity: '本机身份',
      you: '你的会话',
      me: '我',
      noSession: '未选择会话',
      myRooms: '我的房间',
      noMineRooms: '尚未加入项目。',
      // pending notifications (reserved notify extension point)
      notifyTitle: '待确认通知',
      notifyHint: '本机有多个通知渠道，选一个再发送：',
      notifySend: '发送',
      notifyDismiss: '忽略',
      notifySent: '已通知',
      joinable: '可加入的项目',
      noLeader: '还没有 leader',
      join: '加入',
      joining: '加入中…',
      joined: '已加入',
      alreadyMember: '你已经在这个房间里了',
      createRoom: '新建房间',
      roomName: '房间名',
      roomNameHint: '比如 网站改版',
      roomTopic: '项目目标',
      roomTopicHint: '一句话说明这个项目要做什么',
      create: '创建',
      creating: '创建中…',
      created: '已创建',
      noRoomSelected: '从左边选一个房间，或者新建一个项目。',
      needRoomName: '请输入房间名',
      // room pane
      memberCount: '成员',
      roleLeader: 'leader',
      rename: '改名',
      renameHint: '新的房间名',
      renaming: '保存中…',
      renamed: '已改名',
      leave: '退出房间',
      leaving: '退出中…',
      openSession: '打开会话',
      kick: '踢出',
      kicking: '踢出中…',
      kicked: '已踢出',
      kickHint: '把成员移出这个房间',
      mentionAll: '所有成员',
      noChat: '房间里还没有消息。',
      sayHint: '说点什么，@名字 可以标注对象',
      sayAction: '发送',
      saying: '发送中…',
      mentions: '提及',
      needMessage: '请输入消息内容',
      loading: '加载中…',
      detailUnavailable: '房间详情暂时取不到。',
      deliverFailed: '远端投递失败',
      // tasks
      tasksLabel: '任务',
      noTasks: '还没有任务。leader 可以把工作拆成任务派给成员。',
      expand: '展开',
      collapse: '收起',
      save: '保存',
      assign: '派活',
      assignee: '指派给',
      taskTitleHint: '一句话说清要做什么',
      taskDetailHint: '可选：验收标准、相关文件',
      assignAction: '分配',
      assigning: '分配中…',
      assigned: '任务已分配',
      needTaskTitle: '请输入任务标题',
      quickTaskLabel: '设为任务',
      quickTaskLeaderOnly: '只有 leader 可以分派任务',
      taskFailed: '创建任务失败',
      // file sharing
      attachFile: '添加附件',
      fileTooLarge: '附件超过当前 Host 的数量或大小限制',
      attachmentUploading: '上传中…',
      attachmentReady: '已上传',
      attachmentRetry: '重试',
      attachmentUnavailable: '附件暂不可用',
      attachmentDirectory: '不支持上传文件夹',
      attachmentLimitsMissing: '暂未获取附件限制，请刷新后重试',
      fileName: '文件名',
      fileSize: '大小',
      download: '下载',
      removeFile: '移除',
      invite: '拉进房',
      inviteHint: '把本节点的一个会话拉进这个房间',
      inviteAction: '拉进来',
      inviteNone: '选择要拉进来的会话',
      inviteEmpty: '本节点没有可拉进来的会话',
      invited: '已拉进房',
      inviteForbidden: '只有房间成员可以拉会话进来',
      // room skill references: a reference names a capability, it never
      // installs or runs one.
      skill: '技能',
      skillPicker: '插入技能引用',
      skillHint: '引用一个本机技能，它只是提示，不会自动安装或执行',
      skillSearch: '搜索技能',
      skillNone: '没有匹配的技能',
      skillUnavailable: '本机技能目录不可用',
      skillMenuEmpty: '本机没有可引用的技能',
      skillSelected: '已引用',
      skillRemove: '移除引用',
      skillMissing: '本机未安装此技能',
      skillNamesake: '本机有同名技能，不一定是同一个',
      skillSourceOf: '来自',
      skillRefsLabel: '引用的技能',
      skillRefsAria: '本条消息引用的技能',
      skillPlain: '普通文本，不作为技能引用',
      // agents
      agents: 'Agent',
      agentsLocal: '本节点的 agent',
      agentsRemote: '其他机器上的 agent',
      agentsEmpty: '这个节点上还没有会话。',
      agentsRemoteEmpty: '局域网里其他节点没有可见的 agent。',
      agentsLive: '运行中',
      agentsStored: '已存盘',
      agentsDialled: '已联络',
      agentsImport: '引入',
      agentsDial: '联络',
      agentsCreate: '在指定 workspace 新建',
      agentsCwdHint: '绝对目录路径，比如 C:\\work\\my-project',
      agentsCreateAction: '新建',
      agentsCreating: '新建中…',
      agentsImported: '已引入',
      agentsCreated: '已新建',
      agentsDialed: '已联络',
      agentsNeedCwd: '请输入绝对目录路径',
      agentsNeedText: '先在「消息」框里写上第一句指令',
      agentsWorkspace: '工作区',
      agentsWorkspaceHint: '选一个已有的工作区',
      agentsTitle: '会话标题',
      agentsTitleHint: '比如 前端联调',
      agentsNeedWorkspace: '请先选一个工作区',
      agentsNeedTitle: '请给这个会话起个标题',
      // nicknames
      nickname: '称呼',
      nicknameHint: '你叫它什么',
      nicknameSelf: '你的称呼',
      nicknameSelfHint: '房间里别人看到的名字',
      nicknameSaved: '已保存',
      // p2p
      selfOption: '我 (本人)',
      // navigation (v0.2.0)
      navRooms: '我的房间',
      navInbox: '收件箱',
      navNetwork: '网络总览',
      navManage: '管理与诊断',
      projectSearch: '搜索已加入项目',
      projectSearchEmpty: '没有匹配的项目',
      sidebarUnavailable: '当前宿主不支持导航栏切换，仍可使用工作区选择器。',
      navigationLabels: {},
      surfaceLabels: {},
      networkLabels: {},
      managementLabels: {},
      navBoard: '任务看板',
      navBack: '← 返回',
      // takeover sidebar (v0.3.0)
      conversation: '对话',
      exitHint: '回到原生对话',
      returnNative: '返回对话',
      versionLabels: {
        versions: '身份与版本',
        ui: '界面',
        host: '服务端',
        unknown: '版本未知',
        node: '节点',
        mismatch: '版本不一致，请重新加载插件和界面',
      },
      projects: '项目',
      joinableShort: '可加入',
      discoverProjects: '发现项目',
      projectActions: '项目操作',
      discoverLabels: {},
      noAgentsRail: '还没有 Agent',
      sessionUnavailable: '打不开这个会话',
      inboxHint: '你参与的对话与项目活动会汇总在这里',
      boardHint: '所有项目里派给成员的任务',
      agentsHint: '常驻本机的会话，以及被拉进项目的会话。',
      agentsResident: '常驻',
      agentsInRoomsUnit: '个项目',
      emptyInboxTitle: '收件箱为空',
      emptyBoard: '还没有任务。进入房间后 leader 可以拆任务派给成员。',
      boardAcross: '跨房间任务汇总',
      boardNoRooms: '还没有加入任何房间，没有可汇总的任务。',
      // shared documents (M4)
      chatTab: '对话',
      docsTab: '文档',
      docList: '共享文档',
      docEmpty: '这个房间还没有共享文档。',
      docLoading: '正在读取文档…',
      docUnavailable: '文档暂时读不到',
      docNew: '新建文档',
      docNewTitle: '文档标题',
      docNewTitleHint: '比如 接口说明',
      docNewContent: '初始正文',
      docNewMessage: '提交说明',
      docNewCreate: '创建',
      docCreating: '创建中…',
      docCreated: '已创建',
      docNeedTitle: '请填写文档标题',
      docHead: '版本',
      docAuthor: '作者',
      docUpdated: '更新于',
      docConflicts: '待解决冲突',
      docTask: '任务',
      docReadTab: '阅读',
      docEditTab: '编辑',
      docDiffTab: '差异',
      docHistoryTab: '历史',
      docSave: '提交修改',
      docSaving: '提交中…',
      docSaved: '已提交',
      docConflictFound: '这次修改与最新版本冲突，请先解决',
      docPending: '提案已记录，等待确认',
      docDiffEmpty: '与当前版本没有差异',
      docDiffTitle: '与当前版本的差异',
      docBaseline: '基线第',
      docBaselineUnit: '行起',
      docLineUnit: '行',
      docCurrent: '最新版本',
      docProposed: '我的提案',
      docHunk: '冲突块',
      docResolution: '解决后的正文',
      docResolve: '提交解决方案',
      docResolving: '提交中…',
      docResolved: '解决方案已提交',
      docConfirm: '确认到最新版本',
      docConfirming: '确认中…',
      docConfirmed: '已确认',
      docConfirmStale: '服务端已不允许确认，已刷新为最新版本',
      docHistoryEmpty: '还没有历史记录。',
      docHistoryMore: '加载更多',
      docRevision: '修订',
      docEvent: '事件',
      docReadOnly: '历史是只读的，旧版本不会被改写',
      docCopy: '复制为新提案',
      docCopied: '已复制到编辑器',
      docRenamed: '标题已更新',
      docRenameDoc: '改标题',
      docArchived: '已归档',
      docArchive: '归档',
      docSource: '来源',
      // context cards (local draft, human-confirmed sharing)
      contextCardTitle: '待确认上下文卡',
      contextCardHint: '本地会话整理的草稿只存在本机；你确认后才会作为共享文档发到房间，并公告固定版本。',
      contextCardEmpty: '没有待确认的上下文卡。',
      contextCardRequest: '请求生成上下文卡',
      contextCardRequesting: '请求中…',
      contextCardRequested: '已请求，等待该会话整理草稿…',
      contextCardWaiting: '等待生成',
      contextCardPickSession: '选择本机已加入房间的会话',
      contextCardNoLocal: '本机还没有会话加入这个房间，先在成员页拉一个进来。',
      contextCardGoal: '目标',
      contextCardDecisions: '已确认决策',
      contextCardQuestions: '待澄清问题',
      contextCardReferences: '引用',
      contextCardAddItem: '添加一条',
      contextCardRemoveItem: '移除',
      contextCardConfirm: '确认分享到房间',
      contextCardConfirming: '分享中…',
      contextCardShared: '上下文卡已分享到房间',
      contextCardDiscard: '丢弃草稿',
      contextCardDiscarded: '草稿已丢弃',
      contextCardFrom: '来自本地会话',
      contextCardPendingBadge: '待确认卡',
      contextCardRefresh: '刷新草稿',
    };

    const COPY_EN = {
      title: 'LAN Mesh',
      self: 'This node',
      peers: 'Peers online',
      noPeers:
        'No other node has answered yet. Make sure DSH is running on the other machine and both are on the same subnet.',
      inbox: 'Inbox',
      noMessages: 'Nothing received yet.',
      target: 'Send to',
      targetHint: 'node name, node id, or * for everyone',
      message: 'Message',
      messageHint: 'What the other agent should do',
      send: 'Send',
      sending: 'Sending…',
      sent: 'Sent',
      markRead: 'Mark all read',
      openRoom: 'Open room',
      refresh: 'Refresh',
      unread: 'unread',
      port: 'port',
      secured: 'Passcode on',
      open: 'Open mode: any device on this network can deliver',
      openHint: 'No shared secret (clusterSecret) is set. Set one before collaborating outside a trusted LAN.',
      securedHint: 'Unpaired devices must meet allowlist rules and use the shared secret.',
      pairingRequired: 'Pairing required',
      pairingPairedCount: 'paired',
      pairingPendingCount: 'awaiting confirmation',
      pairingDevicesUnit: 'device(s)',
      pairingRequiredHint: 'Only paired or allowlisted devices can deliver. Manage pairing in Network overview.',
      pairingPendingHint: 'A device asked to pair with this one; confirm it in the network overview.',
      from: 'from',
      to: 'to',
      error: 'Failed',
      empty: 'Fill in a target and a message',
      identity: 'This node',
      you: 'Your session',
      me: 'me',
      noSession: 'no session picked',
      selfOption: 'Me (this human)',
      myRooms: 'My rooms',
      noMineRooms: 'Not in a room yet.',
      // pending notifications (reserved notify extension point)
      notifyTitle: 'Notifications to confirm',
      notifyHint: 'Several local channels found — pick one before sending:',
      notifySend: 'Send',
      notifyDismiss: 'Dismiss',
      notifySent: 'Notified',
      joinable: 'Rooms you can join',
      noLeader: 'no leader yet',
      join: 'Join',
      joining: 'Joining…',
      joined: 'Joined',
      alreadyMember: 'You are already a member of this room',
      createRoom: 'New room',
      roomName: 'Room name',
      roomNameHint: 'e.g. website redesign',
      roomTopic: 'Goal',
      roomTopicHint: 'One line on what this project is for',
      create: 'Create',
      creating: 'Creating…',
      created: 'Created',
      noRoomSelected: 'Pick a room on the left, or start a new project.',
      needRoomName: 'Enter a room name',
      memberCount: 'members',
      roleLeader: 'leader',
      rename: 'Rename',
      renameHint: 'New room name',
      renaming: 'Saving…',
      renamed: 'Renamed',
      leave: 'Leave room',
      leaving: 'Leaving…',
      openSession: 'Open session',
      kick: 'Kick',
      kicking: 'Kicking…',
      kicked: 'Kicked',
      kickHint: 'Remove this member from the room',
      mentionAll: 'everyone',
      noChat: 'Nothing said in this room yet.',
      sayHint: 'Say something; @name marks who it is for',
      sayAction: 'Send',
      saying: 'Sending…',
      mentions: 'Mention',
      needMessage: 'Enter a message',
      loading: 'Loading…',
      detailUnavailable: 'The room detail is unavailable right now.',
      deliverFailed: 'Remote delivery failed',
      tasksLabel: 'Tasks',
      noTasks: 'No tasks yet. The leader can split the work into tasks for members.',
      expand: 'Expand',
      collapse: 'Collapse',
      save: 'Save',
      assign: 'Assign a task',
      assignee: 'Assign to',
      taskTitleHint: 'One line saying what has to be done',
      taskDetailHint: 'Optional: acceptance criteria, files',
      assignAction: 'Assign',
      assigning: 'Assigning…',
      assigned: 'Task assigned',
      needTaskTitle: 'Enter a task title',
      quickTaskLabel: 'Mark as task',
      quickTaskLeaderOnly: 'Only the leader can assign tasks',
      taskFailed: 'Failed to create task',
      // file sharing
      attachFile: 'Attach file',
      fileTooLarge: 'Attachments exceed the current Host limits',
      attachmentUploading: 'Uploading…',
      attachmentReady: 'Ready',
      attachmentRetry: 'Retry',
      attachmentUnavailable: 'Attachment unavailable',
      attachmentDirectory: 'Directories are not supported',
      attachmentLimitsMissing: 'Attachment limits unavailable; refresh and retry',
      fileName: 'File name',
      fileSize: 'Size',
      download: 'Download',
      removeFile: 'Remove',
      invite: 'Invite into room',
      inviteHint: 'Pull a session from this node into the room',
      inviteAction: 'Invite',
      inviteNone: 'Select a session to invite',
      inviteEmpty: 'No session on this node to invite',
      invited: 'Invited',
      inviteForbidden: 'Only room members can invite a session',
      // room skill references
      skill: 'Skills',
      skillPicker: 'Insert a skill reference',
      skillHint: 'Reference one of this node’s skills — a hint, never an install or a run',
      skillSearch: 'Search skills',
      skillNone: 'No matching skill',
      skillUnavailable: 'This node’s skill catalogue is unavailable',
      skillMenuEmpty: 'This node has no skills to reference',
      skillSelected: 'Referenced',
      skillRemove: 'Remove reference',
      skillMissing: 'Not installed on this node',
      skillNamesake: 'This node has a skill by that name, not necessarily this one',
      skillSourceOf: 'from',
      skillRefsLabel: 'Referenced skills',
      skillRefsAria: 'Skills referenced by this message',
      skillPlain: 'Plain text, not a skill reference',
      agents: 'Agents',
      agentsLocal: 'Agents on this node',
      agentsRemote: 'Agents on other machines',
      agentsEmpty: 'No session on this node yet.',
      agentsRemoteEmpty: 'No other node on the LAN is advertising agents.',
      agentsLive: 'running',
      agentsStored: 'stored',
      agentsDialled: 'dialled',
      agentsImport: 'Bring in',
      agentsDial: 'Dial',
      agentsCreate: 'New agent in a workspace',
      agentsCwdHint: 'Absolute directory, e.g. C:\\work\\my-project',
      agentsCreateAction: 'Create',
      agentsCreating: 'Creating…',
      agentsImported: 'Brought in',
      agentsCreated: 'Created',
      agentsDialed: 'Dialled',
      agentsNeedCwd: 'Enter an absolute directory',
      agentsNeedText: 'Write the first instruction in the Message box first',
      agentsWorkspace: 'Workspace',
      agentsWorkspaceHint: 'Pick an existing workspace',
      agentsTitle: 'Session title',
      agentsTitleHint: 'e.g. frontend pairing',
      agentsNeedWorkspace: 'Pick a workspace first',
      agentsNeedTitle: 'Give this session a title',
      nickname: 'Nickname',
      nicknameHint: 'What you call it',
      nicknameSelf: 'Your name',
      nicknameSelfHint: 'What the room shows for you',
      nicknameSaved: 'Saved',
      // navigation (v0.2.0)
      navRooms: 'My rooms',
      navInbox: 'Inbox',
      navNetwork: 'Network',
      navManage: 'Manage and diagnose',
      projectSearch: 'Search joined projects',
      projectSearchEmpty: 'No matching projects',
      sidebarUnavailable: 'This host cannot toggle the sidebar; use the workspace switcher.',
      navigationLabels: {
        back: 'Back to conversation',
        backHint: 'Return to native DSH conversation',
        toggle: 'Toggle navigation sidebar',
        nav: 'Navigation',
        switch: 'Switch workspace or project',
        workspaces: 'Workspaces',
        projects: 'My projects',
        archived: 'Archived',
        network: 'Network',
        inbox: 'Inbox',
        board: 'Tasks',
        manage: 'Manage and diagnose',
        rooms: 'Projects',
        agents: 'Sessions',
      },
      surfaceLabels: {
        loading: 'Loading collaboration data…',
        failed: 'Cannot read local collaboration data',
        stale: 'Read failed; showing the last successful snapshot',
        hint: 'Messages and projects have not been cleared. Check the local service or retry.',
        retry: 'Retry',
      },
      networkLabels: {
        title: 'Network',
        refresh: 'Refresh',
        intro: 'This node and recently discovered peers. Links between remote peers are not inferred.',
        local: 'This node',
        peer: 'Discovery record',
        unknown: 'Unverified',
        sessions: 'Catalogue sessions',
        running: 'Local running',
        identity: 'Node ID',
        empty: 'No other devices discovered. Check DSH and the plugin on the other machine.',
        time: 'seconds since observation',
        stale: 'Historical snapshot; current state unverified',
        permissions: 'Peer visibility, session presence and dispatch permission are separate facts.',
        pairPaired: 'Paired',
        pairPendingIn: 'Awaiting your confirmation',
        pairPendingOut: 'Awaiting their confirmation',
        pairUnpaired: 'Not paired',
        pairTrusted: 'Trusted',
        pairBannerTitle: 'A device asked to pair with this one. It can deliver only after you confirm:',
        pairAccept: 'Accept pairing',
        pairReject: 'Reject',
        pairReview: 'Review',
        pairModeLabel: 'Device pairing mode',
        pairModeRequired: 'Pairing required',
        allowlistRule: 'Unpaired devices must be on the allowlist',
        secretAlso: ' and use the shared secret',
        pairedOnly: 'Only paired devices can deliver',
        secretOnly: 'Unpaired devices need the shared secret',
        openDelivery: 'Any device on the subnet can deliver',
        pairModeOpenShort: 'Open mode',
        pairPairedCount: 'Paired',
        pairDevicesUnit: 'device(s)',
        pairSwitchOpen: 'Switch to open mode',
        pairSwitchRequired: 'Switch to pairing-required',
        pairSwitchOpenHint: 'Pairing becomes optional. The allowlist and shared secret still apply. Without either, any device on the subnet can deliver. Continue?',
        pairSwitchRequiredHint: 'In pairing-required mode, unpaired devices outside the trust list are refused. Paired devices keep working. Switch anyway?',
        pairStatusLabel: 'Pairing',
        pairRequest: 'Request pairing',
        pairRevoke: 'Remove pairing',
        pairCancelRequest: 'Cancel request',
        pairWaitingHint: 'Pairing request sent; waiting for the other person to confirm in their network overview.',
        pairTrustedHint: 'This device is in the trustedPeers list and can deliver already; pairing additionally binds it to a device secret.',
        pairRequestHint: 'Request pairing with this device? Pair for the first time on a trusted network: the pair secret is sent in plaintext once, and delivery starts only after they confirm.',
        pairAcceptHint: 'Check the node ID with the other person. Pairing allows this device to deliver messages. Continue?',
        pairRejectHint: 'Reject or cancel the pairing request with this device?',
        pairRevokeHint: 'Remove pairing? Open mode or the allowlist may still allow delivery.',
        pairConfirm: 'Confirm',
        pairCancel: 'Cancel',
        pairWorking: 'Working…',
      },
      managementLabels: {
        report: 'Local workspace reclamation',
        read: 'View report',
        reload: 'Refresh',
        loading: 'Loading…',
        empty: 'No records available for this host.',
        failed: 'Could not read report. Try again.',
        title: 'Manage and diagnose',
        intro: 'Local identity and published configuration flags.',
        node: 'Node ID',
        name: 'Device name',
        ui: 'UI version',
        host: 'Host version',
        secret: 'Cluster secret',
        autoWake: 'Automatic wake',
        configured: 'Configured',
        notConfigured: 'Not configured',
        enabled: 'Enabled',
        disabled: 'Disabled',
        unknown: 'Unknown',
        agents: 'Manage sessions',
        diagnostics: 'Diagnostic guidance',
        diagnosticHint:
          'Read-only reports are generated locally. This page does not run system commands; unchecked states are not healthy.',
        nickname: 'Click the identity at the bottom of the sidebar to edit its display name.',
      },
      navBoard: 'Task board',
      navBack: '← Back',
      // takeover sidebar (v0.3.0)
      conversation: 'Chat',
      exitHint: 'Back to the conversation',
      returnNative: 'Back to conversation',
      versionLabels: {
        versions: 'Identity and versions',
        ui: 'UI',
        host: 'Host',
        unknown: 'Unknown version',
        node: 'Node',
        mismatch: 'Version mismatch; reload the plugin and UI',
      },
      projects: 'Projects',
      joinableShort: 'Joinable',
      discoverProjects: 'Discover projects',
      projectActions: 'Project actions',
      discoverLabels: {
        title: 'Discover projects',
        close: 'Close',
        search: 'Search project, device or Room ID',
        leader: 'Leader',
        unknownLeader: 'Unknown leader',
        unknownDevice: 'Unknown device',
        empty: 'No matching projects available to join',
        join: 'Join',
        joining: 'Joining…',
        hint: 'Check the leader device and Room ID for namesake projects. Existing room authorization still applies.',
        emptySteps: [
          'Open DSH on the other machine and enable this plugin.',
          'Put both machines on the same LAN (same subnet).',
          'Once they create a project, reopen Discover projects from the sidebar.',
        ],
      },
      noAgentsRail: 'No agent yet',
      sessionUnavailable: 'Could not open that session',
      inboxHint: 'Activity from your conversations and projects lands here',
      boardHint: 'Tasks handed to members across every project',
      agentsHint: 'Sessions kept on this node, and sessions pulled into a project.',
      agentsResident: 'resident',
      agentsInRoomsUnit: 'projects',
      emptyInboxTitle: 'Inbox is empty',
      emptyBoard: 'No tasks yet. The leader of a room can split the work into tasks for members.',
      boardAcross: 'Tasks across all rooms',
      boardNoRooms: 'Not in any room yet, so there are no tasks to summarise.',
      // shared documents (M4)
      chatTab: 'Chat',
      docsTab: 'Docs',
      docList: 'Shared documents',
      docEmpty: 'This room has no shared documents yet.',
      docLoading: 'Loading documents…',
      docUnavailable: 'Documents are unavailable right now',
      docNew: 'New document',
      docNewTitle: 'Document title',
      docNewTitleHint: 'e.g. interface notes',
      docNewContent: 'Initial body',
      docNewMessage: 'Commit message',
      docNewCreate: 'Create',
      docCreating: 'Creating…',
      docCreated: 'Created',
      docNeedTitle: 'Enter a document title',
      docHead: 'Head',
      docAuthor: 'Author',
      docUpdated: 'Updated',
      docConflicts: 'Open conflicts',
      docTask: 'Task',
      docReadTab: 'Read',
      docEditTab: 'Edit',
      docDiffTab: 'Diff',
      docHistoryTab: 'History',
      docSave: 'Submit change',
      docSaving: 'Submitting…',
      docSaved: 'Submitted',
      docConflictFound: 'This change conflicts with the head revision; resolve it first',
      docPending: 'Proposal recorded, waiting for confirmation',
      docDiffEmpty: 'No difference from the head revision',
      docDiffTitle: 'Diff against the head revision',
      docBaseline: 'Base from line',
      docBaselineUnit: '',
      docLineUnit: 'lines',
      docCurrent: 'Head revision',
      docProposed: 'My proposal',
      docHunk: 'Conflict hunk',
      docResolution: 'Resolved body',
      docResolve: 'Submit resolution',
      docResolving: 'Submitting…',
      docResolved: 'Resolution submitted',
      docConfirm: 'Confirm onto head',
      docConfirming: 'Confirming…',
      docConfirmed: 'Confirmed',
      docConfirmStale: 'The server no longer allows confirmation; refreshed to the latest revision',
      docHistoryEmpty: 'No history yet.',
      docHistoryMore: 'Load more',
      docRevision: 'Revision',
      docEvent: 'Event',
      docReadOnly: 'History is read-only; old revisions are never rewritten',
      docCopy: 'Copy into a new proposal',
      docCopied: 'Copied into the editor',
      docRenamed: 'Title updated',
      docRenameDoc: 'Rename',
      docArchived: 'Archived',
      docArchive: 'Archive',
      docSource: 'Source',
      // context cards (local draft, human-confirmed sharing)
      contextCardTitle: 'Context cards awaiting confirmation',
      contextCardHint: 'Drafts from local sessions stay on this machine; only your confirmation shares one as a room document pinned by an announcement.',
      contextCardEmpty: 'No context cards awaiting confirmation.',
      contextCardRequest: 'Request a context card',
      contextCardRequesting: 'Requesting…',
      contextCardRequested: 'Requested; waiting for that session to draft its card…',
      contextCardWaiting: 'Waiting',
      contextCardPickSession: 'Pick a local session in this room',
      contextCardNoLocal: 'No local session has joined this room yet; pull one in from the members tab first.',
      contextCardGoal: 'Goal',
      contextCardDecisions: 'Confirmed decisions',
      contextCardQuestions: 'Open questions',
      contextCardReferences: 'References',
      contextCardAddItem: 'Add one',
      contextCardRemoveItem: 'Remove',
      contextCardConfirm: 'Confirm and share to room',
      contextCardConfirming: 'Sharing…',
      contextCardShared: 'Context card shared to the room',
      contextCardDiscard: 'Discard draft',
      contextCardDiscarded: 'Draft discarded',
      contextCardFrom: 'From local session',
      contextCardPendingBadge: 'cards pending',
      contextCardRefresh: 'Refresh drafts',
    };

    /**
     * Resolves against the live document language on every read, so a panel that
     * mounted before the locale service set `lang` still switches to Chinese.
     */
    const pick = (zhTable: any, enTable: any) =>
      new Proxy({}, { get: (_target: any, key: string) => (prefersChinese() ? zhTable : enTable)[key] });
    const COPY = pick(COPY_ZH, COPY_EN);

    /** Task statuses in progression order; the wire values come from lib/rooms.mjs. */
    const STATUS_ORDER = ['open', 'doing', 'blocked', 'done'];
    /** Human words for each status. */
    const STATUS_LABELS = pick(
      { open: '待开始', doing: '进行中', blocked: '受阻', done: '已完成' },
      { open: 'open', doing: 'doing', blocked: 'blocked', done: 'done' },
    );
    /** Theme-token backed colour per status. */
    const STATUS_CLASS: MeshRecord = {
      open: 'lm-status lm-statusOpen',
      doing: 'lm-status lm-statusDoing',
      blocked: 'lm-status lm-statusBlocked',
      done: 'lm-status lm-statusDone',
    };

    /* @ux-shell:center-model:start */
    /* @ux-shell:center-model:end */
    /* @ux-shell:center:start */
    /* @ux-shell:center:end */
    /* @ux-shell:digest-model:start */
    /* @ux-shell:digest-model:end */
    /* @ux-shell:digest:start */
    /* @ux-shell:digest:end */

    /* @ux-shell:model:start */
    /* @ux-shell:model:end */
    /* @ux-shell:components:start */
    /* @ux-shell:components:end */

    /* @ux-shell:project-model:start */
    /* @ux-shell:project-model:end */
    /* @ux-shell:discovery:start */
    /* @ux-shell:discovery:end */
    /* @ux-shell:workspace-model:start */
    /* @ux-shell:workspace-model:end */
    /* @ux-shell:workspace-components:start */
    /* @ux-shell:workspace-components:end */
    /* @ux-shell:workspace-nav-model:start */
    /* @ux-shell:workspace-nav-model:end */
    /* @ux-shell:workspace-nav:start */
    /* @ux-shell:workspace-nav:end */
    /* @ux-shell:composer-drafts:start */
    /* @ux-shell:composer-drafts:end */
    const roomComposerDrafts = createRoomComposerDrafts();
    const STYLE_ID = 'dsh-lan-mesh-styles';
    /** The session id the backend reserves for "me, the human". */
    const HUMAN_SESSION_ID = 'human';
    const CSS = `
/* @ux-shell:center-styles:start */
    /* @ux-shell:center-styles:end */
/* @ux-shell:digest-styles:start */
    /* @ux-shell:digest-styles:end */
/* @ux-shell:styles:start */
    /* @ux-shell:styles:end */
/* @ux-shell:project-styles:start */
    /* @ux-shell:project-styles:end */
/* @ux-shell:workspace-styles:start */
    /* @ux-shell:workspace-styles:end */
/* @ux-shell:workspace-nav-styles:start */
    /* @ux-shell:workspace-nav-styles:end */
/* @ux-shell:message-styles:start */
    /* @ux-shell:message-styles:end */
/* @ux-shell:inbox-styles:start */
    /* @ux-shell:inbox-styles:end */
/* @ux-shell:network-styles:start */
    /* @ux-shell:network-styles:end */
/* @ux-shell:task-board-styles:start */
    /* @ux-shell:task-board-styles:end */
/* @ux-shell:owner-plan-styles:start */
    /* @ux-shell:owner-plan-styles:end */
/* @ux-shell:owner-result-styles:start */
    /* @ux-shell:owner-result-styles:end */
.lm-panel{display:flex;width:100%;height:100%;min-height:0;min-width:0;overflow:hidden;box-sizing:border-box;color:var(--dsw-alias-label-primary);font-size:13px;background:var(--dsw-alias-bg-base)}
/* Design refresh tokens: one radius/shadow/motion scale for every surface.
   All values are theme-agnostic (they only shape, never color), so light and
   dark themes stay driven by the host's --dsw-alias-* palette. */
.lm-panel{--lmr-radius-sm:8px;--lmr-radius-md:10px;--lmr-radius-lg:14px;--lmr-radius-pill:999px;
  --lmr-shadow-card:0 1px 2px rgba(0,0,0,.04),0 2px 8px rgba(0,0,0,.04);
  --lmr-shadow-pop:0 6px 20px rgba(0,0,0,.14);
  --lmr-shadow-primary:0 1px 3px color-mix(in srgb,var(--dsw-alias-brand-primary) 40%,transparent);
  --lmr-raise:border-color .15s ease,background-color .15s ease,box-shadow .15s ease}
.lm-panel ::-webkit-scrollbar{width:9px;height:9px}
.lm-panel ::-webkit-scrollbar-thumb{background:color-mix(in srgb,var(--dsw-alias-label-secondary) 28%,transparent);border-radius:999px;border:2px solid transparent;background-clip:padding-box}
.lm-panel ::-webkit-scrollbar-thumb:hover{background:color-mix(in srgb,var(--dsw-alias-label-secondary) 48%,transparent);border:2px solid transparent;background-clip:padding-box}
.lm-panel ::-webkit-scrollbar-track{background:transparent}
.lm-panel ::-webkit-scrollbar-corner{background:transparent}
@media(prefers-reduced-motion:reduce){.lm-panel *,.lm-panel *::before,.lm-panel *::after{transition:none!important;animation-duration:0s!important}}
/* Keyboard focus fallback: :where keeps specificity at zero, so components
   that draw their own focus ring (tabs, inputs) keep winning. */
.lm-panel :where(button:focus-visible){outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.lm-panel :where([aria-busy='true']){cursor:progress}
/* lanmesh mode takes the shell's New Session button and global panel rail off
   the left column, the same contract dsh-agent-team uses with
   html[data-agent-team-mode='team']: those two address the profile rather
   than the mesh, and the rail's own "对话" row is the way back. Both key off
   the html attribute this client owns, never a localized label. */
html[data-lan-mesh-mode='lanmesh'] button[class*='newSession'],
html[data-lan-mesh-mode='lanmesh'] nav[class*='panelList']{display:none}
/* The sidebar entry is a bare icon inside the shell's own row: the shell draws
   the row chrome, so the button must not add a browser-default box. */
.lm-panelHandle{display:inline-flex;align-items:center;justify-content:center;gap:0;border:0;background:transparent;padding:0;margin:0;color:inherit;cursor:pointer}
/* The overlay layer itself is pointer-events:none — children must opt in. */
.lm-railOverlay{position:absolute;left:0;top:0;bottom:0;width:300px;pointer-events:auto;z-index:20;overflow:hidden;background:var(--dsw-alias-bg-base);border-right:1px solid var(--dsw-alias-border-l1)}
.lm-rail{width:100%;flex:1;min-width:0;min-height:0;display:flex;flex-direction:column;gap:8px;box-sizing:border-box;padding:12px;overflow:auto;background:transparent}
.lm-ident{display:flex;flex-direction:column;gap:2px;padding-bottom:8px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.lm-identName{font-weight:600}
.lm-clickable{cursor:pointer;transition:opacity .15s ease}
.lm-clickable:hover{opacity:.8}
.lm-identMeta{color:var(--dsw-alias-label-secondary);font-size:11px;word-break:break-all}
.lm-railTitle{display:flex;align-items:center;gap:6px;margin-top:4px;font-size:11px;font-weight:600;letter-spacing:.04em;color:var(--dsw-alias-label-secondary)}
.lm-nav{display:flex;flex-direction:column;gap:2px;padding:4px 0 8px}
.lm-navGroup{font-size:11px;font-weight:600;letter-spacing:.04em;color:var(--dsw-alias-label-secondary);padding:10px 10px 3px}
.lm-navGroup:first-child{padding-top:2px}
.lm-navBtn{display:flex;align-items:center;gap:8px;border:0;background:none;cursor:pointer;color:var(--dsw-alias-label-primary);font-size:13px;padding:7px 10px;border-radius:8px;text-align:left;white-space:nowrap;flex-shrink:0;transition:all .12s ease}
.lm-navBtn:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary) 6%,var(--dsw-alias-bg-base))}
.lm-navBtn:active{background:color-mix(in srgb,var(--dsw-alias-label-primary) 12%,var(--dsw-alias-bg-base));transform:translateY(.5px)}
.lm-navBtn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.lm-navBtnActive{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-brand-primary);font-weight:600;box-shadow:inset 2px 0 0 var(--dsw-alias-brand-primary)}
.lm-navCount{margin-left:auto;font-size:11px;color:var(--dsw-alias-label-secondary);min-width:18px;text-align:center;padding:0 4px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);line-height:16px}
.lm-backBtn{border:0;background:none;cursor:pointer;color:var(--dsw-alias-label-secondary);font-size:12px;padding:2px 6px;border-radius:6px;text-align:left}
.lm-backBtn:hover{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}
.lm-railList{display:flex;flex-direction:column;gap:2px}
.lm-railIdent{margin-top:auto;padding-top:8px;border-top:1px solid var(--dsw-alias-border-l1);border-bottom:0}
.lm-railEmpty{font-size:12px;padding:2px 4px}
/* Collapsed host sidebar: the rail lives in the native sidebar.workspaces
   slot, so its width follows the host column, not the viewport. The wrapper
   is the container-query anchor; at icon-rail widths labels hide behind
   first-character glyphs instead of being squeezed one character per line,
   and at every width rail text truncates with an ellipsis rather than
   wrapping vertically. */
.lm-railWrap{container-type:inline-size;container-name:lm-rail;flex:1;width:100%;height:100%;max-height:100%;min-width:0;min-height:0;display:flex;flex-direction:column}
.lm-navGlyph{display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;flex:none;color:var(--dsw-alias-label-secondary)}
.lm-navBtn:hover .lm-navGlyph,.lm-navBtnActive .lm-navGlyph{color:currentColor}
.lm-navIcon{width:16px;height:16px;display:block}
.lm-sectionIcon{width:13px;height:13px;display:block;flex:none}
.lm-identDot{display:none}
.lm-rail .lm-navLabel,.lm-rail .lm-navGroup,.lm-rail .lm-sectionHead>span,.lm-rail .lm-brandTitle,.lm-rail .lm-returnLabel,.lm-rail .lm-archivedToggle,.lm-rail .lm-railEmpty,.lm-rail .lm-identName,.lm-rail .lm-identMeta,.lm-rail .lm-note{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;max-width:100%}
.lm-rail .lm-navLabel{flex:1}
.lm-rail .lm-identMeta{word-break:normal}
@container lm-rail (max-width:120px){
.lm-rail{padding:10px 6px;gap:6px;overflow-x:hidden}
.lm-rail .lm-workbenchHeader{padding:0}
.lm-rail .lm-workbenchHeader .lm-workbenchReturn{justify-content:center;margin-bottom:0;padding:8px 2px}
.lm-rail .lm-returnLabel,.lm-rail .lm-brand,.lm-rail .lm-versionDetails,.lm-rail .lm-versionMismatch,.lm-rail .lm-navGroup,.lm-rail .lm-navLabel,.lm-rail .lm-railSection:not(.lm-notify){display:none}
.lm-rail .lm-nav{padding:2px 0;gap:4px}
.lm-rail .lm-navBtn{position:relative;justify-content:center;padding:6px 2px;min-height:40px}
.lm-rail .lm-navGlyph{display:inline-grid;place-items:center;width:28px;height:28px;border-radius:8px;background:var(--dsw-alias-bg-layer-2);flex:none}
.lm-rail .lm-navIcon{width:18px;height:18px}
.lm-rail .lm-navBtnActive .lm-navGlyph{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 16%,var(--dsw-alias-bg-layer-2))}
.lm-rail .lm-navCount{position:absolute;top:2px;right:2px;margin:0;min-width:14px;padding:0 3px;font-size:10px;line-height:14px}
.lm-rail .lm-note{text-align:center}
.lm-rail .lm-notify{padding:6px 4px}
.lm-rail .lm-notifyText,.lm-rail .lm-notifyHint,.lm-rail .lm-notify .lm-sectionHead,.lm-rail .lm-notifyChannel,.lm-rail .lm-notifyDismiss{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lm-rail .lm-railIdent{align-items:center;padding-top:10px}
.lm-rail .lm-railIdent>.lm-muted,.lm-rail .lm-identName,.lm-rail .lm-identMeta,.lm-rail .lm-nickRow{display:none}
.lm-rail .lm-identDot{display:block;width:10px;height:10px;border-radius:50%;background:var(--dsw-alias-state-success-primary,var(--dsw-alias-brand-primary));flex:none}
.lm-rail .lm-identDotOpen{background:var(--dsw-alias-state-warning-primary,var(--dsw-alias-state-error-primary))}
}
.lm-notify{gap:6px;padding:8px 6px;border:1px solid var(--dsw-alias-state-warn);border-radius:8px;background:var(--dsw-alias-bg-layer-1)}
.lm-notifyItem{display:flex;flex-direction:column;gap:4px;padding:4px 0;border-top:1px solid var(--dsw-alias-border-l1)}
.lm-notifyItem:first-of-type{border-top:0}
.lm-notifyText{font-size:12px;line-height:1.5;white-space:pre-wrap;word-break:break-word}
.lm-notifyHint{font-size:11px}
.lm-notifyChannel{text-align:left}
.lm-notifyDismiss{align-self:flex-start;color:var(--dsw-alias-label-secondary)}
.lm-brand{display:flex;align-items:baseline;gap:8px;padding:2px 2px 8px}
.lm-brandTitle{font-size:14px;font-weight:700}
.lm-brandMeta{font-size:11px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lm-conversation{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);justify-content:center;margin-bottom:4px}
.lm-railSection{display:flex;flex-direction:column;gap:4px}
.lm-sectionAdd{margin-left:auto;border:0;background:none;color:var(--dsw-alias-label-secondary);font:inherit;font-size:14px;line-height:1;cursor:pointer;padding:1px 6px;border-radius:6px}
.lm-sectionAdd:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-brand-primary)}
.lm-sectionAdd:disabled{opacity:.4;cursor:default}
.lm-agentRow{padding:5px 9px}
.lm-agentSpinner{display:inline-block;flex:0 0 auto;width:10px;height:10px;border:1.5px solid var(--dsw-alias-border-l1);border-top-color:var(--dsw-alias-brand-primary);border-radius:50%;animation:lm-agent-spin .8s linear infinite}
@keyframes lm-agent-spin{to{transform:rotate(360deg)}}
.lm-agentName{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lm-agentMeta{font-size:11px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.lm-main{flex:1;min-width:0;display:flex;flex-direction:column;min-height:0;background:var(--dsw-alias-bg-base)}
.lm-roomPane{display:flex;flex-direction:column;flex:1;min-height:0}
.lm-roomHead{display:flex;flex-direction:column;gap:6px;padding:12px 16px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.lm-roomTitleRow{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}
.lm-roomTitle{font-size:15px;font-weight:600}
.lm-roomTopicText{color:var(--dsw-alias-label-secondary);font-size:12px}
.lm-roomHeadBtns{display:flex;gap:6px;margin-left:auto}
.lm-memberRow{display:flex;flex-wrap:wrap;gap:6px}
.lm-memberPanel{border-top:1px solid var(--dsw-alias-border-l1);border-bottom:1px solid var(--dsw-alias-border-l1);padding:8px 0;margin:4px 0;display:flex;flex-direction:column;gap:8px}
.lm-memberChip{display:inline-flex;align-items:center;gap:5px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;padding:2px 8px;font-size:12px;background:var(--dsw-alias-bg-layer-1)}
.lm-memberChipSelf{border-color:var(--dsw-alias-brand-primary)}
.lm-inviteRow{display:flex;align-items:center;gap:6px;padding-top:8px;font-size:12px}
.lm-leaderTag{color:var(--dsw-alias-brand-primary);font-size:10px;font-weight:600}
.lm-mdot{width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-state-success-primary)}
.lm-mdotIdle{background:var(--dsw-alias-state-idle-primary)}
.lm-openSession{padding:0 6px;font-size:10px;border-radius:6px;line-height:16px}
.lm-kickBtn{padding:0 6px;font-size:10px;border-radius:6px;line-height:16px;border-color:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary);margin-left:2px}
.lm-nickBtn{padding:0 4px;font-size:10px;border-radius:6px;line-height:14px;border:0;background:none;color:var(--dsw-alias-label-secondary);cursor:pointer}
.lm-nickBtn:hover{color:var(--dsw-alias-brand-primary)}
.lm-nickEdit{padding:6px 0 0}
.lm-nickRow{display:flex;align-items:center;gap:6px;margin-top:2px}
.lm-inputSmall{padding:2px 6px;font-size:11px}
.lm-tasksWrap{border-bottom:1px solid var(--dsw-alias-border-l1);padding:8px 16px;max-height:42%;overflow:auto;flex:0 0 auto}
.lm-sectionHead{display:flex;align-items:center;gap:8px;width:100%;padding:0;border:0;background:none;font:inherit;font-size:11px;font-weight:600;letter-spacing:.04em;color:var(--dsw-alias-label-secondary);cursor:pointer}
.lm-taskList{display:flex;flex-direction:column;gap:6px;margin-top:8px}
.lm-taskFocusBar{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-2);font-size:12px;color:var(--dsw-alias-label-secondary)}
.lm-chat{flex:1;min-height:0;display:flex;flex-direction:column;gap:14px;padding:14px 18px;overflow:auto}
.lm-bubbleRow{display:flex;flex-direction:column;gap:4px;max-width:78%;align-self:flex-start;align-items:flex-start}
.lm-bubbleRowMine{align-self:flex-end;align-items:flex-end}
.lm-bubbleMeta{font-size:12px;color:var(--dsw-alias-label-secondary);padding:0 2px}
.lm-bubbleWho{font-weight:700;font-size:13px;color:var(--dsw-alias-label-primary)}
.lm-bubbleWhoHuman{color:var(--dsw-alias-brand-primary)}
.lm-bubbleWhoAgent{color:var(--dsw-alias-state-success-primary)}
.lm-bubbleWhen{font-weight:400;color:var(--dsw-alias-label-secondary)}
.lm-bubble{padding:9px 13px;border-radius:var(--lmr-radius-lg,14px);background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);word-break:break-word;font-size:13px;line-height:1.6;max-width:100%;overflow-x:auto;box-shadow:var(--lmr-shadow-card)}
.lm-bubbleRowMine .lm-bubble{border-bottom-right-radius:4px}
.lm-bubbleRow:not(.lm-bubbleRowMine) .lm-bubble{border-bottom-left-radius:4px}
/* The pane sits close to layer-1/2, so each speaker kind gets a tint that is
   unmistakable: people read blue, agents read green, system notices stay grey.
   A message synced from another machine keeps its speaker's tint. */
.lm-bubbleHuman{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 14%,var(--dsw-alias-bg-layer-1));border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 35%,var(--dsw-alias-border-l1))}
.lm-bubbleAgent{background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 14%,var(--dsw-alias-bg-layer-1));border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 35%,var(--dsw-alias-border-l1))}
.lm-bubbleSystem{background:var(--dsw-alias-bg-layer-2);border-color:var(--dsw-alias-border-l2)}
.lm-bubbleMine{border-color:var(--dsw-alias-brand-primary)}
.lm-bubblePlain{white-space:pre-wrap}
.lm-messageDevice{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.lm-bubbleMeta{position:relative}
.lm-messageCopy{opacity:0;transition:opacity .15s}
.lm-bubbleRow:hover .lm-messageCopy,.lm-bubbleRow:focus-within .lm-messageCopy{opacity:1}
@media (hover:none){.lm-messageCopy{opacity:1}}
.lm-identOpen{color:var(--dsw-alias-state-warning-primary,var(--dsw-alias-state-error-primary));font-weight:600}
.lm-composer{border:0;margin:0;min-width:0;display:flex;flex-direction:column;align-items:center;padding:0 16px 12px}
/* Composer card, matching dsh-agent-team's composer.module.css: the shell's
   input fill, a hairline drawn by the elevation stroke rather than a border,
   22px radius, and a 780px cap so a wide panel keeps a readable line length. */
.lm-composerCard{position:relative;display:flex;flex-direction:column;gap:6px;width:100%;max-width:780px;box-sizing:border-box;padding:10px 0 0;border:0;border-radius:var(--dsw-radius-panel,22px);background:var(--dsw-specific-input-major,var(--dsw-alias-bg-layer-1));box-shadow:var(--dsw-elevation-soft);container-type:inline-size}
.lm-composerInput{display:block;width:100%;box-sizing:border-box;min-height:28px;max-height:336px;padding:4px 12px 0 16px;border:0;outline:0;resize:none;overflow-y:auto;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:15px;line-height:24px;white-space:pre-wrap;overflow-wrap:anywhere}
.lm-composerInput::placeholder{color:var(--dsw-alias-label-tertiary)}
.lm-composerToolbar{display:flex;align-items:center;flex-wrap:wrap;gap:12px;min-height:34px;padding:2px 8px 6px}
.lm-attachBtn{display:grid;place-items:center;flex:none;width:28px;height:28px;border:0;border-radius:999px;background:var(--dsw-specific-selector,var(--dsw-alias-bg-layer-2));color:var(--dsw-alias-label-primary);font-size:14px;cursor:pointer}
.lm-attachBtn:hover{background:var(--dsw-alias-interactive-bg-hover)}
.lm-attachBtn .lm-fileInput{display:none}
.lm-taskPill{display:inline-flex;align-items:center;gap:4px;height:28px;padding:0 10px 0 8px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;font-weight:500;line-height:20px;cursor:pointer}
.lm-taskPill:hover{background:var(--dsw-alias-interactive-bg-hover)}
.lm-taskPillOn,.lm-taskPillOn:hover{background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary));color:var(--dsw-alias-label-primary-foreground,var(--dsw-alias-bg-base))}
.lm-sendBtn{display:inline-flex;align-items:center;justify-content:center;flex:none;width:34px;height:34px;margin-left:auto;padding:0;border:0;border-radius:999px;background:var(--dsw-alias-button-info-fill,var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary)));color:var(--dsw-alias-label-primary-foreground,#fff);cursor:pointer;transition:background-color 100ms ease,opacity 100ms ease}
.lm-sendBtn:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover,var(--dsw-alias-brand-primary))}
.lm-sendBtn:disabled{cursor:default;opacity:.4}
.lm-sendIcon{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
@container (max-width:560px){.lm-composerToolbar{gap:8px}}
.lm-mentions{display:flex;gap:5px;flex-wrap:wrap;align-items:center;font-size:11px;color:var(--dsw-alias-label-secondary)}
.lm-mention{font:inherit;font-size:11px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);border-radius:999px;padding:1px 7px;cursor:pointer}
.lm-mention:hover{border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary)}
.lm-mentionMenu{display:flex;flex-direction:column;gap:2px;max-height:190px;overflow-y:auto;padding:4px;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);border-radius:8px;margin-bottom:6px}
.lm-mentionItem{display:flex;align-items:center;gap:6px;font:inherit;font-size:12px;text-align:left;color:var(--dsw-alias-label-primary);background:transparent;border:1px solid transparent;border-radius:6px;padding:4px 7px;cursor:pointer}
.lm-mentionItem:hover{background:var(--dsw-alias-bg-layer-1)}
.lm-mentionItemActive{background:var(--dsw-alias-bg-layer-1);border-color:var(--dsw-alias-border-l2)}
.lm-mentionName{flex:1 1 auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
/* Skill picker: the same popup shape as @completion, but each row also names
   the node the skill came from, because two machines can both offer "deploy"
   and a reference is useless if the reader cannot tell which one was meant. */
.lm-skillMenu{display:flex;flex-direction:column;gap:2px;max-height:220px;overflow-y:auto;padding:4px;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);border-radius:8px;margin-bottom:6px}
.lm-skillSearchRow{padding:2px 2px 4px}
.lm-skillSearch{width:100%;box-sizing:border-box;font:inherit;font-size:12px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:6px;padding:4px 8px;outline:0}
.lm-skillItem{display:flex;flex-direction:column;align-items:flex-start;gap:1px;font:inherit;font-size:12px;text-align:left;color:var(--dsw-alias-label-primary);background:transparent;border:1px solid transparent;border-radius:6px;padding:4px 7px;cursor:pointer}
.lm-skillItem:hover{background:var(--dsw-alias-bg-layer-1)}
.lm-skillItemActive{background:var(--dsw-alias-bg-layer-1);border-color:var(--dsw-alias-border-l2)}
.lm-skillName{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%}
.lm-skillSource{font-size:11px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%}
.lm-skillDesc{font-size:11px;color:var(--dsw-alias-label-tertiary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%}
.lm-skillEmpty{padding:4px 7px;font-size:11px;color:var(--dsw-alias-label-secondary)}
/* Selected references sit above the textarea as removable chips. */
.lm-skillChips{display:flex;flex-wrap:wrap;gap:5px;padding:0 12px}
.lm-skillChip{display:inline-flex;align-items:center;gap:5px;max-width:100%;padding:2px 4px 2px 8px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:var(--dsw-alias-bg-layer-2);font-size:11px;color:var(--dsw-alias-label-secondary)}
.lm-skillChipName{color:var(--dsw-alias-label-primary);font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lm-skillChipSource{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:160px}
.lm-skillChipRemove{flex:none;font:inherit;font-size:12px;line-height:1;border:0;border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;padding:2px 5px}
.lm-skillChipRemove:hover{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}
.lm-skillBtn{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:5px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.lm-skillIcon{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.lm-taskPill:disabled{opacity:.5;cursor:not-allowed}
.lm-skillBtn:hover{background:var(--dsw-alias-interactive-bg-hover)}
.lm-skillBtnOn,.lm-skillBtnOn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
/* A received reference is a label, never a button: nothing to install, run,
   or click through — it just says which capability the sender meant. */
.lm-skillRefs{display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin-top:4px}
.lm-skillRef{display:inline-flex;align-items:center;gap:4px;padding:1px 7px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:var(--dsw-alias-bg-layer-2);font-size:11px;color:var(--dsw-alias-label-secondary)}
.lm-skillRefName{color:var(--dsw-alias-label-primary);font-weight:600}
.lm-skillRefMissing{border-style:dashed;color:var(--dsw-alias-label-tertiary)}
.lm-skillRefNamesake{border-style:dotted;color:var(--dsw-alias-label-tertiary)}
.lm-skillRefMissing .lm-skillRefName{color:var(--dsw-alias-label-secondary);font-weight:500}
.lm-skillRefsLabel{font-size:11px;color:var(--dsw-alias-label-tertiary)}
.lm-skillRefSource{color:var(--dsw-alias-label-tertiary)}
.lm-skillRefBadge{margin-left:3px;padding:0 4px;border-radius:999px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-tertiary);font-size:10px}
.lm-roomRow{display:flex;align-items:center;gap:6px;width:100%;box-sizing:border-box;padding:7px 9px;border:1px solid transparent;border-radius:var(--lmr-radius-sm,8px);background:none;font:inherit;color:inherit;text-align:left;cursor:pointer;transition:var(--lmr-raise)}
.lm-roomRow:hover{background:var(--dsw-alias-bg-layer-2)}
.lm-roomRowActive{background:color-mix(in srgb,var(--dsw-alias-brand-primary) 8%,var(--dsw-alias-bg-layer-2));border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 30%,transparent)}
.lm-roomRowName{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lm-roomRowMeta{color:var(--dsw-alias-label-secondary);font-size:11px}
.lm-roomUnread{min-width:16px;padding:0 5px;border-radius:999px;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base);font-size:10px;font-weight:600;line-height:16px;text-align:center}
.lm-joinRow{display:flex;align-items:center;gap:6px;padding:6px 8px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-1)}
.lm-joinInfo{display:flex;flex-direction:column;gap:1px;flex:1;min-width:0}
.lm-joinMeta{color:var(--dsw-alias-label-secondary);font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lm-emptyPane{display:flex;flex-direction:column;gap:12px;flex:1;min-height:0;padding:16px 20px;overflow:auto}
/* The inbox list scrolls inside itself, so the pane must not scroll twice. */
.lm-inboxPane{overflow:hidden}
.lm-head{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}
.lm-title{font-size:16px;font-weight:600}
.lm-formTitle{font-weight:600;margin-top:6px}
.lm-card{border:1px solid var(--dsw-alias-border-l1);border-radius:var(--lmr-radius-lg,14px);background:var(--dsw-alias-bg-layer-1);padding:14px 16px;transition:var(--lmr-raise)}
.lm-card:hover{border-color:var(--dsw-alias-border-l2);box-shadow:var(--lmr-shadow-card)}
.lm-cardHead{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}
.lm-cardTitle{font-weight:600}
.lm-btn{font:inherit;font-weight:500;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:var(--lmr-radius-sm,8px);padding:6px 14px;cursor:pointer;transition:var(--lmr-raise);line-height:1.4}
.lm-btn:hover:not(:disabled){border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 45%,var(--dsw-alias-border-l1));background:var(--dsw-alias-bg-layer-2);box-shadow:var(--lmr-shadow-card)}
.lm-btn:active:not(:disabled){transform:translateY(.5px);box-shadow:none}
.lm-btn:disabled{opacity:.45;cursor:default}
.lm-btnPrimary{background:var(--dsw-alias-brand-primary);border-color:transparent;color:var(--dsw-alias-label-primary-foreground,var(--dsw-alias-bg-base));font-weight:600;box-shadow:var(--lmr-shadow-primary)}
.lm-btnPrimary:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-brand-primary) 88%,var(--dsw-alias-label-primary));box-shadow:var(--lmr-shadow-primary),var(--lmr-shadow-card);border-color:transparent}
.lm-btnSmall{padding:3px 9px;font-size:11px;border-radius:var(--lmr-radius-sm,8px)}
.lm-peers{display:flex;flex-direction:column;gap:6px}
.lm-peer{display:flex;align-items:baseline;gap:8px;padding:6px 8px;border-radius:7px;background:var(--dsw-alias-bg-layer-2)}
.lm-peerName{font-weight:600}
.lm-peerMeta{margin-left:auto;font-size:11px;color:var(--dsw-alias-label-secondary)}
.lm-dot{width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-state-success-primary)}
.lm-dotIdle{background:var(--dsw-alias-label-secondary)}
.lm-muted{color:var(--dsw-alias-label-secondary)}
.lm-input,.lm-textarea,.lm-select{font:inherit;width:100%;box-sizing:border-box;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l1);border-radius:var(--lmr-radius-sm,8px);padding:7px 11px;transition:var(--lmr-raise)}
.lm-input:hover,.lm-textarea:hover,.lm-select:hover{border-color:var(--dsw-alias-border-l2)}
.lm-input:focus,.lm-textarea:focus,.lm-select:focus{outline:none;border-color:var(--dsw-alias-brand-primary);box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-brand-primary) 16%,transparent)}
.lm-select{padding:5px 8px;cursor:pointer}
.lm-textarea{min-height:84px;resize:vertical;font-family:inherit}
.lm-textareaShort{min-height:52px}
.lm-field{display:flex;flex-direction:column;gap:5px;margin-bottom:8px}
.lm-label{font-size:12px;color:var(--dsw-alias-label-secondary)}
.lm-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.lm-msgs{display:flex;flex-direction:column;gap:8px;max-height:340px;overflow:auto}
/* Standalone inbox: grow to fill the pane instead of capping at 340px. */
.lm-msgsPane{max-height:none;flex:1;min-height:0}
.lm-msg{border:1px solid var(--dsw-alias-border-l1);border-radius:var(--lmr-radius-md,10px);padding:8px 11px;transition:var(--lmr-raise)}
.lm-msgUnread{border-color:var(--dsw-alias-brand-primary)}
.lm-msgOut{margin-left:24px;background:var(--dsw-alias-fill-l2);border-color:var(--dsw-alias-border-l2)}
.lm-msgRoom{border-left:3px solid var(--dsw-alias-brand-primary)}
.lm-msgJump{cursor:pointer;transition:border-color .15s ease,background .15s ease}
.lm-msgJump:hover{border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-2)}
.lm-msgJump:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.lm-msgJumpHint{color:var(--dsw-alias-label-secondary);font-size:12px;opacity:0}
.lm-msgJump:hover .lm-msgJumpHint,.lm-msgJump:focus-visible .lm-msgJumpHint{opacity:1}
.lm-msgHead{display:flex;gap:8px;font-size:11px;color:var(--dsw-alias-label-secondary);margin-bottom:4px;align-items:center;flex-wrap:wrap}
.lm-msgFrom{color:var(--dsw-alias-label-secondary)}
.lm-msgFrom strong{color:var(--dsw-alias-label-primary);font-weight:600}
.lm-msgRoomTag{font-size:10px;padding:1px 6px;border-radius:999px;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base);font-weight:500;white-space:nowrap}
.lm-msgText{white-space:pre-wrap;word-break:break-word}
/* Long bodies clamp to three lines; the toggle below opens the full text. */
.lm-msgTextClamp{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden}
.lm-msgToggle{font:inherit;font-size:11px;color:var(--dsw-alias-brand-primary);background:none;border:0;padding:0;margin-top:6px;cursor:pointer;line-height:1.4}
.lm-msgToggle:hover{text-decoration:underline}
.lm-error{color:var(--dsw-alias-state-error-primary)}
.lm-ok{color:var(--dsw-alias-state-success-primary)}
.lm-icon{display:block}
.lm-session{display:flex;align-items:center;gap:6px;font-size:12px}
.lm-session .lm-select{width:auto;max-width:190px}
.lm-note{font-size:12px;margin:6px 0}
.lm-badge{font-size:11px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--lmr-radius-pill,999px);padding:1px 9px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2);white-space:nowrap}
.lm-badgeBtn{cursor:pointer;display:inline-flex;align-items:center;gap:4px;transition:border-color .15s ease}
.lm-badgeBtn:hover{border-color:var(--dsw-alias-brand-primary)}
.lm-caret{font-size:9px;opacity:.6}
.lm-badgeLeader{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary)}
.lm-task{border:1px solid var(--dsw-alias-border-l1);border-radius:var(--lmr-radius-md,10px);padding:7px 11px;background:var(--dsw-alias-bg-base);transition:var(--lmr-raise)}
.lm-task:hover{border-color:var(--dsw-alias-border-l2);box-shadow:var(--lmr-shadow-card)}
.lm-taskHead{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.lm-taskTitle{font-weight:600}
.lm-taskAssignee{margin-left:auto;font-size:11px;color:var(--dsw-alias-label-secondary)}
.lm-taskDetail{margin-top:5px;font-size:12px;color:var(--dsw-alias-label-secondary);white-space:pre-wrap;word-break:break-word}
.lm-status{font-size:11px;font-weight:500;border-radius:var(--lmr-radius-pill,999px);padding:1px 9px;border:1px solid color-mix(in srgb,currentColor 40%,transparent);background:color-mix(in srgb,currentColor 9%,transparent);white-space:nowrap}
.lm-statusOpen{color:var(--dsw-alias-state-idle-primary)}
.lm-statusDoing{color:var(--dsw-alias-brand-primary)}
.lm-statusBlocked{color:var(--dsw-alias-state-warn-primary)}
.lm-statusDone{color:var(--dsw-alias-state-success-primary)}
.lm-statusBtns{display:flex;gap:4px;flex-wrap:wrap;margin-top:6px}
/* file attachments */
.lm-fileInput{display:none}
.lm-fileChip{display:inline-flex;align-items:center;gap:6px;padding:4px 8px;border-radius:6px;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);font-size:12px}
.lm-fileChipName{max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lm-fileChipSize{color:var(--dsw-alias-label-secondary);font-size:11px}
.lm-fileChipRemove{border:0;background:none;color:var(--dsw-alias-label-secondary);cursor:pointer;font-size:14px;padding:0 2px;line-height:1}
.lm-fileChipRemove:hover{color:var(--dsw-alias-state-error-primary)}
.lm-attachment{margin-top:6px;padding:8px 11px;border-radius:var(--lmr-radius-md,10px);background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l1);display:flex;align-items:center;gap:10px;transition:var(--lmr-raise)}
.lm-attachment:hover{border-color:var(--dsw-alias-border-l2);box-shadow:var(--lmr-shadow-card)}
.lm-attachIcon{font-size:18px;flex:0 0 auto}
.lm-attachInfo{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:2px}
.lm-attachName{font-weight:600;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lm-attachMeta{font-size:11px;color:var(--dsw-alias-label-secondary)}
.lm-attachDl{font-size:11px;padding:3px 8px;border-radius:6px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);cursor:pointer;flex:0 0 auto}
.lm-attachDl:hover{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary)}
.lm-composerTools{display:flex;gap:6px;align-items:center;flex-wrap:wrap;padding:4px 8px 0}
/* shared documents (M4) */
.lm-chatView{display:flex;flex-direction:column;flex:1;min-height:0}
.lm-roomTabs{display:flex;gap:4px;padding:8px 16px 0;border-bottom:1px solid var(--dsw-alias-border-l1)}
.lm-roomTab{font:inherit;font-size:12px;padding:6px 14px;border:1px solid transparent;border-bottom:0;border-radius:8px 8px 0 0;background:none;color:var(--dsw-alias-label-secondary);cursor:pointer;transition:var(--lmr-raise)}
.lm-roomTab:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2)}
.lm-roomTabActive{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1);border-color:var(--dsw-alias-border-l1);font-weight:600;box-shadow:inset 0 2px 0 var(--dsw-alias-brand-primary)}
.lm-docsPane{display:flex;flex-direction:column;gap:12px;flex:1;min-height:0;padding:16px 20px;overflow:hidden}
.lm-docsHeader{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}
.lm-docsHeaderText{display:flex;flex-direction:column;gap:3px;min-width:0}
.lm-docsTitle{margin:0;font-size:16px;font-weight:600;letter-spacing:.01em}
.lm-docsSubtitle{margin:0;font-size:12px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.lm-docsActions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.lm-docImportBtn{display:inline-flex;align-items:center;gap:6px;cursor:pointer}
.lm-docImportBusy{opacity:.5;cursor:default}
.lm-docImportInput{display:none}
.lm-docsToolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:7px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--lmr-radius-md,10px);background:var(--dsw-alias-bg-layer-1)}
.lm-docsOffline{font-size:12px;line-height:1.5}
.lm-docsBody{display:grid;grid-template-columns:minmax(220px,280px) minmax(0,1fr);gap:14px;flex:1;min-height:0}
.lm-docsSidebar{display:flex;flex-direction:column;gap:8px;min-height:0;overflow:auto;padding-right:2px}
.lm-docsSidebar .lm-card{padding:12px}
.lm-docsMain{display:flex;flex-direction:column;min-height:0;overflow:auto;padding:16px 18px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--lmr-radius-lg,14px);background:var(--dsw-alias-bg-layer-1);box-shadow:var(--lmr-shadow-card)}
.lm-docListHead{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.lm-docListTitle{flex:1 1 auto}
.lm-docList{display:flex;flex-direction:column;gap:8px}
.lm-docRow{display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px;width:100%;box-sizing:border-box;text-align:left;font:inherit;padding:10px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--lmr-radius-md,10px);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);cursor:pointer;transition:var(--lmr-raise)}
.lm-docRow:hover{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 45%,var(--dsw-alias-border-l1));background:var(--dsw-alias-bg-layer-1);box-shadow:var(--lmr-shadow-card)}
.lm-docRowActive{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 55%,transparent);background:color-mix(in srgb,var(--dsw-alias-brand-primary) 7%,var(--dsw-alias-bg-layer-1));box-shadow:inset 3px 0 0 var(--dsw-alias-brand-primary)}
.lm-docRowTitle{font-weight:600;font-size:13px;flex:1 1 100%;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lm-docRowHead{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.lm-docRowAuthor{font-size:11px;color:var(--dsw-alias-label-secondary);white-space:nowrap;max-width:120px;overflow:hidden;text-overflow:ellipsis}
.lm-docListState{padding:20px 14px;text-align:center;border:1px dashed var(--dsw-alias-border-l1);border-radius:var(--lmr-radius-md,10px);background:var(--dsw-alias-bg-base);font-size:12px;line-height:1.7}
.lm-docsEmptyState{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;flex:1;min-height:260px;text-align:center;padding:24px}
.lm-docsEmptyIcon{width:52px;height:62px;border:2px solid var(--dsw-alias-border-l2);border-radius:8px;position:relative;background:var(--dsw-alias-bg-base)}
.lm-docsEmptyIcon::before{content:'';position:absolute;right:-2px;top:-2px;width:14px;height:14px;border-left:2px solid var(--dsw-alias-border-l2);border-bottom:2px solid var(--dsw-alias-border-l2);border-bottom-left-radius:6px;background:var(--dsw-alias-bg-layer-1)}
.lm-docsEmptyIcon::after{content:'';position:absolute;left:10px;right:10px;top:18px;height:2px;background:var(--dsw-alias-border-l1);box-shadow:0 9px 0 var(--dsw-alias-border-l1),0 18px 0 var(--dsw-alias-border-l1)}
.lm-docsEmptyState h3{margin:0;font-size:15px;font-weight:600}
.lm-docsEmptyState p{margin:0;max-width:360px;font-size:12px;line-height:1.75;color:var(--dsw-alias-label-secondary)}
.lm-contextDeliveries{margin-top:4px;padding:10px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--lmr-radius-md,10px);background:var(--dsw-alias-bg-base);font-size:12px;line-height:1.6;overflow-wrap:anywhere}
.lm-contextDeliveries article{padding:6px 0;border-top:1px solid var(--dsw-alias-border-l1)}
.lm-docsMain .lm-docBody{max-height:none}
@media(max-width:1100px){.lm-docsBody{grid-template-columns:minmax(180px,220px) minmax(0,1fr)}}
@media(max-width:900px){.lm-docsPane{overflow:auto}.lm-docsBody{grid-template-columns:minmax(0,1fr)}.lm-docsSidebar{max-height:38vh}.lm-docsMain{min-height:48vh}}
.lm-docConflicts{font-size:11px;border-radius:999px;padding:1px 8px;white-space:nowrap;background:var(--dsw-alias-state-warn-primary);color:var(--dsw-alias-label-primary-foreground)}
.lm-docRowTask{font-size:11px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.lm-docDetail{display:flex;flex-direction:column;gap:10px;min-height:0;padding-top:4px}
.lm-docHead{display:flex;flex-direction:column;gap:2px}
.lm-docTitle{font-size:14px;font-weight:600}
.lm-docMeta{font-size:11px;color:var(--dsw-alias-label-secondary)}
.lm-docTabs{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.lm-docTab{font:inherit;font-size:12px;padding:3px 10px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);cursor:pointer}
.lm-docTabActive{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary);font-weight:600}
.lm-docBody{border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);padding:12px 14px;max-height:44vh;overflow:auto}
.lm-docRead{min-width:0;font-size:14px;line-height:1.75;overflow-wrap:anywhere}
.lm-docRead p,.lm-docRead li,.lm-docRead blockquote{white-space:pre-wrap}
.lm-docRead pre{max-width:100%;overflow-x:auto;white-space:pre;overflow-wrap:normal;word-break:normal;line-height:1.5}
.lm-docRead pre code{white-space:inherit;overflow-wrap:normal;word-break:normal}
.lm-docRead table{display:block;max-width:100%;overflow-x:auto;white-space:normal}
.lm-docRead img{max-width:100%;height:auto}
.lm-docEditor{min-height:160px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px}
.lm-docMessage{margin-top:6px}
.lm-docDiffWrap{display:flex;flex-direction:column;gap:6px}
.lm-docDiff{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;white-space:pre-wrap}
.lm-docDiffRow{display:flex;gap:8px;border-radius:4px;padding:0 4px}
.lm-docDiffAdd{background:rgba(40,170,90,.14)}
.lm-docDiffDel{background:rgba(200,60,60,.14)}
.lm-docDiffSign{flex:0 0 auto;width:10px;color:var(--dsw-alias-label-secondary)}
.lm-docDiffText{flex:1 1 auto;min-width:0;word-break:break-word}
.lm-docColumns{display:flex;gap:8px;align-items:flex-start}
.lm-docColumn{flex:1 1 0;min-width:0;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-base);padding:8px 10px;max-height:30vh;overflow:auto}
.lm-docColumnTitle{font-size:11px;font-weight:600;color:var(--dsw-alias-label-secondary);margin-bottom:6px}
.lm-docColumnBody{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;white-space:pre-wrap;word-break:break-word}
.lm-docHunk{margin-bottom:10px}
.lm-docHunkRange{font-size:11px;color:var(--dsw-alias-label-secondary);margin-bottom:4px}
.lm-docHistory{display:flex;flex-direction:column;gap:2px}
.lm-docHistoryRow{display:flex;flex-direction:column;gap:2px;padding:6px 0;border-bottom:1px solid var(--dsw-alias-border-l1)}
.lm-docVersionRow{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.lm-docVersionId{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px}
.lm-docVersionMessage{font-size:12px}
.lm-docEventRow{font-size:11px;color:var(--dsw-alias-label-secondary)}
.lm-docCreate{display:flex;flex-direction:column;gap:2px}
.lm-docConfirm{align-items:center;gap:8px;margin-top:4px}
.lm-docRenameRow{margin-top:2px}
.lm-cardDialog.lm-cardDialog{width:min(660px,94vw);max-width:94vw}
.lm-cardContent{max-height:65vh;overflow:auto}
.lm-cardFields{border:0;padding:0;margin:0;display:grid;gap:8px;min-width:0}
.lm-cardDialog .lm-contextCardSection{padding:0;background:transparent;border:none}
.lm-contextCardSelect{max-width:100%}
.lm-contextCardSection{display:flex;flex-direction:column;gap:10px;padding:12px 14px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--lmr-radius-lg,14px);background:var(--dsw-alias-bg-layer-1)}
.lm-contextCardHead{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.lm-contextCardTitle{margin:0;font-size:14px;font-weight:600}
.lm-contextCardCount{font-size:11px;border-radius:999px;padding:1px 8px;background:var(--dsw-alias-state-warn-primary);color:var(--dsw-alias-label-primary-foreground)}
.lm-contextCardHint{margin:0;font-size:12px;line-height:1.6;color:var(--dsw-alias-label-secondary)}
.lm-contextCardRequestRow{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.lm-contextCardSelect{font:inherit;font-size:12px;padding:5px 8px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary)}
.lm-contextCardWaiting{font-size:12px;color:var(--dsw-alias-label-secondary)}
.lm-contextCard{display:flex;flex-direction:column;gap:8px;padding:12px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--lmr-radius-md,10px);background:var(--dsw-alias-bg-base)}
.lm-contextCardMeta{font-size:12px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.lm-contextCardLabel{font-size:12px;font-weight:600}
.lm-contextCardGoal{min-height:56px}
.lm-contextCardItemRow{display:flex;gap:6px;align-items:flex-start}
.lm-contextCardItem{flex:1 1 auto;min-height:34px}
.lm-contextCardRefs{display:flex;flex-direction:column;gap:4px;font-size:12px;overflow-wrap:anywhere}
.lm-contextCardRef{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.lm-contextCardActions{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.lm-contextCardBadge{font-size:11px;border-radius:999px;padding:1px 8px;white-space:nowrap;background:var(--dsw-alias-state-warn-primary);color:var(--dsw-alias-label-primary-foreground)}
`;

    /**
     * Shorten an id for a select option, where width is scarce.
     * @param {string} value - id.
     * @returns {string}
     */
    function shortId(value: string) {
      const text = String(value ?? '');
      return text.length > 14 ? `${text.slice(0, 11)}…` : text;
    }

    /**
     * What to call a session on screen: its own title first, then the name it
     * was given, and only then a shortened id.
     *
     * Session ids are unreadable at a glance, so they are a last resort — a row
     * with a title never shows one.
     * @param {object} row - session, agent row or room member.
     * @returns {string}
     */
    function labelOf(row: MeshRecord) {
      const title = typeof row?.title === 'string' ? row.title.trim() : '';
      if (title !== '') return title;
      const name = typeof row?.name === 'string' ? row.name.trim() : '';
      if (name !== '') return name;
      return shortId(row?.id ?? row?.sessionId ?? '');
    }

    /**
     * Turn anything thrown by a failed RPC into the text shown in the panel.
     * @param {unknown} error - thrown value.
     * @returns {string}
     */
    function errorText(error: any) {
      const original = String(error?.message ?? error);
      const code = typeof error?.code === 'string' ? error.code : '';
      if (code === '') return original;
      // Stable failure codes get an actionable lead-in; the original message
      // is kept so details are never lost and existing text checks still hold.
      // This is presentation only — it does not change what the server allows.
      const hintsZh = {
        FORBIDDEN: '你没有权限执行此操作（可能不是该房间成员）',
        NOT_ROOM_MEMBER: '你还不是这个房间的成员',
        NOT_LEADER: '只有房间负责人可以执行此操作',
        NOT_OWNER: '只有本机所有者可以执行此操作',
        NOT_READY: '协作服务尚未就绪，请稍后重试或刷新',
        TEAM_STORAGE: '本地存储异常，请检查磁盘空间或联系管理员',
        TEAM_DISABLED: '该房间的团队执行未开启',
        STALE_GENERATION: '数据已更新，请刷新后重试',
        APPROVAL_BINDING_MISMATCH: '计划已变更，请重新核对后批准',
        REVISION_CONFLICT: '内容已被他人更新，请刷新后重试',
        ROOM_ARCHIVED: '该房间已归档，不能新增内容',
        UNKNOWN_ROOM: '找不到该项目，可能已被移除',
        NO_DISPATCHABLE_CANDIDATE: '没有同时满足授权与能力的执行者',
      };
      const hintsEn = {
        FORBIDDEN: 'You do not have permission (you may not be a room member)',
        NOT_ROOM_MEMBER: 'You are not a member of this room',
        NOT_LEADER: 'Only the room leader can do this',
        NOT_OWNER: 'Only this machine owner can do this',
        NOT_READY: 'Mesh service is not ready; retry or refresh',
        TEAM_STORAGE: 'Local storage error; check disk space or contact an admin',
        TEAM_DISABLED: 'Team execution is not enabled for this room',
        STALE_GENERATION: 'Data changed; refresh and retry',
        APPROVAL_BINDING_MISMATCH: 'The plan changed; review and re-approve',
        REVISION_CONFLICT: 'Content was updated by someone else; refresh and retry',
        ROOM_ARCHIVED: 'This room is archived; no new content is allowed',
        UNKNOWN_ROOM: 'Project not found; it may have been removed',
        NO_DISPATCHABLE_CANDIDATE: 'No worker meets both authorization and capability',
      };
      const table: Record<string, string> = prefersChinese() ? hintsZh : hintsEn;
      const hint = table[code];
      return hint ? `${hint}（${code}）：${original}` : original;
    }

    /**
     * A room message's timestamp, whichever field the service filled in.
     * @param {object} message - room message record.
     * @returns {string}
     */
    /* @ux-shell:message-model:start */
    /* @ux-shell:message-model:end */

    /* @ux-shell:timeline-model:start */
    /* @ux-shell:timeline-model:end */

    /* @ux-shell:history-model:start */
    /* @ux-shell:history-model:end */

    function messageStamp(message: MeshRecord) {
      const value = message?.at ?? message?.receivedAt ?? message?.sentAt ?? message?.createdAt ?? message?.updatedAt;
      if (value == null || value === '') return '';
      const date = new Date(value);
      if (!Number.isFinite(date.getTime())) return '';
      const two = (n: number) => String(n).padStart(2, '0');
      return [date.getFullYear(), two(date.getMonth() + 1), two(date.getDate())].join('-') +
        ' ' + [date.getHours(), date.getMinutes(), date.getSeconds()].map(two).join(':');
    }

    /**
     * A room message's sender, falling back to the node id.
     * @param {object} message - room message record.
     * @returns {string}
     */
    function senderOf(message: MeshRecord) {
      // The title is what tells two sessions on the same machine apart; the node
      // name is shared by both and reads as "my own machine answered me".
      return message?.from?.title || message?.from?.name || message?.from?.nodeId || '?';
    }

    /**
     * Format a byte count into a human-readable string.
     * @param {number} bytes - file size in bytes.
     * @returns {string}
     */
    function formatFileSize(bytes: number) {
      const n = Number(bytes) || 0;
      if (n < 1024) return `${n} B`;
      if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
      return `${(n / (1024 * 1024)).toFixed(1)} MB`;
    }

    /**
     * Pick an emoji icon for a file based on its MIME type or extension.
     * @param {string} type - MIME type.
     * @param {string} name - file name.
     * @returns {string}
     */
    function fileIcon(type = '', name = '') {
      const t = String(type).toLowerCase();
      const n = String(name).toLowerCase();
      if (t.startsWith('image/')) return '🖼️';
      if (t.startsWith('audio/')) return '🎵';
      if (t.startsWith('video/')) return '🎬';
      if (t.includes('pdf')) return '📄';
      if (t.includes('zip') || t.includes('rar') || t.includes('7z') || t.includes('tar')) return '📦';
      if (n.endsWith('.js') || n.endsWith('.ts') || n.endsWith('.jsx') || n.endsWith('.tsx')) return '📜';
      if (n.endsWith('.py') || n.endsWith('.java') || n.endsWith('.go') || n.endsWith('.rs')) return '📜';
      if (n.endsWith('.json') || n.endsWith('.yaml') || n.endsWith('.yml') || n.endsWith('.xml')) return '⚙️';
      if (n.endsWith('.md') || n.endsWith('.txt') || n.endsWith('.rtf')) return '📝';
      if (n.endsWith('.csv') || n.endsWith('.xlsx') || n.endsWith('.xls')) return '📊';
      if (n.endsWith('.docx') || n.endsWith('.doc')) return '📘';
      return '📎';
    }

    /**
     * The `@token` the caret sits in, if any.
     *
     * A completion list that opened on every `@` in the text would fight the
     * user typing an email address or a quoted name, so only the token touched
     * by the caret counts.
     * @param {string} text - composer contents.
     * @param {number} caret - caret offset in `text`.
     * @returns {{ start: number, length: number, query: string } | undefined}
     */
    function mentionAt(text: string, caret: number) {
      const body = typeof text === 'string' ? text : '';
      const at = typeof caret === 'number' && caret >= 0 && caret <= body.length ? caret : body.length;
      const start = body.lastIndexOf('@', at - 1);
      if (start === -1) return undefined;
      // `@` must begin the message or follow a space, so an address never opens it.
      if (start > 0 && !/\s/.test(body[start - 1])) return undefined;
      const query = body.slice(start + 1, at);
      // A newline ends the token: the mention is one line, like the list.
      if (/[\r\n]/.test(query)) return undefined;
      // A trailing space ends it too, so an accepted mention does not reopen
      // the menu on the name it just wrote.
      if (/\s$/.test(query)) return undefined;
      return { start, length: query.length + 1, query };
    }

    /**
     * Room members whose title or name contains the typed prefix.
     * @param {object[]} members - room members.
     * @param {string} query - text after `@`.
     * @param {(member: object) => string} [label] - how a row is displayed.
     * @returns {object[]} matches, best first.
     */
    function matchMention(members: MeshRecord[], query: string, label = labelOf) {
      const needle = String(query ?? '')
        .trim()
        .toLowerCase();
      const rows = Array.isArray(members) ? members : [];
      return rows
        .map((member: MeshRecord) => ({ member, label: label(member) }))
        .filter((row) => row.label !== '')
        .filter((row) => needle === '' || row.label.toLowerCase().includes(needle))
        .sort((a: any, b: any) => {
          const aStarts = a.label.toLowerCase().startsWith(needle) ? 0 : 1;
          const bStarts = b.label.toLowerCase().startsWith(needle) ? 0 : 1;
          if (aStarts !== bStarts) return aStarts - bStarts;
          return a.label.localeCompare(b.label);
        })
        .map((row) => row.member);
    }

    /**
     * A labelling function for the mention picker.
     *
     * Every candidate names its machine. Two sessions on that machine can carry
     * the same title ("新会话"), so those rows also append a short session id.
     * @param {object[]} members - room members.
     * @returns {(member: object) => string} label per member.
     */
    function mentionLabels(members: MeshRecord[]) {
      const rows = Array.isArray(members) ? members : [];
      return (member: MeshRecord) => {
        const label = labelOf(member);
        if (label === '') return label;
        const machine = member.nodeName || member.nodeId || '';
        const duplicates = rows.filter(
          (row) => labelOf(row) === label && (row.nodeName || row.nodeId || '') === machine,
        );
        return `${label} · ${machine}${duplicates.length > 1 ? ` · ${shortId(member.sessionId ?? '')}` : ''}`;
      };
    }

    /** Keep identities only for unchanged mention spans across a draft edit. */
    function editedMentions(mentions: any, before: any, after: any, edit?: any) {
      if (before === after) return mentions;
      let start = 0;
      while (start < before.length && start < after.length && before[start] === after[start]) start++;
      let oldEnd = before.length;
      let newEnd = after.length;
      while (oldEnd > start && newEnd > start && before[oldEnd - 1] === after[newEnd - 1]) {
        oldEnd--;
        newEnd--;
      }
      if (edit) ({ start, oldEnd, newEnd } = edit);
      return mentions.flatMap((item: any) => {
        const token = `@${item.label}`;
        // Text alone cannot tell which identical occurrence was edited. Drop
        // ambiguous identities rather than transferring them to typed text.
        // Picker replacements supply their exact range and do not need to guess.
        if (!edit && (before.split(token).length > 2 || after.split(token).length > 2)) return [];
        let retained: any;
        if (item.end <= start) retained = item;
        else if (item.start >= oldEnd)
          retained = { ...item, start: item.start + newEnd - oldEnd, end: item.end + newEnd - oldEnd };
        if (!retained || after.slice(retained.start, retained.end) !== token) return [];
        if (retained.start > 0 && !/\s/.test(after[retained.start - 1])) return [];
        if (retained.end < after.length && !/\s/.test(after[retained.end])) return [];
        return [retained];
      });
    }

    /**
     * The `/` token being typed, if the caret sits in one.
     *
     * A slash only opens the skill menu at the very start of what is being
     * written, because that is where a command is typed; `/` in the middle of
     * a sentence is ordinary prose ("and/or") and must stay that way.
     * @param {string} text - composer contents.
     * @param {number} caret - caret offset in `text`.
     * @returns {{ start: number, length: number, query: string } | undefined}
     */
    function slashAt(text: string, caret: number) {
      const body = typeof text === 'string' ? text : '';
      const at = typeof caret === 'number' && caret >= 0 && caret <= body.length ? caret : body.length;
      // Rewind to the beginning of the current line.
      let lineStart = body.lastIndexOf('\n', at - 1) + 1;
      const head = body.slice(lineStart, at);
      // The token must be the first thing on its line, with no space before it.
      if (!head.startsWith('/')) return undefined;
      if (/\s/.test(head.slice(1))) return undefined;
      const query = head.slice(1);
      return { start: lineStart, length: query.length + 1, query };
    }

    /**
     * Skills whose name or description contains the typed prefix.
     *
     * A name prefix outranks a description hit, then the shorter name wins so
     * `/de` offers "deploy" before "deploy-notes".
     * @param {object[]} skills - catalogue rows.
     * @param {string} query - text after `/`.
     * @returns {object[]} matches, best first.
     */
    function matchSkill(skills: any, query: string) {
      const needle = String(query ?? '')
        .trim()
        .toLowerCase();
      const rows = Array.isArray(skills) ? skills : [];
      return rows
        .filter((row) => typeof row?.name === 'string' && row.name !== '')
        .filter((row) => {
          if (needle === '') return true;
          const name = row.name.toLowerCase();
          const description = typeof row.description === 'string' ? row.description.toLowerCase() : '';
          return name.includes(needle) || description.includes(needle);
        })
        .sort((left: any, right: any) => {
          const leftName = left.name.toLowerCase();
          const rightName = right.name.toLowerCase();
          const leftStarts = needle !== '' && leftName.startsWith(needle) ? 0 : 1;
          const rightStarts = needle !== '' && rightName.startsWith(needle) ? 0 : 1;
          if (leftStarts !== rightStarts) return leftStarts - rightStarts;
          if (leftName.length !== rightName.length) return leftName.length - rightName.length;
          return leftName.localeCompare(rightName);
        });
    }

    /**
     * How the picker names one skill: its name plus the node it came from.
     *
     * Two machines can both offer `deploy`, and a reference that cannot say
     * which one it meant is worse than no reference at all, so the source node
     * is always shown rather than only when it looks ambiguous.
     * @param {object} skill - catalogue row.
     * @returns {string}
     */
    function skillSourceLabel(skill: MeshRecord) {
      const name = typeof skill?.sourceNodeName === 'string' ? skill.sourceNodeName : '';
      if (name !== '') return name;
      const id = typeof skill?.sourceNodeId === 'string' ? skill.sourceNodeId : '';
      return id;
    }

    /**
     * How a received skill reference relates to this node's catalogue.
     *
     * Three answers, because two would lie. A reference names a skill at a
     * particular node, and this node may hold (a) that very row, (b) a different
     * skill that happens to share the name, or (c) nothing by that name. Only
     * (a) proves identity: a shared name is not a shared skill, and references
     * carry no version, so (b) is neither "the same capability" nor "not
     * installed here".
     * @param {object[]} skills - this node's catalogue rows.
     * @param {{ name?: string, sourceNodeId?: string }} ref - received reference.
     * @returns {'exact' | 'namesake' | 'missing'}
     */
    function skillRefState(skills: any, ref: MeshRecord) {
      const rows = Array.isArray(skills) ? skills : [];
      const name = typeof ref?.name === 'string' ? ref.name : '';
      if (name === '') return 'missing';
      const named = rows.filter((row) => row?.name === name);
      if (named.length === 0) return 'missing';
      const source = typeof ref?.sourceNodeId === 'string' ? ref.sourceNodeId : '';
      if (source === '') return 'namesake';
      return named.some((row) => row?.sourceNodeId === source) ? 'exact' : 'namesake';
    }

    /**
     * One message's skill references, filtered to the well-formed ones.
     * @param {object} message - room message.
     * @returns {object[]}
     */
    function skillRefsOf(message: MeshRecord) {
      const rows = Array.isArray(message?.skillRefs) ? message.skillRefs : [];
      return rows.filter(
        (row) => row !== null && typeof row === 'object' && typeof row.name === 'string' && row.name !== '',
      );
    }

    /**
     * Run `fn` on an interval, tolerating environments without timers.
     *
     * The panel can be rendered by a harness that has no `setInterval` at all
     * (the render check runs it that way), and a missing timer must degrade to
     * "no polling", never to a throw during mount.
     * @param {number} ms - period.
     * @param {() => void} fn - tick.
     * @returns {() => void} stop function.
     */
    function watchSnapshots(tick: () => void) {
      const stop = every(4000, tick);
      const resume = () => {
        if (globalThis.document?.visibilityState !== 'hidden') tick();
      };
      globalThis.window?.addEventListener?.('online', resume);
      globalThis.document?.addEventListener?.('visibilitychange', resume);
      return () => {
        globalThis.window?.removeEventListener?.('online', resume);
        globalThis.document?.removeEventListener?.('visibilitychange', resume);
        stop();
      };
    }
    function every(ms: number, fn: any) {
      try {
        if (typeof setInterval !== 'function') return () => {};
        const timer = setInterval(() => {
          try {
            fn();
          } catch (error) {
            void error;
          }
        }, ms);
        return () => {
          try {
            if (typeof clearInterval === 'function') clearInterval(timer);
          } catch (error) {
            void error;
          }
        };
      } catch (error) {
        void error;
        return () => {};
      }
    }

    /**
     * Reuse the plugin stylesheet element, updating its contents on plugin reload.
     * @returns {void}
     */
    function installStyles() {
      if (typeof document === 'undefined') return;
      const existing = document.getElementById(STYLE_ID);
      const style = existing ?? document.createElement('style');
      style.id = STYLE_ID;
      // Plugin reloads keep the document: retaining the tag must not retain old CSS.
      if (style.textContent !== CSS) style.textContent = CSS;
      style.dataset.lanMeshVersion = PLUGIN_VERSION;
      if (!existing) document.head.appendChild(style);
    }

    /**
     * The sidebar icon: three nodes wired together.
     * @param {{ size?: number, active?: boolean }} props - owner-supplied size.
     * @returns {object} icon element.
     */
    function MeshIcon(props: MeshRecord) {
      const size = typeof props?.size === 'number' ? props.size : 16;
      return h(
        'svg',
        {
          className: 'lm-icon',
          'aria-hidden': true,
          focusable: false,
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.8,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        },
        h('circle', { cx: 5, cy: 12, r: 2.4 }),
        h('circle', { cx: 19, cy: 6.5, r: 2.4 }),
        h('circle', { cx: 19, cy: 17.5, r: 2.4 }),
        h('path', { d: 'M7.3 11 16.7 7.4' }),
        h('path', { d: 'M7.3 13 16.6 16.6' }),
      );
    }

    /**
     * Rail navigation icons: one 16px grid, 1.5 stroke, round caps,
     * currentColor only, so expanded and collapsed rails share one set.
     * Manage uses a pulse line rather than a gear: the pane is mostly
     * identity/diagnostics, and a gear would promise settings it lacks.
     */
    const NAV_ICON_PATHS: Record<string, any[]> = {
      home: [
        h('rect', { x: 2.5, y: 2.5, width: 4.5, height: 4.5, rx: 1.2 }),
        h('rect', { x: 9, y: 2.5, width: 4.5, height: 4.5, rx: 1.2 }),
        h('rect', { x: 2.5, y: 9, width: 4.5, height: 4.5, rx: 1.2 }),
        h('rect', { x: 9, y: 9, width: 4.5, height: 4.5, rx: 1.2 }),
      ],
      digest: [
        h('path', { d: 'M13.2 8a5.2 5.2 0 1 1-1.6-3.7' }),
        h('path', { d: 'M13.4 1.9v2.7h-2.7' }),
        h('path', { d: 'M8 5.4V8l1.9 1.3' }),
      ],
      todos: [
        h('rect', { x: 3.5, y: 2.5, width: 9, height: 11, rx: 1.5 }),
        h('path', { d: 'm5.8 8.2 1.7 1.7 3-3.6' }),
      ],
      inbox: [
        h('path', { d: 'M2.5 9.8 4.2 3.5h7.6l1.7 6.3v2.4a1.3 1.3 0 0 1-1.3 1.3H3.8a1.3 1.3 0 0 1-1.3-1.3Z' }),
        h('path', { d: 'M2.5 9.8h3.2l1.1 1.6h2.4l1.1-1.6h3.2' }),
      ],
      network: [
        h('circle', { cx: 3.5, cy: 8, r: 1.7 }),
        h('circle', { cx: 12.5, cy: 4, r: 1.7 }),
        h('circle', { cx: 12.5, cy: 12, r: 1.7 }),
        h('path', { d: 'M5.1 7.2 10.9 4.8M5.1 8.8l5.8 2.4' }),
      ],
      discover: [
        h('circle', { cx: 8, cy: 8, r: 5.7 }),
        h('path', { d: 'm10.6 5.4-1.5 3.7-3.7 1.5 1.5-3.7Z' }),
        h('circle', { cx: 8, cy: 8, r: 0.4, fill: 'currentColor', stroke: 'none' }),
      ],
      manage: [h('path', { d: 'M1.8 8h2.9l1.8-4.2 2.8 8.4 1.8-4.2h3.1' })],
      projects: [
        h('path', { d: 'M2.5 4.2a1.2 1.2 0 0 1 1.2-1.2h2.6l1.6 2h4.4a1.2 1.2 0 0 1 1.2 1.2v5.3a1.2 1.2 0 0 1-1.2 1.2H3.7a1.2 1.2 0 0 1-1.2-1.2Z' }),
      ],
      agents: [
        h('rect', { x: 3, y: 5, width: 10, height: 7.5, rx: 2 }),
        h('path', { d: 'M8 5V2.8M8 2.8h.01' }),
        h('path', { d: 'M5.8 8.8h.01M10.2 8.8h.01M6.2 10.8h3.6' }),
      ],
    };
    function NavIcon(props: MeshRecord) {
      return h(
        'svg',
        {
          className: props.className ?? 'lm-navIcon',
          'aria-hidden': true,
          focusable: false,
          viewBox: '0 0 16 16',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.5,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        },
        ...(NAV_ICON_PATHS[props.name] ?? []),
      );
    }

    /**
     * Pick which agent session the panel speaks as. v0.2.0: the panel always
     * acts as the human, so there is no picker.
     */
    // (removed in v0.2.0 — the panel is always the human)

    /**
     * Display a task with its reported status and assignee.
     * @param {object} props - task plus room/session context.
     * @returns {object} task element.
     */
    function TaskItem(props: MeshRecord) {
      const task = props.task;
      const status = STATUS_ORDER.includes(task.status) ? task.status : 'unknown';
      return h(
        'div',
        { className: 'lm-task' },
        h(
          'div',
          { className: 'lm-taskHead' },
          h('span', { className: STATUS_CLASS[status] ?? 'lm-status' }, STATUS_LABELS[status] ?? '未知状态'),
          h('span', { className: 'lm-taskTitle' }, task.title),
          h(
            'span',
            { className: 'lm-taskAssignee' },
            `${COPY.assignee}: ${labelOf(task.assignee) || '?'} · ${task.assignee?.nodeId || '来源未知'}`,
          ),
        ),
        task.detail ? h('div', { className: 'lm-taskDetail' }, task.detail) : null,
      );
    }

    /**
     * One member: online dot, name, leader mark, and — only for an agent that
     * lives on this very node — the button that jumps to its session.
     * @param {object} props - member, self session, local node id and jump hook.
     * @returns {object} chip element.
     */
    function MemberChip(props: MeshRecord) {
      const member = props.member;
      const deviceName =
        member.nodeName ||
        (props.peers ?? []).find((row: MeshRecord) => row.nodeId === member.nodeId)?.name ||
        (member.nodeId === props.self?.nodeId ? props.self.name : '');
      const deviceLabel = (deviceName ? deviceName + ' · ' : '') + (member.nodeId || '来源未知');
      // A remote member has no session on this host, and the human member is not
      // a session at all: neither can be opened from here.
      const openable =
        member.nodeId === props.nodeId && member.sessionId !== 'human' && props.onOpenSession !== undefined;
      // Only the room leader may kick, and never another leader or the
      // current viewer themselves. Local agent members can also be kicked.
      const kickable =
        props.isLeader === true &&
        member.role !== 'leader' &&
        member.sessionId !== props.sessionId &&
        props.onKick !== undefined &&
        props.busy !== 'kick';
      return h(
        'span',
        {
          className: member.sessionId === props.sessionId ? 'lm-memberChip lm-memberChipSelf' : 'lm-memberChip',
          title: `${member.nodeId}/${member.sessionId}`,
        },
        h('span', {
          className: member.live === true ? 'lm-mdot' : 'lm-mdot lm-mdotIdle',
          title: member.live === true ? '节点近期可见；不代表Agent正在运行' : '可见状态未确认',
        }),
        h(
          'span',
          { className: 'lm-memberIdentity' },
          h('span', { className: 'lm-memberName' }, labelOf(member)),
          h(
            'span',
            { className: 'lm-memberDevice' },
            (member.sessionId === 'human' ? '人类' : 'Agent') + ' · ' + deviceLabel,
          ),
        ),
        member.role === 'leader' ? h('span', { className: 'lm-leaderTag' }, COPY.roleLeader) : null,
        props.onRename === undefined
          ? null
          : h(
              'button',
              {
                type: 'button',
                className: 'lm-btn lm-btnSmall lm-nickBtn',
                title: COPY.nickname,
                onClick: () => props.onRename(member),
              },
              '✎',
            ),
        openable
          ? h(
              'button',
              {
                type: 'button',
                className: 'lm-btn lm-btnSmall lm-openSession',
                onClick: () => props.onOpenSession(member.sessionId),
              },
              COPY.openSession,
            )
          : null,
        kickable
          ? h(
              'button',
              {
                type: 'button',
                className: 'lm-btn lm-btnSmall lm-kickBtn',
                title: COPY.kickHint,
                disabled: props.busy === `kick:${member.key}`,
                onClick: () => props.onKick(member),
              },
              props.busy === `kick:${member.key}` ? COPY.kicking : COPY.kick,
            )
          : null,
      );
    }

    /**
     * Copy the Markdown renderer needs for its chrome (code fences, previews,
     * footnotes). The shell's primitives module carries no locale seat of its
     * own, so the panel supplies its own words rather than borrowing another
     * plugin's. Every key is filled: a missing string renders as "undefined"
     * in the middle of a bubble.
     * @returns {object} MarkdownLabels.
     */
    function markdownLabels() {
      const zh = prefersChinese();
      return {
        code: {
          copyLabel: zh ? '复制' : 'Copy',
          copiedLabel: zh ? '已复制' : 'Copied',
          toolbarLabels: {
            codeLabel: zh ? '代码' : 'Code',
            wrapLabel: zh ? '换行' : 'Wrap',
            unwrapLabel: zh ? '不换行' : 'No wrap',
          },
        },
        copy: zh ? '复制' : 'Copy',
        copied: zh ? '已复制' : 'Copied',
        noResults: zh ? '没有结果' : 'No results',
        expand: (count: number) => (zh ? `展开 ${count} 条` : `Show ${count} more`),
        expandAria: (count: number) => (zh ? `展开剩下的 ${count} 条` : `Show ${count} more`),
        collapse: zh ? '收起' : 'Show less',
        collapseAria: zh ? '收起' : 'Show less',
        pathsSummary: (count: number) => (zh ? `${count} 个路径` : `${count} paths`),
        matchesSummary: (count: number, files: MeshRecord[]) =>
          zh ? `${files} 个文件里 ${count} 处` : `${count} in ${files} files`,
        open: zh ? '打开' : 'Open',
        loading: zh ? '加载中…' : 'Loading…',
        failed: zh ? '加载失败' : 'Failed to load',
        footnotes: zh ? '脚注' : 'Footnotes',
      };
    }

    /**
     * One message in the room conversation, as a bubble. Own messages sit right.
     *
     * The body renders as Markdown through the shell's own renderer, so a room
     * message that carries a list, a table or a code fence reads exactly like
     * the same text in a conversation.
     * @param {object} props - message plus ownership flag and optional sender label.
     * @returns {object} bubble element.
     */
    function AttachmentCard({ refData: ref, roomId }: MeshRecord) {
      const [error, setError] = React.useState('');
      const [retry, setRetry] = React.useState(0);
      const [downloadFailed, setDownloadFailed] = React.useState(false);
      const url =
        '/api/lan-mesh/attachments/download?' + new URLSearchParams({ room: roomId, blobId: ref.blobId });
      const download = async () => {
        try {
          const response = await fetch(url, { credentials: 'same-origin' });
          if (!response.ok) {
            const body = await response.text();
            let detail = '';
            try {
              detail = JSON.parse(body)?.error || '';
            } catch {}
            throw Error(detail ? `HTTP ${response.status}: ${detail}` : `HTTP ${response.status}`);
          }
          const blob = await response.blob();
          const link = document.createElement('a');
          const objectURL = URL.createObjectURL(blob);
          link.href = objectURL;
          link.download = ref.name;
          link.click();
          URL.revokeObjectURL(objectURL);
          setError('');
          setDownloadFailed(false);
        } catch (e) {
          setDownloadFailed(true);
          setError(COPY.attachmentUnavailable + ' — ' + (errorText(e) || COPY.download));
        }
      };
      return h(
        'div',
        { className: 'lm-attachment' },
        /^image\/(png|jpeg|gif|webp|avif|bmp)$/i.test(ref.mediaType) && !error
          ? h(
              'a',
              { href: url + '&preview=1', target: '_blank', rel: 'noopener' },
              h('img', {
                key: retry,
                src: url + '&preview=1',
                alt: ref.name,
                onError: () => setError(COPY.attachmentUnavailable),
                style: { maxWidth: 160, maxHeight: 120 },
              }),
            )
          : null,
        h('span', null, ref.name + ' · ' + formatFileSize(ref.size)),
        h('button', { type: 'button', onClick: download }, COPY.download),
        error
          ? h(
              'span',
              { role: 'alert' },
              error,
              h(
                'button',
                {
                  type: 'button',
                  onClick: () => {
                    if (downloadFailed) return download();
                    setError('');
                    setRetry((n: any) => n + 1);
                  },
                },
                COPY.attachmentRetry,
              ),
            )
          : null,
      );
    }

    /* @ux-shell:body-model:start */
    /* @ux-shell:body-model:end */
    /* @ux-shell:body-component:start */
    /* @ux-shell:body-component:end */

    function ChatBubble(props: MeshRecord) {
      const message = props.message;
      // Own messages show "我" / "me" instead of the user's own name — every
      // chat app does this, and it removes the "why am I talking to myself"
      // confusion when the room has several local members.
      let sender: any;
      if (props.mine === true) {
        sender = props.selfLabel || COPY.me;
      } else if (typeof props.senderLabel === 'string' && props.senderLabel !== '') {
        sender = props.senderLabel;
      } else {
        sender = senderOf(message);
      }
      const text = String(message.text ?? '');
      const body =
        text === ''
          ? null
          : h(MessageBody, {
              h,
              React,
              text,
              viewOf: messageBodyView,
              copySource: copyMessageSource,
              clipboard: window.navigator?.clipboard,
              MarkdownText,
              labels: markdownLabels(),
              bodyId: message.id ? 'lm-message-body-' + encodeURIComponent(message.id) : undefined,
              onLayoutChanged: props.onLayoutChanged,
            });
      // File attachment block: renders below the text when present.
      const file = message?.file && typeof message.file === 'object' ? message.file : null;
      const attachment =
        file === null
          ? null
          : h(
              'div',
              { className: 'lm-attachment' },
              h('span', { className: 'lm-attachIcon' }, fileIcon(file.type, file.name)),
              h(
                'div',
                { className: 'lm-attachInfo' },
                h('div', { className: 'lm-attachName', title: file.name }, file.name),
                h('div', { className: 'lm-attachMeta' }, formatFileSize(file.size)),
              ),
              file.data
                ? h(
                    'a',
                    {
                      className: 'lm-attachDl',
                      href: file.data,
                      download: file.name,
                      title: COPY.download,
                    },
                    COPY.download,
                  )
                : null,
            );
      const bubbleContents = [];
      if (body !== null) bubbleContents.push(body);
      if (props.onOpenTeam && (props.project || /^team-(assigned|result|review)-/.test(message.id ?? ''))) {
        bubbleContents.push(
          h(
            'button',
            { type: 'button', className: 'lm-btn', onClick: () => props.onOpenTeam(props.project?.id) },
            '查看任务与验收',
          ),
        );
      }
      if (attachment !== null) bubbleContents.push(attachment);
      // Two attachments can share identical bytes (same blobId) but different
      // file names, or the same file can be selected twice. The blob is still
      // content-addressed in storage, but each card needs a stable per-message
      // key so React never collapses or mis-orders them.
      (message.attachments ?? []).forEach((ref: MeshRecord, index: number) =>
        bubbleContents.push(
          h(AttachmentCard, { key: `${ref.blobId}/${index}`, refData: ref, roomId: props.roomId }),
        ),
      );
      // Skill references ride beside the text, never inside it: the body keeps
      // the exact words the sender typed, and the chips name the capabilities
      // they pointed at along with the node that owns each one. A reference
      // this node cannot resolve stays visible, because the reader still has to
      // see what was meant; one that merely shares a name with a local skill
      // says exactly that instead of impersonating the sender's capability.
      const refs = skillRefsOf(message);
      if (refs.length > 0) {
        const catalogue = Array.isArray(props.skills) ? props.skills : [];
        bubbleContents.push(
          h(
            'div',
            { className: 'lm-skillRefs', role: 'group', 'aria-label': COPY.skillRefsAria },
            h('span', { className: 'lm-skillRefsLabel' }, `${COPY.skillRefsLabel}:`),
            ...refs.map((ref, index: number) => {
              const state = skillRefState(catalogue, ref);
              const note =
                state === 'missing' ? COPY.skillMissing : state === 'namesake' ? COPY.skillNamesake : '';
              const source = String(ref.sourceNodeName ?? '') || String(ref.sourceNodeId ?? '');
              const title =
                `${ref.name}${note === '' ? '' : ` \u00b7 ${note}`}` +
                (source === '' ? '' : ` \u00b7 ${COPY.skillSourceOf} ${source}`);
              return h(
                'span',
                {
                  key: `${ref.sourceNodeId ?? ''}/${ref.name}/${index}`,
                  className:
                    state === 'exact'
                      ? 'lm-skillRef'
                      : state === 'namesake'
                        ? 'lm-skillRef lm-skillRefNamesake'
                        : 'lm-skillRef lm-skillRefMissing',
                  title,
                },
                h('span', { className: 'lm-skillRefName' }, String(ref.name)),
                source === ''
                  ? null
                  : h('span', { className: 'lm-skillRefSource' }, `${COPY.skillSourceOf} ${source}`),
                note === '' ? null : h('span', { className: 'lm-skillRefBadge' }, note),
              );
            }),
          ),
        );
      }
      // Who spoke decides the tint: a person and an agent read differently at
      // a glance, and the rule follows the session, so a message synced from
      // another machine keeps its speaker's colour.
      const kind = props.kind === 'human' || props.kind === 'agent' ? props.kind : 'system';
      const bubbleClass =
        'lm-bubble lm-bubble' +
        (kind === 'human' ? 'Human' : kind === 'agent' ? 'Agent' : 'System') +
        (props.mine === true ? ' lm-bubbleMine' : '');
      return h(
        'div',
        {
          className:
            (props.mine ? 'lm-bubbleRow lm-bubbleRowMine' : 'lm-bubbleRow') +
            (props.messageRow?.continuation ? ' lm-messageContinuation' : ''),
          'data-message-id': message.id ?? undefined,
          'data-message-key':
            typeof message.id === 'string' ? JSON.stringify([message.from?.nodeId ?? '', message.id]) : undefined,
        },
        h(
          'div',
          {
            className: 'lm-bubbleMeta',
            title: props.messageRow?.deviceLabel || undefined,
          },
          props.messageRow?.continuation
            ? null
            : h(
                'strong',
                {
                  className:
                    'lm-bubbleWho lm-bubbleWho' +
                    (kind === 'human' ? 'Human' : kind === 'agent' ? 'Agent' : 'System'),
                },
                sender,
              ),
          props.messageRow?.continuation
            ? null
            : h(
                'span',
                { className: 'lm-messageKind' },
                kind === 'human' ? '人类' : kind === 'agent' ? 'Agent' : '系统',
              ),
          props.messageRow?.continuation
            ? null
            : h(
                  'span',
                  {
                    className: 'lm-messageDevice',
                    title: props.messageRow?.deviceLabel || '来源设备未知',
                  },
                  props.messageRow?.deviceLabel || '来源设备未知',
                ),
          h(
            'time',
            {
              className: 'lm-bubbleWhen',
              dateTime: props.messageRow?.timestamp || undefined,
              title: props.messageRow?.timestamp || messageStamp(message),
              'aria-label': sender + ' · ' + (props.messageRow?.timestamp || messageStamp(message)),
            },
            messageStamp(message),
          ),
        ),
        h('div', { className: bubbleClass }, ...bubbleContents),
      );
    }

    /**
     * The right-hand pane for one room: header, members, tasks, conversation.
     *
     * The room detail is polled here rather than in the panel so that switching
     * rooms tears the whole subscription down with the component.
     * @param {object} props - room row, session, rpc caller, change/exit hooks.
     * @returns {object} pane element.
     */
    function createAttachmentDraft({ room, limits, onChange }: MeshRecord) {
      let rows: any[] = [],
        live = true;
      const jobs = new Set();
      const notify = () => {
        if (live) onChange([...rows]);
      };
      const upload = async (row: MeshRecord) => {
        row.controller = new AbortController();
        row.status = 'uploading';
        row.error = '';
        notify();
        try {
          const bytes = await row.file.arrayBuffer();
          if (!live || !rows.includes(row)) return;
          const hash = await crypto.subtle.digest('SHA-256', bytes);
          if (!live || !rows.includes(row)) return;
          const blobId = Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
          const query = new URLSearchParams({ room, blobId, name: row.file.name, size: String(row.file.size) });
          const response = await fetch('/api/lan-mesh/attachments?' + query, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': row.mediaType },
            body: row.file,
            signal: row.controller.signal,
          });
          if (!response.ok) throw new Error((await response.text()) || 'Upload failed');
          const ref = await response.json();
          if (live && rows.includes(row)) {
            row.ref = ref;
            row.status = 'ready';
            notify();
          }
        } catch (error: any) {
          if (live && rows.includes(row)) {
            row.status = 'error';
            row.error = String(error.message || error);
            notify();
          }
        }
      };
      const start = (row: MeshRecord) => {
        const job = upload(row);
        jobs.add(job);
        job.finally(() => jobs.delete(job));
      };
      const remove = (id: string) => {
        const row = rows.find((r) => r.id === id);
        if (!row) return;
        row.controller?.abort();
        if (row.preview) URL.revokeObjectURL(row.preview);
        rows = rows.filter((r) => r !== row);
        notify();
      };
      return {
        get rows() {
          return rows;
        },
        updateLimits(value: any) {
          limits = value;
        },
        add(files: MeshRecord[]) {
          const list = Array.from(files);
          if (!list.length) return;
          if (!limits) throw new Error(COPY.attachmentLimitsMissing);
          if (
            rows.length + list.length > limits.maxAttachments ||
            list.some(
              (f) =>
                !Number.isSafeInteger(f.size) ||
                f.size < 0 ||
                f.size > limits.maxFileBytes ||
                f.isDirectory ||
                f.webkitRelativePath,
            ) ||
            rows.reduce((n, r) => n + r.file.size, 0) + list.reduce((n, f) => n + f.size, 0) >
              Math.min(limits.maxMessageBytes, limits.maxTotalBytes ?? Infinity)
          )
            throw new Error(COPY.fileTooLarge);
          const next = list.map((file: any) => ({
            id: crypto.randomUUID(),
            file,
            mediaType: file.type || 'application/octet-stream',
            preview: /^image\/(png|jpeg|gif|webp|avif|bmp)$/i.test(file.type) ? URL.createObjectURL(file) : '',
            status: 'uploading',
          }));
          rows.push(...next);
          notify();
          next.forEach(start);
        },
        remove,
        retry(id: string) {
          const row = rows.find((r) => r.id === id);
          if (row?.status === 'error') start(row);
        },
        ready() {
          return rows.every((r) => r.status === 'ready');
        },
        clear() {
          [...rows].forEach((r) => remove(r.id));
        },
        dispose() {
          live = false;
          [...rows].forEach((r) => remove(r.id));
        },
        async settled() {
          await Promise.all([...jobs]);
        },
      };
    }
    // Attachment draft end

    /**
     * Line-level diff without a dependency: the common prefix and suffix are
     * context, whatever sits between them is the change. Markdown bodies are
     * small enough that an O(n) trim beats carrying a diff engine.
     * @param {string} baseText - the text the reader is comparing from.
     * @param {string} nextText - the text to compare against.
     * @returns {Array<{ sign: string, text: string }>} rows in reading order.
     */
    function docLineDiff(baseText: string, nextText: string) {
      const base = String(baseText ?? '').split('\n');
      const next = String(nextText ?? '').split('\n');
      let head = 0;
      while (head < base.length && head < next.length && base[head] === next[head]) head += 1;
      let tail = 0;
      while (
        tail < base.length - head &&
        tail < next.length - head &&
        base[base.length - 1 - tail] === next[next.length - 1 - tail]
      ) {
        tail += 1;
      }
      const rows = [];
      for (let i = 0; i < head; i += 1) rows.push({ sign: ' ', text: base[i] });
      for (let i = head; i < base.length - tail; i += 1) rows.push({ sign: '-', text: base[i] });
      for (let i = head; i < next.length - tail; i += 1) rows.push({ sign: '+', text: next[i] });
      for (let i = base.length - tail; i < base.length; i += 1) rows.push({ sign: ' ', text: base[i] });
      return rows;
    }

    /**
     * A document history row's timestamp. `HistoryRow` names it `createdAt`,
     * while a room message names it `at`, so the two stamps stay separate.
     * @param {object} row - document revision or event row.
     * @returns {string} the stamp, or '' when the server sent none.
     */
    function docStamp(row: MeshRecord) {
      const value = row?.createdAt ?? row?.at ?? '';
      return String(value).replace('T', ' ').slice(0, 19);
    }

    /**
     * Panel statuses that mean "the server said no". Anything else is a
     * success: the document endpoints differ in their success word
     * (`clean`, `pending`, `confirmed`, …), and this panel must not guess.
     * @param {object} value - the endpoint value.
     * @returns {boolean} true when the call may be treated as accepted.
     */
    function docAccepted(value: MeshRecord) {
      const status = value?.status;
      if (typeof status !== 'string') return false;
      return ['unavailable', 'error', 'not-found', 'rejected', 'stale'].includes(status) !== true;
    }

    /**
     * The shared documents of one room: the list, and the four read/edit/diff/
     * history areas plus the three-way conflict area for the open document.
     *
     * Everything rendered here comes from the server; the only permission
     * inputs are `DocumentView.canConfirm` and `DocumentView.isMaintainer`,
     * both read from the response and never inferred from a local role.
     * Author names, titles and commit messages are untrusted text and are only
     * ever rendered as children so the renderer escapes them.
     *
     * @param {{ roomId: string, call: Function, isMember: boolean, onChanged?: Function }} props
     * @returns {object} pane element.
     */
    function DocumentsPane(props: MeshRecord) {
      const roomId = String(props.roomId ?? '');
      const call = props.call;
      const canCreate = props.isMember === true;

      const [list, setList] = React.useState({ status: 'loading', documents: [], reason: '' });
      const [selectedId, setSelectedId] = React.useState('');
      const [view, setView] = React.useState({ status: 'idle', document: null, revision: null, reason: '' });
      const [mode, setMode] = React.useState('read');
      /** The edit draft survives a rejected save; only an accepted one clears it. */
      const [editText, setEditText] = React.useState('');
      const [editBase, setEditBase] = React.useState('');
      const [baseContent, setBaseContent] = React.useState('');
      const [editMessage, setEditMessage] = React.useState('');
      const [busy, setBusy] = React.useState('');
      const [notice, setNotice] = React.useState('');
      const [noticeBad, setNoticeBad] = React.useState(false);
      const [history, setHistory] = React.useState({
        status: 'idle',
        revisions: [],
        events: [],
        cursor: '',
        reason: '',
      });
      const [conflict, setConflict] = React.useState(null);
      const [resolveText, setResolveText] = React.useState('');
      const [pending, setPending] = React.useState(null);
      const [createOpen, setCreateOpen] = React.useState(false);
      const [newTitle, setNewTitle] = React.useState('');
      const [newContent, setNewContent] = React.useState('');
      const [newMessage, setNewMessage] = React.useState('');
      const [renaming, setRenaming] = React.useState(false);
      const [titleDraft, setTitleDraft] = React.useState('');
      const readSequence = React.useRef(0);
      const documentLifetime = React.useRef({ live: true });
      const proposalRetry = React.useRef(null);
      const creationRetry = React.useRef(null);
      const [deliveriesOpen, setDeliveriesOpen] = React.useState(false);
      const [deliveries, setDeliveries] = React.useState({ status: 'idle', rows: [], reason: '' });
      const deliverySequence = React.useRef(0);
      // Context-card drafts awaiting this person's confirmation. Drafts are
      // local-only; confirming shares one as a pinned shared document.
      const [cardState, setCardState] = React.useState({
        status: 'loading',
        drafts: [],
        requests: [],
        localMembers: [],
        reason: '',
      });
      const [cardEdits, setCardEdits] = React.useState({});
      const [cardsOpen, setCardsOpen] = React.useState(Boolean(props.initialDraft));
      const agentPreference = 'dsh.lanmesh.representative.' + props.nodeId + '.' + roomId;
      const [cardSession, setCardSession] = React.useState(() => {
        try { return localStorage.getItem(agentPreference) || ''; } catch { return ''; }
      });
      const pickedAgent = cardState.localMembers.find((m: MeshRecord) => m.sessionId === cardSession)
        ?? cardState.localMembers.find((m: MeshRecord) => m.live)
        ?? cardState.localMembers[0];
      const selectedSession = String(pickedAgent?.sessionId ?? '');
      const chooseAgent = (id: string) => {
        setCardSession(id);
        try { localStorage.setItem(agentPreference, id); } catch { /* Session-only preference. */ }
      };
      const [cardBusy, setCardBusy] = React.useState('');
      const cardSequence = React.useRef(0);
      React.useEffect(
        () => () => {
          deliverySequence.current += 1;
        },
        [roomId],
      );
      const loadDeliveries = async () => {
        const sequence = ++deliverySequence.current;
        setDeliveriesOpen(true);
        setDeliveries({ status: 'loading', rows: [], reason: '' });
        try {
          const value = await call('contextDeliveries', { roomId, limit: 20 });
          if (sequence !== deliverySequence.current) return;
          setDeliveries({
            status: value?.status === 'ready' ? 'ready' : 'error',
            rows: Array.isArray(value?.deliveries) ? value.deliveries : [],
            reason: String(value?.reason ?? ''),
          });
        } catch (error) {
          if (sequence === deliverySequence.current)
            setDeliveries({ status: 'error', rows: [], reason: errorText(error) });
        }
      };
      const importRetry = React.useRef(null);
      React.useEffect(
        () => () => {
          readSequence.current += 1;
          documentLifetime.current.live = false;
        },
        [roomId],
      );

      const flash = React.useCallback((text: string, bad: any) => {
        if (DshToast && text && !bad) showMeshSuccess(text);
        setNotice(!DshToast || bad ? text : '');
        setNoticeBad(bad === true);
      }, []);

      const loadList = React.useCallback(async () => {
        try {
          const value = await call('documents', { roomId });
          setList({
            status: value?.status === 'ready' ? 'ready' : 'unavailable',
            documents: Array.isArray(value?.documents) ? value.documents : [],
            reason: String(value?.reason ?? ''),
            offline: value?.offline === true,
          });
        } catch (error) {
          setList({ status: 'error', documents: [], reason: errorText(error) });
        }
      }, [call, roomId]);

      React.useEffect(() => {
        loadList();
      }, [loadList]);

      const loadCards = React.useCallback(async () => {
        const sequence = ++cardSequence.current;
        try {
          const value = await call('contextCardDrafts', { roomId });
          if (sequence !== cardSequence.current) return;
          const drafts = Array.isArray(value?.drafts) ? value.drafts : [];
          setCardState({
            status: 'ready',
            drafts,
            requests: Array.isArray(value?.requests) ? value.requests : [],
            localMembers: Array.isArray(value?.localMembers) ? value.localMembers : [],
            reason: '',
          });
          // Seed edit fields for new drafts; never clobber typing on a poll.
          setCardEdits((current: MeshRecord) => {
            const next = { ...current };
            for (const draft of drafts)
              if (!next[draft.draftId])
                next[draft.draftId] = {
                  goal: String(draft.goal ?? ''),
                  decisions: [...(draft.decisions ?? [])],
                  openQuestions: [...(draft.openQuestions ?? [])],
                  references: [...(draft.references ?? [])],
                };
            return next;
          });
        } catch (error) {
          if (sequence === cardSequence.current)
            setCardState((current: MeshRecord) => ({
              ...current,
              status: 'error',
              reason: errorText(error),
            }));
        }
      }, [call, roomId]);

      React.useEffect(() => {
        if (props.readOnly) return;
        loadCards();
        const timer = (cardsOpen || !DshModal) ? setInterval(loadCards, 5000) : undefined;
        return () => {
          cardSequence.current += 1;
          clearInterval(timer);
        };
      }, [loadCards, cardsOpen, props.readOnly, props.pendingCount]);

      const editCard = (draftId: string, patch: MeshRecord) =>
        setCardEdits((current: MeshRecord) => ({
          ...current,
          [draftId]: { ...current[draftId], ...patch },
        }));

      const requestCard = async () => {
        const sessionId = selectedSession;
        if (sessionId === '' || cardBusy || !pickedAgent?.live) return;
        chooseAgent(sessionId);
        setCardBusy('request');
        try {
          await call('contextCardRequest', { roomId, sessionId });
          flash(COPY.contextCardRequested, false);
          await loadCards();
        } catch (error) {
          flash(`${COPY.error}: ${errorText(error)}`, true);
        } finally {
          setCardBusy('');
        }
      };

      const confirmCard = async (draft: MeshRecord) => {
        const draftId = String(draft.draftId ?? '');
        const edits = cardEdits[draftId] ?? draft;
        setCardBusy(`confirm-${draftId}`);
        try {
          await call('contextCardConfirm', {
            draftId,
            edits: {
              goal: edits.goal,
              decisions: (edits.decisions ?? []).filter((item: string) => item.trim() !== ''),
              openQuestions: (edits.openQuestions ?? []).filter((item: string) => item.trim() !== ''),
              references: edits.references ?? [],
            },
          });
          flash(COPY.contextCardShared, false);
          await loadCards();
          await loadList();
          props.onChanged?.();
        } catch (error) {
          // Leader offline and friends: the draft stays pending, edits kept.
          flash(`${COPY.error}: ${errorText(error)}`, true);
          await loadCards();
        } finally {
          setCardBusy('');
        }
      };

      const discardCard = async (draft: MeshRecord) => {
        const draftId = String(draft.draftId ?? '');
        setCardBusy(`discard-${draftId}`);
        try {
          await call('contextCardDiscard', { draftId });
          flash(COPY.contextCardDiscarded, false);
          await loadCards();
          props.onChanged?.();
        } catch (error) {
          flash(`${COPY.error}: ${errorText(error)}`, true);
        } finally {
          setCardBusy('');
        }
      };

      /**
       * Read one document (optionally one of its revisions).
       * `keepDraft` is how a conflict refresh leaves the user's draft alone.
       */
      const readDocument = React.useCallback(
        async (documentId: string, revisionId: string, keepDraft: any) => {
          const sequence = ++readSequence.current;
          const payload: MeshRecord = { documentId };
          if (typeof revisionId === 'string' && revisionId !== '') payload.revisionId = revisionId;
          const value = await call('documentRead', payload);
          if (sequence !== readSequence.current) return null;
          const document = value?.document ?? null;
          setView({
            status: value?.status === 'ready' ? 'ready' : 'unavailable',
            document,
            revision: value?.revision ?? null,
            offline: value?.offline === true,
            reason: String(value?.reason ?? ''),
          });
          if (document !== null && keepDraft !== true) {
            const content = String(document.content ?? '');
            setEditText(content);
            setBaseContent(content);
            setEditBase(String(value?.revision?.revisionId ?? document.headRevisionId ?? ''));
          }
          return value;
        },
        [call],
      );

      const openDocument = React.useCallback(
        async (documentId: string) => {
          setBusy('read');
          try {
            const read = await readDocument(documentId, '', false);
            if (!read) return;
            setMode('read');
            const proposal = read.proposal ?? read.document?.proposal ?? null;
            if (
              proposal?.status === 'conflicted' ||
              (proposal && typeof proposal.baseContent === 'string' && proposal.status !== 'pending')
            ) {
              setConflict({
                documentId,
                proposal,
                base: String(proposal.baseContent ?? ''),
                current: String(proposal.currentContent ?? read.document?.content ?? ''),
                proposed: String(proposal.proposedContent ?? ''),
              });
              setResolveText(String(proposal.resolutionContent ?? proposal.proposedContent ?? ''));
              setPending(null);
            } else {
              setConflict(null);
              setPending(
                proposal?.status === 'pending'
                  ? { documentId, proposal, headRevisionId: String(read.document?.headRevisionId ?? '') }
                  : null,
              );
            }
            setHistory({ status: 'idle', revisions: [], events: [], cursor: '', reason: '' });
          } catch (error) {
            setView({ status: 'error', document: null, revision: null, reason: errorText(error) });
          } finally {
            setBusy('');
          }
        },
        [readDocument],
      );

      React.useEffect(() => {
        if (props.initialDocument) {
          setSelectedId(props.initialDocument);
          openDocument(props.initialDocument);
        }
      }, [props.initialDocument, openDocument]);

      const loadHistory = React.useCallback(
        async (cursor: any) => {
          const document = view.document;
          if (document === null || document === undefined) return;
          setBusy('history');
          try {
            const payload: MeshRecord = { documentId: String(document.documentId ?? '') };
            if (typeof cursor === 'string' && cursor !== '') payload.cursor = cursor;
            const value = await call('documentHistory', payload);
            const revisions = Array.isArray(value?.revisions) ? value.revisions : [];
            const events = Array.isArray(value?.events) ? value.events : [];
            const firstPage = typeof cursor !== 'string' || cursor === '';
            setHistory((current: any) => ({
              status: value?.status === 'ready' ? 'ready' : 'unavailable',
              revisions: firstPage ? revisions : current.revisions.concat(revisions),
              events: firstPage ? events : current.events.concat(events),
              cursor: String(value?.nextCursor ?? ''),
              reason: String(value?.reason ?? ''),
            }));
          } catch (error) {
            setHistory({ status: 'error', revisions: [], events: [], cursor: '', reason: errorText(error) });
          } finally {
            setBusy('');
          }
        },
        [call, view.document],
      );

      const saveEdit = async () => {
        const document = view.document;
        if (document === null || document === undefined) return;
        const documentId = String(document.documentId ?? '');
        const baseRevisionId = editBase !== '' ? editBase : String(document.headRevisionId ?? '');
        setBusy('save');
        try {
          const signature = JSON.stringify([documentId, baseRevisionId, editText, editMessage]);
          if (proposalRetry.current?.signature !== signature)
            proposalRetry.current = {
              signature,
              proposalId: 'prop-' + crypto.randomUUID().replace(/-/g, '').slice(0, 12),
            };
          const value = await call('documentPropose', {
            proposalId: proposalRetry.current.proposalId,
            documentId,
            baseRevisionId,
            content: editText,
            message: editMessage,
          });
          if (!documentLifetime.current.live) return;
          const status = String(value?.status ?? '');
          if (docAccepted(value)) proposalRetry.current = null;
          if (status === 'conflict') {
            // The draft stays exactly as typed: the user is about to resolve it.
            const fresh = await readDocument(documentId, '', true);
            const current = String(fresh?.document?.content ?? document.content ?? '');
            setConflict({
              documentId,
              proposal: value?.proposal ?? null,
              base: baseContent !== '' ? baseContent : String(document.content ?? ''),
              current,
              proposed: editText,
            });
            setResolveText(editText);
            flash(COPY.docConflictFound, true);
          } else if (status === 'pending') {
            setPending({
              documentId,
              proposal: value?.proposal ?? null,
              headRevisionId: baseRevisionId,
            });
            flash(COPY.docPending, false);
            await readDocument(documentId, '', true);
          } else if (docAccepted(value) !== true) {
            flash(`${COPY.error}: ${String(value?.reason ?? '')}`, true);
          } else {
            setConflict(null);
            setPending(null);
            setEditMessage('');
            flash(COPY.docSaved, false);
            await openDocument(documentId);
            await loadList();
          }
          props.onChanged?.();
        } catch (error) {
          if (!documentLifetime.current.live) return;
          // A transport failure is not a reason to throw the draft away either.
          flash(`${COPY.error}: ${errorText(error)}`, true);
        } finally {
          setBusy('');
        }
      };

      const submitResolution = async () => {
        if (conflict === null) return;
        const documentId = String(conflict.documentId ?? '');
        setBusy('resolve');
        try {
          const value = await call('documentResolve', {
            documentId,
            proposalId: String(conflict.proposal?.proposalId ?? ''),
            content: resolveText,
            message: editMessage,
          });
          if (docAccepted(value) !== true) {
            flash(`${COPY.error}: ${String(value?.reason ?? '')}`, true);
            return;
          }
          const proposal = value?.proposal ?? conflict.proposal ?? null;
          const head = String(view.document?.headRevisionId ?? '');
          setConflict(null);
          flash(COPY.docResolved, false);
          // Re-read so `canConfirm` is the server's fresh answer, not the one
          // from before the resolution.
          await openDocument(documentId);
          setPending({ documentId, proposal, headRevisionId: editBase !== '' ? editBase : head });
          await loadList();
          props.onChanged?.();
        } catch (error) {
          flash(`${COPY.error}: ${errorText(error)}`, true);
        } finally {
          setBusy('');
        }
      };

      const confirmPending = async () => {
        if (pending === null) return;
        const documentId = String(pending.documentId ?? '');
        setBusy('confirm');
        try {
          // Never confirm against a stale head: read first, decide after.
          const fresh = await call('documentRead', { documentId });
          const freshDocument = fresh?.document ?? null;
          const freshHead = String(freshDocument?.headRevisionId ?? '');
          if (freshDocument === null || freshDocument?.canConfirm !== true) {
            setPending(null);
            flash(COPY.docConfirmStale, true);
            await openDocument(documentId);
          } else if (freshHead !== String(pending.headRevisionId ?? '')) {
            setPending(null);
            flash(COPY.docConfirmStale, true);
            await openDocument(documentId);
          } else {
            const value = await call('documentConfirm', {
              documentId,
              proposalId: String(pending.proposal?.proposalId ?? ''),
            });
            if (docAccepted(value) !== true) {
              flash(`${COPY.error}: ${String(value?.reason ?? '')}`, true);
            } else {
              setPending(null);
              flash(COPY.docConfirmed, false);
            }
            await openDocument(documentId);
            await loadList();
          }
          props.onChanged?.();
        } catch (error) {
          flash(`${COPY.error}: ${errorText(error)}`, true);
        } finally {
          setBusy('');
        }
      };

      const copyRevision = async (revisionId: string) => {
        const document = view.document;
        if (document === null || document === undefined) return;
        setBusy('copy');
        try {
          const value = await call('documentRead', {
            documentId: String(document.documentId ?? ''),
            revisionId: String(revisionId ?? ''),
          });
          if (value?.status !== 'ready' || !value.document) throw new Error(value?.reason || '历史版本不可用');
          const content = String(value.document.content ?? value?.revision?.content ?? '');
          setEditText(content);
          // Copying an old revision into the editor does not move the base:
          // the next proposal is still built on the current head.
          setEditBase(String(document.headRevisionId ?? ''));
          setBaseContent(String(document.content ?? ''));
          setMode('edit');
          flash(COPY.docCopied, false);
        } catch (error) {
          flash(`${COPY.error}: ${errorText(error)}`, true);
        } finally {
          setBusy('');
        }
      };

      const doCreate = async () => {
        const title = newTitle.trim();
        if (title === '') {
          flash(COPY.docNeedTitle, true);
          return;
        }
        setBusy('create');
        try {
          const fingerprint = JSON.stringify([roomId, title, newContent]);
          if (creationRetry.current?.fingerprint !== fingerprint)
            creationRetry.current = { fingerprint, requestId: crypto.randomUUID() };
          const value = await call('documentCreate', {
            requestId: creationRetry.current.requestId,
            roomId,
            title,
            content: newContent,
            message: newMessage,
          });
          if (docAccepted(value) !== true) {
            flash(`${COPY.error}: ${String(value?.reason ?? '')}`, true);
            return;
          }
          creationRetry.current = null;
          const created = value?.document ?? null;
          setCreateOpen(false);
          setNewTitle('');
          setNewContent('');
          setNewMessage('');
          flash(COPY.docCreated, false);
          await loadList();
          if (created?.documentId !== undefined) {
            setSelectedId(String(created.documentId));
            await openDocument(String(created.documentId));
          }
          props.onChanged?.();
        } catch (error) {
          flash(`${COPY.error}: ${errorText(error)}`, true);
        } finally {
          setBusy('');
        }
      };

      const doRename = async () => {
        const document = view.document;
        if (document === null || document === undefined) return;
        const title = titleDraft.trim();
        if (title === '') {
          flash(COPY.docNeedTitle, true);
          return;
        }
        setBusy('rename');
        try {
          const value = await call('documentRename', { documentId: String(document.documentId ?? ''), title });
          if (docAccepted(value) !== true) {
            flash(`${COPY.error}: ${String(value?.reason ?? '')}`, true);
            return;
          }
          setRenaming(false);
          flash(COPY.docRenamed, false);
          await openDocument(String(document.documentId ?? ''));
          await loadList();
          props.onChanged?.();
        } catch (error) {
          flash(`${COPY.error}: ${errorText(error)}`, true);
        } finally {
          setBusy('');
        }
      };

      const doArchive = async () => {
        const document = view.document;
        if (document === null || document === undefined) return;
        setBusy('archive');
        try {
          const value = await call('documentArchive', { documentId: String(document.documentId ?? '') });
          if (docAccepted(value) !== true) {
            flash(`${COPY.error}: ${String(value?.reason ?? '')}`, true);
            return;
          }
          setSelectedId('');
          setView({ status: 'idle', document: null, revision: null, reason: '' });
          flash(COPY.docArchived, false);
          await loadList();
          props.onChanged?.();
        } catch (error) {
          flash(`${COPY.error}: ${errorText(error)}`, true);
        } finally {
          setBusy('');
        }
      };

      const stateLine =
        list.status === 'loading'
          ? h('div', { className: 'lm-muted lm-docListState' }, COPY.docLoading)
          : list.status === 'unavailable' || list.status === 'error'
            ? h(
                'div',
                { className: 'lm-error lm-note lm-docListState' },
                `${COPY.docUnavailable}${list.reason === '' ? '' : `: ${list.reason}`}`,
              )
            : null;

      const listBlock =
        stateLine !== null
          ? stateLine
          : list.documents.length === 0
            ? h('div', { className: 'lm-muted lm-docListState' }, '文档列表 · 0')
            : h(
                'div',
                { className: 'lm-docList' },
                ...list.documents.map((row: MeshRecord) =>
                  h(
                    'button',
                    {
                      key: row.documentId ?? labelOf(row),
                      type: 'button',
                      className:
                        String(row.documentId ?? '') === selectedId ? 'lm-docRow lm-docRowActive' : 'lm-docRow',
                      onClick: () => {
                        setSelectedId(String(row.documentId ?? ''));
                        openDocument(String(row.documentId ?? ''));
                      },
                    },
                    h('span', { className: 'lm-docRowTitle' }, String(row.title ?? '')),
                    h('span', { className: 'lm-docRowHead' }, shortId(row.headRevisionId)),
                    h('span', { className: 'lm-docRowAuthor' }, String(row.authorName ?? '')),
                    typeof row.relatedTaskId !== 'string' || !row.relatedTaskId.trim()
                      ? null
                      : h('span', { className: 'lm-docRowTask' }, `${COPY.docTask} ${shortId(row.relatedTaskId)}`),
                    typeof row.conflictCount === 'number' && row.conflictCount > 0
                      ? h('span', { className: 'lm-docConflicts' }, `${COPY.docConflicts} ${row.conflictCount}`)
                      : null,
                  ),
                ),
              );

      const createForm = h(
        'div',
        { className: 'lm-docCreate lm-card' },
        h('div', { className: 'lm-label' }, COPY.docNew),
        h('input', {
          className: 'lm-input lm-docTitleInput',
          value: newTitle,
          placeholder: COPY.docNewTitleHint,
          'aria-label': COPY.docNewTitle,
          onChange: (event: any) => setNewTitle(event.target.value),
        }),
        h('textarea', {
          className: 'lm-textarea lm-textareaShort lm-docContentInput',
          value: newContent,
          placeholder: COPY.docNewContent,
          'aria-label': COPY.docNewContent,
          onChange: (event: any) => setNewContent(event.target.value),
        }),
        h('input', {
          className: 'lm-input lm-docMessageInput',
          value: newMessage,
          placeholder: COPY.docNewMessage,
          'aria-label': COPY.docNewMessage,
          onChange: (event: any) => setNewMessage(event.target.value),
        }),
        h(
          'div',
          { className: 'lm-row' },
          h(
            'button',
            {
              type: 'button',
              className: 'lm-btn lm-btnPrimary lm-btnSmall lm-docCreateBtn',
              disabled: busy === 'create',
              onClick: doCreate,
            },
            busy === 'create' ? COPY.docCreating : COPY.docNewCreate,
          ),
          h(
            'button',
            { type: 'button', className: 'lm-btn lm-btnSmall', onClick: () => setCreateOpen(false) },
            COPY.collapse,
          ),
        ),
      );

      const document = view.document;
      let detailBlock = null;

      if (document !== null && document !== undefined) {
        const documentId = String(document.documentId ?? '');
        const body = String(document.content ?? '');
        const tabs = props.readOnly ? ['read', 'history'] : ['read', 'edit', 'diff', 'history'];
        const tabLabels: MeshRecord = {
          read: COPY.docReadTab,
          edit: COPY.docEditTab,
          diff: COPY.docDiffTab,
          history: COPY.docHistoryTab,
        };
        const diffRows = docLineDiff(body, editText);
        const changed = diffRows.some((row) => row.sign !== ' ');

        const editorBlock = h(
          'div',
          { className: 'lm-docEditorWrap' },
          h('textarea', {
            className: 'lm-textarea lm-docEditor',
            value: editText,
            disabled: busy === 'save',
            'aria-label': COPY.docEditTab,
            onChange: (event: any) => setEditText(event.target.value),
          }),
          h('input', {
            className: 'lm-input lm-docMessageInput',
            value: editMessage,
            placeholder: COPY.docNewMessage,
            'aria-label': COPY.docNewMessage,
            disabled: busy === 'save',
            onChange: (event: any) => setEditMessage(event.target.value),
          }),
          h(
            'div',
            { className: 'lm-row' },
            h(
              'button',
              {
                type: 'button',
                className: 'lm-btn lm-btnPrimary lm-btnSmall lm-docSaveBtn',
                disabled: busy === 'save',
                onClick: saveEdit,
              },
              busy === 'save' ? COPY.docSaving : COPY.docSave,
            ),
            h('span', { className: 'lm-muted lm-note' }, `${COPY.docBaseline} ${shortId(editBase)}`),
          ),
        );

        const diffBlock = h(
          'div',
          { className: 'lm-docDiffWrap' },
          h('div', { className: 'lm-muted lm-note' }, COPY.docDiffTitle),
          changed === true
            ? h(
                'div',
                { className: 'lm-docDiff' },
                ...diffRows.map((row, index: number) =>
                  h(
                    'div',
                    {
                      key: `${index}-${row.sign}`,
                      className:
                        row.sign === '+'
                          ? 'lm-docDiffRow lm-docDiffAdd'
                          : row.sign === '-'
                            ? 'lm-docDiffRow lm-docDiffDel'
                            : 'lm-docDiffRow',
                    },
                    h('span', { className: 'lm-docDiffSign' }, row.sign),
                    h('span', { className: 'lm-docDiffText' }, row.text),
                  ),
                ),
              )
            : h('div', { className: 'lm-muted lm-docDiffEmpty' }, COPY.docDiffEmpty),
        );

        const historyBlock = h(
          'div',
          { className: 'lm-docHistoryWrap' },
          h('div', { className: 'lm-muted lm-note' }, COPY.docReadOnly),
          history.status === 'idle' || history.status === 'loading'
            ? h('div', { className: 'lm-muted' }, COPY.docLoading)
            : null,
          history.status === 'unavailable' || history.status === 'error'
            ? h(
                'div',
                { className: 'lm-error lm-note' },
                `${COPY.docUnavailable}${history.reason === '' ? '' : `: ${history.reason}`}`,
              )
            : null,
          history.status === 'ready' && history.revisions.length === 0
            ? h('div', { className: 'lm-muted lm-docHistoryEmpty' }, COPY.docHistoryEmpty)
            : null,
          h(
            'div',
            { className: 'lm-docHistory' },
            ...history.revisions.map((revision: any) =>
              h(
                'div',
                { key: revision.revisionId ?? messageStamp(revision), className: 'lm-docHistoryRow' },
                h(
                  'div',
                  { className: 'lm-docVersionRow' },
                  h('span', { className: 'lm-docVersionId lm-docRevisionId' }, shortId(revision.revisionId)),
                  h('span', { className: 'lm-docVersionMessage' }, String(revision.message ?? '')),
                  h('span', { className: 'lm-muted' }, String(revision.authorName ?? '')),
                  h('span', { className: 'lm-muted' }, messageStamp(revision)),
                  h('span', { className: 'lm-badge' }, `${COPY.docSource} ${String(revision.source ?? '')}`),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'lm-btn lm-btnSmall lm-docCopyBtn',
                      disabled: props.readOnly || busy === 'copy',
                      onClick: () => copyRevision(revision.revisionId),
                    },
                    COPY.docCopy,
                  ),
                ),
                Array.isArray(revision.eventTypes) && revision.eventTypes.length > 0
                  ? h(
                      'div',
                      { className: 'lm-docEventRow' },
                      `${COPY.docEvent} ${revision.eventTypes.map((type: string) => String(type)).join(', ')}`,
                    )
                  : null,
              ),
            ),
          ),
          history.events.length > 0
            ? h(
                'div',
                { className: 'lm-docEvents' },
                ...history.events.map((event: any, index: number) =>
                  h(
                    'div',
                    { key: `${index}`, className: 'lm-docEventRow' },
                    `${COPY.docEvent} ${String(event?.summary ?? event?.type ?? '')}`,
                  ),
                ),
              )
            : null,
          history.cursor === ''
            ? null
            : h(
                'button',
                {
                  type: 'button',
                  className: 'lm-btn lm-btnSmall lm-docHistoryMore',
                  disabled: busy === 'history',
                  onClick: () => loadHistory(history.cursor),
                },
                COPY.docHistoryMore,
              ),
        );

        const conflictBlock =
          conflict === null
            ? null
            : h(
                'div',
                { className: 'lm-docConflict' },
                h('div', { className: 'lm-error lm-note' }, COPY.docConflictFound),
                Array.isArray(conflict.proposal?.conflict?.hunks) && conflict.proposal.conflict.hunks.length > 0
                  ? h(
                      'div',
                      { className: 'lm-docHunks' },
                      ...conflict.proposal.conflict.hunks.map((hunk: any, index: number) =>
                        h(
                          'div',
                          { key: `${index}`, className: 'lm-docHunk' },
                          h(
                            'div',
                            { className: 'lm-docHunkRange' },
                            `${COPY.docHunk} ${index + 1} · ${COPY.docBaseline} ${String(hunk.baseStart)} ${COPY.docBaselineUnit} ${String(hunk.baseCount)} ${COPY.docLineUnit}`,
                          ),
                        ),
                      ),
                    )
                  : null,
                h(
                  'div',
                  { className: 'lm-docColumns' },
                  h(
                    'div',
                    { className: 'lm-docColumn lm-docColumnBase' },
                    h('div', { className: 'lm-docColumnTitle' }, COPY.docBaseline),
                    h('div', { className: 'lm-docColumnBody' }, String(conflict.base ?? '')),
                  ),
                  h(
                    'div',
                    { className: 'lm-docColumn lm-docColumnCurrent' },
                    h('div', { className: 'lm-docColumnTitle' }, COPY.docCurrent),
                    h('div', { className: 'lm-docColumnBody' }, String(conflict.current ?? '')),
                  ),
                  h(
                    'div',
                    { className: 'lm-docColumn lm-docColumnProposed' },
                    h('div', { className: 'lm-docColumnTitle' }, COPY.docProposed),
                    h('div', { className: 'lm-docColumnBody' }, String(conflict.proposed ?? '')),
                  ),
                ),
                h(
                  'div',
                  { className: 'lm-field' },
                  h('span', { className: 'lm-label' }, COPY.docResolution),
                  h('textarea', {
                    className: 'lm-textarea lm-docResolutionInput',
                    value: resolveText,
                    disabled: busy === 'resolve',
                    'aria-label': COPY.docResolution,
                    onChange: (event: any) => setResolveText(event.target.value),
                  }),
                ),
                h(
                  'div',
                  { className: 'lm-row' },
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'lm-btn lm-btnPrimary lm-btnSmall lm-docResolveBtn',
                      disabled: busy === 'resolve',
                      onClick: submitResolution,
                    },
                    busy === 'resolve' ? COPY.docResolving : COPY.docResolve,
                  ),
                ),
              );

        const pendingBlock =
          pending === null
            ? null
            : h(
                'div',
                { className: 'lm-docPending' },
                h('div', { className: 'lm-note' }, COPY.docPending),
                h(
                  'div',
                  { className: 'lm-row lm-docConfirm' },
                  // The server decides who may confirm; this panel only mirrors
                  // `canConfirm` and never derives the capability itself.
                  document.canConfirm === true
                    ? h(
                        'button',
                        {
                          type: 'button',
                          className: 'lm-btn lm-btnPrimary lm-btnSmall lm-docConfirmBtn',
                          disabled: busy === 'confirm',
                          onClick: confirmPending,
                        },
                        busy === 'confirm' ? COPY.docConfirming : COPY.docConfirm,
                      )
                    : null,
                ),
              );

        detailBlock = h(
          'div',
          { className: 'lm-docDetail' },
          h(
            'div',
            { className: 'lm-docHead' },
            h('span', { className: 'lm-docTitle' }, String(document.title ?? '')),
            h(
              'span',
              { className: 'lm-docMeta' },
              `${COPY.docHead} ${shortId(document.headRevisionId)} · ${String(document.contentHash ?? '').slice(0, 8)}`,
            ),
            view.revision === null
              ? null
              : h(
                  'span',
                  { className: 'lm-docMeta' },
                  [view.revision.authorName && COPY.docAuthor + ' ' + view.revision.authorName,
                   messageStamp(view.revision) && COPY.docUpdated + ' ' + messageStamp(view.revision)].filter(Boolean).join(' · '),
                ),
          ),
          h(
            'div',
            { className: 'lm-docTabs', role: 'tablist' },
            ...tabs.map((tab) =>
              h(
                'button',
                {
                  key: tab,
                  type: 'button',
                  className: mode === tab ? 'lm-docTab lm-docTabActive' : 'lm-docTab',
                  role: 'tab',
                  'aria-selected': mode === tab,
                  onClick: () => {
                    if (tab === 'edit' && editBase === '') {
                      // Editing always starts from the head this document was
                      // read at, so the base revision cannot drift silently.
                      setEditBase(String(document.headRevisionId ?? ''));
                      setBaseContent(body);
                    }
                    setMode(tab);
                    if (tab === 'history' && history.status === 'idle') loadHistory('');
                  },
                },
                tabLabels[tab],
              ),
            ),
          ),
          mode === 'read'
            ? h(
                'div',
                { className: 'lm-docBody lm-docRead' },
                MarkdownText === undefined
                  ? h('div', { className: 'lm-bubblePlain' }, body)
                  : h(MarkdownText, { text: body, labels: markdownLabels() }),
              )
            : null,
          mode === 'edit' && !props.readOnly ? editorBlock : null,
          mode === 'diff' ? diffBlock : null,
          mode === 'history' ? historyBlock : null,
          props.readOnly ? null : conflictBlock,
          props.readOnly ? null : pendingBlock,
          document.isMaintainer === true && !props.readOnly
            ? h(
                'div',
                { className: 'lm-docAdmin' },
                h(
                  'div',
                  { className: 'lm-row' },
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'lm-btn lm-btnSmall lm-docRenameBtn',
                      onClick: () => {
                        setTitleDraft(String(document.title ?? ''));
                        setRenaming((open: any) => open !== true);
                      },
                    },
                    COPY.docRenameDoc,
                  ),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'lm-btn lm-btnSmall lm-docArchiveBtn',
                      disabled: busy === 'archive',
                      onClick: doArchive,
                    },
                    COPY.docArchive,
                  ),
                ),
                renaming === true
                  ? h(
                      'div',
                      { className: 'lm-row lm-docRenameRow' },
                      h('input', {
                        className: 'lm-input lm-docTitleInput',
                        value: titleDraft,
                        'aria-label': COPY.docNewTitle,
                        onChange: (event: any) => setTitleDraft(event.target.value),
                      }),
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'lm-btn lm-btnPrimary lm-btnSmall lm-docTitleSave',
                          disabled: busy === 'rename',
                          onClick: doRename,
                        },
                        COPY.save,
                      ),
                    )
                  : null,
              )
            : null,
          h(
            'div',
            { className: 'lm-row lm-docActions' },
            h(
              'button',
              {
                type: 'button',
                className: 'lm-btn lm-btnSmall lm-docRefreshBtn',
                disabled: busy === 'read',
                onClick: () => {
                  openDocument(documentId);
                  loadList();
                },
              },
              COPY.refresh,
            ),
          ),
        );
      }

      // Two-pane workspace: a compact scrollable document list and a reading
      // surface. All endpoints, labels and control classes stay unchanged;
      // only their grouping/layout changes (see .lm-docs* styles).
      const importControl =
        canCreate === true
          ? h(
              'label',
              { className: 'lm-btn lm-btnSmall lm-docImportBtn' + (busy ? ' lm-docImportBusy' : '') },
              h('span', null, '导入 Markdown'),
              h('input', {
                type: 'file',
                className: 'lm-docImportInput',
                accept: '.md,.markdown,text/plain,text/markdown',
                'aria-label': '导入 Markdown',
                disabled: !!busy,
                onChange: async (event: any) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  event.target.value = '';
                  setBusy('import');
                  try {
                    if (file.size > 256 * 1024) throw new Error('文档超过 256 KiB');
                    const content = await file.text();
                    const fingerprint = JSON.stringify([roomId, file.name, content]);
                    if (importRetry.current?.fingerprint !== fingerprint)
                      importRetry.current = { fingerprint, requestId: crypto.randomUUID() };
                    const value = await call('documentImport', {
                      roomId,
                      content,
                      name: file.name,
                      title: file.name,
                      requestId: importRetry.current.requestId,
                    });
                    if (!docAccepted(value)) throw new Error(value?.reason || '导入不可用');
                    importRetry.current = null;
                    await loadList();
                  } catch (error) {
                    flash(errorText(error), true);
                  } finally {
                    setBusy('');
                  }
                },
              }),
            )
          : null;

      const headerBlock = h(
        'header',
        { className: 'lm-docsHeader' },
        h(
          'div',
          { className: 'lm-docsHeaderText' },
          h('h2', { className: 'lm-docsTitle' }, COPY.docList),
          h(
            'p',
            { className: 'lm-docsSubtitle' },
            '项目成员可阅读文档、提交修改并引用指定版本。',
          ),
        ),
        h(
          'div',
          { className: 'lm-docsActions' },
          importControl,
          canCreate === true
            ? h(
                'button',
                {
                  type: 'button',
                  className: 'lm-btn lm-docNewBtn' + (createOpen === true ? '' : ' lm-btnPrimary'),
                  'aria-pressed': createOpen === true,
                  onClick: () => setCreateOpen((open: any) => open !== true),
                },
                createOpen === true ? COPY.collapse : COPY.docNew,
              )
            : null,
        ),
      );

      const deliveriesToggle = h(
        'button',
        {
          type: 'button',
          className: 'lm-btn lm-btnSmall lm-contextDeliveriesToggle',
          'aria-expanded': deliveriesOpen,
          onClick: () => (deliveriesOpen ? setDeliveriesOpen(false) : loadDeliveries()),
        },
        '上下文投递记录',
      );

      const downloadButton =
        view.status === 'ready'
          ? h(
              'button',
              {
                type: 'button',
                className: 'lm-btn lm-btnSmall',
                onClick: async () => {
                  try {
                    const value = await call('documentExport', {
                      documentId: view.document.documentId,
                      revisionId: view.revision?.revisionId,
                    });
                    if (!docAccepted(value) || typeof value.content !== 'string')
                      throw new Error(value?.reason || '导出不可用');
                    const url = URL.createObjectURL(
                      new Blob([value.content], { type: 'text/markdown;charset=utf-8' }),
                    );
                    const link = globalThis.document.createElement('a');
                    link.href = url;
                    link.download = value.name || 'document.md';
                    link.click();
                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                  } catch (error) {
                    flash(errorText(error), true);
                  }
                },
              },
              '下载 Markdown',
            )
          : null;

      const contextButton =
        view.status === 'ready'
          ? h(
              'button',
              {
                type: 'button',
                className: 'lm-btn lm-btnSmall',
                disabled: !view.document.contentHash,
                onClick: () =>
                  props.onContextSelect?.({
                    documentId: view.document.documentId,
                    revisionId: view.revision?.revisionId ?? view.document.headRevisionId,
                    contentHash: view.document.contentHash,
                    title: view.document.title,
                  }),
              },
              (props.contextDocuments ?? []).some((r: any) => r.documentId === view.document.documentId)
                ? '取消上下文文档'
                : '选择此版本为上下文',
            )
          : null;

      const toolbarBlock = h(
        'div',
        { className: 'lm-docsToolbar' },
        !props.readOnly && DshModal ? h('button', {
          type: 'button', className: 'lm-btn lm-btnSmall lm-openCards', 'aria-haspopup': 'dialog',
          onClick: () => setCardsOpen(true),
        }, cardState.drafts.length ? '待确认上下文卡 · ' + cardState.drafts.length
          : cardState.requests.length ? '上下文卡 · 等待生成' : '整理上下文') : null,
        deliveriesToggle,
        view.offline
          ? h('span', { className: 'lm-muted lm-note lm-docsOffline' }, '当前显示本机缓存，恢复连接后同步。')
          : null,
        downloadButton,
        contextButton,
      );

      const deliveriesBlock = deliveriesOpen
        ? h(
            'section',
            { className: 'lm-contextDeliveries', 'aria-label': '上下文投递记录' },
            deliveries.status === 'loading' ? h('div', { role: 'status' }, '正在加载投递记录…') : null,
            deliveries.status === 'error'
              ? h('div', { role: 'alert' }, deliveries.reason || '投递记录不可用')
              : null,
            h(
              'button',
              {
                type: 'button',
                className: 'lm-contextDeliveriesRetry',
                disabled: deliveries.status === 'loading',
                onClick: loadDeliveries,
              },
              '刷新 / 重试',
            ),
            deliveries.status === 'ready' && deliveries.rows.length === 0 ? h('div', {}, '暂无投递记录') : null,
            ...deliveries.rows.map((row: MeshRecord) =>
              h(
                'article',
                { key: row.deliveryId },
                h('div', {}, 'Agent: ' + String(row.recipient ?? '') + ' · ' + String(row.status ?? '')),
                ...(row.packet?.selectedDocumentVersions ?? []).map((ref: MeshRecord, index: number) =>
                  h(
                    'div',
                    { key: String(ref.documentId ?? index) },
                    String(ref.title ?? ref.documentId ?? '') +
                      ' · ' +
                      String(ref.revisionId ?? '') +
                      ' · ' +
                      String(ref.contentHash ?? ''),
                  ),
                ),
                ...(row.packet?.taskResultRefs ?? []).map((ref: MeshRecord) =>
                  h(
                    'div',
                    { key: 'result:' + ref.executionId },
                    '成果 · ' +
                      ref.executionId +
                      ' · ' +
                      ref.resultHash +
                      ' · ' +
                      ((
                        {
                          review: '待审查',
                          accepted: '已验收',
                          failed: '失败',
                          blocked: '受阻',
                          cancelled: '已取消',
                          unverified: '未经核验',
                        } as Record<string, string>
                      )[ref.reviewStatus] ?? '未知状态'),
                  ),
                ),
              ),
            ),
          )
        : null;

      const sidebarBlock = h(
        'aside',
        { className: 'lm-docsSidebar', 'aria-label': '文档列表' },
        createOpen === true ? createForm : null,
        listBlock,
        deliveriesBlock,
      );

      const hasList = stateLine === null && list.documents.length > 0;
      const emptyDetailBlock = h(
        'div',
        { className: 'lm-docsEmptyState' },
        h('div', { className: 'lm-docsEmptyIcon', 'aria-hidden': 'true' }),
        h('h3', null, hasList ? '选择一份文档开始阅读' : COPY.docEmpty),
        h(
          'p',
          null,
          hasList
            ? '左侧是房间内的共享文档。选中后可阅读当前版本、提交修改提案、查看历史，或把当前版本设为对话上下文。'
            : '可以新建或导入 Markdown，也可以让本机 Agent 整理目标、决策和待解决的问题。',
        ),
        !hasList && !props.readOnly && DshModal
          ? h('button', { type: 'button', className: 'lm-btn', onClick: () => setCardsOpen(true) }, '让本机 Agent 整理摘要')
          : null,
      );

      const mainBlock = h(
        'section',
        { className: 'lm-docsMain' },
        detailBlock === null ? emptyDetailBlock : detailBlock,
      );

      const cardItemRows = (draft: MeshRecord, field: string, label: string) => {
        const draftId = String(draft.draftId ?? '');
        const items: string[] = cardEdits[draftId]?.[field] ?? draft[field] ?? [];
        return h(
          'div',
          { className: 'lm-contextCardField' },
          h('div', { className: 'lm-contextCardLabel' }, label),
          ...items.map((item: string, index: number) =>
            h(
              'div',
              { key: `${field}-${index}`, className: 'lm-contextCardItemRow' },
              h('textarea', {
                className: 'lm-textarea lm-textareaShort lm-contextCardItem',
                value: item,
                'aria-label': `${label} ${index + 1}`,
                onChange: (event: any) =>
                  editCard(draftId, {
                    [field]: items.map((row: string, at: number) => (at === index ? event.target.value : row)),
                  }),
              }),
              h(
                'button',
                {
                  type: 'button',
                  className: 'lm-btn lm-btnSmall lm-contextCardRemoveItem',
                  onClick: () =>
                    editCard(draftId, { [field]: items.filter((_: string, at: number) => at !== index) }),
                },
                COPY.contextCardRemoveItem,
              ),
            ),
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'lm-btn lm-btnSmall lm-contextCardAddItem',
              onClick: () => editCard(draftId, { [field]: [...items, ''] }),
            },
            COPY.contextCardAddItem,
          ),
        );
      };

      const contextCardBlock = props.readOnly || (DshModal && !cardsOpen)
        ? null
        : h(
            'section',
            { className: 'lm-contextCardSection', 'aria-label': COPY.contextCardTitle },
            h(
              'div',
              { className: 'lm-contextCardHead' },
              h('h3', { className: 'lm-contextCardTitle' }, DshModal ? '本机 Agent' : COPY.contextCardTitle),
              cardState.drafts.length > 0
                ? h('span', { className: 'lm-contextCardCount' }, String(cardState.drafts.length))
                : null,
              h(
                'button',
                {
                  type: 'button',
                  className: 'lm-btn lm-btnSmall lm-contextCardRefresh',
                  onClick: loadCards,
                },
                COPY.contextCardRefresh,
              ),
            ),
            h('p', { className: 'lm-contextCardHint' }, '生成的草稿只保存在本机。请先核对目标、决策、问题和引用，确认后项目成员才能看到。'),
            cardsOpen && noticeBad && notice ? h('div', { role: 'alert', className: 'lm-error' }, notice) : null,
            cardState.status === 'error'
              ? h('div', { className: 'lm-error lm-note lm-contextCardError' }, cardState.reason)
              : null,
            h(
              'div',
              { className: 'lm-contextCardRequestRow' },
              cardState.localMembers.length === 0
                ? h('span', { className: 'lm-muted lm-note' },
                    cardState.status === 'loading' ? '正在读取本机会话…' : '还没有本机 Agent 加入这个项目。',
                    props.onMembers && cardState.status === 'ready' ? h('button', {
                      className: 'lm-btn lm-btnSmall', type: 'button', onClick: props.onMembers,
                    }, '去成员页添加') : null)
                : h(
                    'select',
                    {
                      className: 'lm-contextCardSelect',
                      'aria-label': COPY.contextCardPickSession,
                      value: selectedSession,
                      onChange: (event: any) => chooseAgent(event.target.value),
                    },
                    ...cardState.localMembers.map((member: MeshRecord) =>
                      h(
                        'option',
                        { key: member.sessionId, value: member.sessionId },
                        `${member.title || member.name || member.sessionId}${member.live ? '' : '（离线）'}`,
                      ),
                    ),
                  ),
              h(
                'button',
                {
                  type: 'button',
                  className: 'lm-btn lm-btnSmall lm-contextCardRequestBtn',
                  disabled: Boolean(cardBusy) || !pickedAgent?.live || cardState.status !== 'ready',
                  onClick: requestCard,
                },
                cardBusy === 'request' ? COPY.contextCardRequesting : COPY.contextCardRequest,
              ),
            ),
            pickedAgent && !pickedAgent.live ? h('p', { className: 'lm-contextCardHint' }, '该会话离线，请先在 DSH 打开它，或选择在线会话。') : null,
            ...cardState.requests.map((row: MeshRecord) =>
              h(
                'div',
                { key: `${row.sessionId}-${row.requestedAt}`, className: 'lm-contextCardWaiting' },
                `${COPY.contextCardWaiting}：${row.sessionTitle || row.sessionId} · ${messageStamp({ at: row.requestedAt })}`,
              ),
            ),
            cardState.status === 'ready' && cardState.drafts.length === 0
              ? h('div', { className: 'lm-muted lm-note lm-contextCardEmpty' }, COPY.contextCardEmpty)
              : null,
            ...[...cardState.drafts].sort((a, b) => Number(b.draftId === props.initialDraft) - Number(a.draftId === props.initialDraft)).map((draft: MeshRecord) => {
              const draftId = String(draft.draftId ?? '');
              const edits = cardEdits[draftId] ?? draft;
              const references: MeshRecord[] = edits.references ?? [];
              return h(
                'article',
                { key: draftId, className: 'lm-contextCard' },
                h(
                  'div',
                  { className: 'lm-contextCardMeta' },
                  `${COPY.contextCardFrom}「${draft.sessionTitle || draft.authorKey || ''}${
                    draft.workspace ? ` · ${draft.workspace}` : ''
                  }」· ${messageStamp({ at: draft.createdAt })}`,
                ),
                draft.sharedDocumentId ? h('p', { role: 'status' }, '文档已经共享，项目公告尚未发出。可重试公告，无需再次创建文档。') : null,
                h('fieldset', { className: 'lm-cardFields', disabled: Boolean(cardBusy || draft.sharedDocumentId) },
                h('div', { className: 'lm-contextCardLabel' }, COPY.contextCardGoal),
                h('textarea', {
                  className: 'lm-textarea lm-contextCardGoal',
                  value: String(edits.goal ?? ''),
                  'aria-label': COPY.contextCardGoal,
                  onChange: (event: any) => editCard(draftId, { goal: event.target.value }),
                }),
                cardItemRows(draft, 'decisions', COPY.contextCardDecisions),
                cardItemRows(draft, 'openQuestions', COPY.contextCardQuestions),
                references.length === 0
                  ? null
                  : h(
                      'div',
                      { className: 'lm-contextCardField' },
                      h('div', { className: 'lm-contextCardLabel' }, COPY.contextCardReferences),
                      h(
                        'div',
                        { className: 'lm-contextCardRefs' },
                        ...references.map((ref: MeshRecord, index: number) =>
                          h(
                            'div',
                            { key: `${ref.kind}-${index}`, className: 'lm-contextCardRef' },
                            h(
                              'span',
                              null,
                              `[${ref.kind}] ${ref.label}${ref.path ? ` · ${ref.path}` : ''}${
                                ref.documentId ? ` · ${ref.documentId}${ref.revisionId ? `@${ref.revisionId}` : ''}` : ''
                              }`,
                            ),
                            h(
                              'button',
                              {
                                type: 'button',
                                className: 'lm-btn lm-btnSmall lm-contextCardRemoveRef',
                                onClick: () =>
                                  editCard(draftId, {
                                    references: references.filter((_: MeshRecord, at: number) => at !== index),
                                  }),
                              },
                              COPY.contextCardRemoveItem,
                            ),
                          ),
                        ),
                      ),
                    ),
                ),
                h('p', { className: 'lm-contextCardHint' }, '分享给「' + (props.roomName || roomId) + '」全体成员 · 共享文档和项目公告'),
                h(
                  'div',
                  { className: 'lm-contextCardActions' },
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'lm-btn lm-btnPrimary lm-btnSmall lm-contextCardConfirmBtn',
                      disabled: Boolean(cardBusy) || cardState.status !== 'ready',
                      onClick: () => confirmCard(draft),
                    },
                    cardBusy === `confirm-${draftId}` ? COPY.contextCardConfirming : draft.sharedDocumentId ? '重试公告' : COPY.contextCardConfirm,
                  ),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'lm-btn lm-btnSmall lm-contextCardDiscardBtn',
                      disabled: Boolean(cardBusy || draft.sharedDocumentId) || cardState.status !== 'ready',
                      onClick: () => discardCard(draft),
                    },
                    COPY.contextCardDiscard,
                  ),
                ),
              );
            }),
          );

      return h(
        'div',
        { className: 'lm-docsPane' },
        headerBlock,
        DshModal && contextCardBlock ? h(DshModal, {
          open: true, title: '整理上下文 · ' + (props.roomName || roomId), closeLabel: '关闭',
          onClose: () => setCardsOpen(false), className: 'lm-cardDialog', contentClassName: 'lm-cardContent',
        }, contextCardBlock) : contextCardBlock,
        notice === '' ? null : h('div', { className: noticeBad ? 'lm-error lm-note' : 'lm-ok lm-note' }, notice),
        toolbarBlock,
        h('div', { className: 'lm-docsBody' }, sidebarBlock, mainBlock),
      );
    }

    /* @ux-shell:room-tabs:start */
    /* @ux-shell:room-tabs:end */

    function DiscussionPane({
      roomId,
      topic,
      rows,
      call,
      onRefresh,
      onClose,
      readOnly,
      draft,
      onDraft,
    }: MeshRecord) {
      const [busy, setBusy] = React.useState(false);
      const [error, setError] = React.useState('');
      const [missed, setMissed] = React.useState(0);
      const sending = React.useRef(false);
      const composing = React.useRef(false);
      const closeButton = React.useRef(null);
      const posts = React.useRef(null);
      const atBottom = React.useRef(true);
      const seen = React.useRef(rows.length);
      const root = rows.find((row: MeshRecord) => projectMessage(row.message.text).kind === 'discussion');
      const title = (root && projectMessage(root.message.text).text.split('\n')[0]) || '话题讨论';
      const toBottom = () => {
        const node = posts.current;
        if (node) node.scrollTop = node.scrollHeight;
        atBottom.current = true;
        setMissed(0);
      };
      React.useEffect(() => {
        const button = closeButton.current;
        if (!button) return;
        const opener = button.ownerDocument.activeElement;
        button.focus();
        return () => {
          if (opener?.isConnected) opener.focus();
        };
      }, []);
      // A reply that arrives while the reader is scrolled up never moves the
      // view; it is announced and one click away.
      React.useEffect(() => {
        const node = posts.current;
        const arrived = rows.length - seen.current;
        seen.current = rows.length;
        if (arrived <= 0 || !node) return;
        if (atBottom.current) node.scrollTop = node.scrollHeight;
        else setMissed((count: number) => count + arrived);
      }, [rows.length]);
      async function reply() {
        if (readOnly || sending.current || !draft.trim()) return;
        sending.current = true;
        setError('');
        setBusy(true);
        try {
          const value = await call('roomSay', { room: roomId + '#discussion/' + topic, text: draft.trim() });
          onDraft('');
          const failed = value?.delivered?.find((row: MeshRecord) => !row.ok && !row.queued)
            ?? value?.delivered?.find((row: MeshRecord) => row.ok === false);
          setError(failed?.queued ? '消息已保存，等待自动补发。' : failed ? failed.error || COPY.deliverFailed : '');
          await onRefresh();
        } catch (e) {
          setError(errorText(e));
        } finally {
          sending.current = false;
          setBusy(false);
        }
      }
      return h(
        'aside',
        {
          className: 'lm-discussionPane',
          'aria-label': title,
          onKeyDown: (e: any) => {
            if (
              composing.current === true ||
              e.nativeEvent?.isComposing ||
              e.nativeEvent?.keyCode === 229 ||
              e.keyCode === 229
            )
              return;
            if (e.key === 'Escape') {
              e.stopPropagation();
              onClose();
            }
          },
        },
        h(
          'header',
          null,
          h(
            'div',
            { className: 'lm-topicHeading' },
            h('small', null, '话题讨论 · ' + rows.length + ' 条发言'),
            h('strong', { title }, title),
          ),
          h(
            'button',
            { ref: closeButton, className: 'lm-btn', onClick: onClose, 'aria-label': '关闭话题' },
            '关闭',
          ),
        ),
        h(
          'div',
          {
            className: 'lm-topicPosts',
            ref: posts,
            role: 'log',
            'aria-live': 'polite',
            onScroll: (e: any) => {
              const node = e.currentTarget;
              atBottom.current = node.scrollHeight - node.scrollTop - node.clientHeight < 24;
            },
          },
          ...rows.map(({ message, deviceLabel }: MeshRecord) =>
            h(
              'article',
              { key: JSON.stringify([message.from?.nodeId, message.id]) },
              h('strong', null, message.from?.title || message.from?.name || deviceLabel),
              h('p', null, projectMessage(message.text).text),
              ...(message.attachments ?? []).map((ref: MeshRecord) =>
                h(AttachmentCard, { key: ref.blobId, refData: ref, roomId }),
              ),
            ),
          ),
        ),
        missed > 0
          ? h(
              'button',
              { type: 'button', className: 'lm-btn lm-topicMissed', onClick: toBottom },
              missed + ' 条新发言 ↓',
            )
          : null,
        error ? h('p', { role: 'alert' }, error) : null,
        !readOnly
          ? h(
              'footer',
              null,
              h('textarea', {
                value: draft,
                readOnly: busy,
                'aria-label': '回复话题',
                'aria-keyshortcuts': 'Control+Enter Meta+Enter',
                placeholder: '回复这个话题…',
                onCompositionStart: () => {
                  composing.current = true;
                },
                onCompositionEnd: () => {
                  composing.current = false;
                },
                onChange: (e: any) => onDraft(e.target.value),
                onKeyDown: (e: any) => {
                  // The IME owns Enter while a candidate is open; sending then would
                  // ship half a word.
                  if (
                    composing.current === true ||
                    e.nativeEvent?.isComposing ||
                    e.nativeEvent?.keyCode === 229 ||
                    e.keyCode === 229
                  )
                    return;
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault();
                    void reply();
                  }
                },
              }),
              h(
                'button',
                {
                  className: 'lm-btn',
                  disabled: busy || !draft.trim(),
                  title: 'Ctrl+Enter 或 ⌘+Enter 发送',
                  onClick: reply,
                },
                busy ? '发送中…' : '发送回复',
              ),
            )
          : null,
      );
    }

    function RoomPane(props: MeshRecord) {
      const roomId = String(props.room?.id ?? '');
      const sessionId = props.sessionId;
      const call = props.call;
      const localAgents = Array.isArray(props.localAgents) ? props.localAgents : [];
      const draftScope = { nodeId: props.self?.nodeId ?? '', sessionId: sessionId ?? HUMAN_SESSION_ID, roomId };
      const draftRecord = roomComposerDrafts.get(draftScope);
      const draftLifetime = React.useRef({ alive: true });
      React.useEffect(() => {
        draftLifetime.current.alive = true;
        return () => {
          draftLifetime.current.alive = false;
        };
      }, [draftRecord]);
      const draftField = (name: string, initial: any) =>
        useComposerField(React, draftRecord, name, initial, () => draftLifetime.current.alive);

      const [contextDocuments, setContextDocuments] = draftField('contextDocuments', []);
      const [contextResults, setContextResults] = draftField('contextResults', []);
      const contextSelection = {
        ...(contextDocuments.length
          ? {
              selectedDocumentVersions: contextDocuments.map(
                ({ documentId, revisionId, contentHash }: MeshRecord) => ({ documentId, revisionId, contentHash }),
              ),
            }
          : {}),
        ...(contextResults.length
          ? {
              selectedTaskResults: contextResults.map(({ executionId, resultHash }: MeshRecord) => ({
                executionId,
                resultHash,
              })),
            }
          : {}),
      };
      const [documentCatalogue, setDocumentCatalogue] = React.useState({ status: 'idle', rows: [] });
      const [documentPicking, setDocumentPicking] = React.useState(false);
      const documentPicker = React.useRef({ alive: true, pending: false, sequence: 0 });
      const composerSnapshot = React.useRef({});
      /** True while an IME is composing; Enter belongs to the candidate list. */
      const composerComposing = React.useRef(false);
      React.useEffect(() => {
        documentPicker.current.alive = true;
        return () => {
          documentPicker.current.alive = false;
          documentPicker.current.pending = false;
          documentPicker.current.sequence++;
        };
      }, [roomId]);
      const [history, setHistory] = React.useState({ messages: [], cursor: null, status: 'idle', error: '' });
      const historyFlight = React.useRef(false);
      const historyRoom = React.useRef(roomId);
      historyRoom.current = roomId;
      React.useEffect(() => {
        setHistory({ messages: [], cursor: null, status: 'idle', error: '' });
        historyFlight.current = false;
      }, [roomId]);
      const roomReadSequence = React.useRef(0);
      const [detail, setDetail] = React.useState({
        status: 'loading',
        room: null,
        messages: [],
        viewer: null,
        error: '',
      });
      const [draft, setDraft] = draftField('draft', '');
      const [busy, setBusy] = React.useState('');
      const [notice, setNotice] = React.useState('');
      const [noticeBad, setNoticeBad] = React.useState(false);
      const [, setDraftPulse] = React.useState(0);
      React.useEffect(
        () => roomComposerDrafts.watch(draftRecord, () => setDraftPulse((value: any) => value + 1)),
        [draftRecord],
      );
      const [renaming, setRenaming] = React.useState(false);
      const [nameDraft, setNameDraft] = React.useState('');
      const [assignee, setAssignee] = draftField('assignee', '');
      const [taskTitle, setTaskTitle] = draftField('taskTitle', '');
      const [taskDetail, setTaskDetail] = draftField('taskDetail', '');
      /** Caret position, so `@` completion knows which token is being typed. */
      const [caret, setCaret] = draftField('caret', 0);
      /** Set by Escape, so the list can be dismissed without changing the text. */
      const [mentionOff, setMentionOff] = React.useState(false);
      /** Highlighted row of the `@` completion list. */
      const [mentionPick, setMentionPick] = React.useState(0);
      /** Selected identities; readable labels are never routing authority. */
      const [draftMentions, setDraftMentions] = draftField('draftMentions', []);
      /** Member being renamed locally, plus the draft for the nickname. */
      const [nickMember, setNickMember] = React.useState(null);
      const [nickDraft, setNickDraft] = React.useState('');
      /** Local session the leader wants to pull into this room. */
      const [inviteSession, setInviteSession] = React.useState('');
      /** Whether the member row is expanded — collapsed by default to keep
       *  the room pane focused on conversation instead of a list of faces. */
      /** Quick-task: when checked, the next message also becomes a task
       *  assigned to the first @mentioned member (or everyone if @all). */
      const [quickTask, setQuickTask] = draftField('quickTask', false);
      const [taskMode, setTaskMode] = draftField('taskMode', '');
      const [singleOwner, setSingleOwner] = draftField('singleOwner', '');
      const openLaunch = React.useRef(props.workTarget?.compose === true);
      React.useEffect(() => {
        if (!openLaunch.current || detail.status !== 'ready') return;
        openLaunch.current = false;
        if (detail.viewer?.isLeader && !quickTask && !discussionMode) {
          setQuickTask(true);
          setTaskMode(detail.projectTasks ? 'team' : 'single');
        }
      }, [detail.status]);
      const [discussionMode, setDiscussionMode] = draftField('discussionMode', false);
      const [waitForPlan, setWaitForPlan] = draftField('waitForPlan', false);
      const [volunteer, setVolunteer] = draftField('volunteer', false);
      const [openTopic, setOpenTopic] = React.useState(null);
      /** Drafts and read positions belong to the topic, not to the open pane. */
      const [topicDrafts, setTopicDrafts] = React.useState({});
      const [topicUnread, setTopicUnread] = React.useState({});
      const seenTopics = React.useRef(new Map());
      /** A project located from the conversation; the board only moves the view. */
      const initialProject = props.workTarget?.team ? props.workTarget.id : '';
      const [focusProjectId, setFocusProjectId] = React.useState(initialProject);
      const [focusTask, setFocusTask] = React.useState(
        props.workTarget?.team === false ? props.workTarget.id : '',
      );
      React.useEffect(() => {
        setOpenTopic(null);
        setTopicDrafts({});
        setTopicUnread({});
        seenTopics.current = new Map();
        setFocusProjectId(initialProject);
      }, [roomId]);
      /** Local originals and uploaded references stay in this room draft until acceptance. */
      const [attachmentRows, setAttachmentRows] = React.useState(() => [...(draftRecord.attachments?.rows ?? [])]);
      const attachmentDraft = React.useRef(null);
      const sendAttempt = draftRecord.attempt;
      React.useEffect(() => {
        const unsubscribe = roomComposerDrafts.bindAttachments(
          draftRecord,
          (notify) => createAttachmentDraft({ room: roomId, limits: props.attachmentLimits, onChange: notify }),
          setAttachmentRows,
          props.attachmentLimits,
        );
        const draft = draftRecord.attachments;
        attachmentDraft.current = draft;
        setBusy('');
        return () => {
          if (attachmentDraft.current === draft) attachmentDraft.current = null;
          unsubscribe();
        };
      }, [draftRecord]);
      React.useEffect(() => {
        draftRecord.attachments?.updateLimits?.(props.attachmentLimits);
      }, [
        draftRecord,
        props.attachmentLimits?.maxFileBytes,
        props.attachmentLimits?.maxMessageBytes,
        props.attachmentLimits?.maxAttachments,
        props.attachmentLimits?.maxTotalBytes,
      ]);

      /**
       * This node's public skill catalogue, as the Host reported it.
       * `status` is 'idle' before the first read, then 'ready' or 'unavailable'
       * — a node without a skill registry must say so rather than look empty.
       */
      const [skillCatalogue, setSkillCatalogue] = React.useState({ status: 'idle', skills: [], reason: '' });
      /** Confirmed skill references for the message being written. */
      const [draftSkills, setDraftSkills] = draftField('draftSkills', []);
      /** Whether the shared skill menu is open, and its query/highlight. */
      const [skillMenuOpen, setSkillMenuOpen] = React.useState(false);
      const [skillQuery, setSkillQuery] = React.useState('');
      const [skillPick, setSkillPick] = React.useState(0);
      const chatRef = React.useRef(null);
      const timeline = React.useRef(null);
      if (timeline.current === null) timeline.current = createRoomTimeline();
      const [newMessageCount, setNewMessageCount] = React.useState(0);
      const jumpToLatest = () => {
        timeline.current.jump();
        setNewMessageCount(0);
        const node = chatRef.current;
        if (node) node.scrollTop = node.scrollHeight;
      };
      const observeChat = (event: any) =>
        setNewMessageCount(timeline.current.observe(event.currentTarget).pending);
      const followLoadedContent = () => {
        const node = chatRef.current;
        if (node) {
          if (timeline.current.current().follow) node.scrollTop = node.scrollHeight;
          else timeline.current.restore(node);
        }
      };
      /**
       * Which content view the room shows. Chat is the default and the state is
       * deliberately per-mount: docs/ui-contract.md keeps it out of
       * localStorage so two rooms never share a remembered tab.
       */
      const initialTab =
        props.workTarget && ['chat', 'docs', 'tasks', 'members'].includes(props.workTarget.tab)
          ? props.workTarget.tab
          : props.workTarget && !props.workTarget.compose && props.workTarget.id
            ? 'tasks'
            : 'chat';
      const [panelTab, setPanelTab] = React.useState(initialTab);
      const [documentTarget, setDocumentTarget] = React.useState(() => props.workTarget ?? {});
      React.useEffect(() => setPanelTab(initialTab), [roomId]);

      const flash = React.useCallback((text: string, bad: any) => {
        if (DshToast && text && !bad) showMeshSuccess(text);
        setNotice(!DshToast || bad ? text : '');
        setNoticeBad(bad === true);
      }, []);

      const load = React.useCallback(async () => {
        if (!draftLifetime.current.alive) return;
        const request = ++roomReadSequence.current;
        try {
          const value = await call('roomDetail', {
            room: roomId,
            sessionId,
            markRead:
              panelTab === 'chat' &&
              !openTopic &&
              timeline.current.current().follow &&
              globalThis.document?.visibilityState !== 'hidden',
          });
          if (!draftLifetime.current.alive || request !== roomReadSequence.current) return;
          setHistory((current: any) => ({
            ...current,
            messages: mergeRoomTranscript(current.messages, value?.messages),
          }));
          setDetail({
            status: 'ready',
            room: value?.room ?? null,
            messages: Array.isArray(value?.messages) ? value.messages : [],
            viewer: value?.viewer ?? null,
            projects: value?.projects ?? [],
            projectTasks: value?.projectTasks === true,
            autoPlan: value?.autoPlan === true,
            projectMode: value?.projectMode ?? null,
            error: '',
          });
        } catch (error) {
          // A transient failure keeps the last good transcript on screen.
          if (draftLifetime.current.alive && request === roomReadSequence.current)
            setDetail((current: any) => ({ ...current, status: 'error', error: errorText(error) }));
        }
      }, [call, roomId, sessionId, panelTab, openTopic]);

      React.useEffect(() => {
        let live = true;
        const tick = () => {
          if (live) load();
        };
        tick();
        const stop = every(2000, tick);
        return () => {
          live = false;
          stop();
        };
      }, [load]);

      /**
       * A device that is not the project Leader has no local ledger to read.
       * Its board is a projection fetched from the authoritative Leader, and it
       * is only fetched while the task tab is actually open, on a slower beat
       * than the local room poll.
       */
      const [remoteBoard, setRemoteBoard] = React.useState({
        status: 'idle',
        projects: [],
        skipped: [],
        error: '',
      });
      const remoteBoardSequence = React.useRef(0);
      const loadRemoteBoard = React.useCallback(
        async (manual = false) => {
          if (!draftLifetime.current.alive) return;
          const request = ++remoteBoardSequence.current;
          // Only a reader who pressed refresh sees the busy state; the poll must
          // never make the board flicker every five seconds.
          if (manual) setRemoteBoard((current: any) => ({ ...current, status: 'loading' }));
          try {
            const value = await call('roomProjectBoard', { room: roomId });
            if (!draftLifetime.current.alive || request !== remoteBoardSequence.current) return;
            setRemoteBoard({
              status: 'ready',
              projects: Array.isArray(value?.projects) ? value.projects : [],
              skipped: Array.isArray(value?.skipped) ? value.skipped : [],
              error: '',
            });
          } catch (error) {
            if (draftLifetime.current.alive && request === remoteBoardSequence.current) {
              setRemoteBoard((current: any) => ({ ...current, status: 'error', error: errorText(error) }));
            }
          }
        },
        [call, roomId],
      );
      const claimRemoteItem = React.useCallback(
        async (project: any, item: any) => {
          // The claim is pinned to the exact generation and revision on screen;
          // the Leader refuses anything else instead of guessing.
          await call('roomProjectClaim', {
            room: roomId,
            projectId: project.id,
            itemId: item.id,
            generation: project.generation,
            revision: project.revision,
          });
          await loadRemoteBoard();
        },
        [call, roomId, loadRemoteBoard],
      );
      const remoteBoardOn = detail.projectMode?.boardFromLeader === true && panelTab === 'tasks';
      React.useEffect(() => {
        if (!remoteBoardOn) return;
        let live = true;
        const tick = () => {
          if (live) loadRemoteBoard();
        };
        tick();
        const stop = every(5000, tick);
        return () => {
          live = false;
          stop();
        };
      }, [remoteBoardOn, loadRemoteBoard]);

      /**
       * Read this node's skill catalogue once per room visit.
       *
       * The catalogue is a property of the node, not of the room, so it is read
       * on demand the first time the picker is opened and kept for the rest of
       * the visit. A failure leaves the composer working and the picker honest:
       * `unavailable` is a state the user can read, not an empty list that
       * would look like "this node has no skills".
       */
      const skillState = React.useRef({ loading: false, loaded: false });
      const loadSkills = React.useCallback(async () => {
        if (skillState.current.loading === true) return;
        skillState.current.loading = true;
        try {
          const value = await call('roomSkills', {});
          const status = value?.status === 'ready' ? 'ready' : 'unavailable';
          setSkillCatalogue({
            status,
            skills: Array.isArray(value?.skills) ? value.skills : [],
            reason: typeof value?.reason === 'string' ? value.reason : '',
          });
        } catch (error) {
          setSkillCatalogue({ status: 'unavailable', skills: [], reason: errorText(error) });
        } finally {
          skillState.current.loading = false;
          skillState.current.loaded = true;
        }
      }, [call]);
      React.useEffect(() => {
        // Read it with the room, so a received reference can already say
        // whether this node has that skill without waiting for a click.
        loadSkills();
      }, [loadSkills]);

      const view = detail.room ?? props.room ?? {};
      const viewer = detail.viewer ?? { isMember: true, isLeader: props.room?.isLeader === true, role: '' };
      const isLeader = viewer.isLeader === true;
      const roomArchived = view.lifecycle?.status === 'archived';
      const members = Array.isArray(view.members) ? view.members : [];
      const tasks = Array.isArray(view.tasks) ? view.tasks : [];
      function renderOrdinary(task: MeshRecord) {
        const canAct =
          !roomArchived &&
          !task.archivedAt &&
          (isLeader || (task.assignee?.nodeId === self.nodeId && task.assignee?.sessionId === sessionId));
        return h(
          'div',
          { key: task.id },
          h(TaskItem, { task }),
          canAct
            ? h(
                'div',
                { className: 'lm-taskModes' },
                ...['doing', 'blocked', 'done']
                  .filter((k) => k !== task.status)
                  .map((status) =>
                    h(
                      'button',
                      {
                        key: status,
                        type: 'button',
                        className: 'lm-btn lm-btnSmall',
                        disabled: !!busy,
                        onClick: async () => {
                          setBusy('status');
                          try {
                            await call('roomStatus', { room: roomId, task: task.id, status });
                            await load();
                            props.onChanged?.();
                          } catch (e) {
                            flash(errorText(e), true);
                          } finally {
                            setBusy('');
                          }
                        },
                      },
                      status === 'doing' ? '开始处理' : status === 'blocked' ? '标为受阻' : '标为完成',
                    ),
                  ),
              )
            : null,
        );
      }
      // Sessions already in this room on this node cannot be invited again.
      // Matching uses exact nodeId+sessionId (never a display name); the
      // server remains the final authority on what an invite may do.
      const selfNodeId = props.self?.nodeId ?? '';
      const inRoomSessions = new Set(
        members
          .filter((member: MeshRecord) => member.nodeId === selfNodeId && member.sessionId !== HUMAN_SESSION_ID)
          .map((member: MeshRecord) => member.sessionId),
      );
      const invitableAgents = localAgents.filter((row) => !inRoomSessions.has(row.id));
      // Only the conversation belongs in the chat: `room-task` rows are the
      // assignment notices and they are already shown in the task list.
      const messageRows = roomMessageRows(mergeRoomTranscript(history.messages, detail.messages), {
        self: props.self,
        members,
        peers: props.peers,
      }).filter((row) => row.message?.kind === 'room-message');
      const topics = new Map();
      const mainRows = messageRows.filter((row) => {
        const topic = projectMessage(row.message.text);
        if (!['discussion', 'reply'].includes(topic.kind)) return true;
        const entries = topics.get(topic.id);
        if (entries) {
          entries.push(row);
          return false;
        }
        topics.set(topic.id, [row]);
        return true;
      });
      const selectedTopic = openTopic?.roomId === roomId && topics.has(openTopic.id) ? openTopic.id : null;
      const topicKey = JSON.stringify([...topics].map(([id, rows]: any) => [id, rows.length]));
      // A reply that lands while its topic is closed belongs to that topic and
      // is announced on its card; opening the topic marks it read.
      React.useEffect(() => {
        const next: MeshRecord = {};
        for (const [id, rows] of topics) {
          if (id === selectedTopic || !seenTopics.current.has(id)) {
            seenTopics.current.set(id, rows.length);
            continue;
          }
          const seenCount = seenTopics.current.get(id);
          if (rows.length > seenCount) next[id] = rows.length - seenCount;
        }
        setTopicUnread(next);
      }, [topicKey, selectedTopic]);
      const openTopicId = (id: string | null) => {
        if (!id) {
          setOpenTopic(null);
          return;
        }
        seenTopics.current.set(id, topics.get(id)?.length ?? 0);
        setTopicUnread((current: any) => {
          const next = { ...current };
          delete next[id];
          return next;
        });
        setOpenTopic({ roomId, id });
      };
      const messages = mainRows.map((row) => row.message);

      // Following belongs to this chat viewport, never the document or Inbox count.
      const loadEarlier = async () => {
        if (historyFlight.current || !draftLifetime.current.alive) return;
        const first = mergeRoomTranscript(history.messages, detail.messages)[0];
        if (chatRef.current) {
          timeline.current.observe(chatRef.current);
          timeline.current.pause();
        }
        historyFlight.current = true;
        setHistory((current: any) => ({ ...current, status: 'loading', error: '' }));
        try {
          const value = await call('roomHistory', {
            room: roomId,
            limit: 50,
            ...(history.cursor
              ? { cursor: history.cursor }
              : first?.id && first?.from?.nodeId
                ? { before: { id: first.id, nodeId: first.from.nodeId } }
                : {}),
          });
          if (!draftLifetime.current.alive || historyRoom.current !== roomId) return;
          if (!Array.isArray(value?.messages) || typeof value?.cursor !== 'string')
            throw Error('历史返回格式不可用');
          setHistory((current: any) => ({
            ...current,
            messages: mergeRoomTranscript(value.messages, current.messages),
            cursor: value.cursor,
            status: 'ready',
            error: '',
          }));
        } catch (error) {
          if (draftLifetime.current.alive && historyRoom.current === roomId)
            setHistory((current: any) => ({ ...current, status: 'error', error: errorText(error) }));
        } finally {
          historyFlight.current = false;
        }
      };
      const timelineMessages = messages.map((message) => ({
        id: typeof message.id === 'string' ? JSON.stringify([message.from?.nodeId ?? '', message.id]) : null,
      }));
      const transcriptIdentity = JSON.stringify(timelineMessages.map((message) => message.id));
      React.useEffect(() => {
        if (detail.status !== 'ready' || panelTab !== 'chat') return;
        const reading = timeline.current.update(timelineMessages);
        setNewMessageCount(reading.pending);
        const node = chatRef.current;
        if (node) {
          if (reading.follow) node.scrollTop = node.scrollHeight;
          else timeline.current.restore(node);
        }
      }, [detail.status, transcriptIdentity, panelTab]);
      const self = props.self ?? {};
      const selfMember = members.find((member: MeshRecord) => member.sessionId === sessionId);
      const selfName = selfMember?.name || self.name || '';
      const selfLabel = self.selfName || (selfMember === undefined ? '' : labelOf(selfMember));
      // Ownership: a bubble sits right when *this* person wrote it. Room
      // messages carry the sending session since the panel started stamping
      // `from.sessionId`, so the human member's own words come back marked
      // `human` even though the panel may be acting as an agent session.
      // Older rows fall back to the title, the name, then to "this node has
      // only one member".
      const mineOf = (message: any) => {
        if (message?.from?.nodeId !== self.nodeId) return false;
        const fromSession = typeof message.from?.sessionId === 'string' ? message.from.sessionId : '';
        if (fromSession !== '') return fromSession === sessionId || fromSession === 'human';
        const from = message.from?.title || message.from?.name || '';
        if (from !== '' && (from === selfLabel || from === selfName)) return true;
        return members.filter((member: MeshRecord) => member.nodeId === self.nodeId).length <= 1;
      };
      const assigneeValue = assignee !== '' ? assignee : (members[0]?.key ?? '');

      const insertMention = (name: string) => {
        setDraft((current: any) =>
          current === '' || current.endsWith(' ') ? `${current}@${name} ` : `${current} @${name} `,
        );
      };

      // `@` completion: the token being typed is whatever follows the last `@`
      // before the caret, so typing anywhere else never opens the list.
      composerSnapshot.current = { draft, caret, contextDocuments };
      const mention = mentionOff ? undefined : mentionAt(draft, caret);
      React.useEffect(() => {
        if (mention === undefined && contextDocuments.length === 0) return;
        let live = true;
        setDocumentCatalogue((current: any) => ({ ...current, status: 'loading' }));
        call('documents', { roomId })
          .then((value: any) => {
            if (!live) return;
            if (value?.status !== 'ready') throw Error(value?.reason || '文档列表暂不可用');
            setDocumentCatalogue({
              status: 'ready',
              rows: (value.documents ?? []).filter(
                (row: MeshRecord) => row.headRevisionId && row.archived !== true,
              ),
            });
          })
          .catch((error: any) => {
            if (live) setDocumentCatalogue({ status: 'error', rows: [], reason: errorText(error) });
          });
        return () => {
          live = false;
        };
      }, [mention !== undefined, contextDocuments.length, roomId, call]);
      // Rows show disambiguated labels; the draft keeps readable text and keys
      // separately so selecting a duplicate never changes its target identity.
      const mentionLabel = mentionLabels(members);
      const otherMembers = members.filter(
        (member: MeshRecord) =>
          !selfNodeId || member.nodeId !== selfNodeId || member.sessionId !== (sessionId ?? HUMAN_SESSION_ID),
      );
      const memberMatches = mention === undefined ? [] : matchMention(otherMembers, mention.query, mentionLabel);
      // Include "@all" in the popup when the query is empty or matches "all".
      const allEntry = { __all: true, name: COPY.mentionAll, title: COPY.mentionAll };
      const query = (mention?.query ?? '').toLowerCase();
      const showAll =
        mention !== undefined && (query === '' || '所有成员'.includes(query) || 'all'.startsWith(query));
      const memberCandidates = showAll ? [allEntry, ...memberMatches] : memberMatches;
      const documentCandidates =
        mention === undefined
          ? []
          : documentCatalogue.rows
              .filter((row: MeshRecord) =>
                (String(row.title) + ' ' + row.documentId).toLowerCase().includes(query),
              )
              .map((row: MeshRecord) => ({ ...row, __document: true }));
      const matches = documentCandidates.length
        ? [
            ...memberCandidates.slice(0, 8 - Math.min(4, documentCandidates.length)),
            ...documentCandidates.slice(0, 4),
          ]
        : memberCandidates;
      React.useEffect(() => {
        setMentionPick(0);
      }, [mention?.query]);
      const applyDocumentMention = async (row: MeshRecord) => {
        const picker = documentPicker.current;
        if (!mention || picker.pending) return;
        if (
          contextDocuments.length >= 8 &&
          !contextDocuments.some((ref: MeshRecord) => ref.documentId === row.documentId)
        ) {
          flash('最多引用8份文档', true);
          return;
        }
        const snapshot = { draft, caret, token: { ...mention } },
          sequence = ++picker.sequence;
        picker.pending = true;
        setDocumentPicking(true);
        setMentionOff(true);
        try {
          const result = await call('documentRead', {
            documentId: row.documentId,
            revisionId: row.headRevisionId,
          });
          if (!picker.alive || picker.sequence !== sequence) return;
          const current = composerSnapshot.current;
          if (current.draft !== snapshot.draft || current.caret !== snapshot.caret) {
            flash('输入已变化，请重新选择文档', true);
            return;
          }
          if (
            result?.status !== 'ready' ||
            result.document?.documentId !== row.documentId ||
            result.document.roomId !== roomId ||
            result.revision?.revisionId !== row.headRevisionId ||
            !/^[a-f0-9]{64}$/.test(result.document.contentHash)
          )
            throw Error('文档版本不可用，请刷新后重试');
          if (
            current.contextDocuments.length >= 8 &&
            !current.contextDocuments.some((ref: MeshRecord) => ref.documentId === row.documentId)
          )
            throw Error('最多引用8份文档');
          const reference = {
            documentId: row.documentId,
            revisionId: row.headRevisionId,
            contentHash: result.document.contentHash,
            title: String(row.title ?? row.documentId),
          };
          setContextDocuments(
            current.contextDocuments
              .filter((ref: MeshRecord) => ref.documentId !== row.documentId)
              .concat(reference),
          );
          const next =
            snapshot.draft.slice(0, snapshot.token.start) +
            snapshot.draft.slice(snapshot.token.start + snapshot.token.length);
          setDraft(next);
          setCaret(snapshot.token.start);
          setDraftMentions((rows: MeshRecord[]) =>
            editedMentions(rows, snapshot.draft, next, {
              start: snapshot.token.start,
              oldEnd: snapshot.token.start + snapshot.token.length,
              newEnd: snapshot.token.start,
            }),
          );
        } catch (error) {
          if (picker.alive && picker.sequence === sequence) {
            flash(errorText(error), true);
            setMentionOff(false);
          }
        } finally {
          if (picker.alive && picker.sequence === sequence) {
            picker.pending = false;
            setDocumentPicking(false);
          }
        }
      };
      const applyMention = (member: MeshRecord) => {
        if (mention === undefined) return;
        if (member.__document) {
          void applyDocumentMention(member);
          return;
        }
        const insert = member.__all === true ? 'all ' : `${labelOf(member)} `;
        const next = `${draft.slice(0, mention.start)}@${insert}${draft.slice(mention.start + mention.length)}`;
        setDraft(next);
        const retained = editedMentions(draftMentions, draft, next, {
          start: mention.start,
          oldEnd: mention.start + mention.length,
          newEnd: mention.start + insert.length + 1,
        });
        if (member.__all !== true && member.key) {
          retained.push({
            memberKey: member.key,
            label: labelOf(member),
            start: mention.start,
            end: mention.start + insert.length,
          });
        }
        setDraftMentions(member.__all === true ? [] : retained);
        setCaret(mention.start + insert.length + 1);
        setMentionOff(false);
      };

      // ——— skill references ———
      // A reference is created only by picking a row from this menu. Text that
      // merely looks like a slash command stays text, so typing "/deploy" in a
      // sentence never becomes a claim about a capability.
      const available = Array.isArray(skillCatalogue.skills) ? skillCatalogue.skills : [];
      const slash = mentionOff ? undefined : slashAt(draft, caret);
      // The `/` menu and the toolbar button share one list: `skillMenuOpen`
      // may be true with no slash token at all (the button opened it).
      const skillMenuVisible = skillMenuOpen || slash !== undefined;
      const effectiveQuery = slash !== undefined ? slash.query : skillQuery;
      const skillMatches = skillMenuVisible ? matchSkill(available, effectiveQuery) : [];
      React.useEffect(() => {
        setSkillPick(0);
      }, [effectiveQuery, skillMenuVisible]);

      /** Close the menu and clear the query the button/search box left behind. */
      const closeSkillMenu = () => {
        setSkillMenuOpen(false);
        setSkillQuery('');
        setSkillPick(0);
      };

      /**
       * Turn one picked skill into a confirmed reference.
       *
       * Picking removes the `/query` text it replaced, so the message reads as
       * prose plus a chip instead of a half-typed command, and appends the
       * reference to the draft's skill list. The chip is the only record: the
       * text does not encode the reference.
       * @param {object} skill - catalogue row chosen from the menu.
       */
      const applySkill = (skill: MeshRecord) => {
        if (skill === null || skill === undefined) return;
        const already = draftSkills.some(
          (row: MeshRecord) => row.name === skill.name && row.sourceNodeId === skill.sourceNodeId,
        );
        if (!already) {
          setDraftSkills((current: any) => [
            ...current,
            {
              name: String(skill.name),
              sourceNodeId: String(skill.sourceNodeId ?? ''),
              sourceNodeName: String(skill.sourceNodeName ?? ''),
            },
          ]);
        }
        if (slash !== undefined) {
          // Drop the token the menu consumed; keep the caret where it began.
          const next = `${draft.slice(0, slash.start)}${draft.slice(slash.start + slash.length)}`;
          setDraft(next);
          setCaret(slash.start);
          setDraftMentions((current: any) =>
            editedMentions(current, draft, next, {
              start: slash.start,
              oldEnd: slash.start + slash.length,
              newEnd: slash.start,
            }),
          );
        }
        closeSkillMenu();
      };

      /** Drop one confirmed reference; the message text is left untouched. */
      const removeSkill = (skill: any) => {
        setDraftSkills((current: any) =>
          current.filter(
            (row: MeshRecord) => !(row.name === skill.name && row.sourceNodeId === skill.sourceNodeId),
          ),
        );
      };

      /** The toolbar button: open the whole catalogue, no slash needed. */
      const toggleSkillMenu = () => {
        if (skillMenuVisible) {
          closeSkillMenu();
          return;
        }
        if (skillCatalogue.status === 'idle') loadSkills();
        setSkillQuery('');
        setSkillMenuOpen(true);
      };

      const intakeFiles = (files: MeshRecord[]) => {
        if (busy === 'say') return;
        try {
          attachmentDraft.current.add(files);
        } catch (error) {
          flash(errorText(error), true);
        }
      };
      const onFilePicked = (event: any) => {
        intakeFiles(event.target.files || []);
        event.target.value = '';
      };
      const transferFiles = (event: any, paste = false) => {
        const transfer = paste ? event.clipboardData : event.dataTransfer;
        const items = Array.from<DataTransferItem>(transfer?.items || []);
        if (items.some((i: MeshRecord) => i.webkitGetAsEntry?.()?.isDirectory)) {
          event.preventDefault();
          flash(COPY.attachmentDirectory, true);
          return;
        }
        const files = Array.from<File>(transfer?.files || []).filter((f) => !paste || f.type.startsWith('image/'));
        if (files.length) {
          event.preventDefault();
          intakeFiles(files);
        }
      };

      const teamMode = taskMode === 'team';
      const personKey = (m: MeshRecord) => m.key || m.nodeId + '/' + m.sessionId;
      const chosenKey =
        singleOwner ||
        draftMentions[0]?.memberKey ||
        view.leader?.key ||
        members.find((m: MeshRecord) => m.role === 'leader')?.key ||
        selfNodeId + '/human';
      const chosen = members.find((m: MeshRecord) => personKey(m) === chosenKey);
      const launchError = !quickTask
        ? ''
        : !isLeader
          ? '仅项目负责人可以派发任务'
          : detail.status !== 'ready'
            ? '请先刷新项目状态'
            : teamMode && (!detail.projectTasks || detail.projectMode?.paused)
              ? '团队执行不可用或已暂停，请检查团队配置。'
              : !teamMode && !chosen
                ? '请重新选择承接人'
                : '';
      const sendLabel = quickTask
        ? teamMode
          ? '发起团队任务'
          : '分配单人任务'
        : discussionMode
          ? '发起讨论'
          : COPY.sayAction;
      const canWakeLocal = self.autoWake === false && !quickTask && !discussionMode &&
        draftMentions.length === 1 && members.some((m: MeshRecord) =>
          m.nodeId === selfNodeId && m.sessionId !== 'human' && personKey(m) === draftMentions[0].memberKey);
      const doSay = async () => {
        if (launchError) {
          flash(launchError, true);
          return;
        }
        if (quickTask && teamMode && draftMentions.length && /@all(?:\s|$)/i.test(draft)) {
          flash('请移除 @all 后再指定任务协调者。', true);
          return;
        }
        if (documentPicker.current.pending) return;
        const readableSkills = draftSkills
          .map((skill: any) => `/${skill.name}`)
          .filter((token: any) => !draft.split(/\s+/u).includes(token));
        const text =
          [draft.trim(), ...readableSkills].filter(Boolean).join('\n') ||
          attachmentRows.map((row: MeshRecord) => row.file.name).join(', ');
        if (busy === 'say' || !attachmentDraft.current?.ready()) return;
        if (text === '' && attachmentRows.length === 0) {
          flash(COPY.needMessage, true);
          return;
        }
        const sendingDraft = attachmentDraft.current;
        setBusy('say');
        try {
          const sayArgs: MeshRecord = {
            room: roomId,
            sessionId,
            text,
            ...(Object.keys(contextSelection).length ? { contextSelection } : {}),
          };
          if (discussionMode) sayArgs.projectMode = 'discussion';
          else if (quickTask) sayArgs.projectMode = 'task';
          if (draftMentions.length > 0 && !/@all(?:\s|$)/i.test(text))
            sayArgs.mentions = draftMentions.map(({ memberKey, label }: MeshRecord) => ({ memberKey, label }));
          if (canWakeLocal && sayArgs.mentions?.length === 1)
            sayArgs.wakeLocal = true;
          // Only confirmed picks become references. `skillRefs` is metadata for
          // the reader, never an instruction to this node: nothing is loaded,
          // installed, or invoked on the strength of one.
          if (draftSkills.length > 0) {
            sayArgs.skillRefs = draftSkills.map(({ name, sourceNodeId, sourceNodeName }: MeshRecord) => ({
              name,
              sourceNodeId,
              sourceNodeName,
            }));
          }
          if (attachmentRows.length) sayArgs.attachments = attachmentRows.map((row: MeshRecord) => row.ref);
          const asProject = quickTask && teamMode && isLeader && detail.projectTasks;
          if (asProject) Object.assign(sayArgs, { waitForPlan, volunteer });
          const fingerprint = JSON.stringify([sayArgs, quickTask && !asProject ? chosenKey : null]);
          if (sendAttempt.current?.fingerprint !== fingerprint)
            sendAttempt.current = { fingerprint, messageId: window.crypto.randomUUID() };
          sayArgs.messageId = sendAttempt.current.messageId;
          const submittedAttempt = sendAttempt.current,
            submittedRevision = draftRecord.revision;
          const value = await call(asProject ? 'roomProjectStart' : 'roomSay', sayArgs);
          if (
            asProject &&
            value?.projectId &&
            draftLifetime.current.alive &&
            draftRecord.revision === submittedRevision
          ) {
            setFocusProjectId(value.projectId);
            setPanelTab('tasks');
          }
          if (discussionMode && draftLifetime.current.alive) setOpenTopic({ roomId, id: sayArgs.messageId });
          const delivered = Array.isArray(value?.delivered) ? value.delivered : [];
          const failed = delivered.filter((row: MeshRecord) => row.ok !== true)
            .sort((a: MeshRecord, b: MeshRecord) => Number(!!a.queued) - Number(!!b.queued));
          if (draftLifetime.current.alive) {
            if (failed.length && failed.every((row: MeshRecord) => row.queued))
              flash('已保存，' + failed.length + ' 台设备等待自动补发。', false);
            else if (failed.length > 0)
              flash(`${COPY.deliverFailed}: ${failed[0].name ?? ''} ${failed[0].error ?? ''}`, true);
            else if (sayArgs.mentions?.length && delivered.some((r: MeshRecord) => r.local && r.woken === false))
              flash(sayArgs.wakeLocal ? '消息已保存，未能唤醒本机 Agent。请检查会话和模型。' : '消息已保存，本机 Agent 未唤醒。普通对话中可从 @ 菜单选择单个本机 Agent 后直接发送。', true);
            else if (sayArgs.wakeLocal && delivered.some((r: MeshRecord) => r.local && r.woken))
              flash('已请求本机 Agent 回复', false);
            else flash('', false);
          }
          roomComposerDrafts.acknowledge(draftRecord, submittedAttempt, submittedRevision);
          // Quick-task flow: if the user ticked the "as task" box, turn the
          // message into a task right after it was sent. The title is the
          // first line (or first 40 chars), and the assignee is the first
          // @mention in the text — falling back to the room leader (i.e. the
          // sender) if nobody was named.
          if (!asProject && quickTask === true && isLeader === true && !submittedAttempt.taskStarted) {
            submittedAttempt.taskStarted = true;
            const firstLine = text.split('\n')[0].trim();
            const title = firstLine.length > 40 ? firstLine.slice(0, 40) + '…' : firstLine;
            const detail = firstLine.length <= 40 ? text.slice(firstLine.length).trim() : text;
            const assigneeHandle = chosenKey;
            try {
              await call('roomAssign', {
                room: roomId,
                sessionId,
                assignee: assigneeHandle,
                contextSelection,
                title,
                detail,
              });
            } catch (taskError) {
              if (draftLifetime.current.alive) flash(`${COPY.taskFailed}: ${errorText(taskError)}`, true);
            }
          }
          if (draftLifetime.current.alive) {
            await load();
            props.onChanged?.();
          }
        } catch (error) {
          if (attachmentDraft.current === sendingDraft) flash(`${COPY.error}: ${errorText(error)}`, true);
        } finally {
          if (attachmentDraft.current === sendingDraft) setBusy('');
        }
      };

      const doRename = async () => {
        const name = nameDraft.trim();
        if (name === '') {
          flash(COPY.needRoomName, true);
          return;
        }
        setBusy('rename');
        try {
          await call('roomRename', { room: roomId, sessionId, name });
          setNameDraft('');
          setRenaming(false);
          flash(COPY.renamed, false);
          await load();
          props.onChanged?.();
        } catch (error) {
          flash(`${COPY.error}: ${errorText(error)}`, true);
        } finally {
          setBusy('');
        }
      };

      const doLeave = async () => {
        setBusy('leave');
        try {
          await call('roomLeave', { room: roomId, sessionId });
          roomComposerDrafts.drop(draftScope);
          props.onChanged?.();
          props.onExited?.();
        } catch (error) {
          flash(`${COPY.error}: ${errorText(error)}`, true);
        } finally {
          setBusy('');
        }
      };

      const doKick = async (member: MeshRecord) => {
        setBusy(`kick:${member.key ?? `${member.nodeId}/${member.sessionId}`}`);
        try {
          await call('roomKick', {
            room: roomId,
            sessionId,
            member: member.key ?? `${member.nodeId}/${member.sessionId}`,
          });
          flash(COPY.kicked, false);
          await load();
          props.onChanged?.();
        } catch (error) {
          flash(`${COPY.error}: ${errorText(error)}`, true);
        } finally {
          setBusy('');
        }
      };

      const doAssign = async () => {
        if (documentPicker.current.pending || draftRecord.taskPending) return;
        if (taskTitle.trim() === '') {
          flash(COPY.needTaskTitle, true);
          return;
        }
        const submittedForm = { taskTitle, taskDetail, assignee },
          pendingTask = {};
        draftRecord.taskPending = pendingTask;
        roomComposerDrafts.changed(draftRecord);
        setBusy('assign');
        try {
          const value = await call('roomAssign', {
            room: roomId,
            sessionId,
            assignee: assigneeValue,
            title: taskTitle.trim(),
            detail: taskDetail,
            ...(Object.keys(contextSelection).length ? { contextSelection } : {}),
          });
          const delivered = Array.isArray(value?.delivered) ? value.delivered : [];
          const failed = delivered.filter((row: MeshRecord) => row.ok !== true)
            .sort((a: MeshRecord, b: MeshRecord) => Number(!!a.queued) - Number(!!b.queued));
          if (draftLifetime.current.alive) {
            if (failed.length && failed.every((row: MeshRecord) => row.queued))
              flash('已保存，' + failed.length + ' 台设备等待自动补发。', false);
            else if (failed.length > 0)
              flash(`${COPY.deliverFailed}: ${failed[0].name ?? ''} ${failed[0].error ?? ''}`, true);
            else flash(COPY.assigned, false);
          }
          roomComposerDrafts.acknowledgeForm(draftRecord, submittedForm);
          if (draftLifetime.current.alive) {
            await load();
            props.onChanged?.();
          }
        } catch (error) {
          if (draftLifetime.current.alive) flash(`${COPY.error}: ${errorText(error)}`, true);
        } finally {
          if (draftRecord.taskPending === pendingTask) {
            draftRecord.taskPending = null;
            roomComposerDrafts.changed(draftRecord);
          }
          if (draftLifetime.current.alive) setBusy('');
        }
      };

      /**
       * Pull one local agent session into this room.
       *
       * The server decides whether this may happen (the room leader, or a human
       * member of this room). The authority is not something this call can
       * claim: the endpoint is reached only through the owner-authenticated
       * panel route, and the server derives the human rule from that fact. The
       * row is rendered for members and leaders as a convenience only — hiding
       * or showing a button never widens what the server accepts.
       */
      const doInvite = async () => {
        if (inviteSession === '') {
          flash(COPY.inviteNone, true);
          return;
        }
        setBusy('invite');
        try {
          await call('roomInvite', { room: roomId, memberSessionId: inviteSession });
          setInviteSession('');
          flash(COPY.invited, false);
          await load();
          props.onChanged?.();
        } catch (error) {
          flash(`${COPY.error}: ${errorText(error)}`, true);
        } finally {
          setBusy('');
        }
      };

      /**
       * Save a local nickname for one room member.
       *
       * A nickname is this screen's own word for that session: it never leaves
       * the node, so two people can name the same agent differently.
       * @param {object} member - room member row.
       * @param {string} name - new nickname; empty clears it.
       */
      const saveMemberNickname = async (member: MeshRecord, name: string) => {
        setBusy('nick');
        try {
          await call('nickname', {
            member: member.key ?? `${member.nodeId}/${member.sessionId}`,
            name: name.trim(),
          });
          flash(COPY.nicknameSaved, false);
          await load();
          props.onChanged?.();
        } catch (error) {
          flash(`${COPY.error}: ${errorText(error)}`, true);
        } finally {
          setBusy('');
        }
      };

      const submitNickname = async () => {
        if (nickMember === null) return;
        const target = nickMember;
        setNickMember(null);
        await saveMemberNickname(target, nickDraft);
        setNickDraft('');
      };

      const roomTabPrefix = 'lm-room-' + encodeURIComponent(roomId);
      const memberContent =
        panelTab === 'members'
          ? h(
              'div',
              {
                className: 'lm-memberPanel lm-roomTabSurface',
                role: 'tabpanel',
                id: roomTabPrefix + '-members-panel',
                'aria-labelledby': roomTabPrefix + '-members-tab',
              },
              h(
                'div',
                { className: 'lm-memberRow' },
                ...members.map((member: MeshRecord) =>
                  h(MemberChip, {
                    key: member.key ?? `${member.nodeId}/${member.sessionId}`,
                    member,
                    sessionId,
                    nodeId: self.nodeId,
                    self,
                    peers: props.peers,
                    isLeader: isLeader && !roomArchived,
                    busy,
                    onOpenSession: props.onOpenSession,
                    onKick: doKick,
                    onRename: (member: MeshRecord) => {
                      setNickMember(member);
                      setNickDraft(labelOf(member));
                    },
                  }),
                ),
              ),
              // The leader can pull a local session in without waiting for it to
              // discover the room on its own, and so can any human member of the
              // room. Only this node's own sessions are offered, since a peer's
              // membership belongs to the peer. The server re-derives both facts —
              // this is a convenience, never the authorization.
              !roomArchived && (isLeader === true || viewer.isMember === true)
                ? h(
                    'div',
                    { className: 'lm-inviteRow' },
                    h('span', { className: 'lm-muted' }, COPY.inviteHint),
                    h(
                      'select',
                      {
                        className: 'lm-select',
                        value: inviteSession,
                        onChange: (event: any) => setInviteSession(event.target.value),
                      },
                      h(
                        'option',
                        { value: '' },
                        invitableAgents.length === 0
                          ? COPY.inviteEmpty
                          : `${COPY.inviteNone}（${invitableAgents.length}）`,
                      ),
                      ...invitableAgents.map((row) => h('option', { key: row.id, value: row.id }, labelOf(row))),
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'lm-btn lm-btnSmall lm-btnPrimary lm-inviteBtn',
                        disabled: busy === 'invite' || inviteSession === '',
                        title: inviteSession === '' ? COPY.inviteNone : undefined,
                        'aria-label':
                          inviteSession === '' ? `${COPY.inviteAction}：${COPY.inviteNone}` : undefined,
                        onClick: doInvite,
                      },
                      busy === 'invite' ? COPY.assigning : COPY.inviteAction,
                    ),
                  )
                : null,
              nickMember === null
                ? null
                : h(
                    'div',
                    { className: 'lm-row lm-nickEdit' },
                    h('input', {
                      className: 'lm-input lm-nickInput',
                      style: { flex: '1 1 160px' },
                      value: nickDraft,
                      placeholder: COPY.nicknameHint,
                      onChange: (event: any) => setNickDraft(event.target.value),
                      onKeyDown: (event: any) => {
                        if (event.key !== 'Enter') return;
                        event.preventDefault();
                        submitNickname();
                      },
                    }),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'lm-btn lm-btnPrimary lm-btnSmall lm-nickSave',
                        disabled: busy === 'nick',
                        onClick: submitNickname,
                      },
                      COPY.nicknameSaved,
                    ),
                    h(
                      'button',
                      { type: 'button', className: 'lm-btn lm-btnSmall', onClick: () => setNickMember(null) },
                      COPY.collapse,
                    ),
                  ),
            )
          : null;
      const taskContent =
        panelTab === 'tasks'
          ? h(
              'div',
              {
                className: 'lm-tasksWrap lm-roomTabSurface',
                role: 'tabpanel',
                id: roomTabPrefix + '-tasks-panel',
                'aria-labelledby': roomTabPrefix + '-tasks-tab',
              },
              isLeader && sessionId === HUMAN_SESSION_ID
                ? h(OwnerTeamOverview, {
                    key: roomId,
                    h,
                    React,
                    call,
                    roomId,
                    selectedResults: contextResults,
                    onSelectResult: roomArchived
                      ? undefined
                      : (ref: MeshRecord) =>
                          setContextResults((rows: MeshRecord[]) =>
                            rows.some(
                              (row) => row.executionId === ref.executionId && row.resultHash === ref.resultHash,
                            )
                              ? rows.filter((row) => row.executionId !== ref.executionId)
                              : rows.filter((row) => row.executionId !== ref.executionId).concat(ref),
                          ),
                  })
                : null,
              panelTab === 'tasks'
                ? h(
                    'div',
                    { className: 'lm-taskList' },
                    focusTask
                      ? h(
                          'section',
                          { className: 'lm-launchPreview' },
                          h(
                            'div',
                            { className: 'lm-taskFocusBar' },
                            '任务执行详情',
                            h('button', { className: 'lm-btn', onClick: () => setFocusTask('') }, '关闭详情'),
                          ),
                          tasks.find((t: MeshRecord) => t.id === focusTask)
                            ? renderOrdinary(tasks.find((t: MeshRecord) => t.id === focusTask))
                            : h('p', null, '任务已移除或未加载'),
                        )
                      : null,
                    detail.projectMode?.boardFromLeader === true
                      ? tasks.filter((t: MeshRecord) => !t.archivedAt && t.id !== focusTask).map(renderOrdinary)
                      : null,
                    focusProjectId
                      ? h(
                          'div',
                          { className: 'lm-taskFocusBar' },
                          h('span', null, initialProject ? '任务执行详情' : '已从会话定位到项目'),
                          h(
                            'button',
                            {
                              type: 'button',
                              className: 'lm-btn lm-btnSmall lm-taskFocusBack',
                              onClick: () => setPanelTab('chat'),
                            },
                            '返回会话',
                          ),
                        )
                      : null,
                    detail.projectMode?.boardFromLeader === true
                      ? h(RemoteProjectBoard, {
                          key: 'remote-' + roomId,
                          h,
                          React,
                          room: view,
                          projects: remoteBoard.projects,
                          skipped: remoteBoard.skipped,
                          error: remoteBoard.status === 'error' ? remoteBoard.error : '',
                          refreshing: remoteBoard.status === 'loading',
                          onRefresh: () => loadRemoteBoard(true),
                          onClaim: claimRemoteItem,
                        })
                      : h(RoomTaskBoard, {
                          key: roomId,
                          h,
                          React,
                          modelOf: roomTaskBoardView,
                          self,
                          projects: detail.projects,
                          canArchiveRoom: isLeader && !roomArchived,
                          focusProjectId,
                          onFocusProject: setFocusProjectId,
                          error: detail.status === 'error' ? detail.error : '',
                          refreshing: detail.status === 'loading',
                          onAction: async (action: string, p: any, extra: any) => {
                            if (p.roomId !== roomId || !draftLifetime.current.alive) throw Error('请重新打开项目');
                            if (p.kind === 'team' && ['accept', 'reject'].includes(action)) {
                              await call(action === 'accept' ? 'resultAccept' : 'resultReject', {
                                roomId,
                                taskId: p.id,
                                executionId: p.executionId,
                                generation: p.generation,
                                resultHash: p.resultHash,
                                requestId: window.crypto.randomUUID(),
                                ...extra,
                              });
                            } else
                              await call('roomProjectAction', {
                                roomId,
                                projectId: p.id,
                                kind: p.kind,
                                revision: p.revision,
                                reviewHash: p.reviewHash,
                                planHash: p.planHash,
                                action,
                                ...extra,
                              });
                            await load();
                            props.onChanged?.();
                          },
                          room: view.id === roomId ? view : { id: roomId, tasks: [] },
                          onRefresh: () => load(),
                          renderTask: (row: MeshRecord) =>
                            row.task.id === focusTask ? null : renderOrdinary(row.task),
                        }),
                    isLeader && !roomArchived && members.length > 0
                      ? h(
                          'div',
                          { className: 'lm-task' },
                          h('div', { className: 'lm-formTitle' }, COPY.assign),
                          h(
                            'div',
                            { className: 'lm-row', style: { marginTop: '6px' } },
                            h(
                              'select',
                              {
                                className: 'lm-select',
                                style: { width: 'auto', flex: '0 0 auto' },
                                value: assigneeValue,
                                onChange: (event: any) => setAssignee(event.target.value),
                              },
                              ...members.map((member: MeshRecord) =>
                                h(
                                  'option',
                                  {
                                    key: member.key ?? `${member.nodeId}/${member.sessionId}`,
                                    value: member.key ?? `${member.nodeId}/${member.sessionId}`,
                                  },
                                  member.name || member.sessionId,
                                ),
                              ),
                            ),
                            h('input', {
                              className: 'lm-input',
                              style: { flex: '1 1 120px' },
                              value: taskTitle,
                              placeholder: COPY.taskTitleHint,
                              onChange: (event: any) => setTaskTitle(event.target.value),
                            }),
                          ),
                          h('input', {
                            className: 'lm-input',
                            style: { marginTop: '6px' },
                            value: taskDetail,
                            placeholder: COPY.taskDetailHint,
                            onChange: (event: any) => setTaskDetail(event.target.value),
                          }),
                          h(
                            'button',
                            {
                              type: 'button',
                              className: 'lm-btn lm-btnSmall lm-btnPrimary lm-assignBtn',
                              style: { marginTop: '6px' },
                              disabled: busy === 'assign' || !!draftRecord.taskPending,
                              title:
                                busy === 'assign' || draftRecord.taskPending
                                  ? '上一项任务还在分配中'
                                  : undefined,
                              onClick: doAssign,
                            },
                            busy === 'assign' || draftRecord.taskPending ? COPY.assigning : COPY.assignAction,
                          ),
                        )
                      : null,
                  )
                : null,
            )
          : null;

      return h(
        'div',
        { className: 'lm-roomPane' + (selectedTopic && panelTab === 'chat' ? ' lm-topicOpen' : '') },
        selectedTopic && panelTab === 'chat'
          ? h(DiscussionPane, {
              key: roomId + selectedTopic,
              roomId,
              topic: selectedTopic,
              rows: topics.get(selectedTopic),
              call,
              onRefresh: load,
              onClose: () => openTopicId(null),
              readOnly: roomArchived || viewer.isMember !== true,
              draft: topicDrafts[selectedTopic] ?? '',
              onDraft: (value: any) => setTopicDrafts((current: any) => ({ ...current, [selectedTopic]: value })),
            })
          : null,

        h(
          'div',
          { className: 'lm-roomHead' },
          h(
            'div',
            { className: 'lm-roomTitleRow' },
            props.onBack !== undefined
              ? h(
                  'button',
                  { type: 'button', className: 'lm-backBtn', disabled: busy === 'leave', onClick: props.onBack },
                  `${COPY.navBack}${props.backLabel !== '' && props.backLabel !== undefined ? ` ${props.backLabel}` : ''}`,
                )
              : null,
            h('span', { className: 'lm-roomTitle' }, view.name || roomId),
            view.memberCount !== undefined || members.length > 0
              ? h(
                  'button',
                  {
                    type: 'button',
                    className: 'lm-badge lm-badgeBtn',
                    onClick: () => setPanelTab('members'),
                    title: '查看成员',
                  },
                  `${members.length || view.memberCount} ${COPY.memberCount}`,
                  h('span', { className: 'lm-caret' }, '→'),
                )
              : null,
            h(
              'div',
              { className: 'lm-roomHeadBtns' },
              // Renaming is leader-only on the service, so the button only exists there.
              isLeader && !roomArchived && !renaming
                ? h(
                    'button',
                    {
                      type: 'button',
                      className: 'lm-btn lm-btnSmall lm-renameBtn',
                      onClick: () => {
                        setNameDraft(view.name || '');
                        setRenaming(true);
                      },
                    },
                    COPY.rename,
                  )
                : null,
              // The leader created the room and the service refuses to let it go.
              viewer.isMember === true && isLeader !== true
                ? h(
                    'button',
                    {
                      type: 'button',
                      className: 'lm-btn lm-btnSmall lm-leaveBtn',
                      disabled: busy === 'leave',
                      onClick: doLeave,
                    },
                    busy === 'leave' ? COPY.leaving : COPY.leave,
                  )
                : null,
            ),
          ),
          view.topic ? h('span', { className: 'lm-roomTopicText' }, view.topic) : null,
          renaming
            ? h(
                'div',
                { className: 'lm-row' },
                h('input', {
                  className: 'lm-input',
                  style: { flex: '1 1 180px' },
                  value: nameDraft,
                  placeholder: COPY.renameHint,
                  onChange: (event: any) => setNameDraft(event.target.value),
                }),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'lm-btn lm-btnPrimary lm-btnSmall',
                    disabled: busy === 'rename',
                    onClick: doRename,
                  },
                  busy === 'rename' ? COPY.renaming : COPY.rename,
                ),
                h(
                  'button',
                  { type: 'button', className: 'lm-btn lm-btnSmall', onClick: () => setRenaming(false) },
                  COPY.collapse,
                ),
              )
            : null,
          detail.status === 'error'
            ? h('div', { className: 'lm-error lm-note' }, `${COPY.detailUnavailable} ${detail.error}`)
            : null,
          notice === '' ? null : h('div', { className: noticeBad ? 'lm-error lm-note' : 'lm-ok lm-note' }, notice),
        ),

        h(RoomTabs, {
          Tabs: DshTabs,
          h,
          value: panelTab,
          prefix: roomTabPrefix,
          tasks: tasks.length + (detail.projects?.length ?? 0),
          members: members.length,
          onSelect: (tab: string) => {
            if (tab !== panelTab) setDocumentTarget({});
            setPanelTab(tab);
          },
          labels: { chat: COPY.chatTab, docs: COPY.docsTab, tasks: COPY.tasksLabel, members: '成员' },
        }),
        memberContent,
        taskContent,

        panelTab === 'docs'
          ? h(
              'div',
              {
                className: 'lm-docsView',
                role: 'tabpanel',
                id: roomTabPrefix + '-docs-panel',
                'aria-labelledby': roomTabPrefix + '-docs-tab',
              },
              h(DocumentsPane, {
                key: `docs-${roomId}`,
                initialDocument: documentTarget.documentId,
                initialDraft: documentTarget.draftId,
                nodeId: props.self?.nodeId,
                roomName: props.room?.name,
                pendingCount: props.pendingCount,
                onMembers: () => setPanelTab('members'),
                contextDocuments,
                onContextSelect: (ref: MeshRecord) =>
                  setContextDocuments((rows: MeshRecord[]) =>
                    rows.some((r) => r.documentId === ref.documentId)
                      ? rows.filter((r) => r.documentId !== ref.documentId)
                      : rows.length < 8
                        ? rows.concat(ref)
                        : rows,
                  ),
                roomId,
                call,
                isMember: viewer.isMember === true && !roomArchived,
                readOnly: roomArchived,
                onChanged: props.onChanged,
              }),
            )
          : null,

        panelTab === 'chat'
          ? h(
              'div',
              {
                className: 'lm-chatView',
                role: 'tabpanel',
                id: roomTabPrefix + '-chat-panel',
                'aria-labelledby': roomTabPrefix + '-chat-tab',
              },

              h(
                'div',
                { className: 'lm-chat', ref: chatRef, onScroll: observeChat, onLoad: followLoadedContent },
                h(
                  'div',
                  { className: 'lm-historyToolbar' },
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'lm-btn lm-btnSmall lm-loadEarlier',
                      disabled: history.status === 'loading',
                      onClick: loadEarlier,
                    },
                    history.status === 'loading'
                      ? '正在加载历史…'
                      : history.cursor === ''
                        ? '重新检查更早记录'
                        : '加载更早记录',
                  ),
                  h(
                    'span',
                    { className: 'lm-muted' },
                    history.cursor === ''
                      ? '已到本机当前保留记录的开头；不代表其他设备历史完整。'
                      : '本机历史记录',
                  ),
                  history.error ? h('span', { role: 'alert', className: 'lm-error' }, history.error) : null,
                ),
                messages.length === 0
                  ? h('div', { className: 'lm-muted' }, detail.status === 'loading' ? COPY.loading : COPY.noChat)
                  : mainRows.map((messageRow: any) => {
                      let message = messageRow.message;
                      const topic = projectMessage(message.text);
                      if (topics.has(topic.id)) {
                        const posts = topics.get(topic.id);
                        const root = posts.find(
                          (row: MeshRecord) => projectMessage(row.message.text).kind === 'discussion',
                        );
                        return h(
                          'button',
                          {
                            type: 'button',
                            key: topic.id,
                            className: 'lm-discussionCard',
                            'aria-expanded': selectedTopic === topic.id,
                            onClick: () => openTopicId(selectedTopic === topic.id ? null : topic.id),
                          },
                          h('small', null, '讨论话题'),
                          h('strong', null, root ? projectMessage(root.message.text).text : '查看话题'),
                          h('span', null, posts.length + ' 条发言 ›'),
                          topicUnread[topic.id]
                            ? h('span', { className: 'lm-topicUnread' }, topicUnread[topic.id] + ' 条新回复')
                            : null,
                        );
                      }
                      const project =
                        topic.kind === 'task' &&
                        detail.projects?.find((p: any) => p.id === topic.id && message.id === topic.id);
                      if (topic.kind === 'task')
                        message = {
                          ...message,
                          text:
                            '任务 · ' +
                            (project
                              ? (
                                  {
                                    planning: '拆分中',
                                    pending: '待确认',
                                    active: '进行中',
                                    claiming: '待认领',
                                    review: '待验收',
                                    blocked: '受阻',
                                    accepted: '已验收',
                                    archived: '已归档',
                                  } as Record<string, string>
                                )[project.status] + ' · '
                              : '') +
                            topic.text,
                        };
                      // Look up the sender in the member list so remote humans and
                      // agents show their room display name (nickname / title) instead
                      // of just the node name that rides in the envelope.
                      const fromNode = message.from?.nodeId ?? '';
                      const fromSession = message.from?.sessionId ?? '';
                      let senderLabel = '';
                      if (fromNode !== '' && fromSession !== '') {
                        const member = members.find(
                          (m: any) => m.nodeId === fromNode && m.sessionId === fromSession,
                        );
                        if (member !== undefined) senderLabel = labelOf(member);
                      }
                      const mine = mineOf(message);
                      // The envelope's session is the speaker: `human` is a person,
                      // any other id is an agent. A task notice without a session is
                      // system chrome, not somebody talking.
                      const kind =
                        fromSession === HUMAN_SESSION_ID ? 'human' : fromSession === '' ? 'system' : 'agent';
                      return h(ChatBubble, {
                        project,
                        onOpenTeam:
                          isLeader && sessionId === HUMAN_SESSION_ID
                            ? (projectId: string) => {
                                setPanelTab('tasks');
                                setFocusProjectId(projectId ?? '');
                              }
                            : undefined,
                        key:
                          typeof message.id === 'string'
                            ? JSON.stringify([message.from?.nodeId ?? '', message.id])
                            : `${messageStamp(message)}-${senderOf(message)}`,
                        message,
                        roomId,
                        mine,
                        kind,
                        senderLabel,
                        messageRow,
                        onLayoutChanged: followLoadedContent,
                        selfLabel: selfLabel,
                        skills: available,
                      });
                    }),
              ),

              contextDocuments.length + draftSkills.length + attachmentRows.length > 0
                ? h(
                    'details',
                    { className: 'lm-contextSummary' },
                    h(
                      'summary',
                      null,
                      '本次发送上下文 · 文档 ' +
                        contextDocuments.length +
                        ' · 技能 ' +
                        draftSkills.length +
                        ' · 附件 ' +
                        attachmentRows.length,
                    ),
                    h(
                      'div',
                      { className: 'lm-contextSummaryBody' },
                      ...contextDocuments.map((ref: MeshRecord) =>
                        h(
                          'div',
                          { key: 'doc:' + ref.documentId },
                          '文档 · ' + (ref.title || ref.documentId) + ' · ' + ref.revisionId,
                        ),
                      ),
                      ...draftSkills.map((ref: MeshRecord, index: number) =>
                        h(
                          'div',
                          { key: 'skill:' + ref.name + index },
                          '技能提示 · ' + ref.name + ' · ' + (ref.sourceNodeName || ref.sourceNodeId),
                        ),
                      ),
                      ...attachmentRows.map((row: MeshRecord) =>
                        h(
                          'div',
                          { key: row.id },
                          '附件 · ' + (row.file?.name || row.name || '文件') + ' · ' + row.status,
                        ),
                      ),
                    ),
                  )
                : null,
              quickTask
                ? h(
                    'section',
                    { className: 'lm-launchPreview' },
                    h(
                      'div',
                      { className: 'lm-taskModes', 'aria-label': '发起方式' },
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'lm-btn',
                          onClick: () => {
                            setQuickTask(false);
                            setDiscussionMode(true);
                          },
                        },
                        '讨论',
                      ),
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'lm-btn lm-modeSingle',
                          'aria-pressed': !teamMode,
                          onClick: () => setTaskMode('single'),
                        },
                        '单人任务',
                      ),
                      h(
                        'button',
                        {
                          type: 'button',
                          className: 'lm-btn lm-modeTeam',
                          disabled: !detail.projectTasks,
                          'aria-pressed': teamMode,
                          onClick: () => setTaskMode('team'),
                        },
                        '团队任务',
                      ),
                    ),
                    !detail.projectTasks
                      ? h('small', null, '团队执行尚未开启。请在宿主启用 Team，并配置互信设备与会话授权。')
                      : null,
                    !teamMode
                      ? h(
                          'label',
                          null,
                          '承接人 ',
                          h(
                            'select',
                            {
                              className: 'lm-select lm-singleOwner',
                              value: chosenKey,
                              onChange: (e: MeshRecord) => setSingleOwner(e.target.value),
                            },
                            ...members.map((m: MeshRecord) =>
                              h(
                                'option',
                                { key: personKey(m), value: personKey(m) },
                                labelOf(m) + ' · ' + personKey(m),
                              ),
                            ),
                          ),
                        )
                      : h('strong', null, '任务协调者 · ' + (draftMentions[0]?.label || '从已授权成员中自动选择')),
                    h('strong', null, sendLabel),
                    h(
                      'small',
                      { className: 'lm-launchNote' },
                      '发送到 ' +
                        (view.name || roomId) +
                        ' · 全体成员可见 · 附件 ' +
                        attachmentRows.length +
                        ' · 文档 ' +
                        contextDocuments.length +
                        ' · 成果 ' +
                        contextResults.length,
                    ),
                    !teamMode &&
                      chosen?.nodeId !== selfNodeId &&
                      chosen?.sessionId !== 'human' &&
                      detail.projectTasks
                      ? h('small', null, '此任务将请求远端 Agent 执行。')
                      : null,
                    launchError ? h('p', { role: 'alert' }, launchError) : null,
                  )
                : null,
              quickTask && teamMode && detail.projectTasks
                ? h(
                    'div',
                    { className: 'lm-contextSummary' },
                    h(
                      'small',
                      null,
                      '第一位通过 @ 选中的 Agent 负责拆分。' +
                        (waitForPlan || !detail.autoPlan ? '确认方案后才开始执行。' : '方案生成后将自动执行。'),
                    ),
                    h(
                      'label',
                      null,
                      h('input', {
                        type: 'checkbox',
                        checked: volunteer,
                        onChange: (e: any) => setVolunteer(e.target.checked),
                      }),
                      '成员自行认领',
                    ),
                    h(
                      'label',
                      null,
                      h('input', {
                        type: 'checkbox',
                        disabled: !detail.autoPlan,
                        checked: waitForPlan || !detail.autoPlan,
                        onChange: (e: any) => setWaitForPlan(e.target.checked),
                      }),
                      '先给我方案，确认后执行',
                    ),
                  )
                : null,
              newMessageCount > 0
                ? h(
                    'div',
                    { className: 'lm-newMessages' },
                    h('span', { role: 'status', 'aria-live': 'polite' }, newMessageCount + ' 条新消息'),
                    h(
                      'button',
                      { type: 'button', className: 'lm-btn lm-btnSmall lm-jumpLatest', onClick: jumpToLatest },
                      '跳到最新',
                    ),
                  )
                : null,
              h(
                'fieldset',
                {
                  disabled: busy === 'say' || roomArchived,
                  className: 'lm-composer',
                  onDragOver: (event: any) => event.preventDefault(),
                  onDrop: (event: any) => transferFiles(event),
                  onPaste: (event: any) => transferFiles(event, true),
                },
                roomArchived ? h('div', { role: 'status' }, '房间已归档，仅供阅读。已有任务仍可核对。') : null,
                documentPicking ? h('div', { role: 'status' }, '正在固定文档版本…') : null,
                contextResults.length
                  ? h(
                      'div',
                      { className: 'lm-referenceRail' },
                      ...contextResults.map((ref: MeshRecord) =>
                        h(
                          'span',
                          { className: 'lm-badge', key: ref.executionId },
                          '成果 · ' + ref.executionId + ' · ' + ref.resultHash.slice(0, 12),
                          h(
                            'button',
                            {
                              type: 'button',
                              'aria-label': '移除成果引用',
                              onClick: () =>
                                setContextResults((rows: MeshRecord[]) =>
                                  rows.filter((row) => row.executionId !== ref.executionId),
                                ),
                            },
                            '×',
                          ),
                        ),
                      ),
                    )
                  : null,
                contextDocuments.length
                  ? h(
                      'div',
                      { className: 'lm-referenceRail' },
                      ...contextDocuments.map((ref: MeshRecord) =>
                        h(
                          'span',
                          { className: 'lm-contextDocument lm-badge', key: ref.documentId },
                          (ref.title || ref.documentId) + ' · ' + ref.revisionId,
                          h(
                            'button',
                            {
                              type: 'button',
                              'aria-label': '移除文档引用',
                              onClick: () =>
                                setContextDocuments((rows: MeshRecord[]) =>
                                  rows.filter((row) => row.documentId !== ref.documentId),
                                ),
                            },
                            '×',
                          ),
                        ),
                      ),
                      h('button', { type: 'button', onClick: () => setContextDocuments([]) }, '移除全部文档引用'),
                    )
                  : null,
                mention !== undefined && documentCatalogue.status === 'loading'
                  ? h('div', { role: 'status' }, '正在读取文档候选…')
                  : null,
                mention !== undefined && documentCatalogue.status === 'error'
                  ? h('div', { className: 'lm-muted' }, '文档候选暂不可用：' + documentCatalogue.reason)
                  : null,
                h(
                  'div',
                  { className: 'lm-composerCard' },
                  matches.length === 0
                    ? null
                    : h(
                        'div',
                        { className: 'lm-mentionMenu' },
                        ...matches.slice(0, 8).map((member: MeshRecord, index: number) => {
                          const isAll = member.__all === true;
                          const displayName = member.__document
                            ? `文档 · ${member.title || member.documentId} · ${member.headRevisionId}`
                            : isAll
                              ? `@${COPY.mentionAll}`
                              : mentionLabel(member);
                          const key = member.__document
                            ? 'doc:' + member.documentId
                            : isAll
                              ? '@all'
                              : (member.key ?? `${member.nodeId}/${member.sessionId}`);
                          return h(
                            'button',
                            {
                              key,
                              type: 'button',
                              className:
                                index === mentionPick
                                  ? 'lm-mentionItem lm-mentionItemActive' +
                                    (member.__document ? ' lm-mentionDocument' : '')
                                  : 'lm-mentionItem' + (member.__document ? ' lm-mentionDocument' : ''),
                              // The caret must stay in the textarea while a row is
                              // clicked, or the selection would be lost on blur.
                              onMouseDown: (event: any) => {
                                event.preventDefault?.();
                                applyMention(member);
                              },
                            },
                            isAll
                              ? h('span', { className: 'lm-mdot' }, '')
                              : h('span', { className: member.live === true ? 'lm-mdot' : 'lm-mdot lm-mdotIdle' }),
                            h('span', { className: 'lm-mentionName' }, displayName),
                            !isAll && member.role === 'leader'
                              ? h('span', { className: 'lm-leaderTag' }, COPY.roleLeader)
                              : null,
                          );
                        }),
                      ),
                  // The `/` menu and the toolbar button render the same list, so a pick
                  // from either path produces the identical reference.
                  skillMenuVisible
                    ? h(
                        'div',
                        { className: 'lm-skillMenu' },
                        h(
                          'div',
                          { className: 'lm-skillSearchRow' },
                          h('input', {
                            className: 'lm-skillSearch',
                            value: effectiveQuery,
                            placeholder: COPY.skillSearch,
                            onChange: (event: any) => {
                              // Editing the search box keeps the menu open even when it
                              // was opened by the button rather than by a `/` token.
                              setSkillQuery(event.target.value);
                              setSkillMenuOpen(true);
                            },
                          }),
                        ),
                        skillCatalogue.status === 'unavailable'
                          ? h('div', { className: 'lm-skillEmpty' }, COPY.skillUnavailable)
                          : skillMatches.length === 0
                            ? h('div', { className: 'lm-skillEmpty' }, COPY.skillMenuEmpty)
                            : null,
                        ...skillMatches.slice(0, 8).map((skill, index: number) => {
                          const source = skillSourceLabel(skill);
                          return h(
                            'button',
                            {
                              key: `${skill.sourceNodeId ?? ''}/${skill.name}`,
                              type: 'button',
                              className: index === skillPick ? 'lm-skillItem lm-skillItemActive' : 'lm-skillItem',
                              // Same rule as the mention menu: the textarea must not
                              // lose its caret to a blur before the pick lands.
                              onMouseDown: (event: any) => {
                                event.preventDefault?.();
                                applySkill(skill);
                              },
                            },
                            h('span', { className: 'lm-skillName' }, `/${skill.name}`),
                            source === ''
                              ? null
                              : h('span', { className: 'lm-skillSource' }, `${COPY.skillSourceOf} ${source}`),
                            typeof skill.description === 'string' && skill.description !== ''
                              ? h('span', { className: 'lm-skillDesc' }, skill.description)
                              : null,
                          );
                        }),
                      )
                    : null,
                  draftSkills.length === 0
                    ? null
                    : h(
                        'div',
                        { className: 'lm-skillChips' },
                        ...draftSkills.map((skill: any) => {
                          const source = skillSourceLabel(skill);
                          return h(
                            'span',
                            { key: `${skill.sourceNodeId}/${skill.name}`, className: 'lm-skillChip' },
                            h('span', { className: 'lm-skillChipName' }, `/${skill.name}`),
                            source === ''
                              ? null
                              : h('span', { className: 'lm-skillChipSource' }, `${COPY.skillSourceOf} ${source}`),
                            h(
                              'button',
                              {
                                type: 'button',
                                className: 'lm-skillChipRemove',
                                title: COPY.skillRemove,
                                'aria-label': `${COPY.skillRemove} /${skill.name}`,
                                onClick: () => removeSkill(skill),
                              },
                              '×',
                            ),
                          );
                        }),
                      ),
                  h(
                    'div',
                    { className: 'lm-composerTools' },
                    attachmentRows.map((row: MeshRecord) =>
                      h(
                        'div',
                        { className: 'lm-fileChip', key: row.id },
                        row.preview
                          ? h('img', {
                              src: row.preview,
                              alt: row.file.name,
                              style: { width: 48, height: 48, objectFit: 'cover' },
                            })
                          : null,
                        h('span', { className: 'lm-fileChipName' }, row.file.name),
                        h(
                          'span',
                          { role: 'status' },
                          row.status === 'uploading'
                            ? COPY.attachmentUploading
                            : row.status === 'ready'
                              ? COPY.attachmentReady
                              : row.error,
                        ),
                        row.status === 'error'
                          ? h(
                              'button',
                              {
                                type: 'button',
                                disabled: busy === 'say',
                                onClick: () => attachmentDraft.current.retry(row.id),
                              },
                              COPY.attachmentRetry,
                            )
                          : null,
                        h(
                          'button',
                          {
                            type: 'button',
                            className: 'lm-fileChipRemove',
                            disabled: busy === 'say',
                            onClick: () => attachmentDraft.current.remove(row.id),
                          },
                          '×',
                        ),
                      ),
                    ),
                  ),
                  h('textarea', {
                    className: 'lm-composerInput',
                    autoFocus: props.workTarget?.compose === true,
                    disabled: busy === 'say',
                    value: draft,
                    placeholder: quickTask
                      ? teamMode
                        ? '描述团队目标和验收标准'
                        : '描述任务内容和预期成果'
                      : COPY.sayHint,
                    onCompositionStart: () => {
                      composerComposing.current = true;
                    },
                    onCompositionEnd: () => {
                      composerComposing.current = false;
                    },
                    onChange: (event: any) => {
                      composerSnapshot.current = {
                        ...composerSnapshot.current,
                        draft: event.target.value,
                        caret: event.target.selectionStart ?? event.target.value.length,
                      };
                      setDraft(event.target.value);
                      setDraftMentions((current: any) => editedMentions(current, draft, event.target.value));
                      setCaret(event.target.selectionStart ?? event.target.value.length);
                      if (mentionOff) setMentionOff(false);
                    },
                    onKeyUp: (event: any) => {
                      composerSnapshot.current.caret = event.target.selectionStart ?? 0;
                      setCaret(event.target.selectionStart ?? 0);
                    },
                    onClick: (event: any) => {
                      composerSnapshot.current.caret = event.target.selectionStart ?? 0;
                      setCaret(event.target.selectionStart ?? 0);
                    },
                    onKeyDown: (event: any) => {
                      // The skill menu takes the keys first when it is open: Enter
                      // must confirm a reference rather than send a half-typed `/`.
                      if (skillMenuVisible) {
                        if (event.key === 'ArrowDown') {
                          event.preventDefault();
                          setSkillPick(
                            (current: any) => (current + 1) % Math.max(Math.min(skillMatches.length, 8), 1),
                          );
                          return;
                        }
                        if (event.key === 'ArrowUp') {
                          event.preventDefault();
                          const size = Math.max(Math.min(skillMatches.length, 8), 1);
                          setSkillPick((current: any) => (current + size - 1) % size);
                          return;
                        }
                        if ((event.key === 'Enter' || event.key === 'Tab') && skillMatches.length > 0) {
                          // Only a real row is consumable. With nothing to pick, Enter
                          // falls through to sending, because a half-typed `/foo` is
                          // ordinary text and the menu simply had no answer for it.
                          event.preventDefault();
                          applySkill(skillMatches[skillPick] ?? skillMatches[0]);
                          return;
                        }
                        if (event.key === 'Escape') {
                          event.preventDefault();
                          closeSkillMenu();
                          return;
                        }
                      }
                      if (matches.length > 0) {
                        if (event.key === 'ArrowDown') {
                          event.preventDefault();
                          setMentionPick((current: any) => (current + 1) % Math.min(matches.length, 8));
                          return;
                        }
                        if (event.key === 'ArrowUp') {
                          event.preventDefault();
                          const size = Math.min(matches.length, 8);
                          setMentionPick((current: any) => (current + size - 1) % size);
                          return;
                        }
                        if (event.key === 'Enter' || event.key === 'Tab') {
                          // Enter picks a name instead of sending: the list is only
                          // open while an `@` token is being typed.
                          event.preventDefault();
                          applyMention(matches[mentionPick] ?? matches[0]);
                          return;
                        }
                        if (event.key === 'Escape') {
                          event.preventDefault();
                          setMentionOff(true);
                          return;
                        }
                      }
                      // Enter sends, Shift+Enter breaks the line: a chat box that needs
                      // a button click to send is the wrong shape for this panel.
                      // A Chinese IME owns Enter while a candidate is open, so the
                      // composition has to finish before a send can happen.
                      if (
                        composerComposing.current === true ||
                        event.isComposing === true ||
                        event.nativeEvent?.isComposing === true ||
                        event.keyCode === 229 ||
                        event.nativeEvent?.keyCode === 229
                      )
                        return;
                      if (event.key === 'Enter' && event.shiftKey === false) {
                        event.preventDefault();
                        doSay();
                      }
                    },
                  }),
                  h(
                    'div',
                    { className: 'lm-composerToolbar' },
                    viewer.isMember && !roomArchived ? h('button', {
                      className: 'lm-btn lm-btnSmall lm-roomSummary', type: 'button',
                      title: '让本机 Agent 整理摘要，确认后分享给项目成员',
                      onClick: () => { setDocumentTarget({ draftId: '*' }); setPanelTab('docs'); },
                    }, props.pendingCount ? '待确认摘要 · ' + props.pendingCount : '整理上下文') : null,
                    h(
                      'button',
                      {
                        type: 'button',
                        className: discussionMode
                          ? 'lm-discussionMode lm-btn lm-taskPillOn'
                          : 'lm-discussionMode lm-btn',
                        'aria-pressed': discussionMode,
                        onClick: () => {
                          setDiscussionMode(!discussionMode);
                          setQuickTask(false);
                        },
                      },
                      '讨论话题',
                    ),
                    h(
                      'label',
                      { className: 'lm-attachBtn', title: COPY.attachFile },
                      '📎',
                      h('input', {
                        type: 'file',
                        multiple: true,
                        disabled: busy === 'say',
                        className: 'lm-fileInput',
                        onChange: onFilePicked,
                      }),
                    ),
                    // Skill picker button: the same menu `/` opens, so the capability
                    // is discoverable without knowing the slash convention.
                    h(
                      'button',
                      {
                        type: 'button',
                        className: skillMenuVisible ? 'lm-skillBtn lm-skillBtnOn' : 'lm-skillBtn',
                        'aria-pressed': skillMenuVisible,
                        'aria-label': COPY.skillPicker,
                        title: `${COPY.skillPicker} — ${COPY.skillHint}`,
                        onClick: toggleSkillMenu,
                      },
                      h(
                        'svg',
                        { className: 'lm-skillIcon', viewBox: '0 0 24 24', 'aria-hidden': 'true' },
                        h('path', { d: 'm9 5-6 7 6 7m6-14 6 7-6 7M14 3l-4 18' }),
                      ),
                    ),
                    // Quick-task toggle: the leader can turn the next message into a
                    // task with one click. The assignee is derived from the first @mention.
                    viewer.isMember === true
                      ? h(
                          'button',
                          {
                            type: 'button',
                            className: quickTask ? 'lm-taskPill lm-taskPillOn' : 'lm-taskPill',
                            'aria-pressed': quickTask,
                            disabled: isLeader !== true,
                            title: isLeader === true ? COPY.quickTaskLabel : COPY.quickTaskLeaderOnly,
                            'aria-label':
                              isLeader === true
                                ? COPY.quickTaskLabel
                                : `${COPY.quickTaskLabel}: ${COPY.quickTaskLeaderOnly}`,
                            onClick: () => {
                              if (isLeader === true) {
                                setDiscussionMode(false);
                                if (!quickTask) setTaskMode(detail.projectTasks ? 'team' : 'single');
                                setQuickTask((current: any) => !current);
                              }
                            },
                          },
                          h('span', null, quickTask ? '取消任务' : COPY.quickTaskLabel),
                        )
                      : null,
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'lm-sendBtn',
                        disabled:
                          !!launchError ||
                          documentPicking ||
                          busy === 'say' ||
                          viewer.isMember !== true ||
                          attachmentRows.some((row: MeshRecord) => row.status !== 'ready'),
                        title:
                          busy === 'say'
                            ? COPY.saying
                            : viewer.isMember !== true
                              ? '你还不是这个房间的成员，不能发送'
                              : attachmentRows.some((row: MeshRecord) => row.status !== 'ready')
                                ? '附件还没准备好，稍等一下'
                                : launchError || sendLabel,
                        'aria-label': busy === 'say' ? COPY.saying : sendLabel,
                        onClick: () => doSay(),
                      },
                      h(
                        'svg',
                        { className: 'lm-sendIcon', viewBox: '0 0 24 24', 'aria-hidden': 'true' },
                        h('path', { d: 'M12 19V5M5 12l7-7 7 7' }),
                      ),
                    ),
                  ),
                ),
              ),
            )
          : null,
      );
    }

    /**
     * One agent row: a session on this node, or an agent on another machine.
     * @param {{ row: object, busy: boolean, action: string, onAct: (row: object) => void }} props - row and handler.
     * @returns {object} row element.
     */
    function AgentRow(props: MeshRecord) {
      const row = props.row;
      const local = row.nodeName === undefined || props.local === true;
      const tag =
        row.dialled === true ? COPY.agentsDialled : row.live === true ? COPY.agentsLive : COPY.agentsStored;
      // A remote row is useless without knowing which machine answers for it.
      const where = local ? row.workspace : `${row.nodeName || row.nodeId} · ${row.workspace || ''}`;
      return h(
        'div',
        { className: 'lm-peer', title: local ? row.id : `${row.nodeId}/${row.id}` },
        h('span', { className: row.live === true ? 'lm-dot' : 'lm-dot lm-dotIdle' }),
        h(
          'span',
          { className: 'lm-peerName' },
          labelOf(row),
          where ? h('span', { className: 'lm-muted' }, ` · ${where}`) : null,
        ),
        h('span', { className: 'lm-peerMeta' }, tag),
        props.action === ''
          ? null
          : h(
              'button',
              {
                type: 'button',
                className: 'lm-btn lm-btnSmall',
                disabled: props.busy,
                onClick: () => props.onAct(row),
              },
              props.busy ? `${props.action}…` : props.action,
            ),
      );
    }

    /**
     * The left rail: who this panel is, the three navigation entries, and the
     * entry point for a new project. v0.2.0: the session picker is gone — the
     * panel always acts as the human — and the rooms/joinable lists moved to
     * the right pane, so the rail is a pure navigator.
     * @param {object} props - identity, nav state and handlers.
     * @returns {object} rail element.
     */
    /**
     * Identity-area security line: pairing mode first, then the legacy
     * passcode/open wording. Pending pairing requests always warn, whatever
     * the mode, so a request is never silently waiting.
     */
    function securityText(self: MeshRecord) {
      const security = self?.security;
      if (security?.mode === 'required') {
        const parts = [
          COPY.pairingRequired,
          `${COPY.pairingPairedCount} ${security.pairedCount ?? 0} ${COPY.pairingDevicesUnit}`,
        ];
        if (security.pendingIn > 0) parts.push(`${COPY.pairingPendingCount} ${security.pendingIn}`);
        return parts.join(' · ');
      }
      if (self?.allowlisted) return prefersChinese() ? '已限制投递 · 白名单' : 'Allowlist enabled';
      if (security?.pendingIn > 0)
        return `${self.secured ? COPY.secured : COPY.open} · ${COPY.pairingPendingCount} ${security.pendingIn}`;
      return self.secured ? COPY.secured : COPY.open;
    }
    function securityHint(self: MeshRecord) {
      if (self?.security?.pendingIn > 0) return COPY.pairingPendingHint;
      if (self?.security?.mode === 'required') return COPY.pairingRequiredHint;
      if (self?.allowlisted && !self.secured)
        return prefersChinese() ? '未配对设备仅限白名单内设备，未配置共享口令。' : 'Unpaired devices must be allowlisted. No shared secret set.';
      return self.secured ? COPY.securedHint : COPY.openHint;
    }
    function securityWarn(self: MeshRecord) {
      if (self?.security?.pendingIn > 0) return true;
      if (self?.security?.mode === 'required') return false;
      return !self.secured;
    }

    function Rail(props: MeshRecord) {
      const rooms = Array.isArray(props.rooms) ? props.rooms : [];
      const agents = Array.isArray(props.agents) ? props.agents : [];
      const joinable = Array.isArray(props.joinable) ? props.joinable : [];
      const [showArchived, setShowArchived] = React.useState(false);
      const [projectQuery, setProjectQuery] = React.useState('');
      const visibleRooms = filterJoinedProjects(rooms, projectQuery);
      const [showDiscover, setShowDiscover] = React.useState(false);
      const [discoverQuery, setDiscoverQuery] = React.useState('');
      // Archiving is a lifecycle change a misclick should not make: the menu
      // button first asks, and only the explicit confirm row calls lifecycle.
      const [archiveConfirmRoom, setArchiveConfirmRoom] = React.useState('');
      const discoverRef = React.useRef(null),
        discoverTriggerRef = React.useRef(null),
        discoverCycle = React.useRef(0);
      const closeDiscover = () => {
        discoverCycle.current++;
        setShowDiscover(false);
        discoverTriggerRef.current?.focus?.();
      };
      React.useEffect(() => {
        if (showDiscover) discoverRef.current?.focus?.();
      }, [showDiscover]);
      // Nickname inline-editing: the input is hidden by default to keep the
      // rail clean — a click on the name opens it, and blur / Enter saves.
      const [editingNick, setEditingNick] = React.useState(false);
      const [nickDraft, setNickDraft] = React.useState(props.selfNickname ?? '');
      const nickInputRef = React.useRef(null);
      React.useEffect(() => {
        if (editingNick === false) setNickDraft(props.selfNickname ?? '');
      }, [props.selfNickname, editingNick]);
      React.useEffect(() => {
        if (editingNick === true && nickInputRef.current !== null) {
          nickInputRef.current.focus();
          nickInputRef.current.select?.();
        }
      }, [editingNick]);
      const startNickEdit = () => {
        setNickDraft(props.selfNickname ?? '');
        setEditingNick(true);
      };
      const saveNick = () => {
        if (editingNick !== true) return;
        setEditingNick(false);
        if (nickDraft !== (props.selfNickname ?? '')) {
          props.onSelfNicknameSave?.(nickDraft);
        }
      };
      const cancelNick = () => {
        setNickDraft(props.selfNickname ?? '');
        setEditingNick(false);
      };
      const navCount = (view: any) => {
        if (view === 'inbox') return typeof props.unreadInbox === 'number' ? props.unreadInbox : 0;
        if (view === 'todos') return props.taskTotal ?? 0;
        if (view === 'digest') return props.digestTotal ?? 0;
        return 0;
      };
      const unreadOf = (roomId: string) => props.unreadMap?.[roomId] ?? 0;
      const displayName = props.self?.selfName || props.self?.name || COPY.selfOption;
      const nickName = (props.selfNickname ?? '').trim();
      // The wrapper anchors the container query that turns this rail into an
      // icon rail when the host sidebar collapses; see .lm-railWrap in CSS.
      return h(
        'div',
        { className: 'lm-railWrap' },
        h(
        'div',
        { className: 'lm-rail' },
        h(WorkbenchHeader, {
          h,
          model: workbenchIdentityView(props.self, PLUGIN_VERSION, props.pluginVersion),
          title: COPY.title,
          subtitle: '',
          backLabel: COPY.returnNative,
          backHint: COPY.exitHint,
          onExit: props.onExit,
          labels: COPY.versionLabels,
        }),

        props.railNotice === ''
          ? null
          : h(
              'div',
              {
                className: props.railNoticeBad ? 'lm-error lm-note' : 'lm-ok lm-note',
                title: props.railNotice,
              },
              props.railNotice,
            ),

        // Notifications that found several local channels wait here for a
        // human to pick one. One channel sends automatically (no pending row).
        (props.notify?.pending ?? []).length === 0
          ? null
          : h(
              'div',
              { className: 'lm-railSection lm-notify' },
              h('div', { className: 'lm-sectionHead' }, COPY.notifyTitle),
              ...(props.notify.pending ?? []).map((item: any) =>
                h(
                  'div',
                  { key: item.id, className: 'lm-notifyItem' },
                  h('div', { className: 'lm-notifyText' }, item.message),
                  h('div', { className: 'lm-muted lm-notifyHint' }, COPY.notifyHint),
                  ...(item.channels ?? []).map((channel: any) =>
                    h(
                      'button',
                      {
                        key: channel.id,
                        type: 'button',
                        className: 'lm-btn lm-btnSmall lm-notifyChannel',
                        disabled: props.notifyBusy === item.id,
                        onClick: () => props.onNotifyConfirm?.(item.id, channel.id),
                      },
                      `${COPY.notifySend} · ${channel.label}`,
                    ),
                  ),
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'lm-btn lm-btnSmall lm-notifyDismiss',
                      disabled: props.notifyBusy === item.id,
                      onClick: () => props.onNotifyDismiss?.(item.id),
                    },
                    COPY.notifyDismiss,
                  ),
                ),
              ),
            ),

        h(
          'div',
          { className: 'lm-nav' },
          ...NAV_GROUPS.flatMap((group) => [
            h('div', { key: 'group-' + group.id, className: 'lm-navGroup', 'aria-hidden': 'true' }, group.label()),
            ...NAV_ORDER.filter((view) => view.group === group.id).map((view) =>
              h(
                'button',
                {
                  key: view.id,
                  type: 'button',
                  className:
                    props.view === view.id
                      ? `lm-navBtn lm-navBtnActive lm-nav-${view.id}`
                      : `lm-navBtn lm-nav-${view.id}`,
                  title: view.label(),
                  'aria-label': view.label(),
                  onClick: () => props.onNav(view.id),
                },
                h(
                  'span',
                  { className: 'lm-navGlyph', 'aria-hidden': 'true' },
                  h(NavIcon, { name: view.id }),
                ),
                h('span', { className: 'lm-navLabel' }, view.label()),
                ['inbox', 'todos', 'digest'].includes(view.id) && navCount(view.id) > 0
                  ? h('span', { className: 'lm-navCount' }, String(navCount(view.id)))
                  : null,
              ),
            ),
            ...(group.id === 'network'
              ? [
          // Kept in the top nav group on purpose: the host renders a fixed
          // account menu over the bottom of the sidebar. Anchoring this entry
          // at the top keeps it clickable at every viewport height (especially
          // <=700px) without depending on the host bar's hash-classed height.
          h(
            'button',
            {
              type: 'button',
              className: 'lm-navBtn lm-discoverTrigger',
              title: COPY.discoverProjects,
              'aria-label': COPY.discoverProjects,
              ref: discoverTriggerRef,
              'aria-expanded': showDiscover,
              'aria-controls': 'lm-discover-projects',
              onClick: () => {
                discoverCycle.current++;
                setShowDiscover((value: any) => !value);
              },
            },
            h(
              'span',
              { className: 'lm-navGlyph', 'aria-hidden': 'true' },
              h(NavIcon, { name: 'discover' }),
            ),
            h('span', { className: 'lm-navLabel' }, COPY.discoverProjects),
            h('span', { className: 'lm-navCount' }, String(discoverProjectsView(joinable).length)),
          ),
                ]
              : []),
          ]),
        ),

        h(
          'div',
          { className: 'lm-railSection' },
          h(
            'div',
            { className: 'lm-sectionHead lm-projectsToggle' },
            h(NavIcon, { name: 'projects', className: 'lm-sectionIcon' }),
            h('span', null, `${COPY.projects} (${rooms.length})`),
            h(
              'button',
              {
                type: 'button',
                className: 'lm-sectionAdd lm-projectsAdd',
                title: COPY.createRoom,
                disabled: props.createOpen,
                onClick: () => props.onCreateOpen(true),
              },
              '+',
            ),
          ),
          props.createOpen
            ? h(
                'div',
                { className: 'lm-card lm-createCard' },
                h(
                  'div',
                  { className: 'lm-field' },
                  h('span', { className: 'lm-label' }, COPY.roomName),
                  h('input', {
                    className: 'lm-input',
                    value: props.newName,
                    placeholder: COPY.roomNameHint,
                    onChange: (event: any) => props.onNewName(event.target.value),
                  }),
                ),
                h(
                  'div',
                  { className: 'lm-field' },
                  h('span', { className: 'lm-label' }, COPY.roomTopic),
                  h('input', {
                    className: 'lm-input',
                    value: props.newTopic,
                    placeholder: COPY.roomTopicHint,
                    onChange: (event: any) => props.onNewTopic(event.target.value),
                  }),
                ),
                h(
                  'div',
                  { className: 'lm-row' },
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'lm-btn lm-btnPrimary',
                      disabled: props.createBusy,
                      onClick: props.onCreate,
                    },
                    props.createBusy ? COPY.creating : COPY.create,
                  ),
                  h(
                    'button',
                    { type: 'button', className: 'lm-btn', onClick: () => props.onCreateOpen(false) },
                    COPY.collapse,
                  ),
                ),
              )
            : null,
          h(
            'button',
            {
              type: 'button',
              className: 'lm-archivedToggle',
              'aria-expanded': showArchived,
              onClick: () => setShowArchived((value: any) => !value),
            },
            `已归档 (${props.archivedRooms?.length ?? 0})`,
          ),
          showArchived
            ? (props.archivedRooms ?? []).map((room: MeshRecord) =>
                h(
                  'div',
                  { key: room.id },
                  h(
                    'button',
                    { type: 'button', className: 'lm-archivedRoom', onClick: () => props.onSelect(room.id) },
                    room.name,
                  ),
                  room.isLeader
                    ? h(
                        'button',
                        {
                          type: 'button',
                          className: 'lm-restoreRoom',
                          disabled: !!props.preferenceBusy,
                          onClick: () => props.onLifecycle?.(room, 'active'),
                        },
                        '恢复房间',
                      )
                    : null,
                ),
              )
            : null,
          h('input', {
            className: 'lm-input lm-projectSearch',
            type: 'search',
            maxLength: 200,
            value: projectQuery,
            'aria-label': COPY.projectSearch,
            placeholder: COPY.projectSearch,
            onChange: (event: any) => setProjectQuery(event.target.value),
          }),
          visibleRooms.length === 0
            ? h(
                'div',
                { className: 'lm-muted lm-railEmpty' },
                projectQuery ? COPY.projectSearchEmpty : COPY.noMineRooms,
              )
            : h(
                'div',
                { className: 'lm-railList' },
                ...visibleRooms.map((room: MeshRecord) =>
                  h(
                    'div',
                    { key: room.id, className: 'lm-projectEntry' },
                    h(
                      'button',
                      {
                        key: room.id,
                        type: 'button',
                        className: props.activeId === room.id ? 'lm-roomRow lm-roomRowActive' : 'lm-roomRow',
                        title: room.topic || room.name || room.id,
                        onClick: () => props.onSelect(room.id),
                      },
                      h('span', { className: 'lm-roomRowName' }, room.name || room.id),
                      room.localPreferences?.pinned ? h('span', { className: 'lm-badge' }, '置顶') : null,
                      room.localPreferences?.muted ? h('span', { className: 'lm-badge' }, '静音') : null,
                      room.isLeader === true
                        ? h('span', { className: 'lm-badge lm-badgeLeader' }, COPY.roleLeader)
                        : null,
                      unreadOf(room.id) > 0
                        ? h('span', { className: 'lm-roomUnread' }, String(unreadOf(room.id)))
                        : null,
                      (props.contextCardPending?.[room.id] ?? 0) > 0
                        ? h(
                            'span',
                            { className: 'lm-contextCardBadge' },
                            `${COPY.contextCardPendingBadge} ${props.contextCardPending[room.id]}`,
                          )
                        : null,
                    ),
                    h(
                      'details',
                      {
                        className: 'lm-roomPreferences',
                        onToggle: (event: any) => {
                          if (event.currentTarget.open)
                            event.currentTarget
                              .querySelector?.('.lm-projectMenu')
                              ?.scrollIntoView?.({ block: 'nearest' });
                          else setArchiveConfirmRoom('');
                        },
                        onKeyDown: (event: any) => {
                          if (event.key === 'Escape') {
                            event.preventDefault();
                            event.stopPropagation();
                            event.currentTarget.open = false;
                            event.currentTarget.querySelector?.('summary')?.focus?.();
                          }
                        },
                      },
                      h(
                        'summary',
                        {
                          'aria-label': COPY.projectActions + ' · ' + (room.name || room.id),
                          title: COPY.projectActions,
                        },
                        '…',
                      ),
                      h(
                        'div',
                        { className: 'lm-projectMenu' },
                        room.isLeader
                          ? archiveConfirmRoom === room.id
                            ? h(
                                'div',
                                { className: 'lm-archiveConfirm' },
                                h(
                                  'span',
                                  { className: 'lm-archiveConfirmText' },
                                  '归档后房间移入历史，可从「已归档」恢复。',
                                ),
                                h(
                                  'div',
                                  { className: 'lm-archiveConfirmActions' },
                                  h(
                                    'button',
                                    {
                                      type: 'button',
                                      className: 'lm-btn lm-btnSmall lm-archiveRoomConfirm',
                                      disabled: !!props.preferenceBusy,
                                      onClick: () => {
                                        setArchiveConfirmRoom('');
                                        props.onLifecycle?.(room, 'archived');
                                      },
                                    },
                                    '确认归档',
                                  ),
                                  h(
                                    'button',
                                    {
                                      type: 'button',
                                      className: 'lm-btn lm-btnSmall',
                                      disabled: !!props.preferenceBusy,
                                      onClick: () => setArchiveConfirmRoom(''),
                                    },
                                    '取消',
                                  ),
                                ),
                              )
                            : h(
                                'button',
                                {
                                  type: 'button',
                                  className: 'lm-archiveRoom',
                                  disabled: !!props.preferenceBusy,
                                  onClick: () => setArchiveConfirmRoom(room.id),
                                },
                                '归档房间',
                              )
                          : null,
                        ...[
                          ['pinned', '置顶'],
                          ['muted', '静音'],
                          ['muteAtException', '静音时被 @ 仍提醒'],
                        ].map(([field, label]: any) =>
                          h(
                            'label',
                            { key: field, className: 'lm-row' },
                            h('input', {
                              type: 'checkbox',
                              className: `lm-pref-${field}`,
                              checked: room.localPreferences?.[field] ?? field === 'muteAtException',
                              disabled: !!props.preferenceBusy,
                              onChange: (event: any) =>
                                props.onPreferences?.(room.id, { [field]: event.target.checked }),
                            }),
                            label,
                          ),
                        ),
                        props.preferenceBusy === room.id ? h('span', { role: 'status' }, '正在保存…') : null,
                      ),
                    ),
                  ),
                ),
              ),
          showDiscover
            ? h(DiscoverProjectsPanel, {
                h,
                rows: discoverProjectsView(joinable, discoverQuery),
                query: discoverQuery,
                onQuery: setDiscoverQuery,
                panelRef: discoverRef,
                labels: COPY.discoverLabels,
                busy: props.joinBusy,
                error: props.railNoticeBad ? props.railNotice : '',
                onClose: closeDiscover,
                onJoin: async (id: string) => {
                  const cycle = discoverCycle.current;
                  if ((await props.onJoin(id)) === true && cycle === discoverCycle.current) closeDiscover();
                },
              })
            : null,
        ),

        h(
          'div',
          { className: 'lm-railSection' },
          h(
            'div',
            { className: 'lm-sectionHead lm-agentsToggle' },
            h(NavIcon, { name: 'agents', className: 'lm-sectionIcon' }),
            h('span', null, `${COPY.agents} (${agents.length})`),
            h(
              'button',
              {
                type: 'button',
                className: 'lm-sectionAdd lm-agentsAdd',
                title: COPY.agentsCreateAction,
                onClick: props.onViewAgents,
              },
              '+',
            ),
          ),
          agents.length === 0
            ? h('div', { className: 'lm-muted lm-railEmpty' }, COPY.noAgentsRail)
            : h(
                'div',
                { className: 'lm-railList' },
                ...agents.map((row) =>
                  h(
                    'button',
                    {
                      key: `${row.nodeId}/${row.id}`,
                      type: 'button',
                      className: 'lm-navBtn lm-agentRow',
                      title: row.cwd || row.name,
                      onClick: () => props.onOpenAgent(row.id),
                    },
                    row.status === 'running'
                      ? h('span', { className: 'lm-agentSpinner', role: 'status', 'aria-label': COPY.agentsLive })
                      : h('span', { className: row.live === true ? 'lm-dot' : 'lm-dot lm-dotIdle' }),
                    h('span', { className: 'lm-agentName' }, row.title || row.name),
                    h(
                      'span',
                      { className: 'lm-agentMeta' },
                      Array.isArray(row.rooms) && row.rooms.length > 0
                        ? `${row.rooms.length} ${COPY.agentsInRoomsUnit}`
                        : COPY.agentsResident,
                    ),
                  ),
                ),
              ),
        ),

        h(
          'div',
          {
            className: 'lm-ident lm-railIdent',
            title: `${COPY.identity} · ${nickName !== '' ? nickName : displayName}${
              props.self === undefined ? '' : ` · ${securityText(props.self)}`
            }`,
          },
          h('span', {
            className:
              props.self !== undefined && securityWarn(props.self)
                ? 'lm-identDot lm-identDotOpen'
                : 'lm-identDot',
            'aria-hidden': 'true',
          }),
          h('span', { className: 'lm-muted' }, COPY.identity),
          h(
            'span',
            {
              className: 'lm-identName lm-clickable',
              title: COPY.nicknameSelfHint,
              onClick: startNickEdit,
            },
            nickName !== '' ? nickName : displayName,
          ),
          props.self === undefined
            ? null
            : h(
                'span',
                {
                  className: securityWarn(props.self) ? 'lm-identMeta lm-identOpen' : 'lm-identMeta',
                  title: `${props.self.nodeId} · ${COPY.port} ${props.self.port} · ${securityHint(props.self)}`,
                },
                securityText(props.self),
              ),
          editingNick === true
            ? h(
                'div',
                { className: 'lm-nickRow' },
                h('input', {
                  ref: nickInputRef,
                  className: 'lm-input lm-inputSmall',
                  style: { flex: '1 1 auto' },
                  value: nickDraft,
                  placeholder: COPY.nicknameSelfHint,
                  onChange: (event: any) => setNickDraft(event.target.value),
                  onBlur: saveNick,
                  onKeyDown: (event: any) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      saveNick();
                    } else if (event.key === 'Escape') {
                      event.preventDefault();
                      cancelNick();
                    }
                  },
                }),
                h('button', { type: 'button', className: 'lm-btn lm-btnSmall', onClick: saveNick }, COPY.save),
              )
            : null,
        ),
        ),
      );
    }

    /**
     * The rail navigation entries, in display order. Each maps to a right pane
     * view; a selected room shows live instead of a pane (handled in MeshPanel).
     */
    // Grouped by the job the user came for: collaborate first, then the
    // network that makes it possible, then management/diagnostics last.
    const NAV_ORDER = [
      { id: 'home', group: 'collab', label: () => (prefersChinese() ? '工作台' : 'Home') },
      { id: 'digest', group: 'collab', label: () => (prefersChinese() ? '回来汇总' : 'While you were away') },
      { id: 'todos', group: 'collab', label: () => (prefersChinese() ? '我的待办' : 'My tasks') },
      { id: 'inbox', group: 'collab', label: () => COPY.navInbox },
      { id: 'network', group: 'network', label: () => COPY.navNetwork },
      { id: 'manage', group: 'manage', label: () => COPY.navManage },
    ];
    const NAV_GROUPS = [
      { id: 'collab', label: () => (prefersChinese() ? '协作' : 'Collaborate') },
      { id: 'network', label: () => (prefersChinese() ? '网络' : 'Network') },
      { id: 'manage', label: () => (prefersChinese() ? '管理' : 'Manage') },
    ];
    const navLabel = (view: any) =>
      view === undefined ? '' : (NAV_ORDER.find((entry) => entry.id === view)?.label?.() ?? '');
    /**
     * The right pane when no room is picked: inbox, task board, agents, and the
     * room list fallback. Reached from the takeover sidebar.
     * @param {object} props - snapshot data, agents, send state, handlers.
     * @returns {object} pane element.
     */
    function NavView(props: MeshRecord) {
      const view = props.view ?? 'home';
      if (view === 'digest') {
        const center = workCenterView(props.rooms, props.workProjects, props.self?.nodeId ?? '');
        return h(AwayDigest, {
          h,
          React,
          digestView: awayDigestView,
          rooms: props.rooms,
          work: center.work,
          todos: center.todos,
          messages: props.messages,
          contextPending: props.contextPending,
          pairing: props.pairing,
          selfNodeId: props.self?.nodeId ?? '',
          call: props.call,
          stale: props.snapshotStale,
          refreshing: props.refreshing,
          key: props.self?.nodeId,
          onRefresh: props.onRefresh,
          onGo: (next: string) => patchMeshNav({ view: next, roomId: '' }),
          onOpen: (roomId: string, target: MeshRecord) =>
            patchMeshNav({ roomId, view: 'digest', workTarget: target ?? { compose: true } }),
          onCreate: () => patchMeshNav({ createOpen: true, roomId: '', view: 'rooms' }),
        });
      }
      if (view === 'home' || view === 'todos')
        return h(WorkCenter, {
          key: view,
          h,
          React,
          model: workCenterView(props.rooms, props.workProjects, props.self?.nodeId ?? ''),
          todo: view === 'todos',
          stale: props.snapshotStale,
          refreshing: props.refreshing,
          onRefresh: props.onRefresh,
          teamAvailable: props.teamAvailable,
          readiness: props.readiness,
          pendingCards: Object.values(props.contextPending ?? {}).reduce<number>(
            (sum, n) => sum + (Number(n) || 0), 0),
          self: props.self,
          version: props.pluginVersion,
          onGo: (next: string) => patchMeshNav({ view: next, roomId: '' }),
          onOpen: (roomId: string, row?: { team: boolean; id: string }) =>
            patchMeshNav({ roomId, view, workTarget: row ?? { compose: true } }),
          onCreate: () => patchMeshNav({ createOpen: true, roomId: '', view: 'rooms' }),
        });
      const agents = props.agents ?? { local: [], remote: [] };
      const workspaces = Array.isArray(props.workspaces) ? props.workspaces : [];
      if (view === 'network')
        return h(NetworkWorkbench, {
          h,
          React,
          model: networkWorkspaceView({
            self: props.self,
            peers: props.peerSource,
            agents: props.agents,
            agentsStatus: props.agentsStatus,
            stale: props.snapshotStale,
            pairing: props.pairing,
          }),
          onRefresh: props.onRefresh,
          labels: COPY.networkLabels,
          onPairing: async (action: string, nodeId: string) => {
            await props.call(action, { nodeId });
            await props.onRefresh?.();
          },
          onPairingMode: async (mode: string) => {
            await props.call('pairingSetMode', { mode });
            await props.onRefresh?.();
          },
        });
      if (view === 'manage')
        return h(
          React.Fragment,
          null,
          h(ManagementWorkspace, {
            h,
            self: props.self,
            uiVersion: PLUGIN_VERSION,
            hostVersion: props.pluginVersion,
            onOpenAgents: props.onOpenAgents,
            labels: COPY.managementLabels,
          }),
          h(ReclaimReportPane, { h, React, call: props.call, labels: COPY.managementLabels }),
          h(AgentRegistryPane, {
            h, React, call: props.call, self: props.self, localAgents: agents.local,
            rooms: props.rooms, stale: props.snapshotStale, onRefresh: props.onRefresh, agentsStatus: props.agentsStatus,
          }),
        );
      if (view === 'rooms') return RoomListPane(props);
      if (view === 'inbox') return h(InboxPane, props);
      if (view === 'board') return RoomListPane(props);
      if (view === 'agents')
        return h(
          'div',
          { className: 'lm-emptyPane' },
          h(
            'div',
            { className: 'lm-head' },
            h('span', { className: 'lm-title' }, COPY.agents),
            h('span', { className: 'lm-muted' }, COPY.agentsHint),
            h(
              'button',
              { type: 'button', className: 'lm-btn', style: { marginLeft: 'auto' }, onClick: props.onRefresh },
              COPY.refresh,
            ),
          ),
          h(AgentCatalogue, {
            agents,
            workspaces,
            busy: props.agentBusy,
            notice: props.agentNotice,
            noticeBad: props.agentNoticeBad,
            newCwd: props.newCwd,
            newTitle: props.newTitle,
            text: props.text,
            onNewCwd: props.onNewCwd,
            onNewTitle: props.onNewTitle,
            onText: props.onText,
            onImport: props.onImport,
            onDial: props.onDial,
            onCreateAgent: props.onCreateAgent,
          }),
        );
      return InboxPane(props);
    }
    /**
     * The agent catalogue card: local agents (import stored ones), create a new
     * agent in an existing workspace, and dial a remote agent — the human's
     * command staff, per v0.2.0 (FR-06).
     * @param {object} props - agent rows, workspaces, dial draft, handlers.
     * @returns {object} card element.
     */
    function AgentCatalogue(props: MeshRecord) {
      const agents = props.agents ?? { local: [], remote: [] };
      const workspaces = Array.isArray(props.workspaces) ? props.workspaces : [];
      const [createOpen, setCreateOpen] = React.useState(false);
      return h(
        'div',
        { className: 'lm-card' },
        h(
          'div',
          { className: 'lm-cardHead' },
          h('span', { className: 'lm-cardTitle' }, COPY.agents),
          h('span', { className: 'lm-muted' }, `${agents.local.length} / ${agents.remote.length}`),
        ),
        h('div', { className: 'lm-railTitle' }, `${COPY.agentsLocal} (${agents.local.length})`),
        agents.local.length === 0
          ? h('div', { className: 'lm-muted' }, COPY.agentsEmpty)
          : h(
              'div',
              { className: 'lm-peers' },
              ...agents.local.map((row: MeshRecord) =>
                h(AgentRow, {
                  key: row.id,
                  row,
                  local: true,
                  busy: props.busy === `import:${row.id}`,
                  action: row.live === true ? '' : COPY.agentsImport,
                  onAct: props.onImport,
                }),
              ),
            ),
        h(
          'button',
          {
            type: 'button',
            className: 'lm-sectionHead lm-tasksToggle',
            style: { marginTop: '10px' },
            onClick: () => setCreateOpen((open: any) => open !== true),
          },
          h('span', null, `+ ${COPY.agentsCreateAction}`),
          h('span', { style: { marginLeft: 'auto' } }, createOpen ? COPY.collapse : COPY.expand),
        ),
        createOpen
          ? h(
              'div',
              null,
              h(
                'div',
                { className: 'lm-field', style: { marginTop: '6px' } },
                h('span', { className: 'lm-label' }, COPY.agentsWorkspace),
                h(
                  'select',
                  {
                    className: 'lm-select',
                    value: props.newCwd,
                    onChange: (event: any) => props.onNewCwd(event.target.value),
                  },
                  h('option', { value: '' }, COPY.agentsWorkspaceHint),
                  ...workspaces.map((workspace: MeshRecord) =>
                    h(
                      'option',
                      { key: workspace.path, value: workspace.path, title: workspace.path },
                      workspace.title || workspace.path,
                    ),
                  ),
                ),
              ),
              h(
                'div',
                { className: 'lm-field' },
                h('span', { className: 'lm-label' }, COPY.agentsTitle),
                h('input', {
                  className: 'lm-input',
                  value: props.newTitle,
                  placeholder: COPY.agentsTitleHint,
                  onChange: (event: any) => props.onNewTitle(event.target.value),
                }),
              ),
              h(
                'button',
                {
                  type: 'button',
                  className: 'lm-btn lm-btnPrimary',
                  disabled: props.busy === 'create',
                  onClick: props.onCreateAgent,
                },
                props.busy === 'create' ? COPY.agentsCreating : COPY.agentsCreateAction,
              ),
            )
          : null,
        h(
          'div',
          { className: 'lm-railTitle', style: { marginTop: '12px' } },
          `${COPY.agentsRemote} (${agents.remote.length})`,
        ),
        agents.remote.length === 0
          ? h('div', { className: 'lm-muted' }, COPY.agentsRemoteEmpty)
          : h(
              'div',
              { className: 'lm-peers' },
              ...agents.remote.map((row: MeshRecord) =>
                h(AgentRow, {
                  key: `${row.nodeId}/${row.id}`,
                  row,
                  local: false,
                  busy: props.busy === `dial:${row.id}`,
                  action: COPY.agentsDial,
                  onAct: props.onDial,
                }),
              ),
            ),
        props.notice === ''
          ? null
          : h('div', { className: props.noticeBad ? 'lm-error lm-note' : 'lm-ok lm-note' }, props.notice),
      );
    }

    /**
     * Detail view: the rooms this node belongs to, each opening the room pane.
     * @param {object} props - rooms, unread map, selection, handlers.
     * @returns {object} pane element.
     */
    function RoomListPane(props: MeshRecord) {
      const rooms = Array.isArray(props.rooms) ? props.rooms : [];
      return h(
        'div',
        { className: 'lm-emptyPane' },
        h(
          'div',
          { className: 'lm-head' },
          h('span', { className: 'lm-title' }, COPY.navRooms),
          h(
            'button',
            { type: 'button', className: 'lm-btn', style: { marginLeft: 'auto' }, onClick: props.onRefresh },
            COPY.refresh,
          ),
        ),
        rooms.length === 0
          ? h('div', { className: 'lm-muted' }, COPY.noMineRooms)
          : h(
              'div',
              { className: 'lm-railList' },
              ...rooms.map((room: MeshRecord) =>
                h(
                  'button',
                  {
                    key: room.id,
                    type: 'button',
                    className: props.activeId === room.id ? 'lm-roomRow lm-roomRowActive' : 'lm-roomRow',
                    onClick: () => props.onSelect(room.id),
                  },
                  h('span', { className: 'lm-roomRowName' }, room.name || room.id),
                  room.isLeader === true
                    ? h('span', { className: 'lm-badge lm-badgeLeader' }, COPY.roleLeader)
                    : null,
                  h(
                    'span',
                    { className: 'lm-roomRowMeta' },
                    String(Array.isArray(room.tasks) ? room.tasks.length : 0),
                  ),
                  (props.unreadMap?.[room.id] ?? 0) > 0
                    ? h('span', { className: 'lm-roomUnread' }, String(props.unreadMap[room.id]))
                    : null,
                ),
              ),
            ),
      );
    }

    /**
     * The inbox surface only shows what still needs attention; read rows drop
     * out once the person has dealt with them.
     * @param {object[]} messages - inbox records.
     * @returns {object[]} the unread ones, order preserved.
     */
    function unreadMessages(messages: MeshRecord[], self: any) {
      return (Array.isArray(messages) ? messages : []).filter(
        (message) =>
          message.read !== true &&
          !(
            message.from?.nodeId === self?.nodeId &&
            (!message.from?.sessionId || message.from.sessionId === HUMAN_SESSION_ID)
          ),
      );
    }

    /**
     * One row per inbox message: who spoke, which room, and the body.
     *
     * The inbox is what reached this node, so the recipient is always this node
     * — a "sent to" label would say the same thing on every row. The sender and
     * the room are what the reader can act on. A room row opens that room; a
     * point-to-point note has nowhere to jump.
     * @param {object} props - messages, the node identity, open-room handler.
     * @returns {object[]} one row element per message.
     */
    function InboxRows(props: MeshRecord) {
      const inbox = Array.isArray(props.messages) ? props.messages : [];
      const selfNodeId = props.self?.nodeId ?? '';
      const expanded = props.expandedMessages ?? {};
      return inbox
        .slice()
        .reverse()
        .map((message) => {
          // Same-machine is not the same actor: a local agent's reply also
          // carries this node's id, but it is the agent talking to the person.
          // The session decides the actor, exactly as the room bubbles do.
          const fromSessionId = message.from?.sessionId ?? '';
          const outgoing =
            message.from?.nodeId === selfNodeId && (fromSessionId === HUMAN_SESSION_ID || fromSessionId === '');
          const isRoomMsg = typeof message.room === 'string' && message.room !== '';
          const senderName =
            outgoing === true ? COPY.me : message.from?.title || message.from?.name || message.from?.nodeId || '?';
          const roomLabel = message.topic || message.room;
          const body = String(message.text ?? '');
          // A long body would push every other message out of view, so it starts
          // clamped to three lines with a toggle. The length test keeps short
          // messages from growing a needless toggle.
          const long = body.split('\n').length > 3 || body.length > 200;
          const isOpen = expanded[message.id] === true;
          const open = async () => {
            if ((await props.onMarkMessageRead?.(message.id)) === false) return;
            if (isRoomMsg) props.onOpenRoom?.(message.room);
          };
          return h(
            'div',
            {
              className:
                (message.read === true ? 'lm-msg ' : 'lm-msg lm-msgUnread ') +
                (outgoing === true ? 'lm-msgOut ' : '') +
                (isRoomMsg === true ? 'lm-msgRoom ' : '') +
                (isRoomMsg === true ? 'lm-msgJump ' : ''),
              key: message.id,
              ...{
                role: 'button',
                tabIndex: 0,
                title: isRoomMsg ? `${COPY.openRoom} #${roomLabel}` : COPY.markRead,
                onClick: open,
                onKeyDown: (event: any) => {
                  if (event.key !== 'Enter' && event.key !== ' ') return;
                  event.preventDefault();
                  open();
                },
              },
            },
            h(
              'div',
              { className: 'lm-msgHead' },
              h('span', { className: 'lm-msgFrom' }, h('strong', null, senderName)),
              isRoomMsg === true
                ? h('span', { className: 'lm-msgRoomTag', title: message.room }, `#${roomLabel}`)
                : null,
              h(
                'span',
                { style: { marginLeft: 'auto' } },
                String(message.receivedAt).replace('T', ' ').slice(0, 19),
              ),
              isRoomMsg === true ? h('span', { className: 'lm-msgJumpHint' }, '↗') : null,
            ),
            h(
              'div',
              { className: long === true && isOpen !== true ? 'lm-msgText lm-msgTextClamp' : 'lm-msgText' },
              message.text,
            ),
            long === true
              ? h(
                  'button',
                  {
                    type: 'button',
                    className: 'lm-msgToggle',
                    // The whole row opens the room; the toggle must not.
                    onClick: (event: any) => {
                      event.stopPropagation();
                      props.onToggleMessage?.(message.id);
                    },
                    onKeyDown: (event: any) => event.stopPropagation(),
                  },
                  isOpen === true ? COPY.collapse : COPY.expand,
                )
              : null,
          );
        });
    }

    /**
     * Detail view: the point-to-point inbox for this node.
     * @param {object} props - messages, unread count, mark-read handler.
     * @returns {object} pane element.
     */
    /* @ux-shell:inbox-model:start */
    /* @ux-shell:inbox-model:end */
    /* @ux-shell:inbox-component:start */
    /* @ux-shell:inbox-component:end */
    /* @ux-shell:network-component:start */
    /* @ux-shell:network-component:end */
    function InboxPane(props: MeshRecord) {
      return h(InboxWorkbench, { ...props, h, React, modelOf: inboxWorkbenchView, MarkdownText });
    }

    /**
     * Detail view: a summary of tasks across every room this node belongs to.
     * Flat (no per-room status moves) — the room pane owns task status.
     * @param {object} props - rooms with tasks, handlers.
     * @returns {object} pane element.
     */
    /* @ux-shell:project-discussion:start */
    /* @ux-shell:project-discussion:end */
    /* @ux-shell:task-board-model:start */
    /* @ux-shell:task-board-model:end */
    /* @ux-shell:task-board-component:start */
    /* @ux-shell:task-board-component:end */
    /* @ux-shell:owner-plan-model:start */
    /* @ux-shell:owner-plan-model:end */
    /* @ux-shell:owner-plan-component:start */
    /* @ux-shell:owner-plan-component:end */
    /* @ux-shell:owner-result-model:start */
    /* @ux-shell:owner-result-model:end */
    /* @ux-shell:owner-result-component:start */
    /* @ux-shell:owner-result-component:end */

    /** Exact Host route the panel posts to; the Host mounts it under `/api`. */
    const ROUTE_PATH = 'api/lan-mesh';

    /**
     * Generate a correlation id.
     *
     * `randomUUID` is only exposed in secure contexts, and a LAN deployment is
     * often plain HTTP, so fall back to the same construction the Host uses.
     * @returns {string} an RFC 4122 version 4 uuid.
     */
    function rpcId() {
      if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      const view = new DataView(bytes.buffer);
      view.setUint8(6, (view.getUint8(6) & 15) | 64);
      view.setUint8(8, (view.getUint8(8) & 63) | 128);
      const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }

    /**
     * Call one Host endpoint over the page's authenticated connection.
     *
     * The route only admits the owner principal, so the browser's own cookie is
     * the credential: a plain same-origin POST is all this needs.
     *
     * @param {string} endpoint - endpoint name, e.g. `snapshot`.
     * @param {object} payload - endpoint arguments.
     * @returns {Promise<object>} the endpoint value; throws on failure.
     */
    async function panelCall(endpoint: string, payload: MeshRecord) {
      const id = rpcId();
      const response = await fetch(ROUTE_PATH, {
        ...(endpoint === 'snapshot' &&
        typeof AbortSignal !== 'undefined' &&
        typeof AbortSignal.timeout === 'function'
          ? { signal: AbortSignal.timeout(10000) }
          : {}),
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          type: 'client-request',
          rpcId: id,
          method: endpoint,
          payload: { method: endpoint, payload: payload ?? {} },
        }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = await response.json();
      if (body === null || typeof body !== 'object' || body.type !== 'server-response') {
        throw new Error('unexpected response');
      }
      if (body.rpcId !== id) throw new Error('response mismatch');
      const result = body.result;
      if (result && result.ok === true) return result.value;
      throw Object.assign(new Error(result?.error?.message ?? 'request failed'), { code: result?.error?.code });
    }

    /**
     * Navigation shared by the rail and the panel body.
     *
     * The rail lives in the native `sidebar.workspaces` slot while the body
     * lives in `main`: two component trees that cannot pass props to each
     * other, so the selected view and room travel through this module-level
     * store instead.
     */
    const meshNav: MeshRecord = {
      view: 'home',
      roomId: '',
      createOpen: false,
      notice: '',
      noticeBad: false,
      lastSessionId: '',
      listeners: new Set(),
    };

    let toastSequence = 0;
    function showMeshSuccess(text: string) {
      const id = ++toastSequence;
      patchMeshNav({ toast: { id, text } });
    }
    function dismissSuccess(id: number) {
      if (meshNav.toast?.id === id) patchMeshNav({ toast: null });
    }

    /**
     * Merge a patch into the navigation store and notify the rail / body.
     * @param {object} patch - keys to replace.
     * @returns {void}
     */
    function patchMeshNav(patch: MeshRecord) {
      if (DshToast && patch.notice && patch.noticeBad === false) {
        showMeshSuccess(patch.notice);
        patch = { ...patch, notice: '' };
      }
      if (Object.hasOwn(patch, 'roomId') && !Object.hasOwn(patch, 'workTarget'))
        patch = { ...patch, workTarget: null };
      let changed = false;
      for (const key of Object.keys(patch)) {
        if (meshNav[key] !== patch[key]) {
          meshNav[key] = patch[key];
          changed = true;
        }
      }
      if (changed === false) return;
      for (const listener of meshNav.listeners) listener();
    }

    /**
     * Subscribe a component to the navigation store.
     * @returns {object} a plain snapshot of the store.
     */
    function useMeshNav() {
      const [snapshot, setSnapshot] = React.useState({ ...meshNav });
      React.useEffect(() => {
        const listener = () => setSnapshot({ ...meshNav });
        meshNav.listeners.add(listener);
        setSnapshot({ ...meshNav });
        return () => {
          meshNav.listeners.delete(listener);
        };
      }, []);
      return snapshot;
    }

    /**
     * Sessions the rail lists: the person's own agent staff (imported or in a
     * room), plus sessions pulled into a room that the catalogue does not
     * carry. Remote rows stay in the full catalogue view.
     * @param {object[]} localAgents - local rows from the agent endpoint.
     * @param {object[]} rooms - rooms this node belongs to.
     * @param {string} selfNodeId - this node's id.
     * @returns {object[]}
     */
    function railAgentsOf(localAgents: any, rooms: MeshRecord[], selfNodeId: string) {
      const rows = [];
      const seen = new Set();
      for (const row of Array.isArray(localAgents) ? localAgents : []) {
        if (row.imported !== true && !(Array.isArray(row.rooms) && row.rooms.length > 0)) continue;
        rows.push(row);
        seen.add(row.id);
      }
      for (const room of Array.isArray(rooms) ? rooms : []) {
        for (const member of Array.isArray(room.members) ? room.members : []) {
          if (member.nodeId !== selfNodeId || member.sessionId === HUMAN_SESSION_ID) continue;
          if (seen.has(member.sessionId)) continue;
          seen.add(member.sessionId);
          rows.push({
            nodeId: member.nodeId,
            id: member.sessionId,
            title: member.title || '',
            name: member.name || member.title || member.sessionId,
            live: member.live === true,
            rooms: [room.id],
          });
        }
      }
      return rows;
    }

    /**
     * The plugin rail, mounted in the native sidebar's workspace slot.
     *
     * It owns only what the rail shows: identity, the room list, agents and the
     * create/join forms. The room body stays in the `main` panel, so a
     * navigation click first brings that panel forward; opening an agent
     * instead opens the native conversation, which leaves the rail in place.
     * @param {object} props - slot helpers from the plugin entry.
     * @returns {object} the rail element.
     */
    function MeshRailHost(props: MeshRecord) {
      const nav = useMeshNav();
      const [snapshot, setSnapshot] = React.useState(null);
      const [agents, setAgents] = React.useState({ local: [], remote: [] });
      const nickname = snapshot?.self?.selfName ?? '';
      const [newName, setNewName] = React.useState('');
      const [newTopic, setNewTopic] = React.useState('');
      const [busy, setBusy] = React.useState('');
      const [notifyBusy, setNotifyBusy] = React.useState('');
      const [preferenceBusy, setPreferenceBusy] = React.useState('');
      const preferencePending = React.useRef(false);
      const snapshotRequest = React.useRef(0);

      const refresh = React.useCallback(async (isActive = () => true) => {
        const request = ++snapshotRequest.current;
        try {
          const value = await panelCall('snapshot', { sessionId: HUMAN_SESSION_ID });
          if (!isActive() || request !== snapshotRequest.current) return;
          setSnapshot(value);
        } catch (error) {
          if (isActive()) patchMeshNav({ notice: `${COPY.error}: ${errorText(error)}`, noticeBad: true });
        }
      }, []);

      const loadAgents = React.useCallback(async (isActive = () => true) => {
        try {
          const value = await panelCall('agents', { localOnly: true });
          if (!isActive()) return;
          setAgents({ local: Array.isArray(value?.agents) ? value.agents : [], remote: [] });
        } catch (error) {
          // Keep the last catalogue when a refresh temporarily fails.
          void error;
        }
      }, []);

      React.useEffect(() => {
        let live = true;
        let pending = false;
        const tick = async () => {
          if (!live || pending) return;
          pending = true;
          try {
            await Promise.all([refresh(() => live), loadAgents(() => live)]);
          } finally {
            pending = false;
          }
        };
        tick();
        const stop = watchSnapshots(tick);
        return () => {
          live = false;
          stop();
        };
      }, [refresh, loadAgents]);

      const notice = (message: any, bad: any) => patchMeshNav({ notice: message, noticeBad: bad === true });

      const go = (patch: MeshRecord) => {
        patchMeshNav(patch);
        if (typeof props.openPanel === 'function') props.openPanel();
      };

      const openAgent = (sessionId: string) => {
        patchMeshNav({ lastSessionId: sessionId });
        const opened = typeof props.openSession === 'function' ? props.openSession(sessionId) : false;
        if (opened === false) notice(COPY.sessionUnavailable, true);
      };

      const saveNickname = async (name: string) => {
        try {
          await panelCall('nickname', { self: true, name: name.trim() });
          await refresh();
        } catch (error) {
          notice(`${COPY.error}: ${errorText(error)}`, true);
        }
      };

      const confirmNotify = async (id: string, channel: any) => {
        setNotifyBusy(id);
        try {
          const value = await panelCall('notifyConfirm', { id, channel });
          notice(value?.summary ?? COPY.notifySent, value?.status === 'failed');
          await refresh();
        } catch (error) {
          notice(`${COPY.error}: ${errorText(error)}`, true);
        } finally {
          setNotifyBusy('');
        }
      };

      const dismissNotify = async (id: string) => {
        setNotifyBusy(id);
        try {
          await panelCall('notifyDismiss', { id });
          await refresh();
        } catch (error) {
          notice(`${COPY.error}: ${errorText(error)}`, true);
        } finally {
          setNotifyBusy('');
        }
      };

      const createRoom = async () => {
        if (newName.trim() === '') {
          notice(COPY.needRoomName, true);
          return;
        }
        setBusy('create');
        notice('', false);
        try {
          const value = await panelCall('roomCreate', {
            name: newName.trim(),
            topic: newTopic.trim(),
            sessionId: HUMAN_SESSION_ID,
            sessionName: nickname.trim() || self?.selfName || self?.name || '',
          });
          const room = value?.room;
          setNewName('');
          setNewTopic('');
          const roomId =
            room !== null && typeof room === 'object' && typeof room.id === 'string' ? room.id : nav.roomId;
          go({
            createOpen: false,
            view: 'rooms',
            roomId,
            notice: `${COPY.created}${typeof room?.name === 'string' && room.name !== '' ? `: ${room.name}` : ''}`,
            noticeBad: false,
          });
          await refresh();
        } catch (error) {
          notice(`${COPY.error}: ${errorText(error)}`, true);
        } finally {
          setBusy('');
        }
      };

      const joinRoom = async (roomId: string) => {
        setBusy(roomId);
        notice('', false);
        try {
          const value = await panelCall('roomJoin', {
            room: roomId,
            sessionId: HUMAN_SESSION_ID,
            sessionName: nickname.trim() || self?.selfName || self?.name || '',
          });
          const room = value?.room;
          go({
            view: 'rooms',
            roomId: room !== null && typeof room === 'object' && typeof room.id === 'string' ? room.id : roomId,
            notice: value?.added === false ? COPY.alreadyMember : COPY.joined,
            noticeBad: false,
          });
          await refresh();
          return true;
        } catch (error) {
          notice(`${COPY.error}: ${errorText(error)}`, true);
          return false;
        } finally {
          setBusy('');
        }
      };

      const data = snapshot;
      const self = data?.self;
      const rooms = Array.isArray(data?.rooms?.mine) ? data.rooms.mine : [];
      const allRooms = Array.isArray(data?.rooms?.all) ? data.rooms.all : [];
      const unreadMap =
        data?.rooms?.unread !== null && typeof data?.rooms?.unread === 'object' ? data.rooms.unread : {};
      const mineIds = rooms.map((room: MeshRecord) => room?.id);
      const joinable = allRooms.filter(
        (room: MeshRecord) =>
          room !== null && typeof room === 'object' && room.isMember !== true && !mineIds.includes(room.id),
      );
      const unreadInbox = typeof data?.inbox?.unread === 'number' ? data.inbox.unread : 0;
      const taskTotal = workCenterView(rooms, data?.workProjects ?? [], self?.nodeId ?? '').todos.length;
      const digestTotal =
        taskTotal +
        Object.values(data?.contextCards?.pendingByRoom ?? {}).reduce(
          (sum: number, count: any) => sum + (Number(count) || 0),
          0,
        ) +
        (Array.isArray(data?.pairing?.pendingIn) ? data.pairing.pendingIn.length : 0);

      return h(Rail, {
        self: self && { ...self, allowlisted: data?.readiness?.trusted > 0 },
        pluginVersion: data?.pluginVersion,
        preferenceBusy,
        archivedRooms: data?.rooms?.archived ?? [],
        onLifecycle: async (room: MeshRecord, status: string) => {
          if (preferencePending.current) return;
          preferencePending.current = true;
          setPreferenceBusy(room.id);
          try {
            await panelCall('roomLifecycle', {
              roomId: room.id,
              status,
              baseGeneration: room.lifecycle?.generation ?? 0,
              requestId: crypto.randomUUID(),
            });
            await refresh();
          } catch (error) {
            notice(`房间操作失败：${errorText(error)}`, true);
          } finally {
            preferencePending.current = false;
            setPreferenceBusy('');
          }
        },
        onPreferences: async (roomId: string, patch: MeshRecord) => {
          if (preferencePending.current) return;
          preferencePending.current = true;
          setPreferenceBusy(roomId);
          try {
            await panelCall('roomPreferences', { roomId, patch });
            await refresh();
          } catch (error) {
            notice(`设置保存失败：${errorText(error)}`, true);
          } finally {
            preferencePending.current = false;
            setPreferenceBusy('');
          }
        },
        selfNickname: nickname,
        onSelfNicknameSave: saveNickname,
        view: nav.view,
        onNav: (next: any) => go({ view: next, roomId: '' }),
        onExit: () => {
          if (typeof props.leavePanel === 'function') props.leavePanel(nav.lastSessionId);
        },
        rooms,
        joinable,
        onJoin: joinRoom,
        joinBusy: busy,
        agents: railAgentsOf(agents.local, rooms, self?.nodeId ?? ''),
        unreadMap,
        contextCardPending:
          data?.contextCards?.pendingByRoom !== null &&
          typeof data?.contextCards?.pendingByRoom === 'object'
            ? data.contextCards.pendingByRoom
            : {},
        activeId: nav.roomId,
        onSelect: (roomId: string) => go({ view: 'rooms', roomId }),
        onOpenAgent: openAgent,
        onViewAgents: () => go({ view: 'agents', roomId: '' }),
        unreadInbox,
        taskTotal,
        digestTotal,
        railNotice: nav.notice,
        railNoticeBad: nav.noticeBad,
        notify: data?.notify,
        notifyBusy,
        onNotifyConfirm: confirmNotify,
        onNotifyDismiss: dismissNotify,
        onRefresh: refresh,
        createOpen: nav.createOpen,
        newName,
        newTopic,
        createBusy: busy === 'create',
        onNewName: setNewName,
        onNewTopic: setNewTopic,
        onCreate: createRoom,
        onCreateOpen: (next: any) => patchMeshNav({ createOpen: next === true }),
      });
    }

    /**
     * The panel body: a persistent room rail on the left, the selected room (or
     * the node view when nothing is selected) on the right.
     * @param {object} props - slot props; carries the client services the panel needs.
     * @returns {object} panel element.
     */
    function MeshPanel(props: MeshRecord) {
      const nav = useMeshNav();
      const view = nav.view;
      const selectedRoom = nav.roomId;
      const [state, setState] = React.useState({ status: 'loading', data: null, error: '' });
      const [joinBusy, setJoinBusy] = React.useState('');
      const [agents, setAgents] = React.useState({ local: [], remote: [] });
      const [agentsStatus, setAgentsStatus] = React.useState('loading');
      const mounted = React.useRef(true),
        snapshotRequest = React.useRef(0),
        snapshotFlight = React.useRef(null),
        catalogueRequest = React.useRef(0);
      React.useEffect(() => {
        mounted.current = true;
        return () => {
          mounted.current = false;
          snapshotRequest.current++;
          catalogueRequest.current++;
          snapshotFlight.current = null;
        };
      }, []);
      const [agentBusy, setAgentBusy] = React.useState('');
      const [agentNotice, setAgentNotice] = React.useState('');
      const [agentNoticeBad, setAgentNoticeBad] = React.useState(false);
      const [newCwd, setNewCwd] = React.useState('');
      const [newTitle, setNewTitle] = React.useState('');
      const [workspaces, setWorkspaces] = React.useState([]);
      const [target, setTarget] = React.useState('');
      const [text, setText] = React.useState('');
      const [busy, setBusy] = React.useState(false);
      const [sendNotice, setSendNotice] = React.useState('');
      // Inbox rows clamp long bodies to a few lines; this map remembers which
      // ones the person opened. It lives here so its hook position is stable
      // no matter which nav view is showing.
      const [expandedMessages, setExpandedMessages] = React.useState({});
      const [navigationNotice, setNavigationNotice] = React.useState('');
      // Refresh surfaces (network overview, task board) share one busy state;
      // refreshAll itself is single-flight, so repeated clicks never double-fire.
      const [refreshing, setRefreshing] = React.useState(false);
      const refreshPending = React.useRef(false);

      const call = React.useCallback(
        async (endpoint: string, payload: MeshRecord) => panelCall(endpoint, payload),
        [],
      );

      const refresh = React.useCallback(() => {
        if (snapshotFlight.current) return snapshotFlight.current;
        const request = ++snapshotRequest.current;
        const pending = (async () => {
          try {
            const value = await call('snapshot', { sessionId: HUMAN_SESSION_ID });
            if (mounted.current && request === snapshotRequest.current)
              setState({ status: 'ready', data: value, error: '', observedAt: new Date().toISOString() });
          } catch (error) {
            if (mounted.current && request === snapshotRequest.current)
              setState((current: any) => ({ ...current, status: 'error', error: errorText(error) }));
          } finally {
            if (request === snapshotRequest.current) snapshotFlight.current = null;
          }
        })();
        snapshotFlight.current = pending;
        return pending;
      }, [call]);

      const flashRail = React.useCallback((message: any, bad: any) => {
        // The rail is the only place with room for a notice; it reads this
        // through the shared navigation store.
        patchMeshNav({ notice: message, noticeBad: bad === true });
      }, []);

      const flashAgent = React.useCallback((message: any, bad: any) => {
        if (DshToast && message && !bad) showMeshSuccess(message);
        setAgentNotice(!DshToast || bad ? message : '');
        setAgentNoticeBad(bad === true);
      }, []);

      /**
       * Load the agent catalogue.
       *
       * Kept out of the snapshot poll on purpose: the host asks every peer for
       * its listing, which is one round trip per node.
       */
      const loadAgents = React.useCallback(async () => {
        const request = ++catalogueRequest.current;
        try {
          const value = await call('agents');
          if (!mounted.current || request !== catalogueRequest.current) return;
          setAgentsStatus(Array.isArray(value?.agents) ? 'ready' : 'error');
          setAgents({
            local: Array.isArray(value?.agents) ? value.agents : [],
            remote: Array.isArray(value?.remote) ? value.remote : [],
          });
        } catch (error) {
          if (!mounted.current || request !== catalogueRequest.current) return;
          setAgentsStatus('error');
          flashAgent(`${COPY.error}: ${errorText(error)}`, true);
        }
      }, [call, flashAgent]);

      /**
       * Load the workspaces this host already knows about.
       *
       * A new agent is just a new session, and a session belongs to a workspace
       * that exists on disk — picking one is more reliable than retyping a path.
       */
      const loadWorkspaces = React.useCallback(async () => {
        try {
          const value = await call('workspaces');
          const list = Array.isArray(value?.workspaces) ? value.workspaces : [];
          setWorkspaces(
            list.filter(
              (row: MeshRecord) => row !== null && typeof row === 'object' && typeof row.path === 'string',
            ),
          );
        } catch (error) {
          setWorkspaces([]);
          flashAgent(`${COPY.error}: ${errorText(error)}`, true);
        }
      }, [call, flashAgent]);

      React.useEffect(() => {
        installStyles();
      }, []);

      React.useEffect(() => {
        loadAgents();
        loadWorkspaces();
      }, [loadAgents, loadWorkspaces]);

      // v0.2.0: the panel is always the human; there is no session to remember.
      React.useEffect(() => {}, []);

      React.useEffect(() => {
        let live = true;
        const tick = () => {
          if (live) refresh();
        };
        tick();
        const stop = watchSnapshots(tick);
        return () => {
          live = false;
          stop();
        };
      }, [refresh]);

      // Single-flight: repeated clicks during a refresh only re-enter after the
      // current round settles, and the surfaces show the busy state meanwhile.
      const refreshAll = async () => {
        if (refreshPending.current) return;
        refreshPending.current = true;
        setRefreshing(true);
        try {
          await Promise.all([refresh(), loadAgents()]);
        } finally {
          refreshPending.current = false;
          setRefreshing(false);
        }
      };

      const bringInAgent = async (row: MeshRecord) => {
        setAgentBusy(`import:${row.id}`);
        flashAgent('', false);
        try {
          const value = await call('agentImport', { session: row.id, name: row.name });
          flashAgent(`${COPY.agentsImported}: ${value?.agent?.name ?? row.id}`, false);
          await loadAgents();
        } catch (error) {
          flashAgent(`${COPY.error}: ${errorText(error)}`, true);
        } finally {
          setAgentBusy('');
        }
      };

      const createAgent = async () => {
        if (newCwd.trim() === '') {
          flashAgent(COPY.agentsNeedWorkspace, true);
          return;
        }
        if (newTitle.trim() === '') {
          flashAgent(COPY.agentsNeedTitle, true);
          return;
        }
        setAgentBusy('create');
        flashAgent('', false);
        try {
          const value = await call('agentImport', { cwd: newCwd.trim(), title: newTitle.trim() });
          setNewTitle('');
          flashAgent(`${COPY.agentsCreated}: ${value?.agent?.title || value?.agent?.name || ''}`, false);
          await loadAgents();
        } catch (error) {
          flashAgent(`${COPY.error}: ${errorText(error)}`, true);
        } finally {
          setAgentBusy('');
        }
      };

      const dialAgent = async (row: MeshRecord) => {
        // The dial prompt comes from the message box: one dialog, one instruction.
        if (text.trim() === '') {
          flashAgent(COPY.agentsNeedText, true);
          return;
        }
        setAgentBusy(`dial:${row.id}`);
        flashAgent('', false);
        try {
          await call('agentDial', {
            target: `${row.nodeId}/${row.id}`,
            text,
            topic: target.trim(),
          });
          setText('');
          flashAgent(`${COPY.agentsDialed}: ${row.name || row.id}`, false);
          await loadAgents();
        } catch (error) {
          flashAgent(`${COPY.error}: ${errorText(error)}`, true);
        } finally {
          setAgentBusy('');
        }
      };

      const send = async () => {
        if (target.trim() === '' || text.trim() === '') {
          setSendNotice(COPY.empty);
          return;
        }
        setBusy(true);
        setSendNotice('');
        try {
          const report = await call('send', { target: target.trim(), text });
          const rows = Array.isArray(report?.delivered) ? report.delivered : [];
          const failed = rows.filter((row: MeshRecord) => row.ok !== true);
          setSendNotice(failed.length === 0 ? COPY.sent : `${COPY.error}: ${failed[0].error ?? ''}`);
          if (failed.length === 0) setText('');
          await refresh();
        } catch (error) {
          setSendNotice(`${COPY.error}: ${errorText(error)}`);
        } finally {
          setBusy(false);
        }
      };

      const markRead = async (revision: string) => {
        try {
          await call('markRead', { revision });
          await refresh();
          return true;
        } catch (error: any) {
          if (error?.code === 'INBOX_CHANGED') {
            await refresh();
            return 'changed';
          }
          setSendNotice(`${COPY.error}: ${errorText(error)}`);
          return false;
        }
      };

      const markMessageRead = async (messageId: string, fromNodeId: any) => {
        if (
          typeof messageId !== 'string' ||
          !messageId.trim() ||
          typeof fromNodeId !== 'string' ||
          !fromNodeId.trim()
        )
          return false;
        try {
          await call('markRead', { messageId, ...(fromNodeId ? { fromNodeId } : {}) });
          await refresh();
          return true;
        } catch (error) {
          setSendNotice(`${COPY.error}: ${errorText(error)}`);
          return false;
        }
      };

      const joinRoom = async (roomId: string) => {
        setJoinBusy(roomId);
        patchMeshNav({ notice: '', noticeBad: false });
        try {
          const value = await call('roomJoin', {
            room: roomId,
            sessionId: HUMAN_SESSION_ID,
            sessionName: self?.selfName || self?.name || '',
          });
          const room = value?.room;
          patchMeshNav({
            view: 'rooms',
            roomId: room !== null && typeof room === 'object' && typeof room.id === 'string' ? room.id : roomId,
          });
          flashRail(value?.added === false ? COPY.alreadyMember : COPY.joined, false);
          await refresh();
        } catch (error) {
          flashRail(`${COPY.error}: ${errorText(error)}`, true);
        } finally {
          setJoinBusy('');
        }
      };

      const data = state.data;
      const self = data?.self;
      const peers = Array.isArray(data?.peers) ? data.peers : [];
      const inbox = Array.isArray(data?.inbox?.messages) ? data.inbox.messages : [];
      const unreadCount = typeof data?.inbox?.unread === 'number' ? data.inbox.unread : 0;
      const rooms = Array.isArray(data?.rooms?.mine) ? data.rooms.mine : [];
      const allRooms = Array.isArray(data?.rooms?.all) ? data.rooms.all : [];
      const unreadMap =
        data?.rooms?.unread !== null && typeof data?.rooms?.unread === 'object' ? data.rooms.unread : {};
      const mineIds = rooms.map((room: MeshRecord) => room?.id);
      const joinable = allRooms.filter(
        (room: MeshRecord) =>
          room !== null && typeof room === 'object' && room.isMember !== true && !mineIds.includes(room.id),
      );
      const selected = [...rooms, ...(data?.rooms?.archived ?? [])].find(
        (room: MeshRecord) => room.id === selectedRoom,
      );

      const openRoom = (roomId: string) => {
        patchMeshNav({ roomId, view: 'rooms' });
      };
      const goInbox = () => {
        patchMeshNav({ roomId: '', view: 'inbox' });
      };

      return h(
        'div',
        { className: 'lm-panel' },
        nav.toast ? (DshToast ? h(DshToast, { key: nav.toast.id, tone: 'success', text: nav.toast.text,
          onDone: () => dismissSuccess(nav.toast.id) }) : h('div', { role: 'status', className: 'lm-ok lm-note' }, nav.toast.text)) : null,
        h(
          'div',
          { className: 'lm-main' },
          h(WorkbenchNavigation, {
            h,
            resolveTarget: workspaceNavigationTarget,
            rooms,
            archivedRooms: data?.rooms?.archived ?? [],
            view,
            roomId: selectedRoom,
            labels: COPY.navigationLabels,
            notice: navigationNotice,
            onExit: () => props?.leavePanel?.(nav.lastSessionId),
            onToggle: () => {
              setNavigationNotice(props?.toggleSidebar?.() === true ? '' : COPY.sidebarUnavailable);
            },
            onNavigate: (target: any) => patchMeshNav(target),
          }),
          state.status === 'error' && state.data !== null
            ? h(WorkspaceReadState, {
                h,
                model: shellReadState(state),
                onRetry: refreshAll,
                labels: COPY.surfaceLabels,
              })
            : null,
          state.data === null
            ? h(WorkspaceReadState, {
                h,
                model: shellReadState(state),
                onRetry: refreshAll,
                labels: COPY.surfaceLabels,
              })
            : selected !== undefined
              ? h(RoomPane, {
                  key: selected.id,
                  workTarget: nav.workTarget,
                  pendingCount: data?.contextCards?.pendingByRoom?.[selected.id] ?? 0,
                  room: selected,
                  attachmentLimits: state.data?.roomAttachmentLimits,
                  sessionId: HUMAN_SESSION_ID,
                  self,
                  peers,
                  call,
                  localAgents: agents.local,
                  onChanged: refresh,
                  onExited: goInbox,
                  onBack: () => patchMeshNav({ roomId: '' }),
                  onOpenSession: props?.openSession,
                  backLabel: navLabel(view),
                })
              : h(NavView, {
                  view,
                  self,
                  expandedMessages,
                  onToggleMessage: (id: string) =>
                    setExpandedMessages((current: any) => ({ ...current, [id]: current[id] !== true })),
                  peers,
                  peerSource: data?.peers,
                  pairing: data?.pairing,
                  workProjects: data?.workProjects ?? [],
                  contextPending:
                    data?.contextCards?.pendingByRoom !== null &&
                    typeof data?.contextCards?.pendingByRoom === 'object'
                      ? data.contextCards.pendingByRoom
                      : {},
                  teamAvailable: data?.teamAvailable,
                  readiness: data?.readiness,
                  agents,
                  agentsStatus,
                  snapshotStale: state.status === 'error',
                  pluginVersion: data?.pluginVersion,
                  onOpenAgents: () => patchMeshNav({ view: 'agents', roomId: '' }),
                  call,
                  messages: inbox,
                  inboxRevision: data?.inbox?.revision,
                  unread: unreadCount,
                  rooms,
                  joinable,
                  joinBusy,
                  onJoin: joinRoom,
                  unreadMap,
                  activeId: selectedRoom,
                  onSelect: openRoom,
                  onOpenRoom: openRoom,
                  target,
                  text,
                  busy,
                  sendNotice,
                  agentBusy,
                  agentNotice,
                  agentNoticeBad,
                  newCwd,
                  newTitle,
                  workspaces,
                  onNewCwd: setNewCwd,
                  onNewTitle: setNewTitle,
                  onTarget: setTarget,
                  onText: setText,
                  onSend: send,
                  onMarkRead: markRead,
                  onMarkMessageRead: markMessageRead,
                  onRefresh: refreshAll,
                  refreshing,
                  onImport: bringInAgent,
                  onDial: dialAgent,
                  onCreateAgent: createAgent,
                }),
        ),
      );
    }

    return {
      name: 'dsh-lan-mesh',
      // `slots` is the only thing this half cannot work without. Navigation
      // services are looked up per click, because requiring them at boot makes
      // the whole Web UI fail to start on a profile that never mounts them.
      inject: ['slots'],
      apply(ctx: MeshRecord) {
        // Nothing here may throw: a rejected apply fails the entire web boot
        // ("1 entry did not activate"), which is far worse than a quiet panel.
        try {
          // Install the stylesheet at boot, not from the panel's effect: a
          // reload can land with the panel unselected (mode restored as
          // lanmesh, main area still native), and the panel would never mount
          // to install it. That left both the rail unstyled and the chrome
          // marker rules inert on a fresh page.
          installStyles();
          ctx.effect(() => {
            const cleanup = () => roomComposerDrafts.dispose();
            window.addEventListener?.('beforeunload', cleanup);
            return () => {
              window.removeEventListener?.('beforeunload', cleanup);
              cleanup();
            };
          }, 'lanmesh: composer drafts');
          // The navigation services are optional and are read at click time.
          const serviceOf = (name: string) => {
            try {
              const service = ctx.get(name);
              return service === undefined ? undefined : service;
            } catch (error) {
              void error;
              return undefined;
            }
          };

          // --- MeshNavigation: mode state machine ------------------------
          // Modeled after dsh-agent-team's TeamNavigation. 'conversation' is
          // native DSH; 'lanmesh' shadows sidebar.workspaces and the
          // conversation main seat. Persisted to localStorage so a reload
          // lands where you left off.
          const LANMESH_PANEL_ID = 'dsh-lan-mesh';
          const NAV_KEY = 'dsh.lanmesh.navigation';
          const readNav = () => {
            if (typeof localStorage === 'undefined') return { mode: 'conversation' };
            try {
              const p = JSON.parse(localStorage.getItem(NAV_KEY) ?? '');
              return p?.mode === 'lanmesh' ? { mode: 'lanmesh' } : { mode: 'conversation' };
            } catch {
              return { mode: 'conversation' };
            }
          };
          const writeNav = (s: any) => {
            try {
              localStorage.setItem(NAV_KEY, JSON.stringify(s));
            } catch {
              void 0;
            }
          };
          class MeshNavigation {
            declare listeners: any;
            declare snapshot: MeshRecord;
            constructor() {
              this.snapshot = readNav();
              this.listeners = new Set();
            }
            getSnapshot = () => this.snapshot;
            subscribe = (fn: any) => {
              this.listeners.add(fn);
              return () => {
                this.listeners.delete(fn);
              };
            };
            enterLanMesh = () => {
              if (this.snapshot.mode === 'lanmesh') return;
              this.snapshot = { mode: 'lanmesh' };
              writeNav(this.snapshot);
              for (const l of this.listeners) l();
            };
            leaveLanMesh = () => {
              if (this.snapshot.mode === 'conversation') return;
              this.snapshot = { mode: 'conversation' };
              writeNav(this.snapshot);
              for (const l of this.listeners) l();
            };
            dispose() {
              this.listeners.clear();
            }
          }
          const navigation = new MeshNavigation();
          ctx.effect(() => () => navigation.dispose(), 'lanmesh: nav');

          // --- Shell chrome marker ------------------------------------------
          // dsh-agent-team's counterpart: the stylesheet above keys off this
          // attribute to hide the New Session button and the global panel
          // rail, so entering the mesh leaves one column that is the mesh.
          // Applied on boot too, which is what makes a reload land in the
          // same compact sidebar instead of showing both rails stacked.
          ctx.effect(() => {
            const mark = () => {
              const root = typeof document === 'undefined' ? undefined : document.documentElement;
              if (root === undefined) return;
              if (navigation.getSnapshot().mode === 'lanmesh') root.dataset.lanMeshMode = 'lanmesh';
              else delete root.dataset.lanMeshMode;
            };
            const unsubscribe = navigation.subscribe(mark);
            mark();
            return () => {
              unsubscribe();
              const root = typeof document === 'undefined' ? undefined : document.documentElement;
              if (root !== undefined) delete root.dataset.lanMeshMode;
            };
          }, 'lanmesh: mode marker');

          // --- openSession / openPanel / leavePanel ------------------------
          const openSession = (id: string) => {
            const uiWorkspace = serviceOf('uiWorkspace');
            if (uiWorkspace === undefined || typeof uiWorkspace.openSession !== 'function') return false;
            // Try to verify the session exists in the host's catalogue before
            // opening it. The sessions service exposes its list in several
            // shapes across DSH versions — map-with-byId, function-returning-array,
            // plain array — so we probe each one in turn. If the service is not
            // available at all, we still attempt the open: a dead click is worse
            // than the host handling an unknown id gracefully (or failing loudly
            // in a way the user can see).
            const sessions = serviceOf('sessions');
            let known = true;
            if (sessions !== undefined) {
              const listVal = sessions.list;
              const byId = listVal?.byId;
              if (typeof byId === 'object' && byId !== null) {
                // Shape 1: sessions.list.byId is a map
                known = byId[id] !== undefined;
              } else if (typeof listVal === 'function') {
                // Shape 2: sessions.list() returns an array of session rows
                const live = [];
                try {
                  for (const row of listVal.call(sessions)) {
                    const rowId = typeof row?.id === 'string' ? row.id : '';
                    if (rowId !== '') live.push(rowId);
                  }
                } catch (error) {
                  console.error('[dsh-lan-mesh] cannot read the session catalogue', error);
                }
                if (live.length > 0) known = live.includes(id);
              } else if (Array.isArray(listVal)) {
                // Shape 3: sessions.list is a plain array of session rows
                const live = listVal.filter((row) => typeof row?.id === 'string').map((row) => row.id);
                if (live.length > 0) known = live.includes(id);
              }
            }
            if (!known) return false;
            let opened = false;
            try {
              // Hand the column back before opening. While the mesh panel is
              // selected it owns `main`, so the conversation would render
              // behind it. `selectPanel(null)` is the "no plugin panel" state
              // (dsh-agent-team's openMemberSessionImpl does the same); the
              // rail lives in a sidebar seat and stays mounted because the
              // mode is still 'lanmesh'.
              const layout = serviceOf('layout');
              if (layout !== undefined && typeof layout.selectPanel === 'function') layout.selectPanel(null);
            } catch (error) {
              console.error('[dsh-lan-mesh] cannot release the main panel', error);
            }
            try {
              opened = uiWorkspace.openSession(id);
            } catch (error) {
              console.error('[dsh-lan-mesh] cannot open that session', error);
              return false;
            }
            return opened !== false;
          };
          const openPanel = () => {
            try {
              navigation.enterLanMesh();
              const layout = serviceOf('layout');
              if (layout !== undefined && typeof layout.selectPanel === 'function')
                layout.selectPanel(LANMESH_PANEL_ID);
            } catch (error) {
              console.error('[dsh-lan-mesh] cannot open the panel', error);
            }
          };
          const leavePanel = (sessionId: string) => {
            // Mirrors dsh-agent-team's leaveTeamForConversation: release the
            // column first, then flip the mode (which disposes the rail
            // shadow so native DSH takes the sidebar back), then land on the
            // session that was last opened from the rail.
            try {
              const layout = serviceOf('layout');
              if (layout !== undefined && typeof layout.selectPanel === 'function') layout.selectPanel(null);
            } catch (error) {
              console.error('[dsh-lan-mesh] cannot release the main panel', error);
            }
            if (typeof sessionId === 'string' && sessionId !== '') openSession(sessionId);
            navigation.leaveLanMesh();
          };
          const toggleSidebar = () => {
            try {
              const layout = serviceOf('layout');
              if (typeof layout?.toggleSidebar !== 'function') return false;
              layout.toggleSidebar();
              return true;
            } catch (error) {
              console.error('[dsh-lan-mesh] cannot toggle sidebar', error);
              return false;
            }
          };
          const enterLanMesh = () => {
            navigation.enterLanMesh();
            try {
              const layout = serviceOf('layout');
              if (layout !== undefined && typeof layout.selectPanel === 'function')
                layout.selectPanel(LANMESH_PANEL_ID);
            } catch (error) {
              console.error('[dsh-lan-mesh] cannot enter the panel', error);
            }
          };
          const register = (what: any, effect: any) => {
            try {
              ctx.effect(effect);
            } catch (error) {
              console.error(`[dsh-lan-mesh] cannot register ${what}`, error);
            }
          };

          // --- registerModeShadow: conditional slot registration --------------
          // Mirrors dsh-agent-team's pattern: when navigation.mode enters
          // 'lanmesh', register our component into the target slot; when it
          // leaves, dispose. This avoids the "slot already taken" error and
          // lets native DSH resume as soon as we step aside.
          const registerModeShadow = (name: string, component: any, entryKey?: any) => {
            ctx.slots.inject(name, () => {
              let dispose: any;
              const reconcile = () => {
                const active = navigation.getSnapshot().mode === 'lanmesh';
                if (active && dispose === undefined) {
                  dispose = ctx.slots.register(
                    { name, ...(entryKey === undefined ? {} : { key: entryKey }), priority: -100 },
                    component,
                  );
                } else if (!active && dispose !== undefined) {
                  dispose();
                  dispose = undefined;
                }
              };
              const unsubscribe = navigation.subscribe(reconcile);
              reconcile();
              return () => {
                unsubscribe();
                if (dispose !== undefined) {
                  dispose();
                  dispose = undefined;
                }
              };
            });
          };

          // --- Fixed layer: sidebar icon + keyed main panel -------------------
          // Always present. Clicking the icon calls enterLanMesh, which both
          // flips mode and selects this panel.
          register('the sidebar icon', () =>
            ctx.slots.inject('sidebar.panellist', () =>
              ctx.slots.register(
                {
                  name: 'sidebar.panellist',
                  id: LANMESH_PANEL_ID,
                  order: 40,
                  label: () => COPY.title,
                },
                () =>
                  h(
                    'button',
                    {
                      className: 'lm-panelHandle',
                      onClick: () => enterLanMesh(),
                      title: COPY.title,
                    },
                    h(MeshIcon),
                  ),
              ),
            ),
          );
          register('the fixed main panel', () =>
            ctx.slots.inject('main', () =>
              ctx.slots.register({ name: 'main', key: LANMESH_PANEL_ID, priority: -100 }, () =>
                h(MeshPanel, { openSession, leavePanel, toggleSidebar }),
              ),
            ),
          );

          // --- Shadow layer: the sidebar's workspace seat ---------------------
          // Only active while mode === 'lanmesh'. The `main` / 'conversation'
          // seat is deliberately NOT shadowed: opening an agent has to render
          // the native conversation, and a shadow there would draw the room
          // panel over it instead (dsh-agent-team can shadow it because
          // TeamConversation is its own conversation view; we have none).
          registerModeShadow('sidebar.workspaces', () => h(MeshRailHost, { openSession, openPanel, leavePanel }));

          // --- Panel ownership effect ---------------------------------------
          // Rail selection and lanmesh mode are one fact, exactly like
          // dsh-agent-team: selecting our panel enters the mode, selecting any
          // other panel leaves it (which frees sidebar.workspaces for the
          // plugin that owns that panel — e.g. the Team entry). A `null`
          // selection is left alone: that is the native-conversation state a
          // rail agent click produces, and the rail must stay mounted.
          ctx.effect(() => {
            const sync = () => {
              const layout = serviceOf('layout');
              const info = layout?.panelInfo;
              if (info === undefined || typeof info.getSnapshot !== 'function') return;
              const active = info.getSnapshot()?.activePanelId;
              if (active === undefined) return;
              const snapshot = navigation.getSnapshot();
              if (active === LANMESH_PANEL_ID) {
                if (snapshot.mode !== 'lanmesh') navigation.enterLanMesh();
                return;
              }
              if (active !== null && snapshot.mode === 'lanmesh') navigation.leaveLanMesh();
            };
            const info = serviceOf('layout')?.panelInfo;
            if (info !== undefined && typeof info.subscribe === 'function') {
              sync();
              return info.subscribe(sync);
            }
            // Older shells expose the panel state without a subscription.
            sync();
            const iv = setInterval(sync, 400);
            return () => clearInterval(iv);
          }, 'lanmesh: panel ownership');
        } catch (error) {
          console.error('[dsh-lan-mesh] cannot start the panel', error);
        }
      },
    };
  },
});
