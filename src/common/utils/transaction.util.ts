import { ClientSession, Connection } from 'mongoose';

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
    return await session.withTransaction(async () => work(session));
  } finally {
    await session.endSession();
  }
}
