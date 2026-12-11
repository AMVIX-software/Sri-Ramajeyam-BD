import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import { ReportEnvelope } from '@/modules/reports/types/report-metadata.types';
import { StatementQueryDto } from '@/modules/statements/dto/statement-query.dto';
import { StatementsService } from '@/modules/statements/statements.service';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Statements')
@ApiBearerAuth('JWT-auth')
@Controller('statements')
export class StatementsController {
  constructor(private readonly statementsService: StatementsService) {}

  @Get('me')
  @Roles(UserRole.MEMBER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Get consolidated financial statement for authenticated member' })
  async getMyStatement(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: StatementQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.statementsService.getMyStatement(actor, query);
    return { message: 'Member statement retrieved successfully', data };
  }

  @Get('me/enrollments/:enrollmentId')
  @Roles(UserRole.MEMBER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Get individual enrollment statement for authenticated member' })
  @ApiParam({ name: 'enrollmentId', description: 'Enrollment ObjectId' })
  async getMyEnrollmentStatement(
    @Param('enrollmentId') enrollmentId: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: StatementQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.statementsService.getEnrollmentStatement(enrollmentId, actor, query);
    return { message: 'Enrollment statement retrieved successfully', data };
  }

  @Get('members/:memberId')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Get consolidated statement for a member (Admin only)' })
  @ApiParam({ name: 'memberId', description: 'Member ObjectId' })
  async getMemberStatement(
    @Param('memberId') memberId: string,
    @Query() query: StatementQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.statementsService.getMemberStatement(memberId, query);
    return { message: 'Member statement retrieved successfully', data };
  }

  @Get('enrollments/:enrollmentId')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({
    summary: 'Get individual enrollment statement (Admin or owning Member)',
  })
  @ApiParam({ name: 'enrollmentId', description: 'Enrollment ObjectId' })
  async getEnrollmentStatement(
    @Param('enrollmentId') enrollmentId: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: StatementQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.statementsService.getEnrollmentStatement(enrollmentId, actor, query);
    return { message: 'Enrollment statement retrieved successfully', data };
  }

  @Get('groups/:groupId')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Get group financial statement (Admin only)' })
  @ApiParam({ name: 'groupId', description: 'Group ObjectId' })
  async getGroupStatement(
    @Param('groupId') groupId: string,
    @Query() query: StatementQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.statementsService.getGroupStatement(groupId, query);
    return { message: 'Group statement retrieved successfully', data };
  }

  @Get('terms/:termId')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Get Fund Chit term financial statement (Admin only)' })
  @ApiParam({ name: 'termId', description: 'Fund Chit Term ObjectId' })
  async getTermStatement(
    @Param('termId') termId: string,
    @Query() query: StatementQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.statementsService.getTermStatement(termId, query);
    return { message: 'Term statement retrieved successfully', data };
  }

  @Get('funding-sources/:fundingSourceId')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Get external funding source statement (Admin only)' })
  @ApiParam({ name: 'fundingSourceId', description: 'Funding Source ObjectId' })
  async getFundingSourceStatement(
    @Param('fundingSourceId') fundingSourceId: string,
    @Query() query: StatementQueryDto,
  ): Promise<{ message: string; data: ReportEnvelope }> {
    const data = await this.statementsService.getFundingSourceStatement(fundingSourceId, query);
    return { message: 'Funding source statement retrieved successfully', data };
  }
}
