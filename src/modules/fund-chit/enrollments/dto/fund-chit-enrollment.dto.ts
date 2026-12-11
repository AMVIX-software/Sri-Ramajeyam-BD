import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsMongoId,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { FundChitEnrollmentStatus } from '@/modules/fund-chit/common/enums/fund-chit.enum';

export class CreateFundChitEnrollmentDto {
  @ApiProperty({ example: '675700000000000000000010' })
  @IsMongoId()
  memberId!: string;

  @ApiProperty({ example: '675700000000000000000020' })
  @IsMongoId()
  termId!: string;

  @ApiProperty({
    example: 400000,
    description: 'Fixed savings amount per collection cycle in integer paise (₹4,000 = 400000)',
  })
  @IsInt()
  @Min(100)
  savingsAmountPaise!: number;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  joiningCycleNumber?: number = 1;

  @ApiPropertyOptional({
    description:
      'Optional previous term enrollmentId when renewing a member; verified to be settled first',
  })
  @IsOptional()
  @IsMongoId()
  renewFromEnrollmentId?: string;
}

export class FundChitEnrollmentQueryDto {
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
  memberId?: string;

  @ApiPropertyOptional({ enum: FundChitEnrollmentStatus })
  @IsOptional()
  @IsEnum(FundChitEnrollmentStatus)
  status?: FundChitEnrollmentStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}
