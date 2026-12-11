import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class RequestOtpDto {
  @ApiProperty({
    example: '+919000000101',
    description: 'Registered member mobile number (10 digits or E.164 +91XXXXXXXXXX)',
  })
  @IsString()
  @IsNotEmpty()
  phoneNumber!: string;
}
