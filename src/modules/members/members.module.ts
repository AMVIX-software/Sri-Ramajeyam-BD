import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Counter, CounterSchema } from '@/common/schemas/counter.schema';
import { Enrollment, EnrollmentSchema } from '@/modules/enrollments/schemas/enrollment.schema';
import { Group, GroupSchema } from '@/modules/groups/schemas/group.schema';
import { MembersController } from '@/modules/members/members.controller';
import { MembersService } from '@/modules/members/members.service';
import { Member, MemberSchema } from '@/modules/members/schemas/member.schema';
import { UsersModule } from '@/modules/users/users.module';

@Module({
  imports: [
    UsersModule,
    MongooseModule.forFeature([
      { name: Member.name, schema: MemberSchema },
      { name: Enrollment.name, schema: EnrollmentSchema },
      { name: Group.name, schema: GroupSchema },
      { name: Counter.name, schema: CounterSchema },
    ]),
  ],
  controllers: [MembersController],
  providers: [MembersService],
  exports: [MembersService],
})
export class MembersModule {}
