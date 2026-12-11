import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class LoginDto {
  @ApiProperty({
    example: '+919000000001',
    description: 'Registered mobile number (10 digits or E.164 +91XXXXXXXXXX)',
  })
  @IsString()
  @IsNotEmpty()
  phoneNumber!: string;

  @ApiProperty({
    example: 'ExampleStrongPassword123',
    description: 'Account password',
  })
  @IsString()
  @IsNotEmpty()
  password!: string;
}
