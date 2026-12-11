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
  FundAgreementStatus,
  FundDistributionStatus,
  FundInterestType,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';

export class FundAgreementQueryDto {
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

  @ApiPropertyOptional({ enum: FundAgreementStatus })
  @IsOptional()
  @IsEnum(FundAgreementStatus)
  agreementStatus?: FundAgreementStatus;

  @ApiPropertyOptional({ enum: FundDistributionStatus })
  @IsOptional()
  @IsEnum(FundDistributionStatus)
  distributionStatus?: FundDistributionStatus;
}

export class ChangeFundInterestRateDto {
  @ApiProperty({ enum: FundInterestType, example: FundInterestType.PERCENTAGE })
  @IsEnum(FundInterestType)
  interestType!: FundInterestType;

  @ApiPropertyOptional({ example: 150, minimum: 0, maximum: 10000 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  interestRateBps?: number;

  @ApiPropertyOptional({ example: 150000, minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  fixedInterestPaise?: number;

  @ApiProperty({ example: 5, minimum: 1 })
  @IsInt()
  @Min(1)
  effectiveFromCycleNumber!: number;

  @ApiProperty({ example: 'Interest rate revised for future cycles per committee approval' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class RequestCloseDrawdownDto {
  @ApiProperty({ example: 'Remaining approved principal is no longer required by member' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class AcceptCloseDrawdownDto {
  @ApiPropertyOptional({ example: 'Member confirmed cancellation of remaining drawdown' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  acceptanceEvidence?: string;
}

export class CloseFundAgreementDto {
  @ApiPropertyOptional({ example: 'Principal, interest, and penalties fully settled' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
