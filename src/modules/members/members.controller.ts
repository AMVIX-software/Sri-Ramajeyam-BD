import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import { CreateMemberDto } from '@/modules/members/dto/create-member.dto';
import { EnableMemberLoginDto } from '@/modules/members/dto/enable-member-login.dto';
import { MemberQueryDto } from '@/modules/members/dto/member-query.dto';
import { MemberSearchQueryDto } from '@/modules/members/dto/member-search-query.dto';
import { UpdateMemberStatusDto } from '@/modules/members/dto/update-member-status.dto';
import { UpdateMemberDto } from '@/modules/members/dto/update-member.dto';
import { MemberEnrollmentListItem, MembersService } from '@/modules/members/members.service';
import {
  MemberDetailsView,
  MemberSearchPage,
  SafeMember,
} from '@/modules/members/types/member.types';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Members')
@ApiBearerAuth('JWT-auth')
@Controller('members')
export class MembersController {
  constructor(private readonly membersService: MembersService) {}

  @Post()
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Create a member profile (Admin only)',
    description:
      'Creates a Member financial profile with an auto-generated MEM-XXXX code. Optionally provisions or links a MEMBER login account in a MongoDB transaction.',
  })
  @ApiResponse({ status: 201, description: 'Member created successfully' })
  @ApiResponse({ status: 409, description: 'Mobile number or linked user already exists' })
  async create(
    @Body() dto: CreateMemberDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeMember }> {
    const member = await this.membersService.create(dto, actor.userId);
    return {
      message: 'Member profile created successfully',
      data: member,
    };
  }

  @Get()
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'List members with pagination and filtering (Admin only)',
  })
  @ApiResponse({ status: 200, description: 'Members retrieved successfully' })
  findAll(@Query() query: MemberQueryDto): Promise<PaginatedResult<SafeMember>> {
    return this.membersService.findAll(query);
  }

  @Get('search')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Cursor-paginated, index-backed member search for bulk enrollment selector (Admin only)',
  })
  @ApiResponse({ status: 200, description: 'Matching members page retrieved successfully' })
  async search(
    @Query() query: MemberSearchQueryDto,
  ): Promise<{ message: string; data: MemberSearchPage }> {
    const data = await this.membersService.search(query);
    return {
      message: 'Members retrieved successfully',
      data,
    };
  }

  @Get('me')
  @Roles(UserRole.MEMBER)
  @ApiOperation({
    summary: 'Get authenticated member profile and grouped enrollments',
  })
  @ApiResponse({ status: 200, description: 'Member profile retrieved successfully' })
  @ApiResponse({ status: 404, description: 'No member profile linked to account' })
  async getMe(
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: MemberDetailsView }> {
    const profile = await this.membersService.findMe(actor.userId);
    return {
      message: 'Member profile retrieved successfully',
      data: profile,
    };
  }

  @Get(':id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Get full member details including grouped multi-slot enrollments (Admin only)',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of member' })
  @ApiResponse({ status: 200, description: 'Member details retrieved successfully' })
  async findOne(@Param('id') id: string): Promise<{ message: string; data: MemberDetailsView }> {
    const member = await this.membersService.findById(id);
    return {
      message: 'Member retrieved successfully',
      data: member,
    };
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Update member profile details (Admin only)' })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of member' })
  @ApiResponse({ status: 200, description: 'Member updated successfully' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateMemberDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeMember }> {
    const member = await this.membersService.update(id, dto, actor.userId);
    return {
      message: 'Member updated successfully',
      data: member,
    };
  }

  @Patch(':id/status')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Activate or deactivate member profile (Admin only)',
    description:
      'Blocks deactivation if the member holds active or completed enrollments. Deactivating a member also disables linked login sessions.',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of member' })
  @ApiResponse({ status: 200, description: 'Member status updated successfully' })
  async updateStatus(
    @Param('id') id: string,
    @Body() dto: UpdateMemberStatusDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeMember }> {
    const member = await this.membersService.updateStatus(id, dto.status, actor.userId);
    return {
      message: 'Member status updated successfully',
      data: member,
    };
  }

  @Post(':id/enable-login')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Provision or re-enable login account for a member (Admin only)' })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of member' })
  @ApiResponse({ status: 201, description: 'Member login enabled successfully' })
  async enableLogin(
    @Param('id') id: string,
    @Body() dto: EnableMemberLoginDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeMember }> {
    const member = await this.membersService.enableLogin(id, dto, actor.userId);
    return {
      message: 'Member login enabled successfully',
      data: member,
    };
  }

  @Post(':id/disable-login')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Disable member login and revoke active sessions (Admin only)',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of member' })
  @ApiResponse({ status: 201, description: 'Member login disabled successfully' })
  async disableLogin(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeMember }> {
    const member = await this.membersService.disableLogin(id, actor.userId);
    return {
      message: 'Member login disabled successfully',
      data: member,
    };
  }

  @Get(':id/enrollments')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'List all enrollments belonging to a member (Admin only)' })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of member' })
  @ApiResponse({ status: 200, description: 'Member enrollments retrieved successfully' })
  async findEnrollments(
    @Param('id') id: string,
  ): Promise<{ message: string; data: MemberEnrollmentListItem[] }> {
    const enrollments = await this.membersService.findEnrollmentsByMemberId(id);
    return {
      message: 'Member enrollments retrieved successfully',
      data: enrollments,
    };
  }
}
