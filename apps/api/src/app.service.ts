import { Injectable } from '@nestjs/common';

@Injectable()
export class AppService {
  getRootInfo() {
    return {
      service: 'keystone-inventory-reservation',
      status: 'ok',
      health: '/api/health',
    };
  }
}
