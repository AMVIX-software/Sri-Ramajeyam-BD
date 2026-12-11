import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsMongoId, IsOptional, Max, Min } from 'class-validator';

export class PreviewLateJoiningDto {
  @ApiProperty({ example: '675700000000000000000002' })
  @IsMongoId()
  groupId!: string;

  @ApiProperty({ example: 5, minimum: 1, maximum: 120 })
  @IsInt()
  @Min(1)
  @Max(120)
  joiningMonthNumber!: number;

  @ApiPropertyOptional({ example: 3, minimum: 1, maximum: 100, default: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  chitCount?: number = 1;
}
