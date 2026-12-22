interface Scope {
  nodeId?: string;
  sessionId?: string;
  roomId?: string;
}
type Listener = (rows: unknown[]) => void;
type Observer = () => void;
interface Attachments {
  rows: readonly unknown[];
  updateLimits?(limits: unknown): void;
  dispose(): void;
  clear?(): void;
}
interface Draft {
  key: string;
  values: Record<string, unknown>;
  attempt: { current: { fingerprint: string; messageId: string; taskStarted?: boolean } | null };
  attachments: Attachments | null;
  listeners: Set<Listener>;
  observers: Set<Observer>;
  revision: number;
  taskPending: unknown;
}
interface Hooks {
  useState<T>(initial: () => T): [T, (value: T) => void];
}

/** Page-local unsent drafts. No serialization, disk storage, messages, or permissions. */
export function createRoomComposerDrafts() {
  const entries = new Map<string, Draft>();
  const key = (scope: Scope) =>
    JSON.stringify([String(scope.nodeId ?? ''), String(scope.sessionId ?? ''), String(scope.roomId ?? '')]);
  function remove(record: Draft) {
    if (entries.get(record.key) !== record) return;
    entries.delete(record.key);
    record.listeners.clear();
    record.observers.clear();
    record.attachments?.dispose();
    record.attachments = null;
  }
  return {
    get(scope: Scope) {
      const id = key(scope);
      if (!entries.has(id))
        entries.set(id, {
          key: id,
          values: Object.create(null),
          attempt: { current: null },
          attachments: null,
          listeners: new Set(),
          observers: new Set(),
          revision: 0,
          taskPending: null,
        });
      return entries.get(id)!;
    },
    bindAttachments(
      record: Draft,
      create: (notify: Listener) => Attachments,
      listener: Listener,
      limits: unknown,
    ) {
      if (!record.attachments)
        record.attachments = create((rows) => {
          record.revision++;
          for (const fn of [...record.listeners]) fn([...rows]);
        });
      record.attachments.updateLimits?.(limits);
      record.listeners.add(listener);
      listener([...record.attachments.rows]);
      let subscribed = true;
      return () => {
        if (!subscribed) return;
        subscribed = false;
        record.listeners.delete(listener);
        if (!record.listeners.size && record.attachments?.rows.length === 0) {
          record.attachments.dispose();
          record.attachments = null;
        }
      };
    },
    watch(record: Draft, listener: Observer) {
      record.observers.add(listener);
      return () => record.observers.delete(listener);
    },
    acknowledge(record: Draft, attempt: unknown, revision: number) {
      if (record.attempt.current !== attempt) return false;
      record.attempt.current = null;
      if (record.revision !== revision) return false;
      for (const [field, value] of Object.entries({
        draft: '',
        draftMentions: [],
        draftSkills: [],
        caret: 0,
        quickTask: false,
        taskMode: '',
        singleOwner: '',
        discussionMode: false,
        waitForPlan: false,
        volunteer: false,
      }))
        record.values[field] = value;
      record.attachments?.clear?.();
      record.revision++;
      for (const listener of [...record.observers]) listener();
      return true;
    },
    acknowledgeForm(record: Draft, fields: Record<string, unknown>) {
      if (!Object.entries(fields).every(([name, value]) => record.values[name] === value)) return false;
      record.values.taskTitle = '';
      record.values.taskDetail = '';
      record.revision++;
      for (const listener of [...record.observers]) listener();
      return true;
    },
    changed(record: Draft) {
      for (const listener of [...record.observers]) listener();
    },
    drop(scope: Scope) {
      const record = entries.get(key(scope));
      if (record) remove(record);
    },
    dispose() {
      for (const record of [...entries.values()]) remove(record);
    },
  };
}
/** Persist before React commits so immediate navigation cannot discard an edit. */
export function useComposerField<T>(
  React: Hooks,
  record: Draft,
  name: string,
  initial: T | (() => T),
  canWrite = () => true,
): [T, (next: T | ((previous: T) => T)) => void] {
  if (!Object.hasOwn(record.values, name))
    record.values[name] = typeof initial === 'function' ? (initial as () => T)() : initial;
  const [snapshot, setSnapshot] = React.useState(() => ({ record, name, value: record.values[name] }));
  const value = record.values[name] as T;
  const set = (next: T | ((previous: T) => T)) => {
    if (!canWrite()) return;
    const updated = typeof next === 'function' ? (next as (previous: T) => T)(record.values[name] as T) : next;
    if (name !== 'caret' && record.values[name] !== updated) record.revision++;
    record.values[name] = updated;
    setSnapshot({ record, name, value: updated });
  };
  return [value, set];
}
