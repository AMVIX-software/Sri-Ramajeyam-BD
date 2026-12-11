import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsNotEmpty, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

export class UpdatePayoutPriorityDto {
  @ApiProperty({ example: 1, minimum: 1, maximum: 10000 })
  @IsInt()
  @Min(1)
  @Max(10000)
  priorityRank!: number;

  @ApiProperty({ example: 'Administrator reviewed member urgency and prioritized slot' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(500)
  priorityReason!: string;
}
