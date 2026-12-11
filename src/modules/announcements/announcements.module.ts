import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Counter, CounterSchema } from '@/common/schemas/counter.schema';
import { AnnouncementsController } from '@/modules/announcements/announcements.controller';
import { AnnouncementsService } from '@/modules/announcements/announcements.service';
import {
  Announcement,
  AnnouncementSchema,
} from '@/modules/announcements/schemas/announcement.schema';
import { AuditModule } from '@/modules/audit/audit.module';
import { Enrollment, EnrollmentSchema } from '@/modules/enrollments/schemas/enrollment.schema';
import {
  FundChitEnrollment,
  FundChitEnrollmentSchema,
} from '@/modules/fund-chit/enrollments/schemas/fund-chit-enrollment.schema';
import {
  FundChitGroup,
  FundChitGroupSchema,
} from '@/modules/fund-chit/groups/schemas/fund-chit-group.schema';
import { Group, GroupSchema } from '@/modules/groups/schemas/group.schema';
import { Member, MemberSchema } from '@/modules/members/schemas/member.schema';

@Module({
  imports: [
    AuditModule,
    MongooseModule.forFeature([
      { name: Announcement.name, schema: AnnouncementSchema },
      { name: Counter.name, schema: CounterSchema },
      { name: Group.name, schema: GroupSchema },
      { name: FundChitGroup.name, schema: FundChitGroupSchema },
      { name: Member.name, schema: MemberSchema },
      { name: Enrollment.name, schema: EnrollmentSchema },
      { name: FundChitEnrollment.name, schema: FundChitEnrollmentSchema },
    ]),
  ],
  controllers: [AnnouncementsController],
  providers: [AnnouncementsService],
})
export class AnnouncementsModule {}
