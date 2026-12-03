import { Controller, Get } from '@nestjs/common';

@Controller()
export class AppController {
  @Get()
  getRoot() {
    return {
      service: 'keystone-inventory-reservation',
      status: 'ok',
      health: '/api/health',
    };
  }
}
