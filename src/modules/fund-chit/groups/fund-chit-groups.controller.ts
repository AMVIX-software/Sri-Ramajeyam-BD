import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import {
  CreateFundChitGroupDto,
  FundChitGroupQueryDto,
  UpdateFundChitGroupDto,
} from '@/modules/fund-chit/groups/dto/fund-chit-group.dto';
import {
  FundChitGroupsService,
  SafeFundChitGroup,
} from '@/modules/fund-chit/groups/fund-chit-groups.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Fund Chit — Groups')
@ApiBearerAuth('JWT-auth')
@Controller('fund-chit/groups')
export class FundChitGroupsController {
  constructor(private readonly groupsService: FundChitGroupsService) {}

  @Post()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Create permanent Fund Chit group identity (Admin only)' })
  @ApiResponse({ status: 201, description: 'Fund Chit group created successfully' })
  async create(
    @Body() dto: CreateFundChitGroupDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundChitGroup }> {
    const data = await this.groupsService.create(dto, actor.userId);
    return { message: 'Fund Chit group created successfully', data };
  }

  @Get()
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'List Fund Chit groups (Admin: all, Member: enrolled groups only)' })
  @ApiResponse({ status: 200, description: 'Fund Chit groups retrieved successfully' })
  findAll(
    @Query() query: FundChitGroupQueryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<PaginatedResult<SafeFundChitGroup>> {
    return this.groupsService.findAll(query, actor);
  }

  @Get(':groupId')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Get Fund Chit group details by ID' })
  @ApiParam({ name: 'groupId', description: 'MongoDB ObjectId of Fund Chit group' })
  @ApiResponse({ status: 200, description: 'Fund Chit group retrieved successfully' })
  async findOne(
    @Param('groupId') groupId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundChitGroup }> {
    const data = await this.groupsService.findById(groupId, actor);
    return { message: 'Fund Chit group retrieved successfully', data };
  }

  @Patch(':groupId')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Update Fund Chit group metadata or status (Admin only)' })
  @ApiParam({ name: 'groupId', description: 'MongoDB ObjectId of Fund Chit group' })
  @ApiResponse({ status: 200, description: 'Fund Chit group updated successfully' })
  async update(
    @Param('groupId') groupId: string,
    @Body() dto: UpdateFundChitGroupDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundChitGroup }> {
    const data = await this.groupsService.update(groupId, dto, actor.userId);
    return { message: 'Fund Chit group updated successfully', data };
  }
}
