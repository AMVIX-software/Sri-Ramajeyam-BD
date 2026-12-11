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
import {
  FundChitPaymentQueryDto,
  PreviewFundChitPaymentDto,
  RecordFundChitPaymentDto,
} from '@/modules/fund-chit/collections/dto/fund-chit-payment.dto';
import {
  FundChitCollectionsService,
  SafeFundChitPayment,
} from '@/modules/fund-chit/collections/fund-chit-collections.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Fund Chit — Savings Collections')
@ApiBearerAuth('JWT-auth')
@Controller('fund-chit/payments')
export class FundChitCollectionsController {
  constructor(private readonly collectionsService: FundChitCollectionsService) {}

  @Post('preview')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Preview savings payment allocation without DB writes (Admin only)' })
  @ApiResponse({ status: 201, description: 'Savings payment preview computed successfully' })
  async preview(@Body() dto: PreviewFundChitPaymentDto): Promise<{
    message: string;
    data: Awaited<ReturnType<FundChitCollectionsService['preview']>>;
  }> {
    const data = await this.collectionsService.preview(dto);
    return { message: 'Savings payment allocation preview generated successfully', data };
  }

  @Post()
  @Roles(UserRole.ADMIN)
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({
    summary: 'Record confirmed Fund Chit savings collection atomically (Admin only)',
  })
  @ApiResponse({ status: 201, description: 'Savings payment recorded successfully' })
  async recordPayment(
    @Body() dto: RecordFundChitPaymentDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundChitPayment }> {
    const data = await this.collectionsService.recordPayment(dto, idempotencyKey, actor.userId);
    return { message: 'Fund Chit savings payment recorded successfully', data };
  }

  @Get()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'List all Fund Chit savings payments (Admin only)' })
  @ApiResponse({ status: 200, description: 'Savings payments retrieved successfully' })
  findAll(@Query() query: FundChitPaymentQueryDto): Promise<PaginatedResult<SafeFundChitPayment>> {
    return this.collectionsService.findAll(query);
  }

  @Get('me')
  @Roles(UserRole.MEMBER, UserRole.ADMIN)
  @ApiOperation({ summary: 'List authenticated member Fund Chit savings payments' })
  @ApiResponse({ status: 200, description: 'My savings payments retrieved successfully' })
  findMine(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: FundChitPaymentQueryDto,
  ): Promise<PaginatedResult<SafeFundChitPayment>> {
    return this.collectionsService.findMine(actor.userId, query);
  }

  @Get(':paymentId')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Get Fund Chit savings payment details by ID' })
  @ApiParam({ name: 'paymentId', description: 'MongoDB ObjectId of savings payment' })
  @ApiResponse({ status: 200, description: 'Savings payment retrieved successfully' })
  async findById(
    @Param('paymentId') paymentId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundChitPayment }> {
    const data = await this.collectionsService.findById(paymentId, actor);
    return { message: 'Fund Chit savings payment retrieved successfully', data };
  }
}
