import {
  FundReservationReferenceType,
  FundReservationStatus,
} from '@/modules/fund-reservations/enums/fund-reservation.enum';
import { FundReservationDocument } from '@/modules/fund-reservations/schemas/fund-reservation.schema';

export interface SafeFundReservation {
  id: string;
  reservationCode: string;
  groupId: string;
  enrollmentId: string;
  referenceType: FundReservationReferenceType;
  referenceId: string;
  reservedAmountPaise: number;
  status: FundReservationStatus;
  reservedBy: string;
  reservedAt: Date;
  lastAdjustedBy: string | null;
  lastAdjustedAt: Date | null;
  releasedBy: string | null;
  releasedAt: Date | null;
  releaseReason: string | null;
  consumedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export function toSafeFundReservation(doc: FundReservationDocument): SafeFundReservation {
  return {
    id: doc._id.toString(),
    reservationCode: doc.reservationCode,
    groupId: doc.groupId.toString(),
    enrollmentId: doc.enrollmentId.toString(),
    referenceType: doc.referenceType,
    referenceId: doc.referenceId.toString(),
    reservedAmountPaise: doc.reservedAmountPaise,
    status: doc.status,
    reservedBy: doc.reservedBy.toString(),
    reservedAt: doc.reservedAt,
    lastAdjustedBy: doc.lastAdjustedBy ? doc.lastAdjustedBy.toString() : null,
    lastAdjustedAt: doc.lastAdjustedAt ?? null,
    releasedBy: doc.releasedBy ? doc.releasedBy.toString() : null,
    releasedAt: doc.releasedAt ?? null,
    releaseReason: doc.releaseReason ?? null,
    consumedAt: doc.consumedAt ?? null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}
