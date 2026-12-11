import { ClientSession, Connection } from 'mongoose';

type AfterCommitCallback = () => void | Promise<void>;

/**
 * Callbacks registered during a transaction attempt. They run only after the transaction has
 * committed successfully; a retried attempt discards callbacks from the aborted attempt.
 */
const afterCommitCallbacks = new WeakMap<ClientSession, AfterCommitCallback[]>();

function runDetached(callback: AfterCommitCallback): void {
  setImmediate(() => {
    try {
      void Promise.resolve(callback()).catch(() => undefined);
    } catch {
      // Post-commit side effects (e.g. in-app notifications) must never affect the caller.
    }
  });
}

/**
 * Schedules a non-financial side effect to run after the surrounding transaction commits.
 * Without an active transaction the callback runs detached immediately (the write already persisted).
 * Failures are swallowed: they can never turn a committed financial posting into a reported failure.
 */
export function afterCommit(
  session: ClientSession | null | undefined,
  callback: AfterCommitCallback,
): void {
  const pending = session ? afterCommitCallbacks.get(session) : undefined;
  if (session && pending && session.inTransaction()) {
    pending.push(callback);
    return;
  }
  runDetached(callback);
}

/**
 * Executes database operations inside a MongoDB ACID transaction
 * and guarantees the ClientSession is always closed.
 */
export async function runInTransaction<T>(
  connection: Connection,
  work: (session: ClientSession) => Promise<T>,
): Promise<T> {
  const session = await connection.startSession();
  try {
    const result = await session.withTransaction(async () => {
      afterCommitCallbacks.set(session, []);
      return work(session);
    });
    const callbacks = afterCommitCallbacks.get(session) ?? [];
    afterCommitCallbacks.delete(session);
    for (const callback of callbacks) {
      runDetached(callback);
    }
    return result;
  } finally {
    afterCommitCallbacks.delete(session);
    await session.endSession();
  }
}
