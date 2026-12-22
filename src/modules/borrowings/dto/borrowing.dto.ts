import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import {
  BorrowingAgreementStatus,
  BorrowingInterestType,
  BorrowingReceiptStatus,
  BorrowingRepaymentStatus,
  BorrowingSourceType,
} from '@/modules/borrowings/enums/borrowing.enum';
import { PaymentMethod } from '@/modules/payments/enums/payment.enum';

export class CreateBorrowingDto {
  @ApiProperty({ example: '675700000000000000000002' })
  @IsMongoId()
  borrowingGroupId!: string;

  @ApiPropertyOptional({
    example: '675700000000000000000099',
    description: 'Optional Fund Chit termId for term-level cash attribution',
  })
  @IsOptional()
  @IsMongoId()
  termId?: string;

  @ApiProperty({ enum: BorrowingSourceType, example: BorrowingSourceType.EXTERNAL })
  @IsEnum(BorrowingSourceType)
  sourceType!: BorrowingSourceType;

  @ApiPropertyOptional({ example: '675700000000000000000050' })
  @IsOptional()
  @IsMongoId()
  fundingSourceId?: string;

  @ApiPropertyOptional({ example: '675700000000000000000003' })
  @IsOptional()
  @IsMongoId()
  lendingGroupId?: string;

  @ApiProperty({
    example: 10000000,
    description: 'Approved maximum principal in integer paise (₹1,00,000 = 10000000)',
  })
  @IsInt()
  @Min(1)
  approvedPrincipalPaise!: number;

  @ApiProperty({ enum: BorrowingInterestType, example: BorrowingInterestType.PERCENTAGE })
  @IsEnum(BorrowingInterestType)
  interestType!: BorrowingInterestType;

  @ApiPropertyOptional({
    example: 100,
    description: 'Monthly interest rate in basis points (1% = 100 bps, max 100% = 10000 bps). Required for PERCENTAGE.',
  })
  @IsOptional()
  @IsInt()
  @Min(100)
  @Max(10000)
  monthlyInterestRateBps?: number;

  @ApiPropertyOptional({
    example: 100000,
    description:
      'Agreed fixed monthly interest for full approved principal in paise. Required for FIXED_AMOUNT.',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  originalMonthlyInterestPaise?: number;

  @ApiPropertyOptional({ example: 'Temporary liquidity standby for member payout shortages' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  purpose?: string;

  @ApiPropertyOptional({ type: [String], example: [] })
  @IsOptional()
  @IsArray()
  @IsMongoId({ each: true })
  relatedPayoutRequestIds?: string[];
}

export class ProjectedReceiptItemDto {
  @ApiProperty({ example: '2026-12' })
  @IsString()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  period!: string;

  @ApiProperty({ example: 5000000 })
  @IsInt()
  @Min(1)
  receivedAmountPaise!: number;
}

export class ProjectedRepaymentItemDto {
  @ApiProperty({ example: '2027-03' })
  @IsString()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  period!: string;

  @ApiProperty({ example: 2000000 })
  @IsInt()
  @Min(1)
  repaymentAmountPaise!: number;
}

export class BorrowingPreviewDto {
  @ApiProperty({ example: 10000000 })
  @IsInt()
  @Min(1)
  approvedPrincipalPaise!: number;

  @ApiProperty({ enum: BorrowingInterestType, example: BorrowingInterestType.PERCENTAGE })
  @IsEnum(BorrowingInterestType)
  interestType!: BorrowingInterestType;

  @ApiPropertyOptional({ example: 100 })
  @IsOptional()
  @IsInt()
  @Min(100)
  @Max(10000)
  monthlyInterestRateBps?: number;

  @ApiPropertyOptional({ example: 100000 })
  @IsOptional()
  @IsInt()
  @Min(0)
  originalMonthlyInterestPaise?: number;

  @ApiProperty({ example: '2026-12' })
  @IsString()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  startPeriod!: string;

  @ApiProperty({ example: '2027-06' })
  @IsString()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  endPeriod!: string;

  @ApiPropertyOptional({ type: [ProjectedReceiptItemDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ProjectedReceiptItemDto)
  projectedReceipts?: ProjectedReceiptItemDto[];

  @ApiPropertyOptional({ type: [ProjectedRepaymentItemDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ProjectedRepaymentItemDto)
  projectedRepayments?: ProjectedRepaymentItemDto[];
}

export class ApproveBorrowingDto {
  @ApiPropertyOptional({ example: 'Approved external standby facility by Managing Committee' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  approvalNotes?: string;
}

export class RecordBorrowingReceiptDto {
  @ApiProperty({
    example: 5000000,
    description: 'Actual received principal in integer paise (₹50,000 = 5000000)',
  })
  @IsInt()
  @Min(1)
  receivedAmountPaise!: number;

  @ApiProperty({ example: '2026-12-15', description: 'Actual receipt date (YYYY-MM-DD)' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'receivedDate must be in YYYY-MM-DD format.' })
  receivedDate!: string;

  @ApiProperty({ enum: PaymentMethod, example: PaymentMethod.BANK_TRANSFER })
  @IsEnum(PaymentMethod)
  paymentMethod!: PaymentMethod;

  @ApiPropertyOptional({ example: 'DEMO-BORROW-001' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  referenceNumber?: string;

  @ApiPropertyOptional({ example: 'First partial borrowing receipt' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class UpdateBorrowingDto {
  @ApiPropertyOptional({ example: 12000000, description: 'Updated approved principal in paise (only before any drawdown)' })
  @IsOptional()
  @IsInt()
  @Min(1)
  approvedPrincipalPaise?: number;

  @ApiPropertyOptional({ example: 150, description: 'Monthly interest rate in bps (100 = 1%, 10000 = 100%)' })
  @IsOptional()
  @IsInt()
  @Min(100)
  @Max(10000)
  monthlyInterestRateBps?: number;

  @ApiPropertyOptional({ example: 150000, description: 'Fixed monthly interest in paise (only for FIXED_AMOUNT before drawdown)' })
  @IsOptional()
  @IsInt()
  @Min(0)
  originalMonthlyInterestPaise?: number;

  @ApiPropertyOptional({ example: 5, description: 'Interest due day of month (1-28)' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(28)
  interestDueDay?: number;

  @ApiPropertyOptional({ example: 'Updated repayment notes / purpose' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  purpose?: string;

  @ApiProperty({ example: 'Updated agreed interest rate before first drawdown' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(500)
  editReason!: string;
}

export class BorrowingActionReasonDto {
  @ApiProperty({ example: 'Remaining approved drawdown is no longer needed' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class BorrowingQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  borrowingGroupId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  lendingGroupId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  fundingSourceId?: string;

  @ApiPropertyOptional({ enum: BorrowingSourceType })
  @IsOptional()
  @IsEnum(BorrowingSourceType)
  sourceType?: BorrowingSourceType;

  @ApiPropertyOptional({ enum: BorrowingAgreementStatus })
  @IsOptional()
  @IsEnum(BorrowingAgreementStatus)
  agreementStatus?: BorrowingAgreementStatus;

  @ApiPropertyOptional({ enum: BorrowingReceiptStatus })
  @IsOptional()
  @IsEnum(BorrowingReceiptStatus)
  receiptStatus?: BorrowingReceiptStatus;

  @ApiPropertyOptional({ enum: BorrowingRepaymentStatus })
  @IsOptional()
  @IsEnum(BorrowingRepaymentStatus)
  repaymentStatus?: BorrowingRepaymentStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}

export class BorrowingReceiptQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}

export class BorrowingStatementQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 50, minimum: 1, maximum: 200 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number = 50;

  @ApiPropertyOptional({ example: '2026-12-01' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fromDate?: string;

  @ApiPropertyOptional({ example: '2027-06-30' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  toDate?: string;

  @ApiPropertyOptional({ example: 'BORROWING_RECEIPT' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  eventType?: string;
}
