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
  FundInterestType,
  FundRequestStatus,
} from '@/modules/fund-chit/common/enums/fund-chit.enum';

export class CreateFundRequestDto {
  @ApiProperty({ example: '675700000000000000000030' })
  @IsMongoId()
  enrollmentId!: string;

  @ApiProperty({ example: 5000000, description: 'Requested fund amount in integer paise' })
  @IsInt()
  @Min(100)
  requestedAmountPaise!: number;

  @ApiPropertyOptional({ example: 'Working capital for family business' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  requestedPurpose?: string;
}

export class ProposeFundTermsDto {
  @ApiProperty({ example: 3000000, description: 'Proposed fund principal in integer paise' })
  @IsInt()
  @Min(100)
  proposedAmountPaise!: number;

  @ApiProperty({ enum: FundInterestType, example: FundInterestType.PERCENTAGE })
  @IsEnum(FundInterestType)
  proposedInterestType!: FundInterestType;

  @ApiPropertyOptional({
    example: 100,
    description:
      'Interest rate per collection cycle in basis points (100 = 1%). Required for PERCENTAGE.',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  proposedInterestRateBps?: number;

  @ApiPropertyOptional({
    example: 100000,
    description:
      'Agreed fixed interest per cycle for the full proposed principal in paise. Required for FIXED_AMOUNT.',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  proposedFixedInterestPaise?: number;

  @ApiPropertyOptional({ example: 'Proposed ₹30,000 at 1% per cycle based on available pool cash' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  proposalNotes?: string;
}

export class AcceptFundTermsDto {
  @ApiProperty({ example: 1, description: 'Must match the current proposedTermsVersion' })
  @IsInt()
  @Min(1)
  termsVersion!: number;

  @ApiPropertyOptional({ example: 'Member confirmed acceptance in portal' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  acceptanceEvidence?: string;
}

export class DeclineFundTermsDto {
  @ApiProperty({ example: 'Proposed amount is insufficient for requirement' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class ApproveFundRequestDto {
  @ApiPropertyOptional({
    example: 'Approved with pending savings override due to strong repayment history',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  duesOverrideReason?: string;
}

export class FundRequestReasonDto {
  @ApiProperty({ example: 'Insufficient group liquidity for requested disbursement' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class FundRequestQueryDto {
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

  @ApiPropertyOptional({ enum: FundRequestStatus })
  @IsOptional()
  @IsEnum(FundRequestStatus)
  status?: FundRequestStatus;
}
