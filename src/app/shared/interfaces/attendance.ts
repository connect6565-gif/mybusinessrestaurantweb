// Time attendance (api/tasetup, api/tapunches, api/taclock, api/hrattendance/process). Times are 'HH:mm';
// dates 'yyyy-MM-dd' (with a time part from the API).

export interface TaShift {
  shiftId: number;
  code: string | null;
  nameEn: string | null;
  nameAr: string | null;
  name?: string | null;
  startTime: string | null;
  endTime: string | null;           // at or before the start: ends the next day
  breakMinutes: number;
  lateGraceMinutes: number;
  earlyGraceMinutes: number;
  overtimeMinMinutes: number;
  daysOff: string;                  // ISO days: '5,6' = Friday, Saturday
  isActive: boolean;
  isDefault?: boolean;
  used?: number;
}

export interface TaScheduleRow {
  employeeId: number;
  employeeCode: string;
  employeeName: string | null;
  departmentName: string | null;
  deviceUserId: string | null;
  assignmentId: number | null;
  fromDate: string | null;
  toDate: string | null;
  shiftId: number | null;
  shiftCode: string | null;
  shiftName: string | null;
  startTime: string | null;
  endTime: string | null;
  isDefault: boolean;
}

export interface TaScheduleHistory {
  assignmentId: number;
  shiftId: number;
  shiftCode: string | null;
  shiftName: string | null;
  fromDate: string;
  toDate: string | null;
  createdByName: string | null;
  createdAt: string | null;
}

export interface TaHoliday {
  holidayId: number;
  nameEn: string | null;
  nameAr: string | null;
  name?: string | null;
  fromDate: string | null;
  toDate: string | null;
  days?: number;
}

export type TaPunchSource = 'MANUAL' | 'DEVICE' | 'WEB';

export interface TaPunch {
  punchId: number;
  employeeId: number;
  employeeCode: string | null;
  employeeName: string | null;
  departmentName: string | null;
  punchTime: string;
  source: TaPunchSource;
  direction: 'I' | 'O' | null;
  deviceCode: string | null;
  notes: string | null;
  createdByName: string | null;
  createdAt: string | null;
}

export interface TaPunchSearch {
  dateFrom: string;
  dateTo: string;
  employeeId?: number | null;
  departmentId?: number | null;
  source?: TaPunchSource | null;
}

export interface TaPunchAdd {
  employeeId: number;
  punchTime: string;                // yyyy-MM-ddTHH:mm
  direction: 'I' | 'O' | null;
  notes: string | null;
}

export interface TaImportRow {
  line: number;
  code: string | null;
  punchTime: string | null;
  direction: 'I' | 'O' | null;
  employeeId: number | null;
  employeeName: string | null;
  problem: 'unknownEmployee' | 'badTime' | 'future' | null;
}

export interface TaProcessResult {
  dateFrom: string;
  dateTo: string;
  present: number;
  late: number;
  absent: number;
  daysOff: number;
  onLeave: number;
  missingPunch: number;
  keptManual: number;
  locked: number;
  noShift: number;
}

export interface TaImportCheck {
  rows: number;
  matched: number;
  problems: number;
  firstPunch: string | null;
  lastPunch: string | null;
  employees: number;
  unknownCodes: string[];
  columns: string[];
  sample: TaImportRow[];
  result: { inserted: number; skipped: number; firstPunch: string | null; lastPunch: string | null } | null;
  processed: TaProcessResult | null;
}

export interface TaProcess {
  dateFrom: string;
  dateTo: string;
  departmentId: number | null;
  employeeId: number | null;
  overwrite: boolean;
}

export interface TaClock {
  linked: boolean;
  employeeId: number | null;
  employeeCode: string | null;
  employeeName: string | null;
  shiftName: string | null;
  startTime: string | null;
  endTime: string | null;
  serverTime: string;
  punches: TaPunch[];
  geofences: TaGeofence[];   // where the employee may clock in; none: anywhere
}

export interface TaGeofence {
  locationId: number;
  locationName: string | null;
  latitude: number;
  longitude: number;
  radiusM: number;
}

// The browser's position sent with a punch (needed to clock in inside a geofence)
export interface TaPosition {
  latitude: number;
  longitude: number;
  accuracyM: number | null;
}
