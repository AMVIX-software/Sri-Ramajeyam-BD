import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Roles } from '@/common/decorators/roles.decorator';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import { LedgerQueryDto } from '@/modules/ledger/dto/ledger-query.dto';
import { LedgerService } from '@/modules/ledger/ledger.service';
import { SafeFinancialLedger } from '@/modules/ledger/types/ledger.types';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Ledger')
@ApiBearerAuth('JWT-auth')
@Roles(UserRole.ADMIN)
@Controller('ledger')
export class LedgerController {
  constructor(private readonly ledgerService: LedgerService) {}

  @Get()
  @ApiOperation({
    summary: 'List immutable financial ledger journal transactions (Admin only)',
    description:
      'Every transaction is strictly double-entry balanced (sum of debits === sum of credits). Direct ledger mutation endpoints are intentionally absent.',
  })
  @ApiResponse({ status: 200, description: 'Ledger transactions retrieved successfully' })
  findAll(@Query() query: LedgerQueryDto): Promise<PaginatedResult<SafeFinancialLedger>> {
    return this.ledgerService.findAll(query);
  }

  @Get('groups/:groupId')
  @ApiOperation({ summary: 'List ledger journal transactions for a specific group (Admin only)' })
  @ApiParam({ name: 'groupId', description: 'MongoDB ObjectId of group' })
  @ApiResponse({ status: 200, description: 'Group ledger transactions retrieved successfully' })
  findByGroup(
    @Param('groupId') groupId: string,
    @Query() query: LedgerQueryDto,
  ): Promise<PaginatedResult<SafeFinancialLedger>> {
    return this.ledgerService.findByGroup(groupId, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get single ledger transaction by ID (Admin only)' })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of ledger transaction' })
  @ApiResponse({ status: 200, description: 'Ledger transaction retrieved successfully' })
  async findOne(@Param('id') id: string): Promise<{ message: string; data: SafeFinancialLedger }> {
    const transaction = await this.ledgerService.findById(id);
    return {
      message: 'Ledger transaction retrieved successfully',
      data: transaction,
    };
  }
}
