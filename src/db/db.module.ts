import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DrizzleModule } from '@nestjs/drizzle';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import path from 'node:path';
import { relations } from './relations.js';

@Module({
  imports: [
    DrizzleModule.forRootAsync({
      inject: [ConfigService],
      useFactory: async (config: ConfigService) => {
        const databaseUrl = config.getOrThrow<string>('DATABASE_URL');
        const db = drizzle({
          connection: databaseUrl,
          relations,
        });

        const runMigrations = config.get<string>('RUN_MIGRATIONS_ON_STARTUP') !== 'false';
        if (runMigrations) {
          const migrationsFolder = path.resolve(import.meta.dirname, '../../drizzle');
          await migrate(db, { migrationsFolder });
        }

        return { db };
      },
    }),
  ],
})
export class DbModule {}
