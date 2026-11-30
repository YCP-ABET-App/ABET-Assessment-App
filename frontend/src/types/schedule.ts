export interface PiRubric {
  below: string;
  met: string;
  exceeds: string;
}

export interface PerformanceIndicatorDetail {
  dbId: number | null;          // null until saved to the backend
  indicatorNumber: number;      // ind_number in the DB (never reused)
  name: string;                 // display name, positional: "PI 3.2"
  definition: string;
  rubric: PiRubric;
}

export interface OutcomeMapping {
  id: number;                   // outcome NUMBER (what the UI calls "Outcome 3")
  dbId: number | null;          // student_outcome.id; null until saved
  semesterId: number | null;
  evaluation: string | null;
  value: number | null;
  maxIndicatorNumber: number;   // highest ind_number ever used (incl. inactive)
  description: string;
  pis: PerformanceIndicatorDetail[];
}

export interface SelectedPI {
  outcomeId: number;
  outcomeDesc: string;
  piName: string;
  piDefinition: string;
}

/** `year` is an academic year ("2025-2026") or TBD for the TBD column. */
export interface TargetCell {
  outcome: number;
  year: string;
}

// ---- Schedule mappings ----
export const TBD = 'TBD' as const;

/** Only Fall and Spring are evaluated. */
export type RealSemester = 'FALL' | 'SPRING';
export type SemesterSlot = RealSemester | typeof TBD;

export const SEMESTER_OPTIONS: { value: RealSemester; label: string }[] = [
  { value: 'FALL', label: 'Fall' },
  { value: 'SPRING', label: 'Spring' },
];

/*
 * UI-only picker choices. 'BOTH' never reaches the store or backend:
 * it is expanded into two separate entries (Fall + Spring) of the same academic year.
 */
export type SemesterChoice = RealSemester | 'BOTH';
export const SEMESTER_CHOICES: { value: SemesterChoice; label: string }[] = [
  ...SEMESTER_OPTIONS,
  { value: 'BOTH', label: 'Both' },
];

/*
 * One course assessed for one outcome in one year + semester.
 * year === TBD  -> semester === TBD, piNumbers === [] (outcome-level placeholder)
 * otherwise     -> semester is FALL or SPRING, piNumbers has >= 1 entry (1-based index within the outcome)
 */
export interface ScheduleMapping {
  id: string;
  course: string;
  outcome: number;
  year: string;
  semester: SemesterSlot;
  piNumbers: number[];
}

export interface NewMapping {
  course: string;
  outcome: number;
  year: string;
  semester: SemesterSlot;
  piNumbers: number[];
}

export interface BackendScheduleRow {
  course: string;
  academicYear: string | null;
  semester: SemesterSlot;
  outcomeId: number;
  piNumber: number | null;
  outcomeLevel: boolean;
}

export interface ScheduleEntryPayload {
  id?: number;
  semesterId: number;
  courseId: number;
  programId: number;
  indicatorId: number;
}

export interface CourseEntity {
  id: number;
  courseCode: string;
}

export interface SemesterEntity {
  id: number;
  academicYear: number;
  type: string;
}

export interface PerformanceIndicator {
  id: number;
  indNumber: number;
  outcomeId: number;
  description: string;
}

export interface ScheduledCourse {
  code: string;
  semesterType: RealSemester;
  indicatorIds: number[];
}
