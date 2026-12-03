import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import {
  type CreateLocationInput,
  type UpdateLocationStatusInput,
  createLocationSchema,
  updateLocationStatusSchema,
  uuidParamSchema,
} from '@keystone/contracts';
import { LocationsService } from './locations.service.js';

@Controller('locations')
export class LocationsController {
  constructor(private readonly locations: LocationsService) {}

  @Post()
  create(@Body({ schema: createLocationSchema }) body: CreateLocationInput) {
    return this.locations.create(body);
  }

  @Get()
  findAll() {
    return this.locations.findAll();
  }

  @Get(':id')
  findOne(@Param('id', { schema: uuidParamSchema }) id: string) {
    return this.locations.findOne(id);
  }

  @Patch(':id/status')
  setActive(
    @Param('id', { schema: uuidParamSchema }) id: string,
    @Body({ schema: updateLocationStatusSchema }) body: UpdateLocationStatusInput,
  ) {
    return this.locations.setActive(id, body.isActive);
  }
}
