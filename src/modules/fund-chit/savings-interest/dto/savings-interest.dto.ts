import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class CalculateSavingsInterestDto {
  @ApiProperty({ example: '675700000000000000000030' })
  @IsMongoId()
  enrollmentId!: string;
}

export class ReviewSavingsInstallmentEligibilityItemDto {
  @ApiProperty({ example: 25 })
  @IsInt()
  @Min(1)
  cycleNumber!: number;

  @ApiProperty({ example: 1, minimum: 0 })
  @IsInt()
  @Min(0)
  approvedEligibilityWeight!: number;

  @ApiPropertyOptional({
    description:
      'Optional explicit eligible savings paise (defaults to paidAmountPaise; set > paidAmountPaise only if explicitly approving benefit on unpaid portion)',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  approvedEligibleSavingsPaise?: number;

  @ApiProperty({ example: 'Approved eligibility weight after admin late-payment review' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class ReviewSavingsInterestCalculationDto {
  @ApiProperty({ type: [ReviewSavingsInstallmentEligibilityItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReviewSavingsInstallmentEligibilityItemDto)
  items!: ReviewSavingsInstallmentEligibilityItemDto[];
}

export class SavingsInterestQueryDto {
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
  termId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  enrollmentId?: string;
}
