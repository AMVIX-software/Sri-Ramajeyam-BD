export enum GroupType {
  FIXED_CHIT = 'FIXED_CHIT',
  FUND_CHIT = 'FUND_CHIT',
  ELA_CHIT = 'ELA_CHIT',
  /** @deprecated Legacy Phase 3 alias; use FUND_CHIT for Phase 7+. */
  AMAVASAI_SAVINGS = 'AMAVASAI_SAVINGS',
}

export enum ElaCollectionFrequency {
  MONTHLY = 'MONTHLY',
  BIWEEKLY = 'BIWEEKLY',
  WEEKLY = 'WEEKLY',
  CUSTOM = 'CUSTOM',
}

export enum ElaScheduleMode {
  MANUAL = 'MANUAL',
  TEMPLATE = 'TEMPLATE',
  CSV = 'CSV',
}
