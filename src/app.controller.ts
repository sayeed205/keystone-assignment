import { Controller, Get, Header, StreamableFile } from '@nestjs/common';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { AppService } from './app.service.js';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  getRoot() {
    return this.appService.getRootInfo();
  }

  @Get('playground')
  @Header('Content-Type', 'text/html; charset=utf-8')
  getPlayground(): StreamableFile {
    const filePath = path.resolve(import.meta.dirname, '../public/index.html');
    return new StreamableFile(createReadStream(filePath));
  }
}
