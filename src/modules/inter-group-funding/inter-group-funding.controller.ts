import {
  BadRequestException,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Body,
  Query,
} from '@nestjs/common';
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
  BorrowingPreviewDto,
  BorrowingQueryDto,
  BorrowingReceiptQueryDto,
  RecordBorrowingReceiptDto,
} from '@/modules/borrowings/dto/borrowing.dto';
import { BorrowingSourceType } from '@/modules/borrowings/enums/borrowing.enum';
import {
  BorrowingDetailsView,
  BorrowingPreviewResult,
  SafeBorrowingReceipt,
} from '@/modules/borrowings/types/borrowing.types';
import { CreateInterGroupFundingDto } from '@/modules/inter-group-funding/dto/inter-group-funding.dto';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Inter-Group Funding')
@ApiBearerAuth('JWT-auth')
@Roles(UserRole.ADMIN)
@Controller('inter-group-funding')
export class InterGroupFundingController {
  constructor(private readonly borrowingsService: BorrowingsService) {}

  @Post('preview')
  @ApiOperation({
    summary: 'Preview inter-group reducing balance schedule without database writes (Admin only)',
  })
  @ApiResponse({ status: 201, description: 'Inter-group funding preview calculated successfully' })
  preview(@Body() dto: BorrowingPreviewDto): {
    message: string;
    data: BorrowingPreviewResult;
  } {
    this.borrowingsService.assertInterGroupFundingEnabled();
    const preview = this.borrowingsService.preview(dto);
    return {
      message: 'Inter-group funding preview generated successfully',
      data: preview,
    };
  }

  @Post()
  @ApiOperation({
    summary:
      'Create shared inter-group borrowing agreement in PENDING status (Admin only; disabled in production without regulatory approval)',
  })
  @ApiResponse({ status: 201, description: 'Inter-group funding agreement created successfully' })
  async create(
    @Body() dto: CreateInterGroupFundingDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: BorrowingDetailsView }> {
    const agreement = await this.borrowingsService.create(
      {
        borrowingGroupId: dto.borrowingGroupId,
        lendingGroupId: dto.lendingGroupId,
        sourceType: BorrowingSourceType.INTERNAL_GROUP,
        approvedPrincipalPaise: dto.approvedPrincipalPaise,
        interestType: dto.interestType,
        monthlyInterestRateBps: dto.monthlyInterestRateBps,
        originalMonthlyInterestPaise: dto.originalMonthlyInterestPaise,
        purpose: dto.purpose,
        relatedPayoutRequestIds: dto.relatedPayoutRequestIds,
      },
      actor.userId,
    );
    return {
      message: 'Inter-group funding agreement created successfully',
      data: agreement,
    };
  }

  @Get()
  @ApiOperation({ summary: 'List inter-group funding agreements (Admin only)' })
  @ApiResponse({ status: 200, description: 'Inter-group agreements retrieved successfully' })
  findAll(@Query() query: BorrowingQueryDto): Promise<PaginatedResult<BorrowingDetailsView>> {
    this.borrowingsService.assertInterGroupFundingEnabled();
    return this.borrowingsService.findAll({
      ...query,
      sourceType: BorrowingSourceType.INTERNAL_GROUP,
    });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get inter-group funding agreement details (Admin only)' })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of inter-group borrowing agreement' })
  @ApiResponse({ status: 200, description: 'Inter-group agreement retrieved successfully' })
  async findOne(@Param('id') id: string): Promise<{ message: string; data: BorrowingDetailsView }> {
    this.borrowingsService.assertInterGroupFundingEnabled();
    const doc = await this.borrowingsService.findById(id);
    if (doc.sourceType !== BorrowingSourceType.INTERNAL_GROUP) {
      throw new BadRequestException(
        'Referenced agreement is not an INTERNAL_GROUP funding record.',
      );
    }
    return {
      message: 'Inter-group funding agreement retrieved successfully',
      data: doc,
    };
  }

  @Post(':id/approve')
  @ApiOperation({ summary: 'Approve a PENDING inter-group funding agreement (Admin only)' })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of inter-group borrowing agreement' })
  @ApiResponse({ status: 201, description: 'Inter-group agreement approved successfully' })
  async approve(
    @Param('id') id: string,
    @Body() dto: ApproveBorrowingDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: BorrowingDetailsView }> {
    this.borrowingsService.assertInterGroupFundingEnabled();
    const existing = await this.borrowingsService.findById(id);
    if (existing.sourceType !== BorrowingSourceType.INTERNAL_GROUP) {
      throw new BadRequestException(
        'Referenced agreement is not an INTERNAL_GROUP funding record.',
      );
    }
    const approved = await this.borrowingsService.approve(id, dto, actor.userId);
    return {
      message: 'Inter-group funding agreement approved successfully',
      data: approved,
    };
  }

  @Post(':id/receipts')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({
    summary:
      'Execute an atomic partial or full inter-group fund transfer updating both groups cash, receivables/payables, ledger & vouchers (Admin only)',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of inter-group borrowing agreement' })
  @ApiResponse({ status: 201, description: 'Inter-group fund transfer recorded successfully' })
  async recordTransferReceipt(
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
      BorrowingSourceType.INTERNAL_GROUP,
    );
    return {
      message: 'Inter-group transfer recorded successfully',
      data: receipt,
    };
  }

  @Get(':id/receipts')
  @ApiOperation({
    summary: 'List transfer receipts under an inter-group funding agreement (Admin only)',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of inter-group borrowing agreement' })
  @ApiResponse({ status: 200, description: 'Inter-group transfer receipts retrieved successfully' })
  async getTransfers(
    @Param('id') id: string,
    @Query() query: BorrowingReceiptQueryDto,
  ): Promise<PaginatedResult<SafeBorrowingReceipt>> {
    this.borrowingsService.assertInterGroupFundingEnabled();
    const existing = await this.borrowingsService.findById(id);
    if (existing.sourceType !== BorrowingSourceType.INTERNAL_GROUP) {
      throw new BadRequestException(
        'Referenced agreement is not an INTERNAL_GROUP funding record.',
      );
    }
    return this.borrowingsService.getReceipts(id, query);
  }
}
