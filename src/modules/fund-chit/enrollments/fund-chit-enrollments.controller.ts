import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import {
  CreateFundChitEnrollmentDto,
  FundChitEnrollmentQueryDto,
} from '@/modules/fund-chit/enrollments/dto/fund-chit-enrollment.dto';
import {
  FundChitEnrollmentsService,
  SafeFundChitEnrollment,
} from '@/modules/fund-chit/enrollments/fund-chit-enrollments.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Fund Chit — Enrollments')
@ApiBearerAuth('JWT-auth')
@Controller('fund-chit/enrollments')
export class FundChitEnrollmentsController {
  constructor(private readonly enrollmentsService: FundChitEnrollmentsService) {}

  @Post()
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Enroll a member in a Fund Chit term with fixed per-cycle savings amount (Admin only)',
  })
  @ApiResponse({ status: 201, description: 'Fund Chit enrollment created successfully' })
  async create(
    @Body() dto: CreateFundChitEnrollmentDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundChitEnrollment }> {
    const data = await this.enrollmentsService.create(dto, actor.userId);
    return { message: 'Fund Chit enrollment created successfully', data };
  }

  @Get()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'List all Fund Chit enrollments with filters (Admin only)' })
  @ApiResponse({ status: 200, description: 'Fund Chit enrollments retrieved successfully' })
  findAll(
    @Query() query: FundChitEnrollmentQueryDto,
  ): Promise<PaginatedResult<SafeFundChitEnrollment>> {
    return this.enrollmentsService.findAll(query);
  }

  @Get('me')
  @Roles(UserRole.MEMBER, UserRole.ADMIN)
  @ApiOperation({ summary: 'List authenticated member Fund Chit enrollments' })
  @ApiResponse({ status: 200, description: 'My Fund Chit enrollments retrieved successfully' })
  findMine(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: FundChitEnrollmentQueryDto,
  ): Promise<PaginatedResult<SafeFundChitEnrollment>> {
    return this.enrollmentsService.findMine(actor.userId, query);
  }

  @Get(':enrollmentId')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Get Fund Chit enrollment details by ID' })
  @ApiParam({ name: 'enrollmentId', description: 'MongoDB ObjectId of Fund Chit enrollment' })
  @ApiResponse({ status: 200, description: 'Fund Chit enrollment retrieved successfully' })
  async findById(
    @Param('enrollmentId') enrollmentId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeFundChitEnrollment }> {
    const data = await this.enrollmentsService.findById(enrollmentId, actor);
    return { message: 'Fund Chit enrollment retrieved successfully', data };
  }

  @Get(':enrollmentId/obligations')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'List savings installment obligations for a Fund Chit enrollment' })
  @ApiParam({ name: 'enrollmentId', description: 'MongoDB ObjectId of Fund Chit enrollment' })
  @ApiResponse({ status: 200, description: 'Enrollment obligations retrieved successfully' })
  async getObligations(
    @Param('enrollmentId') enrollmentId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: Array<Record<string, unknown>> }> {
    const data = await this.enrollmentsService.getObligations(enrollmentId, actor);
    return { message: 'Enrollment obligations retrieved successfully', data };
  }

  @Get(':enrollmentId/summary')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Get financial summary for a Fund Chit enrollment' })
  @ApiParam({ name: 'enrollmentId', description: 'MongoDB ObjectId of Fund Chit enrollment' })
  @ApiResponse({ status: 200, description: 'Enrollment summary retrieved successfully' })
  async getSummary(
    @Param('enrollmentId') enrollmentId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.enrollmentsService.getSummary(enrollmentId, actor);
    return { message: 'Enrollment summary retrieved successfully', data };
  }

  @Get(':enrollmentId/statement')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Get detailed financial statement for a Fund Chit enrollment' })
  @ApiParam({ name: 'enrollmentId', description: 'MongoDB ObjectId of Fund Chit enrollment' })
  @ApiResponse({ status: 200, description: 'Enrollment statement retrieved successfully' })
  async getStatement(
    @Param('enrollmentId') enrollmentId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: Record<string, unknown> }> {
    const data = await this.enrollmentsService.getStatement(enrollmentId, actor);
    return { message: 'Enrollment statement retrieved successfully', data };
  }
}
