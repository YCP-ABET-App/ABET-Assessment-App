import { ref, computed } from 'vue';
import type { Ref, ComputedRef } from 'vue';
import api from '@/api';

// ==============================
// INTERFACES
// ==============================

// A single measure attached to an indicator for a specific course
export interface IndicatorMeasure {
  measureId: number;
  courseIndicatorId?: number;
  scheduleEntryId: number;
  courseCode: string;
  description: string;

  studentsMet: number;
  studentsExceeded: number;
  studentsBelow: number;

  met: number;
  exceeded: number;
  below: number;

  metPercentage: number;
  status: string;
  note?: string;
  recommendedAction?: string | null;
}


// A performance indicator + course pairing in the summary report
export interface IndicatorData {
  id: number;
  indicatorNumber: string;                  // e.g., "3.1"
  indicatorDescription?: string;
  courseCode: string;
  studentCount?: number;                    // Students in the course (all program sections combined)
  measures: IndicatorMeasure[];
}

// Outcome with nested indicator data
export interface OutcomeData {
  outcomeNumber: number;
  outcomeDescription: string;
  overallStatus: string;
  indicators: IndicatorData[];
  recommendedActions: string[];
}

// Final report root object
export interface SummaryReportData {
  semesterId: number;
  semesterName: string;
  academicYear: string;
  periodHeading: string;
  generatedDate: string;
  generatedBy: string[];
  outcomes: OutcomeData[];
}

interface SummaryReportProps {
  programId: number | Ref<number> | ComputedRef<number>;
  semesterId:
    | number
    | Ref<number | null>
    | ComputedRef<number | null>
    | null
    | undefined;
}

// ==============================
// COMPOSABLE
// ==============================

export function useSummaryReportData(props: SummaryReportProps) {
  const loading = ref(false);
  const error = ref<string | null>(null);
  const reportData = ref<SummaryReportData | null>(null);

  // Normalized props – always numbers
  const programId = computed(() =>
    typeof props.programId === 'number'
      ? props.programId
      : (props.programId as Ref<number>).value
  );

  const semesterId = computed(() => {
    if (typeof props.semesterId === 'number') return props.semesterId;
    if (!props.semesterId) return null;
    return (props.semesterId as Ref<number | null>).value;
  });

  // ==============================
  // UTILITY FUNCTIONS
  // ==============================

  function calculateMetPercentage(met: number, exceeded: number, below: number): number {
    const total = met + exceeded + below;
    if (total === 0) return 0;
    return Math.round(((met + exceeded) / total) * 1000) / 10; // 1 decimal place
  }

  function determineStatus(percentage: number): string {
    if (percentage >= 80) return 'Met comfortably';
    if (percentage >= 70) return 'Met';
    if (percentage >= 65) return 'Barely not met';
    return 'Not met';
  }

  function determineOutcomeStatus(indicators: IndicatorData[]): string {
    const allMeasures = indicators.flatMap(i => i.measures);
    if (allMeasures.length === 0) return 'No Data';

    const metCount = allMeasures.filter(
      m => m.status === 'Met comfortably' || m.status === 'Met'
    ).length;

    const percentage = (metCount / allMeasures.length) * 100;

    if (percentage >= 80) return 'MET';
    if (percentage >= 50) return 'Partially Met';
    return 'Not Met';
  }

  function refreshMeasureStats(measure: IndicatorMeasure) {
    const pct = calculateMetPercentage(measure.met, measure.exceeded, measure.below);
    measure.metPercentage = pct;
    measure.status = determineStatus(pct);
    measure.studentsMet = measure.met;
    measure.studentsExceeded = measure.exceeded;
    measure.studentsBelow = measure.below;
  }

  function mergeReports(parts: SummaryReportData[]): SummaryReportData {
    const first = parts[0];
    const last = parts[parts.length - 1];
    const outcomesByNumber = new Map<number, OutcomeData>();

    for (const part of parts) {
      for (const outcome of part.outcomes) {
        const existing = outcomesByNumber.get(outcome.outcomeNumber);
        if (!existing) {
          outcomesByNumber.set(outcome.outcomeNumber, JSON.parse(JSON.stringify(outcome)));
          continue;
        }

        existing.recommendedActions = [...new Set([
          ...existing.recommendedActions,
          ...outcome.recommendedActions
        ])];

        for (const indicator of outcome.indicators) {
          const match = existing.indicators.find(
            (item) => item.id === indicator.id && item.courseCode === indicator.courseCode
          );
          if (!match) {
            existing.indicators.push(JSON.parse(JSON.stringify(indicator)));
            continue;
          }

          for (const measure of indicator.measures) {
            const existingMeasure = match.measures.find((item) => item.measureId === measure.measureId);
            if (!existingMeasure) {
              match.measures.push({ ...measure });
              continue;
            }
            existingMeasure.met += measure.met;
            existingMeasure.exceeded += measure.exceeded;
            existingMeasure.below += measure.below;
            const notes = [existingMeasure.note, measure.note].filter(Boolean);
            existingMeasure.note = notes.length ? [...new Set(notes)].join(' ') : undefined;
            if (measure.recommendedAction && !existingMeasure.recommendedAction) {
              existingMeasure.recommendedAction = measure.recommendedAction;
            }
            refreshMeasureStats(existingMeasure);
          }

          match.studentCount = match.measures.reduce((max, measure) => {
            const total = measure.met + measure.exceeded + measure.below;
            return Math.max(max, total);
          }, 0);
        }

        existing.overallStatus = determineOutcomeStatus(existing.indicators);
      }
    }

    const periodHeading = parts.length === 1
      ? `Academic Semester: ${first.semesterName}`
      : `Academic Semester Range: ${first.semesterName}-${last.semesterName}`;

    return {
      ...first,
      semesterName: parts.length === 1 ? first.semesterName : `${first.semesterName} – ${last.semesterName}`,
      academicYear: parts.length === 1 ? first.academicYear : `${first.academicYear}–${last.academicYear}`,
      periodHeading,
      generatedDate: new Date().toLocaleDateString('en-US'),
      generatedBy: first.generatedBy,
      outcomes: [...outcomesByNumber.values()].sort((a, b) => a.outcomeNumber - b.outcomeNumber)
    };
  }

  async function loadAdminNames(): Promise<string[]> {
    const adminsRes = await api.get(`/program/${programId.value}/admins`);
    const programAdmins = adminsRes.data.data ?? [];
    const adminNames: string[] = [];

    for (const admin of programAdmins) {
      try {
        const userRes = await api.get(`/users/${admin.userId}`);
        const user = userRes.data.data;
        const title = user.nameTitle || user.name_title || '';
        const first = user.nameFirst || user.firstName || '';
        const last = user.nameLast || user.lastName || '';
        adminNames.push([title, first, last].filter(Boolean).join(' '));
      } catch (err) {
        console.warn(`Failed to load admin user ${admin.userId}`);
      }
    }

    return adminNames.length ? adminNames : ['System Administrator'];
  }

  function extractList(payload: any): any[] {
    const data = payload?.data ?? payload;
    if (Array.isArray(data)) return data;
    if (Array.isArray(data?.content)) return data.content;
    if (Array.isArray(data?.sections)) return data.sections;
    return [];
  }

  async function loadSectionProgramIds(courseId: number, targetSemesterId: number): Promise<Set<number>> {
    const sectionsRes = await api.get('/section', {
      params: {
        courseId,
        semesterId: targetSemesterId,
        programId: programId.value
      }
    });
    const sections = extractList(sectionsRes.data);
    const ids = new Set<number>();

    for (const section of sections) {
      const sectionProgramRes = await api.get('/section-program', {
        params: {
          sectionId: section.id,
          programId: programId.value
        }
      });
      for (const sp of extractList(sectionProgramRes.data)) {
        if (sp.id != null) ids.add(Number(sp.id));
      }
    }

    return ids;
  }

  async function buildReportForSemester(targetSemesterId: number, adminNames: string[]): Promise<SummaryReportData | null> {
      const semesterRes = await api.get('/semesters', {
        params: { id: targetSemesterId }
      });

      const semester = Array.isArray(semesterRes.data.data)
        ? semesterRes.data.data[0]
        : semesterRes.data.data;

      if (!semester) throw new Error('Semester not found');

      const scheduleRes = await api.get('/schedule-entry', {
        params: {
          programId: programId.value,
          semesterId: targetSemesterId
        }
      });
      const scheduleEntries = extractList(scheduleRes.data);
      if (scheduleEntries.length === 0) {
        return null;
      }

      const entriesByCourseAndIndicator = new Map<string, any[]>();
      const courseIds = new Set<number>();
      const indicatorIds = new Set<number>();

      for (const entry of scheduleEntries) {
        const courseId = Number(entry.courseId);
        const indicatorId = Number(entry.indicatorId);
        if (!Number.isFinite(courseId) || !Number.isFinite(indicatorId)) continue;
        courseIds.add(courseId);
        indicatorIds.add(indicatorId);
        const key = `${courseId}:${indicatorId}`;
        const group = entriesByCourseAndIndicator.get(key) ?? [];
        group.push(entry);
        entriesByCourseAndIndicator.set(key, group);
      }

      const courseById = new Map<number, any>();
      await Promise.all([...courseIds].map(async (id) => {
        const res = await api.get(`/courses/${id}`);
        const course = res.data?.data ?? res.data;
        if (course) courseById.set(id, course);
      }));

      const indicatorById = new Map<number, any>();
      await Promise.all([...indicatorIds].map(async (id) => {
        const res = await api.get(`/performance-indicators/${id}`);
        const indicator = res.data?.data ?? res.data;
        if (indicator) indicatorById.set(id, indicator);
      }));

      const outcomeIds = new Set<number>();
      for (const indicator of indicatorById.values()) {
        const outcomeId = Number(indicator.studentOutcomeId);
        if (Number.isFinite(outcomeId) && outcomeId > 0) {
          outcomeIds.add(outcomeId);
        }
      }

      const outcomeById = new Map<number, any>();
      await Promise.all([...outcomeIds].map(async (id) => {
        const res = await api.get(`/outcome/${id}`);
        const outcome = res.data?.data ?? res.data;
        if (outcome) outcomeById.set(id, outcome);
      }));

      const sectionProgramIdsByCourse = new Map<number, Set<number>>();
      await Promise.all([...courseIds].map(async (courseId) => {
        sectionProgramIdsByCourse.set(
          courseId,
          await loadSectionProgramIds(courseId, targetSemesterId)
        );
      }));

      type OutcomeBucket = {
        outcomeNumber: number;
        outcomeDescription: string;
        indicators: IndicatorData[];
        recommendedActions: string[];
      };
      const buckets = new Map<number, OutcomeBucket>();

      for (const [key, entries] of entriesByCourseAndIndicator) {
        const [courseIdRaw, indicatorIdRaw] = key.split(':');
        const courseId = Number(courseIdRaw);
        const indicatorId = Number(indicatorIdRaw);
        const course = courseById.get(courseId);
        const indicator = indicatorById.get(indicatorId);
        if (!course || !indicator) continue;

        const outcome = outcomeById.get(Number(indicator.studentOutcomeId));
        const outcomeNumber = Number(outcome?.number ?? outcome?.outNumber);
        if (!Number.isFinite(outcomeNumber)) continue;

        const indicatorNumber =
          indicator.indicatorNumber ??
          indicator.indNumber ??
          indicator.ind_number ??
          indicator.indicator_number;
        const indicatorDescription = indicator.description ?? '';
        const programSectionProgramIds = sectionProgramIdsByCourse.get(courseId) ?? new Set<number>();
        const formattedMeasures: IndicatorMeasure[] = [];
        const recActions: string[] = [];

        for (const entry of entries) {
          const measuresRes = await api.get('/measure', {
            params: { scheduleEntryId: entry.id, active: true }
          });
          const measures = extractList(measuresRes.data);

          for (const measure of measures) {
            const resultsRes = await api.get('/measure-result', {
              params: { measureId: measure.id }
            });
            const results = extractList(resultsRes.data).filter((r: any) =>
              programSectionProgramIds.has(Number(r.sectionProgramId))
            );

            let met = 0;
            let exceeded = 0;
            let below = 0;
            const notes: string[] = [];

            for (const result of results) {
              met += Number(result.studentsMet) || 0;
              exceeded += Number(result.studentsExceeded) || 0;
              below += Number(result.studentsBelow) || 0;
              if (result.observation) {
                notes.push(result.observation);
              }
            }

            const pct = calculateMetPercentage(met, exceeded, below);
            const status = determineStatus(pct);
            const recAction = measure.recommendedAction ?? null;

            formattedMeasures.push({
              measureId: measure.id,
              scheduleEntryId: entry.id,
              courseCode: course.courseCode,
              description: measure.description ?? 'No description',
              studentsMet: met,
              studentsExceeded: exceeded,
              studentsBelow: below,
              met,
              exceeded,
              below,
              metPercentage: pct,
              status,
              note: notes.length ? [...new Set(notes)].join(' ') : undefined,
              recommendedAction: recAction
            });

            if (recAction) {
              recActions.push(recAction);
            }
          }
        }

        if (formattedMeasures.length === 0) {
          continue;
        }

        let bucket = buckets.get(outcomeNumber);
        if (!bucket) {
          bucket = {
            outcomeNumber,
            outcomeDescription: outcome?.description ?? outcome?.outDescription ?? '',
            indicators: [],
            recommendedActions: []
          };
          buckets.set(outcomeNumber, bucket);
        }

        const studentCount = formattedMeasures.reduce((max, m) => {
          const total = (m.studentsMet ?? 0) + (m.studentsExceeded ?? 0) + (m.studentsBelow ?? 0);
          return Math.max(max, total);
        }, 0);

        bucket.indicators.push({
          id: indicator.id,
          indicatorNumber: `${outcomeNumber}.${indicatorNumber}`,
          indicatorDescription,
          courseCode: course.courseCode,
          studentCount,
          measures: formattedMeasures
        });
        bucket.recommendedActions.push(...recActions);
      }

      const outcomeDataArray: OutcomeData[] = [...buckets.values()]
        .map((bucket) => ({
          outcomeNumber: bucket.outcomeNumber,
          outcomeDescription: bucket.outcomeDescription,
          overallStatus: determineOutcomeStatus(bucket.indicators),
          indicators: bucket.indicators,
          recommendedActions: [...new Set(bucket.recommendedActions)]
        }))
        .sort((a, b) => a.outcomeNumber - b.outcomeNumber);

      if (outcomeDataArray.length === 0) {
        return null;
      }

      const academicYear = String(semester.academicYear);

      return {
        semesterId: targetSemesterId,
        semesterName: semester.name,
        academicYear,
        periodHeading: `Academic Semester: ${semester.name}`,
        generatedDate: new Date().toLocaleDateString('en-US'),
        generatedBy: adminNames,
        outcomes: outcomeDataArray
      };
  }

  async function loadReportData(semesterIds?: number[] | Event) {
    if (!programId.value || programId.value <= 0) {
      error.value = 'Invalid program ID';
      return;
    }

    const requestedIds = Array.isArray(semesterIds) ? semesterIds : undefined;
    const ids = (requestedIds?.length ? requestedIds : (semesterId.value ? [semesterId.value] : []))
      .filter((id) => Number.isFinite(id) && id > 0);

    if (ids.length === 0) {
      error.value = 'Please select a semester';
      return;
    }

    loading.value = true;
    error.value = null;
    reportData.value = null;

    try {
      const adminNames = await loadAdminNames();
      const parts: SummaryReportData[] = [];

      for (const id of ids) {
        const part = await buildReportForSemester(id, adminNames);
        if (part && part.outcomes.length > 0) {
          parts.push(part);
        }
      }

      if (parts.length === 0) {
        error.value = ids.length === 1
          ? 'No scheduled assessments were found for this semester'
          : 'No scheduled assessments were found for the selected semester range';
        return;
      }

      reportData.value = mergeReports(parts);
      console.log('FINAL REPORT DATA:', reportData.value);
    } catch (err: any) {
      error.value = err.message ?? 'Failed to load summary report data';
    } finally {
      loading.value = false;
    }
  }

  return {
    loading,
    error,
    reportData,
    loadReportData
  };
}
