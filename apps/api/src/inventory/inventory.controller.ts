import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import {
  type AddInventoryInput,
  type InventoryQueryInput,
  addInventorySchema,
  inventoryQuerySchema,
  uuidParamSchema,
} from './inventory.schemas.js';
import { InventoryService } from './inventory.service.js';

@Controller()
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @Post('inventory')
  addStock(@Body({ schema: addInventorySchema }) body: AddInventoryInput) {
    return this.inventory.addStock(body);
  }

  @Get('inventory')
  listInventory(@Query({ schema: inventoryQuerySchema }) query: InventoryQueryInput) {
    return this.inventory.listInventory(query);
  }

  @Get('products/:id/availability')
  getProductAvailability(@Param('id', { schema: uuidParamSchema }) id: string) {
    return this.inventory.getProductAvailability(id);
  }

  @Get('locations/:id/inventory')
  getLocationInventory(@Param('id', { schema: uuidParamSchema }) id: string) {
    return this.inventory.getLocationInventory(id);
  }
}
