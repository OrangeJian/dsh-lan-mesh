// The DSH web loader supplies modules at runtime. SDK versions can add fields.
type MeshRecord = Record<string, any>;
interface Window {
  __ModuleLoader__: { load(module: { id: string; factory(require: (name: string) => any): void }): void };
}
declare module '*.json' {
  const metadata: { name: string; version: string };
  export default metadata;
}
declare function rpcId(): string;
declare const OwnerPlanPanel: typeof import('./ui/tasks/owner-plan-panel.mjs').OwnerPlanPanel;
declare const OwnerResultPanel: typeof import('./ui/tasks/owner-result-panel.mjs').OwnerResultPanel;
declare const RoomTaskBoard: typeof import('./ui/tasks/room-task-board.mjs').RoomTaskBoard;
declare const RemoteProjectBoard: typeof import('./ui/tasks/room-task-board.mjs').RemoteProjectBoard;
declare const DiscoverProjectsPanel: typeof import('./ui/shell/discover-projects.mjs').DiscoverProjectsPanel;
declare const WorkbenchHeader: typeof import('./ui/shell/workbench-header.mjs').WorkbenchHeader;
declare const WorkbenchNavigation: typeof import('./ui/shell/workbench-navigation.mjs').WorkbenchNavigation;
declare const WorkspaceReadState: typeof import('./ui/shell/workspace-surfaces.mjs').WorkspaceReadState;
declare const ManagementWorkspace: typeof import('./ui/shell/workspace-surfaces.mjs').ManagementWorkspace;
declare const AgentRegistryPane: typeof import('./ui/shell/workspace-surfaces.mjs').AgentRegistryPane;
declare const OwnerTeamOverview: typeof import('./ui/shell/workspace-surfaces.mjs').OwnerTeamOverview;
declare const ReclaimReportPane: typeof import('./ui/shell/workspace-surfaces.mjs').ReclaimReportPane;
declare const MessageBody: typeof import('./ui/room/message-body.mjs').MessageBody;
declare const RoomTabs: typeof import('./ui/room/room-tabs.mjs').RoomTabs;
declare const NetworkWorkbench: typeof import('./ui/network/network-workbench.mjs').NetworkWorkbench;
declare const inboxWorkbenchView: typeof import('./ui/models/inbox-workbench.mjs').inboxWorkbenchView;
declare const messageBodyView: typeof import('./ui/models/message-body.mjs').messageBodyView;
declare const copyMessageSource: typeof import('./ui/models/message-body.mjs').copyMessageSource;
declare const ownerPlanPanelModel: typeof import('./ui/models/owner-plan-panel.mjs').ownerPlanPanelModel;
declare const ownerResultPanelModel: typeof import('./ui/models/owner-result-panel.mjs').ownerResultPanelModel;
declare const discoverProjectsView: typeof import('./ui/models/project-navigation.mjs').discoverProjectsView;
declare const createRoomComposerDrafts: typeof import('./ui/models/room-composer-drafts.mjs').createRoomComposerDrafts;
declare const useComposerField: typeof import('./ui/models/room-composer-drafts.mjs').useComposerField;
declare const mergeRoomTranscript: typeof import('./ui/models/room-history.mjs').mergeRoomTranscript;
declare const roomMessageRows: typeof import('./ui/models/room-message-model.mjs').roomMessageRows;
declare const roomTaskBoardView: typeof import('./ui/models/room-task-board.mjs').roomTaskBoardView;
declare const createRoomTimeline: typeof import('./ui/models/room-timeline.mjs').createRoomTimeline;
declare const workbenchIdentityView: typeof import('./ui/models/workbench-identity.mjs').workbenchIdentityView;
declare const filterJoinedProjects: typeof import('./ui/models/workspace-navigation.mjs').filterJoinedProjects;
declare const workspaceNavigationTarget: typeof import('./ui/models/workspace-navigation.mjs').workspaceNavigationTarget;
declare const shellReadState: typeof import('./ui/models/workspace-surfaces.mjs').shellReadState;
declare const networkWorkspaceView: typeof import('./ui/models/workspace-surfaces.mjs').networkWorkspaceView;
declare const InboxWorkbench: typeof import('./ui/inbox/inbox-workbench.mjs').InboxWorkbench;
declare const projectMessage: typeof import('./lib/project-discussion.mjs').projectMessage;
declare const workCenterView: typeof import('./ui/models/work-center.mjs').workCenterView;
declare const WorkCenter: typeof import('./ui/shell/work-center.mjs').WorkCenter;
declare const awayDigestView: typeof import('./ui/models/away-digest.mjs').awayDigestView;
declare const AwayDigest: typeof import('./ui/shell/away-digest.mjs').AwayDigest;
