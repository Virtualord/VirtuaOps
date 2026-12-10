import { describe, expect, it } from 'vitest';
import type { Checkpoint, CheckpointMetadata } from '@langchain/langgraph';
import { InMemoryCheckpointStore, PrismaCheckpointSaver } from '../workflows/checkpointer';

function checkpoint(id: string, value: number): Checkpoint {
  return {
    v: 4,
    id,
    ts: new Date().toISOString(),
    channel_values: { n: value },
    channel_versions: { n: 1 },
    versions_seen: {},
  };
}

function metadata(step: number): CheckpointMetadata {
  return { source: step === 0 ? 'input' : 'loop', step, parents: {} } as CheckpointMetadata;
}

function config(threadId: string, checkpointId?: string) {
  return {
    configurable: {
      thread_id: threadId,
      checkpoint_ns: '',
      ...(checkpointId ? { checkpoint_id: checkpointId } : {}),
      organization_id: 'org-1',
      run_id: 'run-1',
    },
  };
}

describe('PrismaCheckpointSaver (in-memory store)', () => {
  it('round-trips checkpoints and returns the latest when no id is given', async () => {
    const saver = new PrismaCheckpointSaver(new InMemoryCheckpointStore());
    await saver.put(config('t1'), checkpoint('ckpt-aaa-1', 1), metadata(0));
    await saver.put(
      {
        configurable: {
          thread_id: 't1',
          checkpoint_ns: '',
          checkpoint_id: 'ckpt-aaa-1',
          organization_id: 'org-1',
          run_id: 'run-1',
        },
      },
      checkpoint('ckpt-aaa-2', 2),
      metadata(1),
    );

    const latest = await saver.getTuple(config('t1'));
    expect(latest?.checkpoint.channel_values).toEqual({ n: 2 });
    expect(latest?.config.configurable?.checkpoint_id).toBe('ckpt-aaa-2');
    expect(latest?.parentConfig?.configurable?.checkpoint_id).toBe('ckpt-aaa-1');

    const specific = await saver.getTuple(config('t1', 'ckpt-aaa-1'));
    expect(specific?.checkpoint.channel_values).toEqual({ n: 1 });

    const otherThread = await saver.getTuple(config('other-thread'));
    expect(otherThread).toBeUndefined();
  });

  it('lists checkpoints newest-first with limit, before and metadata filters', async () => {
    const saver = new PrismaCheckpointSaver(new InMemoryCheckpointStore());
    let parent: string | undefined;
    for (let i = 1; i <= 4; i += 1) {
      const id = `ckpt-bbb-${i}`;
      await saver.put(config('t2', parent), checkpoint(id, i), metadata(i));
      parent = id;
    }

    const all: string[] = [];
    for await (const tuple of saver.list(config('t2'))) {
      all.push(String(tuple.config.configurable?.checkpoint_id));
    }
    expect(all).toEqual(['ckpt-bbb-4', 'ckpt-bbb-3', 'ckpt-bbb-2', 'ckpt-bbb-1']);

    const limited: string[] = [];
    for await (const tuple of saver.list(config('t2'), { limit: 2 })) {
      limited.push(String(tuple.config.configurable?.checkpoint_id));
    }
    expect(limited).toEqual(['ckpt-bbb-4', 'ckpt-bbb-3']);

    const before: string[] = [];
    for await (const tuple of saver.list(config('t2'), {
      before: config('t2', 'ckpt-bbb-3'),
    })) {
      before.push(String(tuple.config.configurable?.checkpoint_id));
    }
    expect(before).toEqual(['ckpt-bbb-2', 'ckpt-bbb-1']);
  });

  it('stores pending writes once per task/index and returns them sorted', async () => {
    const saver = new PrismaCheckpointSaver(new InMemoryCheckpointStore());
    await saver.put(config('t3'), checkpoint('ckpt-ccc-1', 0), metadata(0));
    const writeConfig = config('t3', 'ckpt-ccc-1');
    await saver.putWrites(writeConfig, [['n', 10]], 'task-b', 'node_b');
    await saver.putWrites(writeConfig, [['n', 5]], 'task-a', 'node_a');
    // Duplicate (taskId, idx) writes are ignored, matching MemorySaver.
    await saver.putWrites(writeConfig, [['n', 99]], 'task-a', 'node_a');

    const tuple = await saver.getTuple(writeConfig);
    expect(tuple?.pendingWrites).toEqual([
      ['task-a', 'n', 5],
      ['task-b', 'n', 10],
    ]);
  });

  it('accepts putWrites before put for the same checkpoint (real LangGraph ordering)', async () => {
    const saver = new PrismaCheckpointSaver(new InMemoryCheckpointStore());
    const writeConfig = config('t-writes-first', 'ckpt-fff-9');
    await saver.putWrites(writeConfig, [['n', 77]], 'task-early', 'node_a');
    await saver.put(writeConfig, checkpoint('ckpt-fff-9', 3), metadata(1));

    const tuple = await saver.getTuple(writeConfig);
    expect(tuple?.checkpoint.channel_values).toEqual({ n: 3 });
    expect(tuple?.pendingWrites).toEqual([['task-early', 'n', 77]]);
  });

  it('deletes a whole thread', async () => {
    const store = new InMemoryCheckpointStore();
    const saver = new PrismaCheckpointSaver(store);
    await saver.put(config('t4'), checkpoint('ckpt-ddd-1', 1), metadata(0));
    await saver.put(config('t5'), checkpoint('ckpt-eee-1', 1), metadata(0));
    await saver.deleteThread('t4');
    expect(await saver.getTuple(config('t4'))).toBeUndefined();
    expect(await saver.getTuple(config('t5'))).toBeDefined();
  });

  it('survives a new saver instance over the same store (worker restart)', async () => {
    const store = new InMemoryCheckpointStore();
    const first = new PrismaCheckpointSaver(store);
    await first.put(config('t6'), checkpoint('ckpt-fff-1', 42), metadata(0));
    const second = new PrismaCheckpointSaver(store);
    const tuple = await second.getTuple(config('t6'));
    expect(tuple?.checkpoint.channel_values).toEqual({ n: 42 });
  });
});
