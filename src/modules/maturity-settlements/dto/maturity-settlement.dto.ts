import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  MaturityDisbursementStatus,
  MaturityReviewStatus,
} from '@/modules/maturity-settlements/enums/maturity-settlement.enum';

export class GenerateMaturitySettlementsDto {
  @ApiProperty({ example: '675700000000000000000002' })
  @IsMongoId()
  groupId!: string;
}

export class ReviewMaturitySettlementDto {
  @ApiProperty({
    enum: [MaturityReviewStatus.APPROVED, MaturityReviewStatus.ON_HOLD],
    example: MaturityReviewStatus.APPROVED,
  })
  @IsEnum([MaturityReviewStatus.APPROVED, MaturityReviewStatus.ON_HOLD])
  decision!: MaturityReviewStatus.APPROVED | MaturityReviewStatus.ON_HOLD;

  @ApiProperty({
    example:
      'Reviewed outstanding installments; full maturity entitlement approved without deduction',
  })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(500)
  reviewReason!: string;
}

export class MaturitySettlementQueryDto {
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
  memberId?: string;

  @ApiPropertyOptional({ enum: MaturityReviewStatus })
  @IsOptional()
  @IsEnum(MaturityReviewStatus)
  reviewStatus?: MaturityReviewStatus;

  @ApiPropertyOptional({ enum: MaturityDisbursementStatus })
  @IsOptional()
  @IsEnum(MaturityDisbursementStatus)
  disbursementStatus?: MaturityDisbursementStatus;
}
