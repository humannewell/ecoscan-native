// Offline queue for recycling entries. Port of the PWA's offlineQueue.ts
// shape (idempotent enqueue, oldest-first drain, serialized flush) backed by
// AsyncStorage instead of IndexedDB. Scans confirmed while offline are queued
// and replayed through the provided replay callback once connectivity returns.
import AsyncStorage from '@react-native-async-storage/async-storage';

const QUEUE_KEY = 'ecoscan.offline-queue';

export interface QueuedEntry {
  id: string;
  userId: string;
  item: string;
  material: string;
  points: number;
  imageUri?: string;
  queuedAt: number; // epoch ms — used for oldest-first ordering
}

const readQueue = async (): Promise<QueuedEntry[]> => {
  const raw = await AsyncStorage.getItem(QUEUE_KEY);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueuedEntry[]) : [];
  } catch {
    return [];
  }
};

const writeQueue = async (entries: QueuedEntry[]): Promise<void> => {
  await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(entries));
};

// Serialize every read-modify-write cycle on the single queue key so
// concurrent callers (rapid scans, a flush running while the user scans
// again) can't clobber each other's writes.
let writeChain: Promise<unknown> = Promise.resolve();
const withQueueLock = <T>(fn: () => Promise<T>): Promise<T> => {
  const run = writeChain.then(fn, fn);
  writeChain = run.catch(() => undefined);
  return run;
};

export async function enqueue(entry: QueuedEntry): Promise<void> {
  await withQueueLock(async () => {
    const entries = await readQueue();
    // Idempotency guard: the same entry can never be queued twice.
    if (entries.some((e) => e.id === entry.id)) return;
    await writeQueue([...entries, entry]);
  });
}

export async function getQueued(): Promise<QueuedEntry[]> {
  const entries = await readQueue();
  return [...entries].sort((a, b) => a.queuedAt - b.queuedAt); // oldest first
}

export async function removeQueued(id: string): Promise<void> {
  await withQueueLock(async () => {
    const entries = await readQueue();
    await writeQueue(entries.filter((e) => e.id !== id));
  });
}

export async function queuedCount(): Promise<number> {
  return (await readQueue()).length;
}

// Serialize flushes so two overlapping sync passes can never replay the same
// entry twice. A flush waiting on a previous one simply re-reads the
// (possibly already emptied) queue.
let flushChain: Promise<unknown> = Promise.resolve(0);

export function flushQueue(
  replay: (entry: QueuedEntry) => Promise<boolean>
): Promise<number> {
  const run = flushChain.then(
    () => doFlush(replay),
    () => doFlush(replay)
  );
  flushChain = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

async function doFlush(
  replay: (entry: QueuedEntry) => Promise<boolean>
): Promise<number> {
  const entries = await getQueued(); // oldest first
  let synced = 0;

  for (const entry of entries) {
    try {
      if (await replay(entry)) {
        // Remove individually (not by rewriting the whole array) so entries
        // enqueued while this flush is running are preserved.
        await removeQueued(entry.id);
        synced += 1;
      }
      // replay returning false keeps the entry queued for the next attempt.
    } catch {
      // Replay threw unexpectedly — treat as failure and keep the entry.
    }
  }

  return synced;
}
