import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import { CreateEnrollmentDto } from '@/modules/enrollments/dto/create-enrollment.dto';
import { EnrollmentQueryDto } from '@/modules/enrollments/dto/enrollment-query.dto';
import { PreviewLateJoiningDto } from '@/modules/enrollments/dto/preview-late-joining.dto';
import { UpdateEnrollmentDto } from '@/modules/enrollments/dto/update-enrollment.dto';
import { EnrollmentsService } from '@/modules/enrollments/enrollments.service';
import { EnrollmentDetailsView } from '@/modules/enrollments/types/enrollment.types';
import { LateEnrollmentCalculationResult } from '@/modules/groups/utils/chit-calculator.util';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Enrollments')
@ApiBearerAuth('JWT-auth')
@Controller('enrollments')
export class EnrollmentsController {
  constructor(private readonly enrollmentsService: EnrollmentsService) {}

  @Post('preview-late-joining')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Preview previous and current month dues for a late enrollment (Admin only)',
    description:
      'Pure calculation preview (no persistent obligations written). Computes previousMonthDuesPaise, currentMonthDuePaise, and totalPayableAllChitsPaise.',
  })
  @ApiResponse({ status: 201, description: 'Late-joining dues preview calculated successfully' })
  async previewLateJoining(
    @Body() dto: PreviewLateJoiningDto,
  ): Promise<{ message: string; data: LateEnrollmentCalculationResult }> {
    const preview = await this.enrollmentsService.previewLateJoining(dto);
    return {
      message: 'Late-enrollment payable preview generated successfully',
      data: preview,
    };
  }

  @Post()
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary:
      'Create an unlimited chit enrollment for a member in a DRAFT or ACTIVE group (Admin only)',
    description:
      'Supports multiple chits per member in the same group and late enrollment during an ACTIVE group term (with auto-numbered enrollmentNumber).',
  })
  @ApiResponse({ status: 201, description: 'Enrollment created successfully' })
  async create(
    @Body() dto: CreateEnrollmentDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: EnrollmentDetailsView }> {
    const enrollment = await this.enrollmentsService.create(dto, actor.userId);
    return {
      message: 'Member chit enrolled successfully',
      data: enrollment,
    };
  }

  @Get()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'List enrollments with filters and pagination (Admin only)' })
  @ApiResponse({ status: 200, description: 'Enrollments retrieved successfully' })
  findAll(@Query() query: EnrollmentQueryDto): Promise<PaginatedResult<EnrollmentDetailsView>> {
    return this.enrollmentsService.findAll(query);
  }

  @Get('me')
  @Roles(UserRole.MEMBER)
  @ApiOperation({
    summary: 'Get authenticated member own chit enrollments across all groups',
  })
  @ApiResponse({ status: 200, description: 'Member enrollments retrieved successfully' })
  async findMine(
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: EnrollmentDetailsView[] }> {
    const enrollments = await this.enrollmentsService.findMyEnrollments(actor.userId);
    return {
      message: 'Your enrollments retrieved successfully',
      data: enrollments,
    };
  }

  @Get(':id')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({
    summary: 'Get enrollment details by ID (Admin or owning Member)',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of enrollment' })
  @ApiResponse({ status: 200, description: 'Enrollment details retrieved successfully' })
  @ApiResponse({ status: 403, description: 'Cannot view another member enrollment' })
  async findOne(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: EnrollmentDetailsView }> {
    const enrollment = await this.enrollmentsService.findById(id, actor);
    return {
      message: 'Enrollment retrieved successfully',
      data: enrollment,
    };
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Update enrollment joiningMonthNumber or enrolledAt while group is DRAFT (Admin only)',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of enrollment' })
  @ApiResponse({ status: 200, description: 'Enrollment updated successfully' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateEnrollmentDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: EnrollmentDetailsView }> {
    const enrollment = await this.enrollmentsService.update(id, dto, actor.userId);
    return {
      message: 'Enrollment updated successfully',
      data: enrollment,
    };
  }

  @Post(':id/cancel')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Cancel a DRAFT group enrollment while preserving record history (Admin only)',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of enrollment' })
  @ApiResponse({ status: 201, description: 'Enrollment cancelled successfully' })
  async cancel(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: EnrollmentDetailsView }> {
    const enrollment = await this.enrollmentsService.cancel(id, actor.userId);
    return {
      message: 'Enrollment cancelled successfully',
      data: enrollment,
    };
  }
}
