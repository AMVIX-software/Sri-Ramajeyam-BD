import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsMongoId,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class CreateBatchPayoutRequestsDto {
  @ApiProperty({ example: '675700000000000000000001' })
  @IsMongoId()
  groupId!: string;

  @ApiProperty({ example: '675700000000000000000002' })
  @IsMongoId()
  memberId!: string;

  @ApiProperty({
    type: [String],
    example: ['675700000000000000000003', '675700000000000000000004'],
    description: 'Explicit list of eligible enrollment IDs (1–25 unique items)',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(25)
  @ArrayUnique()
  @IsMongoId({ each: true })
  enrollmentIds!: string[];

  @ApiPropertyOptional({ example: 'Member requested payouts for 2 selected chits' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  requestNotes?: string;
}
