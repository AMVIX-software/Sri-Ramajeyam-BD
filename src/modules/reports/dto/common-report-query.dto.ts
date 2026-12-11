import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsMongoId,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PaymentMethod, PaymentStatus } from '@/modules/payments/enums/payment.enum';
import {
  DateRangePreset,
  ReportGroupTypeFilter,
  TrendGranularity,
} from '@/modules/reports/enums/report.enum';

export class CommonReportQueryDto {
  @ApiPropertyOptional({ enum: ReportGroupTypeFilter, default: ReportGroupTypeFilter.ALL })
  @IsOptional()
  @IsEnum(ReportGroupTypeFilter)
  groupType?: ReportGroupTypeFilter;

  @ApiPropertyOptional({ description: 'Filter by Group ObjectId' })
  @IsOptional()
  @IsMongoId()
  groupId?: string;

  @ApiPropertyOptional({ description: 'Filter by Fund Chit Term ObjectId' })
  @IsOptional()
  @IsMongoId()
  termId?: string;

  @ApiPropertyOptional({ description: 'Filter by Member ObjectId' })
  @IsOptional()
  @IsMongoId()
  memberId?: string;

  @ApiPropertyOptional({ description: 'Filter by Enrollment ObjectId' })
  @IsOptional()
  @IsMongoId()
  enrollmentId?: string;

  @ApiPropertyOptional({ description: 'Filter by Funding Source ObjectId' })
  @IsOptional()
  @IsMongoId()
  fundingSourceId?: string;

  @ApiPropertyOptional({ description: 'Filter by Borrowing ObjectId' })
  @IsOptional()
  @IsMongoId()
  borrowingId?: string;

  @ApiPropertyOptional({ description: 'Filter by Fund Chit collection cycle number', minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  cycleNumber?: number;

  @ApiPropertyOptional({ description: 'Filter by Regular Chit month number', minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  monthNumber?: number;

  @ApiPropertyOptional({ description: 'Calendar month YYYY-MM' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}$/, { message: 'month must be in YYYY-MM format' })
  month?: string;

  @ApiPropertyOptional({ description: 'Indian financial year e.g. 2026-27 or FY 2026-27' })
  @IsOptional()
  @IsString()
  financialYear?: string;

  @ApiPropertyOptional({ enum: DateRangePreset })
  @IsOptional()
  @IsEnum(DateRangePreset)
  datePreset?: DateRangePreset;

  @ApiPropertyOptional({ description: 'Start date YYYY-MM-DD (Asia/Kolkata)' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'fromDate must be YYYY-MM-DD' })
  fromDate?: string;

  @ApiPropertyOptional({ description: 'End date YYYY-MM-DD (Asia/Kolkata)' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'toDate must be YYYY-MM-DD' })
  toDate?: string;

  @ApiPropertyOptional({ description: 'Historical cutoff date YYYY-MM-DD (Asia/Kolkata)' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'asOfDate must be YYYY-MM-DD' })
  asOfDate?: string;

  @ApiPropertyOptional({ enum: PaymentMethod })
  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;

  @ApiPropertyOptional({ enum: PaymentStatus })
  @IsOptional()
  @IsEnum(PaymentStatus)
  paymentStatus?: PaymentStatus;

  @ApiPropertyOptional({ description: 'Filter by payout or payout request status' })
  @IsOptional()
  @IsString()
  payoutStatus?: string;

  @ApiPropertyOptional({ description: 'Filter by fund agreement status' })
  @IsOptional()
  @IsString()
  fundAgreementStatus?: string;

  @ApiPropertyOptional({ description: 'Filter by borrowing agreement status' })
  @IsOptional()
  @IsString()
  borrowingStatus?: string;

  @ApiPropertyOptional({ description: 'Filter by settlement status' })
  @IsOptional()
  @IsString()
  settlementStatus?: string;

  @ApiPropertyOptional({ description: 'Filter by account code (for ledger/trial balance)' })
  @IsOptional()
  @IsString()
  accountCode?: string;

  @ApiPropertyOptional({ enum: TrendGranularity, default: TrendGranularity.MONTHLY })
  @IsOptional()
  @IsEnum(TrendGranularity)
  granularity?: TrendGranularity = TrendGranularity.MONTHLY;

  @ApiPropertyOptional({ description: 'Search text' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 200 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number = 20;

  @ApiPropertyOptional({ description: 'Sort field name' })
  @IsOptional()
  @IsString()
  sortBy?: string;

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'desc' })
  @IsOptional()
  @IsEnum(['asc', 'desc'])
  sortOrder?: 'asc' | 'desc' = 'desc';
}
