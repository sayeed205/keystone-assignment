import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { ServeStaticModule } from '@nestjs/serve-static';
import path from 'node:path';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { CheckoutsModule } from './checkouts/checkouts.module.js';
import { validateEnv } from './config/env.js';
import { DbModule } from './db/db.module.js';
import { EventsModule } from './events/events.module.js';
import { HealthModule } from './health/health.module.js';
import { InventoryModule } from './inventory/inventory.module.js';
import { LocationsModule } from './locations/locations.module.js';
import { ProductsModule } from './products/products.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
      validate: validateEnv,
    }),
    ScheduleModule.forRoot(),
    ServeStaticModule.forRoot({
      rootPath: path.resolve(import.meta.dirname, '../../web/dist'),
      exclude: /^\/api(?:\/|$)/,
    }),
    DbModule,
    EventsModule,
    HealthModule,
    ProductsModule,
    LocationsModule,
    InventoryModule,
    CheckoutsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
