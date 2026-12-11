import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsInt, IsMongoId, IsOptional, Max, Min } from 'class-validator';

export class CreateEnrollmentDto {
  @ApiProperty({ example: '675700000000000000000001' })
  @IsMongoId()
  memberId!: string;

  @ApiProperty({ example: '675700000000000000000002' })
  @IsMongoId()
  groupId!: string;

  @ApiPropertyOptional({
    example: 5,
    minimum: 1,
    maximum: 120,
    description:
      '1-based group month in which this chit is joining. Defaults to 1 for DRAFT groups or current group month for ACTIVE groups.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(120)
  joiningMonthNumber?: number;

  @ApiPropertyOptional({ example: '2026-12-09' })
  @IsOptional()
  @IsDateString()
  enrolledAt?: string;
}
