import { Body, Controller, Get, Headers, Param, Patch, Post, Query } from '@nestjs/common';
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
import { BorrowingsService } from '@/modules/borrowings/borrowings.service';
import {
  ApproveBorrowingDto,
  BorrowingActionReasonDto,
  BorrowingPreviewDto,
  BorrowingQueryDto,
  BorrowingReceiptQueryDto,
  BorrowingStatementQueryDto,
  CreateBorrowingDto,
  RecordBorrowingReceiptDto,
  UpdateBorrowingDto,
} from '@/modules/borrowings/dto/borrowing.dto';
import {
  BorrowingDetailsView,
  BorrowingDrawdownSummaryView,
  BorrowingPreviewResult,
  BorrowingStatementEntry,
  SafeBorrowingReceipt,
} from '@/modules/borrowings/types/borrowing.types';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Borrowings')
@ApiBearerAuth('JWT-auth')
@Roles(UserRole.ADMIN)
@Controller('borrowings')
export class BorrowingsController {
  constructor(private readonly borrowingsService: BorrowingsService) {}

  @Post('preview')
  @ApiOperation({
    summary:
      'Simulate reducing-balance percentage or fixed-proportional interest schedule without DB writes (Admin only)',
  })
  @ApiResponse({ status: 201, description: 'Borrowing preview calculated successfully' })
  preview(@Body() dto: BorrowingPreviewDto): { message: string; data: BorrowingPreviewResult } {
    const result = this.borrowingsService.preview(dto);
    return {
      message: 'Borrowing calculation preview generated successfully',
      data: result,
    };
  }

  @Post()
  @ApiOperation({
    summary:
      'Create a borrowing agreement in PENDING status (Admin only; zero cash/liability impact until receipt)',
  })
  @ApiResponse({ status: 201, description: 'Borrowing agreement created successfully' })
  async create(
    @Body() dto: CreateBorrowingDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: BorrowingDetailsView }> {
    const borrowing = await this.borrowingsService.create(dto, actor.userId);
    return {
      message: 'Borrowing agreement created successfully',
      data: borrowing,
    };
  }

  @Get()
  @ApiOperation({ summary: 'List borrowing agreements with filters and live summary (Admin only)' })
  @ApiResponse({ status: 200, description: 'Borrowing agreements retrieved successfully' })
  findAll(@Query() query: BorrowingQueryDto): Promise<PaginatedResult<BorrowingDetailsView>> {
    return this.borrowingsService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({
    summary:
      'Get borrowing agreement details with current month opening principal & interest (Admin only)',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of borrowing agreement' })
  @ApiResponse({ status: 200, description: 'Borrowing agreement retrieved successfully' })
  async findOne(@Param('id') id: string): Promise<{ message: string; data: BorrowingDetailsView }> {
    const borrowing = await this.borrowingsService.findById(id);
    return {
      message: 'Borrowing agreement retrieved successfully',
      data: borrowing,
    };
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Edit permitted borrowing agreement fields with audit history (Admin only)',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of borrowing agreement' })
  @ApiResponse({ status: 200, description: 'Borrowing agreement updated successfully' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateBorrowingDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: BorrowingDetailsView }> {
    const borrowing = await this.borrowingsService.update(id, dto, actor.userId);
    return {
      message: 'Borrowing agreement updated successfully',
      data: borrowing,
    };
  }

  @Post(':id/approve')
  @ApiOperation({
    summary: 'Approve a PENDING borrowing agreement for future receipts (Admin only)',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of borrowing agreement' })
  @ApiResponse({ status: 201, description: 'Borrowing agreement approved successfully' })
  async approve(
    @Param('id') id: string,
    @Body() dto: ApproveBorrowingDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: BorrowingDetailsView }> {
    const borrowing = await this.borrowingsService.approve(id, dto, actor.userId);
    return {
      message: 'Borrowing agreement approved successfully',
      data: borrowing,
    };
  }

  @Post(':id/cancel')
  @ApiOperation({
    summary: 'Cancel a borrowing agreement that has zero posted financial receipts (Admin only)',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of borrowing agreement' })
  @ApiResponse({ status: 201, description: 'Borrowing agreement cancelled successfully' })
  async cancel(
    @Param('id') id: string,
    @Body() dto: BorrowingActionReasonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: BorrowingDetailsView }> {
    const borrowing = await this.borrowingsService.cancel(id, dto, actor.userId);
    return {
      message: 'Borrowing agreement cancelled successfully',
      data: borrowing,
    };
  }

  @Post(':id/close-drawdown')
  @ApiOperation({
    summary:
      'Close unused approved drawdown availability while preserving historical undrawn balance (Admin only)',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of borrowing agreement' })
  @ApiResponse({ status: 201, description: 'Borrowing drawdown closed successfully' })
  async closeDrawdown(
    @Param('id') id: string,
    @Body() dto: BorrowingActionReasonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: BorrowingDetailsView }> {
    const borrowing = await this.borrowingsService.closeDrawdown(id, dto, actor.userId);
    return {
      message: 'Borrowing drawdown closed successfully',
      data: borrowing,
    };
  }

  @Post(':id/close')
  @ApiOperation({
    summary:
      'Close borrowing agreement after principal=0, interest=0, all interest periods generated, and drawdown complete (Admin only)',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of borrowing agreement' })
  @ApiResponse({ status: 201, description: 'Borrowing agreement closed successfully' })
  async close(
    @Param('id') id: string,
    @Body() dto: BorrowingActionReasonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: BorrowingDetailsView }> {
    const borrowing = await this.borrowingsService.close(id, dto, actor.userId);
    return {
      message: 'Borrowing agreement closed successfully',
      data: borrowing,
    };
  }

  @Get(':id/drawdown-summary')
  @ApiOperation({ summary: 'Get borrowing drawdown progress and receipt summary (Admin only)' })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of borrowing agreement' })
  @ApiResponse({ status: 200, description: 'Drawdown summary retrieved successfully' })
  async getDrawdownSummary(
    @Param('id') id: string,
  ): Promise<{ message: string; data: BorrowingDrawdownSummaryView }> {
    const summary = await this.borrowingsService.getDrawdownSummary(id);
    return {
      message: 'Borrowing drawdown summary retrieved successfully',
      data: summary,
    };
  }

  @Get(':id/statement')
  @ApiOperation({
    summary:
      'Get chronological borrowing statement with running principal and interest balances (Admin only)',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of borrowing agreement' })
  @ApiResponse({ status: 200, description: 'Borrowing statement retrieved successfully' })
  getStatement(
    @Param('id') id: string,
    @Query() query: BorrowingStatementQueryDto,
  ): Promise<PaginatedResult<BorrowingStatementEntry>> {
    return this.borrowingsService.getStatement(id, query);
  }

  @Post(':id/receipts')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({
    summary:
      'Record a partial or full actual borrowing receipt atomically with ledger and voucher (Admin only)',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of borrowing agreement' })
  @ApiResponse({ status: 201, description: 'Borrowing receipt recorded successfully' })
  async recordReceipt(
    @Param('id') id: string,
    @Body() dto: RecordBorrowingReceiptDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeBorrowingReceipt }> {
    const receipt = await this.borrowingsService.recordReceipt(
      id,
      dto,
      idempotencyKey,
      actor.userId,
    );
    return {
      message: 'Borrowing receipt recorded successfully',
      data: receipt,
    };
  }

  @Get(':id/receipts')
  @ApiOperation({
    summary: 'List actual receipts recorded under a borrowing agreement (Admin only)',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of borrowing agreement' })
  @ApiResponse({ status: 200, description: 'Borrowing receipts retrieved successfully' })
  getReceipts(
    @Param('id') id: string,
    @Query() query: BorrowingReceiptQueryDto,
  ): Promise<PaginatedResult<SafeBorrowingReceipt>> {
    return this.borrowingsService.getReceipts(id, query);
  }

  @Get(':id/receipts/:receiptId')
  @ApiOperation({ summary: 'Get specific borrowing receipt details (Admin only)' })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of borrowing agreement' })
  @ApiParam({ name: 'receiptId', description: 'MongoDB ObjectId of borrowing receipt' })
  @ApiResponse({ status: 200, description: 'Borrowing receipt retrieved successfully' })
  async getReceiptById(
    @Param('id') id: string,
    @Param('receiptId') receiptId: string,
  ): Promise<{ message: string; data: SafeBorrowingReceipt }> {
    const receipt = await this.borrowingsService.getReceiptById(id, receiptId);
    return {
      message: 'Borrowing receipt retrieved successfully',
      data: receipt,
    };
  }
}
