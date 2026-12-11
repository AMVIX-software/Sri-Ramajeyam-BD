import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsMongoId, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreatePayoutRequestDto {
  @ApiProperty({ example: '675700000000000000000003' })
  @IsMongoId()
  enrollmentId!: string;

  @ApiPropertyOptional({ example: 'Member requested chit payout for family expense' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  requestNotes?: string;
}
