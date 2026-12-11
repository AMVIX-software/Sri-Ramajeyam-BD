import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

export class ReversePaymentDto {
  @ApiProperty({
    example: 'Duplicate UPI entry posted in error',
    description: 'Mandatory administrative reason for reversing the confirmed payment',
  })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}
