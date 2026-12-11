import type { RunnableConfig } from '@langchain/core/runnables';
import {
  BaseCheckpointSaver,
  copyCheckpoint,
  type Checkpoint,
  type CheckpointMetadata,
  type CheckpointTuple,
} from '@langchain/langgraph';

/** `[channel, value]` pending-write tuple accepted by `putWrites`. */
type PendingWrite = [channel: string, value: unknown];
import { prisma, type Prisma } from '@virtuaops/database';
import { logger } from '../logger';

export interface CheckpointStoreRow {
  id: string;
  threadId: string;
  checkpointId: string;
  organizationId?: string;
  runId?: string;
  step?: string;
  state: unknown;
  createdAt?: Date;
}

export interface CheckpointStore {
  put(row: CheckpointStoreRow): Promise<void>;
  get(threadId: string, checkpointId: string): Promise<CheckpointStoreRow | null>;
  listByThread(threadId: string): Promise<CheckpointStoreRow[]>;
  updateState(id: string, state: unknown): Promise<void>;
  deleteByThread(threadId: string): Promise<void>;
}

const STATE_KIND = 'langgraph-checkpoint';
const WRITES_STATE_KIND = 'langgraph-writes';
const WRITES_CHECKPOINT_SUFFIX = '#pending-writes';

/** Mirrors WRITES_IDX_MAP from @langchain/langgraph-checkpoint. */
const WRITES_IDX_MAP: Record<string, number> = {
  __error__: -1,
  __scheduled__: -2,
  __interrupt__: -3,
  __resume__: -4,
};

interface SerializedValue {
  t: string;
  d: string;
}

interface StoredPendingWrite {
  taskId: string;
  channel: string;
  idx: number;
  taskPath: string;
  value: SerializedValue;
}

interface StoredCheckpointState {
  kind: typeof STATE_KIND;
  namespace: string;
  checkpoint: SerializedValue;
  metadata: SerializedValue;
  parentCheckpointId: string | null;
  pendingWrites: StoredPendingWrite[];
}

interface StoredWritesState {
  kind: typeof WRITES_STATE_KIND;
  namespace: string;
  pendingWrites: StoredPendingWrite[];
}

function writesCheckpointId(checkpointId: string): string {
  return `${checkpointId}${WRITES_CHECKPOINT_SUFFIX}`;
}

function parseWritesState(value: unknown): StoredWritesState | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (record.kind !== WRITES_STATE_KIND) return null;
  return {
    kind: WRITES_STATE_KIND,
    namespace: typeof record.namespace === 'string' ? record.namespace : '',
    pendingWrites: Array.isArray(record.pendingWrites)
      ? (record.pendingWrites as StoredPendingWrite[])
      : [],
  };
}

function parseStoredState(value: unknown): StoredCheckpointState | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (record.kind !== STATE_KIND) return null;
  const checkpoint = record.checkpoint as SerializedValue | undefined;
  const metadata = record.metadata as SerializedValue | undefined;
  if (
    !checkpoint ||
    !metadata ||
    typeof checkpoint.d !== 'string' ||
    typeof metadata.d !== 'string'
  ) {
    return null;
  }
  return {
    kind: STATE_KIND,
    namespace: typeof record.namespace === 'string' ? record.namespace : '',
    checkpoint,
    metadata,
    parentCheckpointId:
      typeof record.parentCheckpointId === 'string' ? record.parentCheckpointId : null,
    pendingWrites: Array.isArray(record.pendingWrites)
      ? (record.pendingWrites as StoredPendingWrite[])
      : [],
  };
}

function compareStrings(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function comparePendingWrites(a: StoredPendingWrite, b: StoredPendingWrite): number {
  return (
    compareStrings(a.taskPath, b.taskPath) || compareStrings(a.taskId, b.taskId) || a.idx - b.idx
  );
}

export const prismaCheckpointStore: CheckpointStore = {
  async put(row) {
    const data = {
      organizationId: row.organizationId ?? '',
      runId: row.runId ?? '',
      threadId: row.threadId,
      checkpointId: row.checkpointId,
      step: row.step ?? 'langgraph',
      state: row.state as Prisma.InputJsonValue,
    };
    await prisma.aICheckpoint.upsert({
      where: { threadId_checkpointId: { threadId: row.threadId, checkpointId: row.checkpointId } },
      create: data,
      update: { state: data.state, step: data.step },
    });
  },
  async get(threadId, checkpointId) {
    const row = await prisma.aICheckpoint.findUnique({
      where: { threadId_checkpointId: { threadId, checkpointId } },
    });
    if (!row) return null;
    return {
      id: row.id,
      threadId: row.threadId,
      checkpointId: row.checkpointId,
      organizationId: row.organizationId,
      runId: row.runId,
      step: row.step,
      state: row.state,
      createdAt: row.createdAt,
    };
  },
  async listByThread(threadId) {
    const rows = await prisma.aICheckpoint.findMany({
      where: { threadId },
      orderBy: { createdAt: 'desc' },
      take: 1_000,
    });
    return rows.map((row) => ({
      id: row.id,
      threadId: row.threadId,
      checkpointId: row.checkpointId,
      organizationId: row.organizationId,
      runId: row.runId,
      step: row.step,
      state: row.state,
      createdAt: row.createdAt,
    }));
  },
  async updateState(id, state) {
    await prisma.aICheckpoint.update({
      where: { id },
      data: { state: state as Prisma.InputJsonValue },
    });
  },
  async deleteByThread(threadId) {
    const rows = await prisma.aICheckpoint.findMany({
      where: { threadId },
      select: { id: true, state: true },
    });
    const ids = rows
      .filter((row) => parseStoredState(row.state) || parseWritesState(row.state))
      .map((row) => row.id);
    if (ids.length > 0) {
      await prisma.aICheckpoint.deleteMany({ where: { id: { in: ids } } });
    }
  },
};

/** In-memory store with the same semantics, used by deterministic tests. */
export class InMemoryCheckpointStore implements CheckpointStore {
  private rows = new Map<string, CheckpointStoreRow>();
  private sequence = 0;

  private key(threadId: string, checkpointId: string): string {
    return `${threadId}|${checkpointId}`;
  }

  async put(row: CheckpointStoreRow): Promise<void> {
    const key = this.key(row.threadId, row.checkpointId);
    const existing = this.rows.get(key);
    this.rows.set(key, {
      ...row,
      id: existing?.id ?? `memory-${++this.sequence}`,
      createdAt: existing?.createdAt ?? new Date(),
    });
  }

  async get(threadId: string, checkpointId: string): Promise<CheckpointStoreRow | null> {
    return this.rows.get(this.key(threadId, checkpointId)) ?? null;
  }

  async listByThread(threadId: string): Promise<CheckpointStoreRow[]> {
    return [...this.rows.values()].filter((row) => row.threadId === threadId);
  }

  async updateState(id: string, state: unknown): Promise<void> {
    for (const row of this.rows.values()) {
      if (row.id === id) row.state = state;
    }
  }

  async deleteByThread(threadId: string): Promise<void> {
    for (const [key, row] of [...this.rows.entries()]) {
      if (row.threadId === threadId) this.rows.delete(key);
    }
  }
}

function threadIdOf(config: RunnableConfig): string {
  const threadId = config.configurable?.thread_id;
  if (typeof threadId !== 'string' || threadId.length === 0) {
    throw new Error(
      'Failed to access checkpoint. The passed RunnableConfig is missing a required "thread_id" field in its "configurable" property.',
    );
  }
  return threadId;
}

function namespaceOf(config: RunnableConfig): string {
  const namespace = config.configurable?.checkpoint_ns;
  return typeof namespace === 'string' ? namespace : '';
}

function checkpointIdOf(config: RunnableConfig): string | undefined {
  const checkpointId = config.configurable?.checkpoint_id;
  return typeof checkpointId === 'string' && checkpointId.length > 0 ? checkpointId : undefined;
}

/**
 * Durable LangGraph checkpointer backed by the existing AICheckpoint table.
 *
 * Each LangGraph checkpoint is serialized with LangGraph's own serde and
 * stored as a JSON state envelope keyed by (threadId, checkpointId), with
 * pending writes accumulated on the same row. Because the data lives in
 * PostgreSQL, a graph interrupted for approval can be resumed by a new
 * worker process with the same thread id — the run's stable threadId, never
 * a random per-process id.
 *
 * The graph must pass `organization_id` and `run_id` in `configurable` so
 * rows satisfy the tenant-scoped AICheckpoint schema.
 */
export class PrismaCheckpointSaver extends BaseCheckpointSaver {
  private readonly store: CheckpointStore;

  constructor(store: CheckpointStore = prismaCheckpointStore) {
    super();
    this.store = store;
  }

  private async serialize(value: unknown): Promise<SerializedValue> {
    const [type, bytes] = await this.serde.dumpsTyped(value);
    return { t: type, d: Buffer.from(bytes).toString('base64') };
  }

  private async deserialize(serialized: SerializedValue): Promise<unknown> {
    return this.serde.loadsTyped(serialized.t, Buffer.from(serialized.d, 'base64'));
  }

  private async toTuple(
    config: RunnableConfig,
    row: CheckpointStoreRow,
    state: StoredCheckpointState,
  ): Promise<CheckpointTuple> {
    const checkpoint = (await this.deserialize(state.checkpoint)) as Checkpoint;
    const metadata = (await this.deserialize(state.metadata)) as CheckpointMetadata;
    const pendingWrites = await Promise.all(
      [...state.pendingWrites].sort(comparePendingWrites).map(async (write) => {
        const value = await this.deserialize(write.value);
        return [write.taskId, write.channel, value] as [string, string, unknown];
      }),
    );
    const tuple: CheckpointTuple = {
      config: {
        configurable: {
          thread_id: row.threadId,
          checkpoint_ns: state.namespace,
          checkpoint_id: row.checkpointId,
        },
      },
      checkpoint,
      metadata,
      pendingWrites: pendingWrites as CheckpointTuple['pendingWrites'],
    };
    if (state.parentCheckpointId) {
      tuple.parentConfig = {
        configurable: {
          thread_id: row.threadId,
          checkpoint_ns: state.namespace,
          checkpoint_id: state.parentCheckpointId,
        },
      };
    }
    void config;
    return tuple;
  }

  private async rowsForNamespace(
    threadId: string,
    namespace: string,
  ): Promise<Array<{ row: CheckpointStoreRow; state: StoredCheckpointState }>> {
    const rows = await this.store.listByThread(threadId);
    const parsed: Array<{ row: CheckpointStoreRow; state: StoredCheckpointState }> = [];
    for (const row of rows) {
      const state = parseStoredState(row.state);
      if (state && state.namespace === namespace) parsed.push({ row, state });
    }
    parsed.sort((a, b) => compareStrings(b.row.checkpointId, a.row.checkpointId));
    return parsed;
  }

  async getTuple(config: RunnableConfig): Promise<CheckpointTuple | undefined> {
    const threadId = threadIdOf(config);
    const namespace = namespaceOf(config);
    const checkpointId = checkpointIdOf(config);

    const withWrites = async (
      row: CheckpointStoreRow,
      state: StoredCheckpointState,
    ): Promise<StoredCheckpointState> => {
      const writesRow = await this.store.get(threadId, writesCheckpointId(row.checkpointId));
      const writesState = writesRow ? parseWritesState(writesRow.state) : null;
      return writesState ? { ...state, pendingWrites: writesState.pendingWrites } : state;
    };

    if (checkpointId) {
      const row = await this.store.get(threadId, checkpointId);
      if (!row) return undefined;
      const state = parseStoredState(row.state);
      if (!state || state.namespace !== namespace) return undefined;
      return this.toTuple(config, row, await withWrites(row, state));
    }

    const candidates = await this.rowsForNamespace(threadId, namespace);
    const latest = candidates[0];
    if (!latest) return undefined;
    return this.toTuple(config, latest.row, await withWrites(latest.row, latest.state));
  }

  async *list(
    config: RunnableConfig,
    options?: { limit?: number; before?: RunnableConfig; filter?: Record<string, unknown> },
  ): AsyncGenerator<CheckpointTuple> {
    const threadId = config.configurable?.thread_id as string | undefined;
    if (!threadId) return;
    const namespaceFilter = config.configurable?.checkpoint_ns as string | undefined;
    const configCheckpointId = checkpointIdOf(config);
    const beforeId = options?.before ? checkpointIdOf(options.before) : undefined;
    let limit = options?.limit;

    const namespaces =
      namespaceFilter !== undefined
        ? [namespaceFilter]
        : [
            ...new Set(
              (await this.store.listByThread(threadId))
                .map((row) => parseStoredState(row.state)?.namespace)
                .filter((value): value is string => typeof value === 'string'),
            ),
          ];

    for (const namespace of namespaces) {
      if (limit !== undefined && limit <= 0) break;
      const candidates = await this.rowsForNamespace(threadId, namespace);
      for (const { row, state } of candidates) {
        if (configCheckpointId && row.checkpointId !== configCheckpointId) continue;
        if (beforeId && row.checkpointId >= beforeId) continue;
        const metadata = (await this.deserialize(state.metadata)) as Record<string, unknown>;
        if (
          options?.filter &&
          !Object.entries(options.filter).every(([key, value]) => metadata[key] === value)
        ) {
          continue;
        }
        if (limit !== undefined) {
          if (limit <= 0) break;
          limit -= 1;
        }
        const writesRow = await this.store.get(threadId, writesCheckpointId(row.checkpointId));
        const writesState = writesRow ? parseWritesState(writesRow.state) : null;
        yield this.toTuple(
          config,
          row,
          writesState ? { ...state, pendingWrites: writesState.pendingWrites } : state,
        );
      }
    }
  }

  async put(
    config: RunnableConfig,
    checkpoint: Checkpoint,
    metadata: CheckpointMetadata,
  ): Promise<RunnableConfig> {
    const threadId = threadIdOf(config);
    const namespace = namespaceOf(config);
    const organizationId = config.configurable?.organization_id;
    const runId = config.configurable?.run_id;
    if (typeof organizationId !== 'string' || !organizationId) {
      throw new Error(
        'PrismaCheckpointSaver requires organization_id in configurable so checkpoints stay tenant-scoped.',
      );
    }
    if (typeof runId !== 'string' || !runId) {
      throw new Error('PrismaCheckpointSaver requires run_id in configurable.');
    }

    const [serializedCheckpoint, serializedMetadata] = await Promise.all([
      this.serialize(copyCheckpoint(checkpoint)),
      this.serialize(metadata),
    ]);

    const existingRow = await this.store.get(threadId, checkpoint.id);
    const existingWritesRow = await this.store.get(threadId, writesCheckpointId(checkpoint.id));
    const existingWrites = existingWritesRow ? parseWritesState(existingWritesRow.state) : null;

    const state: StoredCheckpointState = {
      kind: STATE_KIND,
      namespace,
      checkpoint: serializedCheckpoint,
      metadata: serializedMetadata,
      parentCheckpointId: checkpointIdOf(config) ?? null,
      pendingWrites: existingWrites?.pendingWrites ?? [],
    };

    await this.store.put({
      id: existingRow?.id ?? '',
      threadId,
      checkpointId: checkpoint.id,
      organizationId,
      runId,
      step: `langgraph:${metadata.source}:${metadata.step}`,
      state: state as unknown as Record<string, unknown>,
    });

    logger.debug(
      { threadId, checkpointId: checkpoint.id, step: metadata.step },
      'langgraph checkpoint persisted',
    );

    return {
      configurable: {
        thread_id: threadId,
        checkpoint_ns: namespace,
        checkpoint_id: checkpoint.id,
      },
    };
  }

  async putWrites(
    config: RunnableConfig,
    writes: PendingWrite[],
    taskId: string,
    taskPath?: string,
  ): Promise<void> {
    const threadId = threadIdOf(config);
    const checkpointId = checkpointIdOf(config);
    if (!checkpointId) {
      throw new Error(
        'Failed to put writes. The passed RunnableConfig is missing a required "checkpoint_id" field in its "configurable" property.',
      );
    }

    const organizationId = config.configurable?.organization_id;
    const runId = config.configurable?.run_id;
    if (
      typeof organizationId !== 'string' ||
      !organizationId ||
      typeof runId !== 'string' ||
      !runId
    ) {
      throw new Error(
        'PrismaCheckpointSaver.putWrites requires organization_id and run_id in configurable.',
      );
    }

    // LangGraph may call putWrites for the *next* checkpoint before put()
    // persists that checkpoint. Writes therefore live in their own row keyed
    // by checkpoint id and are merged into tuples on read, exactly like
    // MemorySaver's separate writes map.
    const writesRow = await this.store.get(threadId, writesCheckpointId(checkpointId));
    const existingWrites = writesRow ? parseWritesState(writesRow.state) : null;
    const state: StoredWritesState = existingWrites ?? {
      kind: WRITES_STATE_KIND,
      namespace: namespaceOf(config),
      pendingWrites: [],
    };

    const byKey = new Map(
      state.pendingWrites.map((write) => [`${write.taskId},${write.idx}`, write]),
    );
    let changed = false;
    for (const [index, [channel, value]] of writes.entries()) {
      const idx = WRITES_IDX_MAP[channel] ?? index;
      const key = `${taskId},${idx}`;
      if (idx >= 0 && byKey.has(key)) continue;
      byKey.set(key, {
        taskId,
        channel,
        idx,
        taskPath: taskPath ?? '',
        value: await this.serialize(value),
      });
      changed = true;
    }
    if (!changed) return;

    state.pendingWrites = [...byKey.values()];
    await this.store.put({
      id: writesRow?.id ?? '',
      threadId,
      checkpointId: writesCheckpointId(checkpointId),
      organizationId,
      runId,
      step: 'langgraph-writes',
      state: state as unknown as Record<string, unknown>,
    });
  }

  async deleteThread(threadId: string): Promise<void> {
    await this.store.deleteByThread(threadId);
  }
}
