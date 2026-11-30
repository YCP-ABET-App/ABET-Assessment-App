// src/api/scheduleApi.ts  (delete the old src/api/httpClient.ts — it has no JWT interceptor)
import api from '@/api';

export type ScheduleSemesterType = 'FALL' | 'SPRING' | 'TBD';

/* Mirrors ScheduleRowDTO. academicYear is the START year ("2025-2026" -> 2025). */
export interface ScheduleRow {
  courseId: number;
  semesterType: ScheduleSemesterType;
  academicYear: number | null;   // null for TBD
  indicatorId: number | null;    // null for TBD
  outcomeId: number | null;      // only for TBD
}

export interface ScheduleSaveResult {
  created: number;
  deactivated: number;
  unchanged: number;
}

export interface PiPayload {
  description: string;
  indicatorNumber: number;
  studentOutcomeId: number;
  programId: number;
  metRubric: string;
  belowRubric: string;
  exceedsRubric: string;
  isActive?: boolean;
}

export interface OutcomePayload {
  number: number;
  description: string;
  evaluation: string | null;
  value: number | null;
  semesterId: number | null;
  programId: number;
  active: boolean;
}

export interface CoursePayload {
  courseCode: string;
  courseName: string;
  courseDescription: string;
  isActive: boolean;
}

// Responses are ApiResponse<T>: payload is res.data.data; errors are res.data.message.
export const scheduleApi = {
  loadSchedule: (programId: number) =>
    api.get(`/schedule-entry/program/${programId}/schedule`).then(r => (r.data.data ?? []) as ScheduleRow[]),

  saveSchedule: (programId: number, entries: ScheduleRow[], confirmCurrent = false) =>
    api.put(`/schedule-entry/program/${programId}/schedule`, { entries, confirmCurrent })
      .then(r => r.data.data as ScheduleSaveResult),

  getSemesters: () =>
    api.get('/semesters').then(r => (r.data.data ?? []) as any[]),

  getCourses: () =>
    api.get('/courses/searchCourse', { params: { isActive: true } }).then(r => (r.data.data ?? []) as any[]),

  createCourse: (body: CoursePayload) =>
    api.post('/courses', body).then(r => r.data.data as any),

  getOutcomesWithIndicators: (programId: number) =>
    api.get(`/outcome/program/${programId}/with-indicators`).then(r => (r.data.data ?? []) as any[]),

  // NOTE: the backend overwrites every field it receives, so always send the full object.
  createOutcome: (body: OutcomePayload) => api.post('/outcome', body).then(r => r.data.data as any),
  updateOutcome: (id: number, body: OutcomePayload) => api.put(`/outcome/${id}`, body).then(r => r.data.data as any),

  createIndicator: (body: PiPayload) => api.post('/performance-indicators', body).then(r => r.data.data as any),
  updateIndicator: (id: number, body: PiPayload) =>
    api.put(`/performance-indicators/${id}`, body).then(r => r.data.data as any),
};

export function apiErrorMessage(err: any, fallback = 'Something went wrong'): string {
  return err?.response?.data?.message ?? err?.message ?? fallback;
}
