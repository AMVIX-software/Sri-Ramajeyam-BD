import { Body, Controller, Get, Headers, Param, Post, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import { CreatePaymentDto } from '@/modules/payments/dto/create-payment.dto';
import { PaymentQueryDto } from '@/modules/payments/dto/payment-query.dto';
import { ReversePaymentDto } from '@/modules/payments/dto/reverse-payment.dto';
import { PaymentDetailsView, PaymentsService } from '@/modules/payments/payments.service';
import { PaymentTransactionResult, SafePayment } from '@/modules/payments/types/payment.types';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Payments')
@ApiBearerAuth('JWT-auth')
@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post()
  @Roles(UserRole.ADMIN)
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Unique idempotency key (4–128 chars) preventing duplicate payment postings',
  })
  @ApiOperation({
    summary: 'Record a full or partial payment with explicit allocations (Admin only)',
    description:
      'Executes inside a MongoDB ACID transaction: updates obligations atomically, posts balanced double-entry ledger entries, issues receipt snapshot, and logs audit event.',
  })
  @ApiResponse({ status: 201, description: 'Payment recorded successfully' })
  @ApiResponse({ status: 409, description: 'Idempotency conflict or allocation overflow' })
  async create(
    @Body() dto: CreatePaymentDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: PaymentTransactionResult }> {
    const result = await this.paymentsService.create(dto, idempotencyKey, actor.userId);
    return {
      message: 'Payment recorded and allocated successfully',
      data: result,
    };
  }

  @Get()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'List payments with filters and pagination (Admin only)' })
  @ApiResponse({ status: 200, description: 'Payments retrieved successfully' })
  findAll(@Query() query: PaymentQueryDto): Promise<PaginatedResult<SafePayment>> {
    return this.paymentsService.findAll(query);
  }

  @Get('me')
  @Roles(UserRole.MEMBER)
  @ApiOperation({ summary: 'List authenticated member own payments' })
  @ApiResponse({ status: 200, description: 'Member payments retrieved successfully' })
  findMine(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: PaymentQueryDto,
  ): Promise<PaginatedResult<SafePayment>> {
    return this.paymentsService.findMine(actor.userId, query);
  }

  @Get(':id')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Get payment details & allocations by ID (Admin or owning Member)' })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of payment' })
  @ApiResponse({ status: 200, description: 'Payment retrieved successfully' })
  async findOne(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: PaymentDetailsView }> {
    const payment = await this.paymentsService.findById(id, actor);
    return {
      message: 'Payment retrieved successfully',
      data: payment,
    };
  }

  @Post(':id/reverse')
  @Roles(UserRole.ADMIN)
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Unique idempotency key for payment reversal',
  })
  @ApiOperation({
    summary:
      'Reverse a confirmed payment transaction with compensating ledger entries (Admin only)',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of payment' })
  @ApiResponse({ status: 201, description: 'Payment reversed successfully' })
  async reverse(
    @Param('id') id: string,
    @Body() dto: ReversePaymentDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: PaymentTransactionResult }> {
    const result = await this.paymentsService.reverse(id, dto, idempotencyKey, actor.userId);
    return {
      message: 'Payment reversed successfully',
      data: result,
    };
  }
}
