import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Roles } from '@/common/decorators/roles.decorator';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import { AuditService, SafeAuditLog } from '@/modules/audit/audit.service';
import { AuditQueryDto } from '@/modules/audit/dto/audit-query.dto';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Audit')
@ApiBearerAuth('JWT-auth')
@Roles(UserRole.ADMIN)
@Controller('audit-logs')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  @ApiOperation({
    summary: 'List immutable financial audit logs (Admin only)',
    description:
      'Audit logs are append-only and track obligation generation, payment creation, reversals, receipts, and ledger postings.',
  })
  @ApiResponse({ status: 200, description: 'Audit logs retrieved successfully' })
  findAll(@Query() query: AuditQueryDto): Promise<PaginatedResult<SafeAuditLog>> {
    return this.auditService.findAll(query);
  }
}
