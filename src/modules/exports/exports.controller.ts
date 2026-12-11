import { Throttle } from '@nestjs/throttler';
import { Controller, Get, Param, Query, Res, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import { ReportExportQueryDto } from '@/modules/exports/dto/export-query.dto';
import { ExportResult, ExportsService } from '@/modules/exports/exports.service';
import { StatementExportQueryDto } from '@/modules/statements/dto/statement-query.dto';
import { UserRole } from '@/modules/users/enums/user-role.enum';

function sendExportStream(res: Response, result: ExportResult): StreamableFile {
  res.setHeader('Content-Type', result.contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  return new StreamableFile(result.buffer);
}

@ApiTags('Exports')
@ApiBearerAuth('JWT-auth')
// PDF/XLSX/CSV generation is CPU/memory heavy: stricter per-client limit than the global default.
@Throttle({ default: { limit: 20, ttl: 60_000 } })
@Controller()
export class ExportsController {
  constructor(private readonly exportsService: ExportsService) {}

  @Get('statements/me/export')
  @Roles(UserRole.MEMBER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Export authenticated member consolidated statement (pdf|xlsx|csv)' })
  async exportMyStatement(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: StatementExportQueryDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const result = await this.exportsService.exportMyStatement(actor, query);
    return sendExportStream(res, result);
  }

  @Get('statements/members/:memberId/export')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Export member statement (Admin only)' })
  @ApiParam({ name: 'memberId', description: 'Member ObjectId' })
  async exportMemberStatement(
    @Param('memberId') memberId: string,
    @Query() query: StatementExportQueryDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const result = await this.exportsService.exportMemberStatement(memberId, query);
    return sendExportStream(res, result);
  }

  @Get('statements/enrollments/:enrollmentId/export')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Export enrollment statement (Admin or owning Member)' })
  @ApiParam({ name: 'enrollmentId', description: 'Enrollment ObjectId' })
  async exportEnrollmentStatement(
    @Param('enrollmentId') enrollmentId: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: StatementExportQueryDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const result = await this.exportsService.exportEnrollmentStatement(enrollmentId, actor, query);
    return sendExportStream(res, result);
  }

  @Get('statements/groups/:groupId/export')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Export group statement (Admin only)' })
  @ApiParam({ name: 'groupId', description: 'Group ObjectId' })
  async exportGroupStatement(
    @Param('groupId') groupId: string,
    @Query() query: StatementExportQueryDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const result = await this.exportsService.exportGroupStatement(groupId, query);
    return sendExportStream(res, result);
  }

  @Get('statements/terms/:termId/export')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Export Fund Chit term statement (Admin only)' })
  @ApiParam({ name: 'termId', description: 'Term ObjectId' })
  async exportTermStatement(
    @Param('termId') termId: string,
    @Query() query: StatementExportQueryDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const result = await this.exportsService.exportTermStatement(termId, query);
    return sendExportStream(res, result);
  }

  @Get('reports/reconciliation/export')
  @ApiTags('Reconciliation')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Export financial reconciliation report (pdf|xlsx|csv) (Admin only)' })
  async exportReconciliationReport(
    @Query() query: ReportExportQueryDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const result = await this.exportsService.exportReport('reconciliation', query);
    return sendExportStream(res, result);
  }

  @Get('reports/:reportType/export')
  @Roles(UserRole.ADMIN)
  @ApiOperation({
    summary: 'Export an allowlisted report as PDF, Excel (.xlsx), or UTF-8 CSV (Admin only)',
  })
  @ApiParam({ name: 'reportType', description: 'Allowlisted report type identifier' })
  async exportReport(
    @Param('reportType') reportType: string,
    @Query() query: ReportExportQueryDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const result = await this.exportsService.exportReport(reportType, query);
    return sendExportStream(res, result);
  }
}
