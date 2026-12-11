import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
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
} from 'class-validator';
import { SavingsObligationPaymentStatus } from '@/modules/fund-chit/common/enums/fund-chit.enum';

export class GenerateFundChitObligationsDto {
  @ApiProperty({ example: '675700000000000000000020' })
  @IsMongoId()
  termId!: string;

  @ApiPropertyOptional({ description: 'Optional specific enrollmentId' })
  @IsOptional()
  @IsMongoId()
  enrollmentId?: string;

  @ApiPropertyOptional({
    description: 'Generate obligations up to this cycle number (capped at term.durationCycles)',
    minimum: 1,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  upToCycleNumber?: number;

  @ApiPropertyOptional({
    default: false,
    description:
      'Allow materializing future obligations ahead of business date for advance payment',
  })
  @IsOptional()
  @IsBoolean()
  includeFutureCycles?: boolean = false;
}

export class FundChitObligationQueryDto {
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
  groupId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  termId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  enrollmentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  memberId?: string;

  @ApiPropertyOptional({ enum: SavingsObligationPaymentStatus })
  @IsOptional()
  @IsEnum(SavingsObligationPaymentStatus)
  paymentStatus?: SavingsObligationPaymentStatus;
}

export enum LatePaymentReviewDecision {
  RETAIN_DEADLINE = 'RETAIN_DEADLINE',
  APPROVE_REVISED_DEADLINE = 'APPROVE_REVISED_DEADLINE',
}

export class ReviewLatePaymentDto {
  @ApiProperty({ enum: LatePaymentReviewDecision })
  @IsEnum(LatePaymentReviewDecision)
  decision!: LatePaymentReviewDecision;

  @ApiPropertyOptional({
    example: '2027-01-28',
    description: 'Required when decision is APPROVE_REVISED_DEADLINE',
  })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  revisedEffectiveDeadline?: string;

  @ApiProperty({ example: 'Member experienced bank transfer delay; approved revised deadline' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}
