import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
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
import { EarlyExitRequestStatus } from '@/modules/fund-chit/common/enums/fund-chit.enum';

export class CreateEarlyExitRequestDto {
  @ApiProperty({ example: '675700000000000000000030' })
  @IsMongoId()
  enrollmentId!: string;

  @ApiProperty({ example: '2027-09-10' })
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  requestDate!: string;

  @ApiProperty({ example: 'Member relocating and requesting early exit settlement' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class PreviewEarlyExitDto {
  @ApiPropertyOptional({
    example: 200000,
    description:
      'Proposed approved early exit interest in paise (capped at completed-period limit)',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  proposedEarlyExitInterestPaise?: number = 0;
}

export class ApproveEarlyExitDto {
  @ApiProperty({
    example: 200000,
    description: 'Admin-approved completed-period interest in paise',
  })
  @IsInt()
  @Min(0)
  approvedEarlyExitInterestPaise!: number;

  @ApiProperty({ example: 'Approved prorated completed-period interest for 10 cycles' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(500)
  interestEligibilityRationale!: string;
}

export class RejectEarlyExitDto {
  @ApiProperty({ example: 'Early exit request rejected pending fund repayment' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class EarlyExitQueryDto {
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

  @ApiPropertyOptional({ enum: EarlyExitRequestStatus })
  @IsOptional()
  @IsEnum(EarlyExitRequestStatus)
  status?: EarlyExitRequestStatus;
}
