// Unit tests for the api layer. The supabase client, AsyncStorage and
// expo-crypto are mocked; fetch is stubbed for the identify edge fn.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// ---------------------------------------------------------------------------
// Mocks (hoisted state)
// ---------------------------------------------------------------------------

type QueryResult = { data?: unknown; error?: { message: string; code?: string } | null };

const sessionState: { session: { user: { id: string }; access_token: string } | null } = {
  session: { user: { id: 'user-1' }, access_token: 'jwt-1' },
};

let fromMockImpl: (table: string) => unknown = () => {
  throw new Error('from() not stubbed for this test');
};
let rpcMockImpl: (fn: string, args: unknown) => Promise<QueryResult> = () => {
  throw new Error('rpc() not stubbed for this test');
};

vi.mock('../supabase', () => ({
  SUPABASE_URL: 'https://proj.supabase.co',
  supabase: {
    supabaseUrl: 'https://proj.supabase.co',
    auth: {
      getSession: vi.fn(async () => ({ data: { session: sessionState.session }, error: null })),
    },
    from: (table: string) => fromMockImpl(table),
    rpc: (fn: string, args: unknown) => rpcMockImpl(fn, args),
  },
}));

vi.mock('expo-crypto', () => ({
  randomUUID: () => 'entry-1',
}));

// In-memory AsyncStorage double for the offline queue.
const store = new Map<string, string>();
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async (k: string) => store.get(k) ?? null),
    setItem: vi.fn(async (k: string, v: string) => {
      store.set(k, v);
    }),
    removeItem: vi.fn(async (k: string) => {
      store.delete(k);
    }),
  },
}));

// Chainable thenable query builder returning a fixed final result.
function makeBuilder(result: QueryResult) {
  const b: Record<string, unknown> = {};
  b.then = (
    onFulfilled?: (v: QueryResult) => unknown,
    onRejected?: (e: unknown) => unknown
  ) => Promise.resolve(result).then(onFulfilled, onRejected);
  const methods = ['insert', 'select', 'eq', 'order', 'delete'] as const;
  for (const m of methods) {
    b[m] = vi.fn(() => b);
  }
  b.single = vi.fn(async () => result);
  b.maybeSingle = vi.fn(async () => result);
  return b;
}

import {
  ApiError,
  addComment,
  commitScan,
  feedForMe,
  flushOfflineQueue,
  follow,
  identify,
  isFollowing,
  suggestedUsers,
  toggleLike,
  unfollow,
  userPreview,
} from '../api';
import { enqueue, getQueued } from '../offlineQueue';
import type { IdentifyResult } from '../types';

const fakeResult: IdentifyResult = {
  item: 'Plastic Bottle',
  category: 'plastic',
  bin: 'Recycling bin',
  tip: 'Rinse before recycling',
  points: 12,
  provider: 'huggingface',
};

beforeEach(() => {
  store.clear();
  sessionState.session = { user: { id: 'user-1' }, access_token: 'jwt-1' };
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------------------
// identify
// ---------------------------------------------------------------------------

describe('identify', () => {
  it('posts imageBase64 with session JWT to the edge function', async () => {
    const fetchMock = vi.fn(
      async (_url: string, _init?: RequestInit) =>
        new Response(JSON.stringify(fakeResult), { status: 200 })
    );
    vi.stubGlobal('fetch', fetchMock);

    const res = await identify('abc123');

    expect(res).toEqual(fakeResult);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://proj.supabase.co/functions/v1/identify',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ Authorization: 'Bearer jwt-1' }),
      })
    );
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    const body = JSON.parse(init.body as string);
    expect(body).toEqual({ imageBase64: 'abc123' });
  });

  it('throws typed ApiError(401) without a session, no fetch', async () => {
    sessionState.session = null;
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(identify('abc')).rejects.toMatchObject({
      name: 'ApiError',
      status: 401,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('maps 502 (both providers failed) to ApiError 502', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 502 })));
    await expect(identify('abc')).rejects.toMatchObject({
      name: 'ApiError',
      status: 502,
    });
  });

  it('maps transport failure to ApiError 0', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed');
      })
    );
    await expect(identify('abc')).rejects.toMatchObject({
      name: 'ApiError',
      status: 0,
    });
  });
});

// ---------------------------------------------------------------------------
// commitScan + offline queue
// ---------------------------------------------------------------------------

describe('commitScan', () => {
  it('inserts recycling_entries with material=category and points', async () => {
    let inserted: Record<string, unknown> | undefined;
    fromMockImpl = (table) => {
      expect(table).toBe('recycling_entries');
      return makeBuilder({
        data: { id: 'entry-1', ...inserted, created_at: 'now' },
        error: null,
      });
    };
    // capture through the builder call
    fromMockImpl = (table) => {
      const b = makeBuilder({ data: { id: 'entry-1', created_at: 'now' }, error: null });
      const origInsert = b.insert as (row: Record<string, unknown>) => unknown;
      b.insert = vi.fn((row: Record<string, unknown>) => {
        inserted = row;
        return origInsert(row);
      });
      return b;
    };

    const entry = await commitScan(fakeResult, 'file:///img.jpg');

    expect(inserted).toEqual({
      id: 'entry-1',
      user_id: 'user-1',
      item: 'Plastic Bottle',
      material: 'plastic',
      points: 12,
    });
    expect(entry.id).toBe('entry-1');
  });

  it('queues the scan on transport failure and throws ApiError 0', async () => {
    fromMockImpl = () => {
      const b = makeBuilder({ data: null, error: null });
      // simulate a transport failure at query time (single() rejects)
      (b.single as ReturnType<typeof vi.fn>).mockRejectedValue(
        new TypeError('fetch failed')
      );
      return b;
    };

    await expect(commitScan(fakeResult, 'file:///img.jpg')).rejects.toMatchObject({
      name: 'ApiError',
      status: 0,
    });

    const queued = await getQueued();
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({
      id: 'entry-1',
      userId: 'user-1',
      item: 'Plastic Bottle',
      material: 'plastic',
      points: 12,
    });
  });

  it('does not queue on server rejection (ApiError propagates)', async () => {
    fromMockImpl = () => makeBuilder({ data: null, error: { message: 'rls denied' } });

    await expect(commitScan(fakeResult, 'file:///img.jpg')).rejects.toMatchObject({
      status: 400,
    });
    expect(await getQueued()).toHaveLength(0);
  });
});

describe('flushOfflineQueue', () => {
  it('replays queued entries oldest-first and drains them', async () => {
    await enqueue({
      id: 'second',
      userId: 'user-1',
      item: 'Glass Bottle',
      material: 'glass',
      points: 4,
      queuedAt: 2000,
    });
    await enqueue({
      id: 'first',
      userId: 'user-1',
      item: 'Cardboard Box',
      material: 'paper',
      points: 6,
      queuedAt: 1000,
    });

    const insertOrder: string[] = [];
    fromMockImpl = (table) => {
      expect(table).toBe('recycling_entries');
      const b = makeBuilder({ data: null, error: null });
      const origInsert = b.insert as (row: { id: string }) => unknown;
      b.insert = vi.fn((row: { id: string }) => {
        insertOrder.push(row.id);
        return origInsert(row);
      });
      return b;
    };

    const synced = await flushOfflineQueue();

    expect(synced).toBe(2);
    expect(insertOrder).toEqual(['first', 'second']);
    expect(await getQueued()).toHaveLength(0);
  });

  it('keeps entries whose replay still fails', async () => {
    await enqueue({
      id: 'stuck',
      userId: 'user-1',
      item: 'X',
      material: 'other',
      points: 1,
      queuedAt: 1000,
    });
    fromMockImpl = () => makeBuilder({ data: null, error: { message: 'offline' } });

    const synced = await flushOfflineQueue();

    expect(synced).toBe(0);
    expect(await getQueued()).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Feed / likes / comments / follows
// ---------------------------------------------------------------------------

describe('feedForMe', () => {
  it('calls the feed_for_me rpc with paging params', async () => {
    const rpc = vi.fn(async () => ({ data: [], error: null }));
    rpcMockImpl = rpc as unknown as typeof rpcMockImpl;

    await feedForMe(0);
    expect(rpc).toHaveBeenCalledWith('feed_for_me', { p_limit: 20, p_offset: 0 });

    await feedForMe(2);
    expect(rpc).toHaveBeenCalledWith('feed_for_me', { p_limit: 20, p_offset: 40 });
  });
});

describe('toggleLike', () => {
  it('inserts a like when none exists and returns true', async () => {
    let inserted: unknown;
    const from = vi.fn((table: string) => {
      if (table === 'activity_likes') {
        const b = makeBuilder({ data: null, error: null });
        (b.maybeSingle as ReturnType<typeof vi.fn>).mockResolvedValue({
          data: null,
          error: null,
        });
        const origInsert = b.insert as (row: unknown) => unknown;
        b.insert = vi.fn((row: unknown) => {
          inserted = row;
          return origInsert(row);
        });
        return b;
      }
      throw new Error('unexpected table ' + table);
    });
    (fromMockImpl as unknown) = from;

    const liked = await toggleLike('act-1');

    expect(liked).toBe(true);
    expect(inserted).toEqual({ activity_id: 'act-1', user_id: 'user-1' });
  });

  it('deletes the like when one exists and returns false', async () => {
    let deleteEq: unknown[] = [];
    fromMockImpl = (table) => {
      expect(table).toBe('activity_likes');
      const b = makeBuilder({ data: null, error: null });
      (b.maybeSingle as ReturnType<typeof vi.fn>).mockResolvedValue({
        data: { user_id: 'user-1' },
        error: null,
      });
      const origDelete = b.delete as () => unknown;
      b.delete = vi.fn(() => origDelete());
      b.eq = vi.fn((col: string, val: string) => {
        if (col === 'user_id') deleteEq.push(val);
        return b;
      });
      return b;
    };

    const liked = await toggleLike('act-1');

    expect(liked).toBe(false);
    expect(deleteEq).toContain('user-1');
  });
});

describe('addComment', () => {
  it('rejects comments over the 500-char DB limit without inserting', async () => {
    const from = vi.fn();
    (fromMockImpl as unknown) = from;

    await expect(addComment('act-1', 'x'.repeat(501))).rejects.toMatchObject({
      status: 400,
    });
    expect(from).not.toHaveBeenCalled();
  });

  it('inserts the trimmed comment', async () => {
    let inserted: unknown;
    fromMockImpl = (table) => {
      expect(table).toBe('activity_comments');
      const b = makeBuilder({
        data: { id: 'c1', body: 'nice', activity_id: 'act-1', user_id: 'user-1' },
        error: null,
      });
      const origInsert = b.insert as (row: unknown) => unknown;
      b.insert = vi.fn((row: unknown) => {
        inserted = row;
        return origInsert(row);
      });
      return b;
    };

    const c = await addComment('act-1', '  nice  ');

    expect(inserted).toEqual({
      activity_id: 'act-1',
      user_id: 'user-1',
      body: 'nice',
    });
    expect(c.id).toBe('c1');
  });
});

describe('follows', () => {
  it('refuses to follow yourself', async () => {
    await expect(follow('user-1')).rejects.toMatchObject({ status: 400 });
  });

  it('inserts a follow edge with the current user as follower', async () => {
    let inserted: unknown;
    fromMockImpl = (table) => {
      expect(table).toBe('follows');
      const b = makeBuilder({ data: null, error: null });
      const origInsert = b.insert as (row: unknown) => unknown;
      b.insert = vi.fn((row: unknown) => {
        inserted = row;
        return origInsert(row);
      });
      return b;
    };

    await follow('user-2');
    expect(inserted).toEqual({ follower_id: 'user-1', following_id: 'user-2' });
  });

  it('unfollow deletes the edge filtered on follower', async () => {
    const eqCalls: [string, string][] = [];
    fromMockImpl = () => {
      const b = makeBuilder({ data: null, error: null });
      b.eq = vi.fn((col: string, val: string) => {
        eqCalls.push([col, val]);
        return b;
      });
      return b;
    };

    await unfollow('user-2');
    expect(eqCalls).toContainEqual(['follower_id', 'user-1']);
    expect(eqCalls).toContainEqual(['following_id', 'user-2']);
  });

  it('isFollowing reads the head-count result', async () => {
    fromMockImpl = () =>
      makeBuilder({ data: null, error: null }) as unknown as { count: number };
    // head:true count returns via the thenable result shape; patch result
    fromMockImpl = () => {
      const b = makeBuilder({ data: null, error: null });
      // supabase head count delivers { count } on the awaited select result
      (b as unknown as { then: unknown }).then = (
        res: (v: { count: number | null }) => unknown
      ) => Promise.resolve({ count: 1, error: null }).then(res);
      return b;
    };

    await expect(isFollowing('user-2')).resolves.toBe(true);
  });

  it('throws 401 for signed-out users on write paths', async () => {
    sessionState.session = null;
    await expect(follow('user-2')).rejects.toMatchObject({
      name: 'ApiError',
      status: 401,
    });
    await expect(addComment('act-1', 'hi')).rejects.toMatchObject({ status: 401 });
    await expect(toggleLike('act-1')).rejects.toMatchObject({ status: 401 });
    await expect(commitScan(fakeResult, 'file:///i.jpg')).rejects.toMatchObject({
      status: 401,
    });
  });
});

describe('feedForMe normalization (T7)', () => {
  it('maps the flat rpc row (010) to the nested Activity.profile shape', async () => {
    rpcMockImpl = vi.fn(async () => ({
      data: [
        {
          id: 'a1',
          user_id: 'user-2',
          type: 'scan',
          payload: { entry_id: 'e1', item: 'Can', material: 'metal', points: 8 },
          created_at: '2026-11-27T00:00:00Z',
          username: null,
          avatar_url: null,
          like_count: 3,
          comment_count: 1,
          liked_by_me: true,
        },
      ],
      error: null,
    })) as unknown as typeof rpcMockImpl;

    const rows = await feedForMe(0);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toEqual({
      id: 'a1',
      user_id: 'user-2',
      type: 'scan',
      payload: { entry_id: 'e1', item: 'Can', material: 'metal', points: 8 },
      created_at: '2026-11-27T00:00:00Z',
      profile: { username: 'recycler', avatar_url: null }, // null name -> 'recycler'
      like_count: 3,
      comment_count: 1,
      liked_by_me: true,
    });
  });

  it('coerces string-bigint counts and null liked_by_me safely', async () => {
    rpcMockImpl = vi.fn(async () => ({
      data: [
        {
          id: 'a2',
          user_id: 'user-2',
          type: 'streak',
          payload: { streak_count: 3 },
          created_at: '2026-11-27T00:00:00Z',
          username: 'kai',
          avatar_url: null,
          like_count: '7',
          comment_count: '2',
          liked_by_me: null,
        },
      ],
      error: null,
    })) as unknown as typeof rpcMockImpl;

    const rows = await feedForMe(0);

    expect(rows[0].like_count).toBe(7);
    expect(rows[0].comment_count).toBe(2);
    expect(rows[0].liked_by_me).toBe(false);
  });

  it('surfaces rpc errors as ApiError 500', async () => {
    rpcMockImpl = vi.fn(async () => ({
      data: null,
      error: { message: 'permission denied' },
    })) as unknown as typeof rpcMockImpl;

    await expect(feedForMe(0)).rejects.toMatchObject({
      name: 'ApiError',
      status: 500,
    });
  });
});

describe('userPreview + suggestedUsers (T7, 011 rpcs)', () => {
  const previewRow = {
    id: 'user-2',
    name: 'Kai',
    points: 320,
    current_streak: 4,
    last_scan_date: '2026-11-26',
  };

  it('user_preview returns the first rpc row', async () => {
    const rpc = vi.fn(async () => ({ data: [previewRow], error: null }));
    rpcMockImpl = rpc as unknown as typeof rpcMockImpl;

    const preview = await userPreview('user-2');

    expect(rpc).toHaveBeenCalledWith('user_preview', { p_user_id: 'user-2' });
    expect(preview).toEqual(previewRow);
  });

  it('user_preview returns null when the rpc yields no rows', async () => {
    rpcMockImpl = vi.fn(async () => ({
      data: [],
      error: null,
    })) as unknown as typeof rpcMockImpl;

    await expect(userPreview('nobody')).resolves.toBeNull();
  });

  it('suggest_users passes the limit and returns rows', async () => {
    const rpc = vi.fn(async () => ({ data: [previewRow], error: null }));
    rpcMockImpl = rpc as unknown as typeof rpcMockImpl;

    const rows = await suggestedUsers(10);

    expect(rpc).toHaveBeenCalledWith('suggest_users', { p_limit: 10 });
    expect(rows).toEqual([previewRow]);
  });

  it('maps rpc errors to ApiError 500', async () => {
    rpcMockImpl = vi.fn(async () => ({
      data: null,
      error: { message: 'permission denied' },
    })) as unknown as typeof rpcMockImpl;

    await expect(suggestedUsers()).rejects.toMatchObject({
      name: 'ApiError',
      status: 500,
    });
  });
});

describe('ApiError', () => {
  it('carries status and message', () => {
    const e = new ApiError(502, 'providers down');
    expect(e.status).toBe(502);
    expect(e.message).toBe('providers down');
    expect(e.name).toBe('ApiError');
  });
});
