import type { NodePgDatabase, NodePgTransaction } from 'drizzle-orm/node-postgres';
import type { relations } from './relations.js';

export type Relations = typeof relations;
export type Database = NodePgDatabase<Relations>;
export type DbTransaction = NodePgTransaction<Relations>;
export type DbExecutor = Database | DbTransaction;
