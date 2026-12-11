import { Throttle } from '@nestjs/throttler';
import { Controller, Get, Param, Query, Res, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { Roles } from '@/common/decorators/roles.decorator';
import { PaginatedResult } from '@/common/interceptors/response.interceptor';
import { AuthenticatedUser } from '@/common/types/authenticated-user.types';
import { ReceiptDocumentQueryDto } from '@/modules/receipts/dto/receipt-document-query.dto';
import { ReceiptQueryDto } from '@/modules/receipts/dto/receipt-query.dto';
import { ReceiptsService, SafeReceipt } from '@/modules/receipts/receipts.service';
import { ReceiptDocumentService } from '@/modules/receipts/services/receipt-document.service';
import { buildSafeDownloadFilename } from '@/modules/reports/utils/reporting.util';
import { UserRole } from '@/modules/users/enums/user-role.enum';

@ApiTags('Receipts')
@ApiBearerAuth('JWT-auth')
@Controller('receipts')
export class ReceiptsController {
  constructor(
    private readonly receiptsService: ReceiptsService,
    private readonly receiptDocumentService: ReceiptDocumentService,
  ) {}

  @Get()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'List payment receipts with filters and pagination (Admin only)' })
  @ApiResponse({ status: 200, description: 'Receipts retrieved successfully' })
  findAll(@Query() query: ReceiptQueryDto): Promise<PaginatedResult<SafeReceipt>> {
    return this.receiptsService.findAll(query);
  }

  @Get('me')
  @Roles(UserRole.MEMBER)
  @ApiOperation({ summary: 'List authenticated member own payment receipts' })
  @ApiResponse({ status: 200, description: 'Member receipts retrieved successfully' })
  findMine(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: ReceiptQueryDto,
  ): Promise<PaginatedResult<SafeReceipt>> {
    return this.receiptsService.findMine(actor.userId, query);
  }

  @Get(':id/pdf')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({
    summary: 'Download print-friendly receipt/voucher PDF (Admin or owning Member)',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of receipt' })
  @ApiResponse({ status: 200, description: 'Receipt PDF generated successfully' })
  async downloadPdf(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: ReceiptDocumentQueryDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { buffer, receipt } = await this.receiptDocumentService.renderReceiptPdf(
      id,
      actor,
      query,
    );
    const filename = buildSafeDownloadFilename(`receipt-${receipt.receiptNumber}`, 'pdf');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    return new StreamableFile(buffer);
  }

  @Get(':id/print')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({
    summary: 'Render secure print-ready receipt/voucher HTML (Admin or owning Member)',
  })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of receipt' })
  @ApiResponse({ status: 200, description: 'Printable receipt document rendered successfully' })
  async getPrintDocument(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: ReceiptDocumentQueryDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { html } = await this.receiptDocumentService.renderReceiptHtml(id, actor, query);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'private, no-store');
    return new StreamableFile(Buffer.from(html, 'utf-8'));
  }

  @Get(':id')
  @Roles(UserRole.ADMIN, UserRole.MEMBER)
  @ApiOperation({ summary: 'Get payment receipt JSON snapshot by ID (Admin or owning Member)' })
  @ApiParam({ name: 'id', description: 'MongoDB ObjectId of receipt' })
  @ApiResponse({ status: 200, description: 'Receipt retrieved successfully' })
  async findOne(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<{ message: string; data: SafeReceipt }> {
    const receipt = await this.receiptsService.findById(id, actor);
    return {
      message: 'Receipt retrieved successfully',
      data: receipt,
    };
  }
}
