import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  AllocationMethod,
  CollectionSchedule,
  EarlyExitPenaltyType,
  FUND_CHIT_DEFAULTS,
  FundChitTermStatus,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';

export class CreateFundChitTermDto {
  @ApiProperty({ enum: CollectionSchedule, example: CollectionSchedule.MONTHLY })
  @IsEnum(CollectionSchedule)
  collectionSchedule!: CollectionSchedule;

  @ApiPropertyOptional({ default: FUND_CHIT_DEFAULTS.durationCycles, minimum: 1, maximum: 120 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(120)
  durationCycles?: number = FUND_CHIT_DEFAULTS.durationCycles;

  @ApiProperty({ example: '2026-11-05' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  startDate!: string;

  @ApiPropertyOptional({ example: 5, minimum: 1, maximum: 31 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  monthlyCollectionDay?: number;

  @ApiPropertyOptional({
    default: FUND_CHIT_DEFAULTS.savingsInterestRateBps,
    description: 'Savings interest rate per collection cycle in basis points (100 = 1%)',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  savingsInterestRateBps?: number = FUND_CHIT_DEFAULTS.savingsInterestRateBps;

  @ApiPropertyOptional({
    default: 20000,
    description: 'Fixed penalty amount per overdue cycle in paise (₹200 = 20000)',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  penaltyAmountPaise?: number = 20000;

  @ApiPropertyOptional({ default: FUND_CHIT_DEFAULTS.normalPaymentWindowDays })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(30)
  normalPaymentWindowDays?: number = FUND_CHIT_DEFAULTS.normalPaymentWindowDays;

  @ApiPropertyOptional({ default: FUND_CHIT_DEFAULTS.extendedPaymentWindowDays })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(60)
  extendedPaymentWindowDays?: number = FUND_CHIT_DEFAULTS.extendedPaymentWindowDays;

  @ApiPropertyOptional({ enum: AllocationMethod, default: AllocationMethod.OLDEST_FIRST })
  @IsOptional()
  @IsEnum(AllocationMethod)
  defaultAllocationMethod?: AllocationMethod = AllocationMethod.OLDEST_FIRST;

  @ApiPropertyOptional({
    enum: EarlyExitPenaltyType,
    default: EarlyExitPenaltyType.FIXED_AMOUNT,
  })
  @IsOptional()
  @IsEnum(EarlyExitPenaltyType)
  earlyExitPenaltyType?: EarlyExitPenaltyType = EarlyExitPenaltyType.FIXED_AMOUNT;

  @ApiPropertyOptional({
    default: 0,
    description:
      'Fixed paise (for FIXED_AMOUNT) or basis points of paid savings (for PERCENTAGE_OF_PAID_SAVINGS)',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  earlyExitPenaltyValue?: number = 0;

  @ApiPropertyOptional({
    type: [String],
    description: 'Optional validated manual calendar dates if overriding automatic schedule',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { each: true })
  manualCalendarDates?: string[];
}

export class UpdateFundChitTermDto {
  @ApiPropertyOptional({ enum: CollectionSchedule })
  @IsOptional()
  @IsEnum(CollectionSchedule)
  collectionSchedule?: CollectionSchedule;

  @ApiPropertyOptional({ minimum: 1, maximum: 120 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(120)
  durationCycles?: number;

  @ApiPropertyOptional({ example: '2026-11-05' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  startDate?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 31 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  monthlyCollectionDay?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 10000 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  savingsInterestRateBps?: number;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  penaltyAmountPaise?: number;

  @ApiPropertyOptional({ enum: AllocationMethod })
  @IsOptional()
  @IsEnum(AllocationMethod)
  defaultAllocationMethod?: AllocationMethod;

  @ApiPropertyOptional({ enum: EarlyExitPenaltyType })
  @IsOptional()
  @IsEnum(EarlyExitPenaltyType)
  earlyExitPenaltyType?: EarlyExitPenaltyType;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  earlyExitPenaltyValue?: number;
}

export class RenewFundChitTermDto extends CreateFundChitTermDto {
  @ApiPropertyOptional({ example: 'Starting Term 2 after Term 1 scheduled maturity' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  renewalNotes?: string;
}

export class TermActionReasonDto {
  @ApiPropertyOptional({ example: 'Term matured after 25 completed collection cycles' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class FundChitTermQueryDto {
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

  @ApiPropertyOptional({ enum: FundChitTermStatus })
  @IsOptional()
  @IsEnum(FundChitTermStatus)
  status?: FundChitTermStatus;
}

export class ActivateFundChitTermDto {
  @ApiPropertyOptional({ example: 'Calendar verified against local Panchangam' })
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  activationNotes?: string;
}
