import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Counter, CounterSchema } from '@/common/schemas/counter.schema';
import { AuditModule } from '@/modules/audit/audit.module';
import {
  FundChitTerm,
  FundChitTermSchema,
} from '@/modules/fund-chit/terms/schemas/fund-chit-term.schema';
import { Member, MemberSchema } from '@/modules/members/schemas/member.schema';
import { ReceiptsController } from '@/modules/receipts/receipts.controller';
import { ReceiptsService } from '@/modules/receipts/receipts.service';
import { Receipt, ReceiptSchema } from '@/modules/receipts/schemas/receipt.schema';
import { ReceiptDocumentService } from '@/modules/receipts/services/receipt-document.service';
import { ReportingFoundationModule } from '@/modules/reports/reporting-foundation.module';
import { SettingsModule } from '@/modules/settings/settings.module';
import { User, UserSchema } from '@/modules/users/schemas/user.schema';

@Module({
  imports: [
    AuditModule,
    ReportingFoundationModule,
    SettingsModule,
    MongooseModule.forFeature([
      { name: Receipt.name, schema: ReceiptSchema },
      { name: Member.name, schema: MemberSchema },
      { name: Counter.name, schema: CounterSchema },
      { name: User.name, schema: UserSchema },
      { name: FundChitTerm.name, schema: FundChitTermSchema },
    ]),
  ],
  controllers: [ReceiptsController],
  providers: [ReceiptsService, ReceiptDocumentService],
  exports: [ReceiptsService, ReceiptDocumentService],
})
export class ReceiptsModule {}
