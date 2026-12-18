import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsInt,
  IsMongoId,
  IsOptional,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export class BulkEnrollmentMemberItemDto {
  @ApiProperty({ example: '675700000000000000000001' })
  @IsMongoId()
  memberId!: string;

  @ApiProperty({ example: 2, minimum: 1, maximum: 50 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  chitCount!: number;

  @ApiProperty({ example: 1, minimum: 1, maximum: 120 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(120)
  joiningMonthNumber!: number;

  @ApiPropertyOptional({ example: '2026-12-09' })
  @IsOptional()
  @IsDateString()
  enrolledAt?: string;
}

export class BulkCreateEnrollmentDto {
  @ApiProperty({
    type: [BulkEnrollmentMemberItemDto],
    description: 'Distinct members and independent chit counts to enroll in this group',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => BulkEnrollmentMemberItemDto)
  members!: BulkEnrollmentMemberItemDto[];
}
