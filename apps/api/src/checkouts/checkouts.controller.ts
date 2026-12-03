import { Body, Controller, Get, Headers, HttpCode, Param, Post } from '@nestjs/common';
import {
  type AbandonCheckoutInput,
  type CreateCheckoutInput,
  abandonCheckoutSchema,
  checkoutIdParamSchema,
  createCheckoutSchema,
} from './checkouts.schemas.js';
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
  findOne(@Param('id', { schema: checkoutIdParamSchema }) id: string) {
    return this.checkouts.findOne(id);
  }

  @Post(':id/reserve')
  @HttpCode(200)
  reserve(@Param('id', { schema: checkoutIdParamSchema }) id: string) {
    return this.checkouts.reserve(id);
  }

  @Post(':id/payment-success')
  @HttpCode(200)
  paymentSuccess(@Param('id', { schema: checkoutIdParamSchema }) id: string) {
    return this.checkouts.markPaymentSuccess(id);
  }

  @Post(':id/payment-failure')
  @HttpCode(200)
  paymentFailure(@Param('id', { schema: checkoutIdParamSchema }) id: string) {
    return this.checkouts.markPaymentFailed(id);
  }

  @Post(':id/payment-abandoned')
  @HttpCode(200)
  paymentAbandoned(
    @Param('id', { schema: checkoutIdParamSchema }) id: string,
    @Body({ schema: abandonCheckoutSchema }) body?: AbandonCheckoutInput,
  ) {
    return this.checkouts.markPaymentAbandoned(id, body);
  }
}
