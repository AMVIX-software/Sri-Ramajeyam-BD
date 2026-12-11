import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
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
  ValidateNested,
} from 'class-validator';
import { PenaltySourceType, PenaltyStatus } from '@/modules/fund-chit/common/enums/fund-chit.enum';
import { PaymentMethod } from '@/modules/payments/enums/payment.enum';

export class EvaluatePenaltiesDto {
  @ApiProperty({ example: '675700000000000000000020' })
  @IsMongoId()
  termId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  enrollmentId?: string;

  @ApiPropertyOptional({
    example: '2027-03-21',
    description: 'Business evaluation date (YYYY-MM-DD); defaults to today IST',
  })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  asOfDate?: string;
}

export class FundChitPenaltyQueryDto {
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

  @ApiPropertyOptional({ enum: PenaltySourceType })
  @IsOptional()
  @IsEnum(PenaltySourceType)
  sourceType?: PenaltySourceType;

  @ApiPropertyOptional({ enum: PenaltyStatus })
  @IsOptional()
  @IsEnum(PenaltyStatus)
  status?: PenaltyStatus;
}

export class ReducePenaltyDto {
  @ApiProperty({ example: 10000, description: 'Amount to reduce in integer paise' })
  @IsInt()
  @Min(1)
  reductionAmountPaise!: number;

  @ApiProperty({ example: 'Partial goodwill reduction approved by committee' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class WaivePenaltyDto {
  @ApiProperty({ example: 'Medical hardship waiver approved by admin' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class PenaltyPaymentAllocationDto {
  @ApiProperty({ example: '675700000000000000000060' })
  @IsMongoId()
  penaltyId!: string;

  @ApiProperty({ example: 20000 })
  @IsInt()
  @Min(1)
  allocatedAmountPaise!: number;
}

export class RecordPenaltyPaymentDto {
  @ApiProperty({ example: '675700000000000000000030' })
  @IsMongoId()
  enrollmentId!: string;

  @ApiProperty({ example: 40000 })
  @IsInt()
  @Min(1)
  receivedAmountPaise!: number;

  @ApiProperty({ example: '2027-02-05' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  paymentDate!: string;

  @ApiProperty({ enum: PaymentMethod, example: PaymentMethod.CASH })
  @IsEnum(PaymentMethod)
  paymentMethod!: PaymentMethod;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  chequeCleared?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  referenceNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @ApiProperty({ type: [PenaltyPaymentAllocationDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PenaltyPaymentAllocationDto)
  allocations!: PenaltyPaymentAllocationDto[];
}

export class UpdatePenaltyConfigurationDto {
  @ApiProperty({ example: 30000, description: 'New penalty amount in integer paise' })
  @IsInt()
  @Min(0)
  penaltyAmountPaise!: number;

  @ApiProperty({ example: 5, minimum: 1 })
  @IsInt()
  @Min(1)
  effectiveFromCycleNumber!: number;

  @ApiProperty({ example: 'Revised penalty rate effective from cycle 5 onward' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export enum EnrollmentPenaltyReviewDecision {
  APPROVE_ASSESSMENT = 'APPROVE_ASSESSMENT',
  WAIVE = 'WAIVE',
}

export class ReviewEnrollmentPenaltyTreatmentDto {
  @ApiProperty({ enum: EnrollmentPenaltyReviewDecision })
  @IsEnum(EnrollmentPenaltyReviewDecision)
  decision!: EnrollmentPenaltyReviewDecision;

  @ApiProperty({ example: 'Reviewed late joining circumstances and waived historical penalties' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;

  @ApiPropertyOptional({
    example: '2027-03-21',
    description: 'Optional evaluation date when APPROVE_ASSESSMENT is selected',
  })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  asOfDate?: string;
}
