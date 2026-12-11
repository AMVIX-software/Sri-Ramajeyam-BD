import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  FundingSourceStatus,
  FundingSourceType,
} from '@/modules/funding-sources/enums/funding-source.enum';

export class CreateFundingSourceDto {
  @ApiProperty({ example: 'Sri Balaji Finance Trust' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(140)
  name!: string;

  @ApiProperty({ enum: FundingSourceType, example: FundingSourceType.ORGANIZATION })
  @IsEnum(FundingSourceType)
  sourceType!: FundingSourceType;

  @ApiPropertyOptional({ example: '9876543299' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phoneNumber?: string;

  @ApiPropertyOptional({ example: 'accounts@balajitrust.example' })
  @IsOptional()
  @IsEmail()
  @MaxLength(160)
  email?: string;

  @ApiPropertyOptional({ example: 'Anna Nagar, Chennai, Tamil Nadu' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @ApiPropertyOptional({ example: 'External standby lender for group liquidity' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class UpdateFundingSourceDto {
  @ApiPropertyOptional({ example: 'Sri Balaji Finance Trust Updated' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(140)
  name?: string;

  @ApiPropertyOptional({ enum: FundingSourceType })
  @IsOptional()
  @IsEnum(FundingSourceType)
  sourceType?: FundingSourceType;

  @ApiPropertyOptional({ example: '+919876543299' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phoneNumber?: string;

  @ApiPropertyOptional({ example: 'finance@balajitrust.example' })
  @IsOptional()
  @IsEmail()
  @MaxLength(160)
  email?: string;

  @ApiPropertyOptional({ example: 'T Nagar, Chennai, Tamil Nadu' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  address?: string;

  @ApiPropertyOptional({ example: 'Updated contact notes' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class UpdateFundingSourceStatusDto {
  @ApiProperty({ enum: FundingSourceStatus, example: FundingSourceStatus.INACTIVE })
  @IsEnum(FundingSourceStatus)
  status!: FundingSourceStatus;

  @ApiPropertyOptional({ example: 'Temporarily paused for new borrowings' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

export class FundingSourceQueryDto {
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

  @ApiPropertyOptional({ description: 'Search by code, name, or phoneNumber' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: FundingSourceType })
  @IsOptional()
  @IsEnum(FundingSourceType)
  sourceType?: FundingSourceType;

  @ApiPropertyOptional({ enum: FundingSourceStatus })
  @IsOptional()
  @IsEnum(FundingSourceStatus)
  status?: FundingSourceStatus;
}
