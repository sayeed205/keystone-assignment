import { StreamableFile } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';

describe('AppController', () => {
  let appController: AppController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [AppService],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  it('returns service metadata with health and playground routes', () => {
    expect(appController.getRoot()).toEqual({
      service: 'keystone-inventory-reservation',
      status: 'ok',
      health: '/health',
      playground: '/playground',
    });
  });

  it('serves the HTML playground as a StreamableFile', () => {
    const file = appController.getPlayground();
    expect(file).toBeInstanceOf(StreamableFile);
    file.getStream().destroy();
  });
});
