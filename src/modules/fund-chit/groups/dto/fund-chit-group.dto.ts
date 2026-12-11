import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { FundChitGroupStatus } from '@/modules/fund-chit/common/enums/fund-chit.enum';

export class CreateFundChitGroupDto {
  @ApiProperty({ example: 'Sri Ramajeyam Fund Chit 01' })
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(120)
  groupName!: string;

  @ApiPropertyOptional({ example: 'FCG-0001' })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{3,24}$/)
  groupCode?: string;

  @ApiPropertyOptional({ example: 'Permanent Fund Chit group running consecutive terms' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}

export class UpdateFundChitGroupDto {
  @ApiPropertyOptional({ example: 'Sri Ramajeyam Fund Chit 01 (Updated)' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  groupName?: string;

  @ApiPropertyOptional({ example: 'Updated group description' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({ enum: FundChitGroupStatus })
  @IsOptional()
  @IsEnum(FundChitGroupStatus)
  status?: FundChitGroupStatus;
}

export class FundChitGroupQueryDto {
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

  @ApiPropertyOptional({ enum: FundChitGroupStatus })
  @IsOptional()
  @IsEnum(FundChitGroupStatus)
  status?: FundChitGroupStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}
