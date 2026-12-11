import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import { CreateUserDto } from '@/modules/users/dto/create-user.dto';
import { UpdateUserStatusDto } from '@/modules/users/dto/update-user-status.dto';
import { UpdateUserDto } from '@/modules/users/dto/update-user.dto';
import { UserQueryDto } from '@/modules/users/dto/user-query.dto';
import { UserRole } from '@/modules/users/enums/user-role.enum';
import { SafeUser } from '@/modules/users/types/user.types';
import { UsersService } from '@/modules/users/users.service';

@ApiTags('Users')
@ApiBearerAuth('JWT-auth')
@Roles(UserRole.ADMIN)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @ApiOperation({
    summary: 'List users (Admin only)',
    description:
      'Paginated user list with search by name/phone, role filter, status filter, and sorting.',
  })
  @ApiResponse({ status: 200, description: 'Users retrieved successfully' })
  @ApiResponse({ status: 401, description: 'Authentication required' })
  @ApiResponse({ status: 403, description: 'Admin role required' })
  findAll(@Query() query: UserQueryDto): Promise<PaginatedResult<SafeUser>> {
    return this.usersService.findAll(query);
  }

  @Post()
  @ApiOperation({
    summary: 'Create a member user account (Admin only)',
    description:
      'Creates a MEMBER account with a normalized E.164 phone number. Cannot create ADMIN accounts.',
  })
  @ApiResponse({ status: 201, description: 'Member user created successfully' })
  @ApiResponse({ status: 400, description: 'Validation error' })
  @ApiResponse({ status: 409, description: 'Phone number already exists' })
  async create(
    @Body() dto: CreateUserDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeUser }> {
    const user = await this.usersService.createMember(dto, actor.userId);
    return {
      message: 'Member account created successfully',
      data: user,
    };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get user details by ID (Admin only)' })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of user' })
  @ApiResponse({ status: 200, description: 'User retrieved successfully' })
  @ApiResponse({ status: 404, description: 'User not found' })
  async findOne(@Param('id') id: string): Promise<{ message: string; data: SafeUser }> {
    const user = await this.usersService.findById(id);
    return {
      message: 'User retrieved successfully',
      data: user,
    };
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Update user profile details (Admin only)',
    description:
      'Updates only explicitly allowed fields (name, email). Role and password cannot be changed here.',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of user' })
  @ApiResponse({ status: 200, description: 'User updated successfully' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeUser }> {
    const user = await this.usersService.updateProfile(id, dto, actor.userId);
    return {
      message: 'User updated successfully',
      data: user,
    };
  }

  @Patch(':id/status')
  @ApiOperation({
    summary: 'Activate or deactivate user account (Admin only)',
    description:
      'Deactivating revokes all active sessions. Prevents self-deactivation and removing the last active administrator.',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of user' })
  @ApiResponse({ status: 200, description: 'User status updated successfully' })
  async updateStatus(
    @Param('id') id: string,
    @Body() dto: UpdateUserStatusDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeUser }> {
    const user = await this.usersService.updateStatus(id, dto.status, actor.userId);
    return {
      message: 'User status updated successfully',
      data: user,
    };
  }
}
