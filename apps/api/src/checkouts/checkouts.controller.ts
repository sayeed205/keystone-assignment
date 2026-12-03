import {
  type AbandonCheckoutInput,
  type CreateCheckoutInput,
  abandonCheckoutSchema,
  createCheckoutSchema,
  uuidParamSchema,
} from '@keystone/contracts';
import { Body, Controller, Get, Headers, HttpCode, Param, Post } from '@nestjs/common';
import { CheckoutsService } from './checkouts.service.js';

@Controller('checkouts')
export class CheckoutsController {
  constructor(private readonly checkouts: CheckoutsService) {}

  @Post()
  startCheckout(
    @Body({ schema: createCheckoutSchema }) body: CreateCheckoutInput,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.checkouts.startCheckout(body, idempotencyKey);
  }

  @Post('expire')
  @HttpCode(200)
  expireAbandoned() {
    return this.checkouts.expireAbandonedCheckouts();
  }

  @Get()
  findAll() {
    return this.checkouts.findAll();
  }

  @Get(':id')
  findOne(@Param('id', { schema: uuidParamSchema }) id: string) {
    return this.checkouts.findOne(id);
  }

  @Post(':id/reserve')
  @HttpCode(200)
  reserve(@Param('id', { schema: uuidParamSchema }) id: string) {
    return this.checkouts.reserve(id);
  }

  @Post(':id/payment-success')
  @HttpCode(200)
  paymentSuccess(@Param('id', { schema: uuidParamSchema }) id: string) {
    return this.checkouts.markPaymentSuccess(id);
  }

  @Post(':id/payment-failure')
  @HttpCode(200)
  paymentFailure(@Param('id', { schema: uuidParamSchema }) id: string) {
    return this.checkouts.markPaymentFailed(id);
  }

  @Post(':id/payment-abandoned')
  @HttpCode(200)
  paymentAbandoned(
    @Param('id', { schema: uuidParamSchema }) id: string,
    @Body({ schema: abandonCheckoutSchema }) body?: AbandonCheckoutInput,
  ) {
    return this.checkouts.markPaymentAbandoned(id, body);
  }
}
