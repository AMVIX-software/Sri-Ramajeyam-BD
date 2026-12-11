import { Injectable } from '@nestjs/common';
import { getCalendarMonthDifference, getTodayIstIsoDate } from '@/common/utils/date.util';

export interface GroupTermClockState {
  todayIstIso: string;
  currentIstMonth: string;
  calendarMonthIndex: number;
  isBeforeStart: boolean;
  isWithinTerm: boolean;
  isTermEnded: boolean;
}

/**
 * Injectable Asia/Kolkata business clock.
 * Defaults to real system time and supports deterministic overrides in automated tests
 * without mutating OS time or database records.
 */
@Injectable()
export class BusinessClockService {
  private overrideDateIso: string | null = null;

  setOverrideDateIso(dateIso: string | null): void {
    if (dateIso !== null && !/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) {
      throw new Error(`Invalid override date "${dateIso}". Expected YYYY-MM-DD.`);
    }
    this.overrideDateIso = dateIso;
  }

  getNow(): Date {
    if (this.overrideDateIso) {
      return new Date(`${this.overrideDateIso}T10:00:00+05:30`);
    }
    return new Date();
  }

  getTodayIstIsoDate(): string {
    if (this.overrideDateIso) {
      return this.overrideDateIso;
    }
    return getTodayIstIsoDate(new Date());
  }

  getCurrentIstYearMonth(): string {
    return this.getTodayIstIsoDate().slice(0, 7);
  }

  resolveGroupTermState(startMonth: string, durationMonths: number): GroupTermClockState {
    const todayIstIso = this.getTodayIstIsoDate();
    const currentIstMonth = todayIstIso.slice(0, 7);
    const calendarMonthIndex = getCalendarMonthDifference(startMonth, currentIstMonth);

    return {
      todayIstIso,
      currentIstMonth,
      calendarMonthIndex,
      isBeforeStart: calendarMonthIndex < 1,
      isWithinTerm: calendarMonthIndex >= 1 && calendarMonthIndex <= durationMonths,
      isTermEnded: calendarMonthIndex > durationMonths,
    };
  }
}
