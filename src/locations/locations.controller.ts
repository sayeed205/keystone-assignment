import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import {
  type CreateLocationInput,
  createLocationSchema,
  locationIdParamSchema,
} from './locations.schemas.js';
import { LocationsService } from './locations.service.js';

const updateActiveSchema = z.strictObject({
  isActive: z.boolean(),
});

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
  findOne(@Param('id', { schema: locationIdParamSchema }) id: string) {
    return this.locations.findOne(id);
  }

  @Patch(':id/status')
  setActive(
    @Param('id', { schema: locationIdParamSchema }) id: string,
    @Body({ schema: updateActiveSchema }) body: { isActive: boolean },
  ) {
    return this.locations.setActive(id, body.isActive);
  }
}
