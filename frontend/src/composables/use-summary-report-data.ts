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

  async function buildReportForSemester(targetSemesterId: number, adminNames: string[]): Promise<SummaryReportData | null> {
      const semesterRes = await api.get('/semesters', {
        params: { id: targetSemesterId }
      });

      const semester = Array.isArray(semesterRes.data.data)
        ? semesterRes.data.data[0]
        : semesterRes.data.data;

      if (!semester) throw new Error('Semester not found');

      // ------------------------------
      // Load Outcomes
      // ------------------------------
      const outcomesRes = await api.get(`/outcome/bySemester/${targetSemesterId}`);
      console.log('========== SINGLE REPORT DEBUG ==========');
      console.log('SEMESTER ID:', semesterId.value);
      console.log(
        'OUTCOME RESPONSE:',
        JSON.stringify(outcomesRes.data, null, 2)
      );
      console.log('=========================================');

      const outcomes = outcomesRes.data.data ?? [];
      console.log('Loaded outcomes:', outcomes.length, outcomes);

      if (outcomes.length === 0) {
        return null;
      }

      // ------------------------------
      // Load All Active Courses (once)
      // ------------------------------
      let allCourses: any[] = [];
      try {
        const coursesRes = await api.get('/courses/active', {
          params: {
            semesterId: targetSemesterId,
            page: 0,
            size: 1000
          }
        });

        allCourses = coursesRes.data.content ?? coursesRes.data.data ?? [];
        // console.log('Loaded active courses:', allCourses.length, allCourses);
      } catch (err: any) {
        throw new Error('Failed to load courses');
      }

      // ==============================
      // BUILD OUTCOME DATA
      // ==============================

      const outcomeDataArray: OutcomeData[] = [];

      for (const outcome of outcomes) {
        const indicatorsRes = await api.get('/performance-indicators/by-outcome/active', {
          params: { studentOutcomeId: outcome.id }
        });

        const indicators = indicatorsRes.data.data ?? [];
        // console.log(`Outcome ${outcome.number}: found ${indicators.length} indicators`);
        const indicatorDataArray: IndicatorData[] = [];
        const recommendedActions: string[] = [];

        const outcomeDescription =
          outcome.description ??
          outcome.outDescription ??
          '';

        for (const indicator of indicators) {
          const indicatorNumber =
            indicator.indNumber ??
            indicator.indicatorNumber ??
            indicator.ind_number ??
            indicator.indicator_number;
          const indicatorDescription = indicator.description ?? '';


          for (const course of allCourses) {
            console.log('SECTION REQUEST:', {
              course: course.courseCode,
              courseId: course.id,
              semesterId: targetSemesterId,
              programId: programId.value
            });

            const sectionsRes = await api.get('/section', {
              params: {
                courseId: course.id,
                semesterId: targetSemesterId,
                programId: programId.value
              }
            });


            // console.log("COURSE:", course.courseCode);
            // console.log("COURSE OBJECT:", course);
            // console.log("COURSE ID:", course.id);
            // console.log("SECTIONS API RESPONSE:", sectionsRes.data);

            const sectionData = sectionsRes.data?.data;

            const sections = Array.isArray(sectionData)
              ? sectionData
              : Array.isArray(sectionData?.sections)
                ? sectionData.sections
                : Array.isArray(sectionData?.content)
                  ? sectionData.content
                  : Array.isArray(sectionsRes.data?.content)
                    ? sectionsRes.data.content
                    : [];

            console.log(
              `Found ${sections.length} sections for ${course.courseCode}`
            );

            if (sections.length === 0) {
              console.warn(
                `No sections found for course ${course.courseCode}`,
                {
                  courseId: course.id,
                  semesterId: targetSemesterId,
                  response: sectionsRes.data
                }
              );
              continue;
            }

            const sectionPrograms: any[] = [];

            for (const section of sections) {
              const sectionProgramRes = await api.get('/section-program', {
                params: {
                  sectionId: section.id,
                  programId: programId.value
                }
              });

              const results = sectionProgramRes.data.data ?? [];
              sectionPrograms.push(...results);
            }

            if (sectionPrograms.length === 0) {
              continue;
            }

            const programSectionProgramIds = new Set(
              sectionPrograms.map((sp: any) => Number(sp.id))
            );

            const scheduleRes = await api.get('/schedule-entry', {
              params: {
                programId: programId.value,
                semesterId: targetSemesterId,
                courseId: course.id,
                indicatorId: indicator.id
              }
            });
            const scheduleEntries = scheduleRes.data.data ?? [];

            if (scheduleEntries.length === 0) {
              continue;
            }

            const formattedMeasures: IndicatorMeasure[] = [];

            for (const entry of scheduleEntries) {
              const measuresRes = await api.get('/measure', {
                params: { scheduleEntryId: entry.id, active: true }
              });
              const measures = measuresRes.data.data ?? [];

              for (const measure of measures) {
                const resultsRes = await api.get('/measure-result', {
                  params: { measureId: measure.id }
                });
                const results = (resultsRes.data.data ?? []).filter((r: any) =>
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
                  recommendedActions.push(recAction);
                }
              }
            }

            if (formattedMeasures.length > 0) {
              const studentCount = formattedMeasures.reduce((max, m) => {
                const total = (m.studentsMet ?? 0) + (m.studentsExceeded ?? 0) + (m.studentsBelow ?? 0);
                return Math.max(max, total);
              }, 0);

              indicatorDataArray.push({
                id: indicator.id,
                indicatorNumber: `${outcome.number}.${indicatorNumber}`,
                indicatorDescription,
                courseCode: course.courseCode,
                studentCount,
                measures: formattedMeasures
              });
            }
          }
        }

        if (indicatorDataArray.length > 0) {
          outcomeDataArray.push({
            outcomeNumber: outcome.number,
            outcomeDescription,
            overallStatus: determineOutcomeStatus(indicatorDataArray),
            indicators: indicatorDataArray,
            recommendedActions: [...new Set(recommendedActions)]
          });
        }
      }

      // ==============================
      // FINAL REPORT OBJECT
      // ==============================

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
          ? 'No student outcomes found for this semester'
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
