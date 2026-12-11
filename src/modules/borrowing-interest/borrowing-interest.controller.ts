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
  BorrowingInterestService,
  GenerateInterestResult,
  InterestPreviewView,
  SafeInterestObligation,
  SafeInterestPayment,
} from '@/modules/borrowing-interest/borrowing-interest.service';
import {
  GenerateInterestDto,
  InterestPaymentQueryDto,
  InterestPreviewRequestDto,
  InterestQueryDto,
  PayInterestDto,
} from '@/modules/borrowing-interest/dto/borrowing-interest.dto';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Borrowing Interest')
@ApiBearerAuth('JWT-auth')
@Roles(UserRole.ADMIN)
@Controller('borrowing-interest')
export class BorrowingInterestController {
  constructor(private readonly interestService: BorrowingInterestService) {}

  @Post('preview')
  @ApiOperation({
    summary: 'Preview monthly interest for a borrowing agreement without DB writes (Admin only)',
  })
  @ApiResponse({ status: 201, description: 'Interest preview calculated successfully' })
  async preview(
    @Body() dto: InterestPreviewRequestDto,
  ): Promise<{ message: string; data: InterestPreviewView }> {
    const preview = await this.interestService.previewPeriod(dto);
    return {
      message: 'Borrowing interest preview calculated successfully',
      data: preview,
    };
  }

  @Post('generate')
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOperation({
    summary:
      'Idempotently generate monthly interest obligations & accruals using opening principal of the period (Admin only)',
  })
  @ApiResponse({ status: 201, description: 'Monthly interest generation completed' })
  async generate(
    @Body() dto: GenerateInterestDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: GenerateInterestResult }> {
    const result = await this.interestService.generate(dto, idempotencyKey, actor.userId);
    return {
      message: 'Monthly borrowing interest generation completed',
      data: result,
    };
  }

  @Get()
  @ApiOperation({
    summary: 'List borrowing interest obligations with filters and overdue flag (Admin only)',
  })
  @ApiResponse({ status: 200, description: 'Interest obligations retrieved successfully' })
  findAll(@Query() query: InterestQueryDto): Promise<PaginatedResult<SafeInterestObligation>> {
    return this.interestService.findAllDues(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get single borrowing interest obligation snapshot (Admin only)' })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of interest obligation' })
  @ApiResponse({ status: 200, description: 'Interest obligation retrieved successfully' })
  async findOne(
    @Param('id') id: string,
  ): Promise<{ message: string; data: SafeInterestObligation }> {
    const obl = await this.interestService.findDueById(id);
    return {
      message: 'Interest obligation retrieved successfully',
      data: obl,
    };
  }
}

@ApiTags('Borrowing Interest')
@ApiBearerAuth('JWT-auth')
@Roles(UserRole.ADMIN)
@Controller('borrowings')
export class BorrowingInterestNestedController {
  constructor(private readonly interestService: BorrowingInterestService) {}

  @Get(':id/interest-dues')
  @ApiOperation({ summary: 'List monthly interest obligations for a borrowing (Admin only)' })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of borrowing agreement' })
  @ApiResponse({ status: 200, description: 'Borrowing interest dues retrieved successfully' })
  getDuesForBorrowing(
    @Param('id') id: string,
    @Query() query: InterestQueryDto,
  ): Promise<PaginatedResult<SafeInterestObligation>> {
    return this.interestService.findAllDues({ ...query, borrowingId: id });
  }

  @Get(':id/interest-payments')
  @ApiOperation({
    summary: 'List interest payments & manual allocations for a borrowing (Admin only)',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of borrowing agreement' })
  @ApiResponse({ status: 200, description: 'Interest payments retrieved successfully' })
  getPaymentsForBorrowing(
    @Param('id') id: string,
    @Query() query: InterestPaymentQueryDto,
  ): Promise<PaginatedResult<SafeInterestPayment>> {
    return this.interestService.findPaymentsForBorrowing(id, query);
  }

  @Post(':id/pay-interest')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({
    summary:
      'Record partial or full interest payment with explicit manual month allocations (Admin only)',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of borrowing agreement' })
  @ApiResponse({ status: 201, description: 'Interest payment recorded successfully' })
  async payInterest(
    @Param('id') id: string,
    @Body() dto: PayInterestDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeInterestPayment }> {
    const payment = await this.interestService.payInterest(id, dto, idempotencyKey, actor.userId);
    return {
      message: 'Interest payment recorded successfully',
      data: payment,
    };
  }
}
