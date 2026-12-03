import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import {
  type CreateProductInput,
  createProductSchema,
  productIdParamSchema,
} from './products.schemas.js';
import { ProductsService } from './products.service.js';

@Controller('products')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @Post()
  create(@Body({ schema: createProductSchema }) body: CreateProductInput) {
    return this.products.create(body);
  }

  @Get()
  findAll() {
    return this.products.findAll();
  }

  @Get(':id')
  findOne(@Param('id', { schema: productIdParamSchema }) id: string) {
    return this.products.findOne(id);
  }
}
