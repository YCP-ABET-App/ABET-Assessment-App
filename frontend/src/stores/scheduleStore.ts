// src/stores/scheduleStore.ts
import { defineStore } from 'pinia';
import { ref, reactive, computed } from 'vue';
import type {
  OutcomeMapping, PerformanceIndicatorDetail, PiRubric,
  ScheduleMapping, NewMapping, BackendScheduleRow, SemesterSlot,
} from '@/types/schedule';
import { TBD, SEMESTER_OPTIONS } from '@/types/schedule';
import {
  scheduleApi, apiErrorMessage,
  type ScheduleRow, type PiPayload, type OutcomePayload,
} from '@/api/scheduleApi';
import {
  compareCourseCodes, courseCodesMatch, parseCourseCode,
  TEXT_LIMITS, validateDescriptiveText,
} from '@/utils/scheduleValidation';

function emptyRubric(): PiRubric {
  return { below: '', met: '', exceeds: '' };
}

function makePi(name: string, indicatorNumber: number, definition: string, rubric?: Partial<PiRubric>): PerformanceIndicatorDetail {
  return { dbId: null, indicatorNumber, name, definition, rubric: { ...emptyRubric(), ...rubric } };
}

const SEMESTER_LABEL: Record<SemesterSlot, string> = {
  FALL: 'Fall', SPRING: 'Spring', TBD: 'TBD',
};

const WINDOW_SIZE = 6;          // years shown at once
const MAX_FUTURE_YEARS = 10;    // how far past the current academic year you can scroll
/* Past years are read-only in the UI. Keep in sync with assertEditable() in ScheduleEntryService. */
const LOCK_PAST_YEARS = true;

/* Academic years start in July. */
function currentAcademicStartYear(): number {
  const now = new Date();
  return now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1;
}
const yearLabel = (start: number) => `${start}-${start + 1}`;
const startOf = (label: string) => parseInt(label.split('-')[0], 10);

export const useScheduleStore = defineStore('schedule', () => {
  // ---------- state ----------
  const programId = ref<number | null>(null);
  const defaultSemesterId = ref<number | null>(null);   // used only when creating brand-new outcomes
  const loading = ref(false);
  const saving = ref(false);
  const loadError = ref('');

  const highlightQuery = ref('');

  const soPiMap = reactive<OutcomeMapping[]>([]);
  const allAvailableCourses = ref<string[]>([]);
  const courseIds = reactive<Record<string, number>>({});
  const mappings = reactive<ScheduleMapping[]>([]);

  /* Saved rows we cannot show (outside the 6-year window, unknown course, ...). Re-sent verbatim so a save never drops them. */
  const passthroughRows = ref<ScheduleRow[]>([]);
  const pendingDeactivations = ref<{ id: number; payload: PiPayload }[]>([]);
  const savedSnapshot = ref('');
  let nextId = 1;

  // ---------- 6-year window ----------
  const windowStart = ref<number>(currentAcademicStartYear());
  const earliestYear = ref<number>(currentAcademicStartYear());   // set from semesters/entries on load
  let windowInitialized = false;

  const maxDataYear = computed(() =>
    Math.max(0, ...mappings.filter(m => m.year !== TBD).map(m => startOf(m.year))));
  const latestYear = computed(() => Math.max(currentAcademicStartYear() + MAX_FUTURE_YEARS, maxDataYear.value));

  /** The 6 visible year columns. */
  const academicYears = computed(() =>
    Array.from({ length: WINDOW_SIZE }, (_, i) => yearLabel(windowStart.value + i)));
  /** Visible columns + the TBD column (always last). */
  const scheduleColumns = computed(() => [...academicYears.value, TBD]);
  /** Every selectable year (earliest .. latest) + TBD, for pickers outside the grid. */
  const allYearColumns = computed(() => [
    ...Array.from({ length: latestYear.value - earliestYear.value + 1 }, (_, i) => yearLabel(earliestYear.value + i)),
    TBD,
  ]);
  const windowLabel = computed(() => `${academicYears.value[0]} to ${academicYears.value[WINDOW_SIZE - 1]}`);
  const canShiftBack = computed(() => windowStart.value > earliestYear.value);
  const canShiftForward = computed(() => windowStart.value + WINDOW_SIZE - 1 < latestYear.value);
  const outsideWindowCount = computed(() =>
    mappings.filter(m => m.year !== TBD && !academicYears.value.includes(m.year)).length);

  function clampWindow(start: number): number {
    const max = Math.max(earliestYear.value, latestYear.value - WINDOW_SIZE + 1);
    return Math.min(Math.max(start, earliestYear.value), max);
  }
  function shiftWindow(delta: number) { windowStart.value = clampWindow(windowStart.value + delta); }
  function jumpToCurrent() { windowStart.value = clampWindow(currentAcademicStartYear()); }
  function jumpToEarliest() { windowStart.value = clampWindow(earliestYear.value); }

  /* Advisory only: the backend is the authority (it checks each semester's real dates). */
  function isLockedYear(year: string): boolean {
    if (!LOCK_PAST_YEARS || year === TBD) return false;
    return new Date() > new Date(startOf(year) + 1, 4, 8, 23, 59);   // spring ends ~May 8
  }

  const outcomes = computed(() => soPiMap.map(so => so.id));
  const courses = computed(() => [...allAvailableCourses.value].sort(compareCourseCodes));
  const mappedCourses = computed(() => [...new Set(mappings.map(m => m.course))].sort(compareCourseCodes));

  // ---------- backend row conversion ----------
  function buildRows(): { rows: ScheduleRow[]; errors: string[] } {
    const rows: ScheduleRow[] = [...passthroughRows.value];
    const errors: string[] = [];

    for (const m of mappings) {
      const so = soPiMap.find(s => s.id === m.outcome);
      const courseId = courseIds[m.course];
      if (!so) { errors.push(`Outcome ${m.outcome} was not found.`); continue; }
      if (courseId == null) { errors.push(`${m.course} has not been created yet.`); continue; }

      if (m.year === TBD) {
        if (so.dbId == null) { errors.push(`Outcome ${so.id} has not been saved yet (open one of its PIs and save it).`); continue; }
        rows.push({ courseId, semesterType: 'TBD', academicYear: null, indicatorId: null, outcomeId: so.dbId });
        continue;
      }
      for (const n of m.piNumbers) {
        const pi = so.pis[n - 1];
        if (!pi || pi.dbId == null) { errors.push(`${pi?.name ?? `PI ${so.id}.${n}`} has not been saved yet (open it and save).`); continue; }
        rows.push({
          courseId, semesterType: m.semester as ScheduleRow['semesterType'],
          academicYear: parseInt(m.year.split('-')[0], 12), indicatorId: pi.dbId, outcomeId: null,
        });
      }
    }
    return { rows, errors };
  }

  function snapshotOf(rows: ScheduleRow[]): string {
    return JSON.stringify(rows.map(r => JSON.stringify(r)).sort());
  }

  const dirty = computed(() => snapshotOf(buildRows().rows) !== savedSnapshot.value);

  /* Unit of "what would be sent" for tooling / debugging. */
  const backendRows = computed<BackendScheduleRow[]>(() =>
    mappings.flatMap((m): BackendScheduleRow[] =>
      m.year === TBD
        ? [{ course: m.course, academicYear: null, semester: TBD, outcomeId: m.outcome, piNumber: null, outcomeLevel: true }]
        : m.piNumbers.map(pi => ({
          course: m.course, academicYear: m.year, semester: m.semester,
          outcomeId: m.outcome, piNumber: pi, outcomeLevel: false,
        })),
    ));

  // ---------- load ----------
  async function load(pid: number, semesterId: number | null) {
    programId.value = pid;
    defaultSemesterId.value = semesterId;
    loading.value = true;
    loadError.value = '';
    try {
      const [courseList, outcomeList, rows, semesterList] = await Promise.all([
        scheduleApi.getCourses(),
        scheduleApi.getOutcomesWithIndicators(pid),
        scheduleApi.loadSchedule(pid),
        scheduleApi.getSemesters().catch(() => [] as any[]),   // only used to find the earliest year
      ]);

      // courses
      allAvailableCourses.value = courseList.map((c: any) => c.courseCode);
      Object.keys(courseIds).forEach(k => delete courseIds[k]);
      courseList.forEach((c: any) => { courseIds[c.courseCode] = c.id; });
      const idToCode = new Map<number, string>(courseList.map((c: any) => [c.id, c.courseCode]));

      // outcomes: if several active versions share a number, keep the newest
      const byNumber = new Map<number, any>();
      for (const item of outcomeList) {
        const prev = byNumber.get(item.outcome.number);
        if (!prev || (item.outcome.semesterId ?? 0) > (prev.outcome.semesterId ?? 0)) byNumber.set(item.outcome.number, item);
      }
      const built: OutcomeMapping[] = [...byNumber.values()]
        .sort((a, b) => a.outcome.number - b.outcome.number)
        .map(({ outcome: o, indicators, maxIndicatorNumber }) => ({
          id: o.number, dbId: o.id, semesterId: o.semesterId ?? null,
          evaluation: o.evaluation ?? null, value: o.value ?? null,
          maxIndicatorNumber: maxIndicatorNumber ?? 0,
          description: o.description ?? '',
          pis: [...indicators]
            .filter((pi: any) => pi.indicatorNumber > 0)
            .sort((a: any, b: any) => a.indicatorNumber - b.indicatorNumber)
            .map((pi: any, i: number): PerformanceIndicatorDetail => ({
              dbId: pi.id, indicatorNumber: pi.indicatorNumber, name: `PI ${o.number}.${i + 1}`,
              definition: pi.description ?? '',
              rubric: { below: pi.belowRubric ?? '', met: pi.metRubric ?? '', exceeds: pi.exceedsRubric ?? '' },
            })),
        }));
      soPiMap.splice(0, soPiMap.length, ...built);

      // earliest year that has any semester or entry (bounds the window's back button)
      const dataYears: number[] = [currentAcademicStartYear()];
      semesterList
        .filter((s: any) => s.programId === pid && s.type !== 'TBD' && s.academicYear != null)
        .forEach((s: any) => dataYears.push(s.academicYear));
      rows.forEach(r => { if (r.academicYear != null) dataYears.push(r.academicYear); });
      earliestYear.value = Math.min(...dataYears);
      if (!windowInitialized) {
        windowStart.value = currentAcademicStartYear();
        windowInitialized = true;
      }

      // schedule rows -> grid mappings (every year is kept; the window only decides what is drawn)
      const outcomeByDbId = new Map<number, number>(soPiMap.filter(s => s.dbId != null).map(s => [s.dbId as number, s.id]));
      const piByDbId = new Map<number, { outcome: number; n: number }>();
      soPiMap.forEach(so => so.pis.forEach((pi, i) => { if (pi.dbId != null) piByDbId.set(pi.dbId, { outcome: so.id, n: i + 1 }); }));

      mappings.splice(0, mappings.length);
      const pass: ScheduleRow[] = [];
      const pushRaw = (course: string, outcome: number, year: string, semester: SemesterSlot, pis: number[]) => {
        const existing = mappings.find(m => m.course === course && m.outcome === outcome && m.year === year && m.semester === semester);
        if (existing) existing.piNumbers = [...new Set([...existing.piNumbers, ...pis])].sort((a, b) => a - b);
        else mappings.push({ id: `m${nextId++}`, course, outcome, year, semester, piNumbers: pis });
      };

      for (const row of rows) {
        const code = idToCode.get(row.courseId);
        if (!code) { pass.push(row); continue; }
        if (row.semesterType === 'TBD') {
          const outcome = row.outcomeId != null ? outcomeByDbId.get(row.outcomeId) : undefined;
          if (outcome == null) { pass.push(row); continue; }
          pushRaw(code, outcome, TBD, TBD, []);
        } else {
          const hit = row.indicatorId != null ? piByDbId.get(row.indicatorId) : undefined;
          const year = `${row.academicYear}-${(row.academicYear ?? 0) + 1}`;
          // Legacy Summer/Winter rows (or unknown PIs) are kept untouched via passthrough.
          const st = row.semesterType as string;
          if (!hit || (st !== 'FALL' && st !== 'SPRING')) { pass.push(row); continue; }
          pushRaw(code, hit.outcome, year, st, [hit.n]);
        }
      }
      passthroughRows.value = pass;
      pendingDeactivations.value = [];
      savedSnapshot.value = snapshotOf(buildRows().rows);
    } catch (err) {
      loadError.value = apiErrorMessage(err, 'Failed to load the schedule.');
    } finally {
      loading.value = false;
    }
  }

  // ---------- save ----------
  /* Throws Error(message) on failure. A message containing "in progress" means the caller should confirm and retry. */
  async function save(confirmCurrent = false) {
    if (programId.value == null) throw new Error('No program selected.');
    const { rows, errors } = buildRows();
    if (errors.length) throw new Error(errors[0]);

    saving.value = true;
    try {
      const result = await scheduleApi.saveSchedule(programId.value, rows, confirmCurrent);
      // Retire PIs the user removed (after their schedule entries were deactivated above).
      for (const p of pendingDeactivations.value) {
        await scheduleApi.updateIndicator(p.id, { ...p.payload, isActive: false });
      }
      await load(programId.value, defaultSemesterId.value);
      return result;
    } catch (err) {
      throw new Error(apiErrorMessage(err, 'Failed to save the schedule.'));
    } finally {
      saving.value = false;
    }
  }

  // ---------- helpers ----------
  function piCountForOutcome(outcomeId: number): number {
    return soPiMap.find(so => so.id === outcomeId)?.pis.length ?? 0;
  }

  function piName(outcomeId: number, piNumber: number): string {
    return soPiMap.find(so => so.id === outcomeId)?.pis[piNumber - 1]?.name ?? `PI ${outcomeId}.${piNumber}`;
  }

  function formatSlot(m: Pick<ScheduleMapping, 'year' | 'semester'>): string {
    return m.year === TBD ? 'TBD' : `${m.year} ${SEMESTER_LABEL[m.semester]}`;
  }

  function describeMapping(m: ScheduleMapping): string {
    if (m.year === TBD) return 'TBD (semester and PIs not yet known)';
    return `${formatSlot(m)}: ${m.piNumbers.map(n => piName(m.outcome, n)).join(', ')}`;
  }

  function coursesInCell(outcome: number, year: string): { course: string; entries: ScheduleMapping[] }[] {
    const grouped = new Map<string, ScheduleMapping[]>();
    mappings.filter(m => m.outcome === outcome && m.year === year).forEach(m => {
      const list = grouped.get(m.course) ?? [];
      list.push(m);
      grouped.set(m.course, list);
    });
    return [...grouped.entries()]
      .map(([course, entries]) => ({ course, entries }))
      .sort((a, b) => compareCourseCodes(a.course, b.course));
  }

  function courseOutcomeEntries(course: string, outcome: number): ScheduleMapping[] {
    return mappings.filter(m => m.course === course && m.outcome === outcome);
  }

  function courseOutcomePis(course: string, outcome: number): number[] {
    const set = new Set<number>();
    courseOutcomeEntries(course, outcome).forEach(m => m.piNumbers.forEach(n => set.add(n)));
    return [...set].sort((a, b) => a - b);
  }

  function courseSummary(course: string, outcome: number): string {
    const entries = courseOutcomeEntries(course, outcome);
    if (!entries.length) return '';
    const pis = courseOutcomePis(course, outcome).map(n => piName(outcome, n));
    return [...pis, ...(entries.some(m => m.year === TBD) ? ['TBD'] : [])].join(', ');
  }

  function piUsage(course: string, outcome: number): Record<number, string[]> {
    const usage: Record<number, string[]> = {};
    courseOutcomeEntries(course, outcome).forEach(m => {
      m.piNumbers.forEach(n => (usage[n] ??= []).push(formatSlot(m)));
    });
    return usage;
  }

  // ---------- mapping CRUD (local until save()) ----------
  function validateMapping(i: NewMapping): string | null {
    if (!findExistingCourse(i.course)) return `${i.course} is not in the course list.`;
    if (!soPiMap.some(so => so.id === i.outcome)) return 'Student outcome was not found.';
    if (!allYearColumns.value.includes(i.year)) return 'Choose a valid year column.';
    if (isLockedYear(i.year)) return `${i.year} has ended and is locked.`;
    if (i.year === TBD) return null;
    if (!SEMESTER_OPTIONS.some(s => s.value === i.semester)) return 'Select a semester for this year.';
    if (!i.piNumbers.length) return 'Select at least one performance indicator.';
    const limit = piCountForOutcome(i.outcome);
    if (i.piNumbers.some(n => n < 1 || n > limit)) return `PIs must belong to Outcome ${i.outcome}.`;
    return null;
  }

  function addMapping(input: NewMapping): string | null {
    const error = validateMapping(input);
    if (error) return error;

    const isTbd = input.year === TBD;
    const semester: SemesterSlot = isTbd ? TBD : input.semester;
    const pis = isTbd ? [] : [...new Set(input.piNumbers)].sort((a, b) => a - b);

    const existing = mappings.find(m =>
      m.course === input.course && m.outcome === input.outcome &&
      m.year === input.year && m.semester === semester);

    if (existing) {
      if (isTbd) return `${input.course} is already in the TBD column for Outcome ${input.outcome}.`;
      const added = pis.filter(p => !existing.piNumbers.includes(p));
      if (!added.length) return `${input.course} already covers those PIs in ${formatSlot(existing)}.`;
      existing.piNumbers = [...existing.piNumbers, ...added].sort((a, b) => a - b);
    } else {
      mappings.push({ id: `m${nextId++}`, course: input.course, outcome: input.outcome, year: input.year, semester, piNumbers: pis });
    }

    // A concrete assignment resolves the TBD placeholder for the same course + outcome.
    if (!isTbd) {
      for (let k = mappings.length - 1; k >= 0; k--) {
        const m = mappings[k];
        if (m.year === TBD && m.course === input.course && m.outcome === input.outcome) mappings.splice(k, 1);
      }
    }
    return null;
  }

  function updateMapping(id: string, patch: { year: string; semester: SemesterSlot; piNumbers: number[] }): string | null {
    const index = mappings.findIndex(m => m.id === id);
    if (index === -1) return 'Entry was not found.';
    const old = mappings[index];
    mappings.splice(index, 1);
    const error = addMapping({ course: old.course, outcome: old.outcome, ...patch });
    if (error) mappings.splice(index, 0, old);
    return error;
  }

  function removeMapping(id: string) {
    const index = mappings.findIndex(m => m.id === id);
    if (index !== -1) mappings.splice(index, 1);
  }

  // ---------- outcomes / PIs ----------
  function renamePisForOutcome(so: OutcomeMapping) {
    so.pis.forEach((pi, index) => { pi.name = `PI ${so.id}.${index + 1}`; });
  }

  function findPi(outcomeId: number, piNameValue: string): PerformanceIndicatorDetail | null {
    return soPiMap.find(so => so.id === outcomeId)?.pis.find(pi => pi.name === piNameValue) ?? null;
  }

  function nextIndicatorNumber(so: OutcomeMapping): number {
    return Math.max(so.maxIndicatorNumber, ...so.pis.map(p => p.indicatorNumber), 0) + 1;
  }

  function outcomeDescriptionError(description: string): string | null {
    return validateDescriptiveText(description, 'Student outcome', TEXT_LIMITS.outcome);
  }

  function updateOutcomeDescription(outcomeId: number, description: string): string | null {
    const error = outcomeDescriptionError(description);
    if (error) return error;
    const so = soPiMap.find(item => item.id === outcomeId);
    if (!so) return 'Student outcome was not found.';
    so.description = description.replace(/\s+/g, ' ').trim();
    return null;
  }

  /* Local draft; it is written to the backend when its rubric is saved. */
  function addStudentOutcome(): OutcomeMapping {
    const nextOutcomeId = Math.max(0, ...soPiMap.map(so => so.id)) + 1;
    const so: OutcomeMapping = {
      id: nextOutcomeId, dbId: null, semesterId: defaultSemesterId.value, evaluation: null, value: null,
      maxIndicatorNumber: 0, description: '', pis: [makePi(`PI ${nextOutcomeId}.1`, 1, '')],
    };
    soPiMap.push(so);
    return so;
  }

  function addPerformanceIndicator(outcomeId: number): PerformanceIndicatorDetail | null {
    const so = soPiMap.find(item => item.id === outcomeId);
    if (!so) return null;
    const pi = makePi(`PI ${so.id}.${so.pis.length + 1}`, nextIndicatorNumber(so), '');
    so.pis.push(pi);
    renamePisForOutcome(so);
    return pi;
  }

  function piPayload(so: OutcomeMapping, indicatorNumber: number, definition: string, rubric: PiRubric): PiPayload {
    return {
      description: definition, indicatorNumber, studentOutcomeId: so.dbId as number, programId: programId.value as number,
      metRubric: rubric.met, belowRubric: rubric.below, exceedsRubric: rubric.exceeds,
    };
  }

  function outcomePayload(so: OutcomeMapping, description: string): OutcomePayload {
    return {
      number: so.id, description, evaluation: so.evaluation, value: so.value,
      semesterId: so.semesterId ?? defaultSemesterId.value, programId: programId.value as number, active: true,
    };
  }

  /** Removes the PI locally; the backend deactivation (never delete) is queued until save(). */
  function removePerformanceIndicator(outcomeId: number, piNameValue: string): string | null {
    const so = soPiMap.find(item => item.id === outcomeId);
    if (!so) return 'Student outcome was not found.';
    if (so.pis.length <= 1) return 'Each student outcome needs at least one performance indicator.';
    const index = so.pis.findIndex(pi => pi.name === piNameValue);
    if (index === -1) return 'Performance indicator was not found.';

    const pi = so.pis[index];
    if (pi.dbId != null && so.dbId != null) {
      pendingDeactivations.value.push({ id: pi.dbId, payload: piPayload(so, pi.indicatorNumber, pi.definition, pi.rubric) });
    }
    so.pis.splice(index, 1);
    renamePisForOutcome(so);

    // Keep schedule mappings consistent: drop the PI, shift higher PIs down.
    const removed = index + 1;
    for (let k = mappings.length - 1; k >= 0; k--) {
      const m = mappings[k];
      if (m.outcome !== outcomeId || m.year === TBD) continue;
      m.piNumbers = m.piNumbers.filter(n => n !== removed).map(n => (n > removed ? n - 1 : n));
      if (!m.piNumbers.length) mappings.splice(k, 1);
    }
    return null;
  }

  function updatePiDetails(
    outcomeId: number,
    piNameValue: string,
    updates: { definition?: string; rubric?: PiRubric },
  ): string | null {
    const pi = findPi(outcomeId, piNameValue);
    if (!pi) return 'Performance indicator was not found.';

    if (updates.definition !== undefined) {
      const definitionError = validateDescriptiveText(updates.definition, 'PI definition', TEXT_LIMITS.piDefinition);
      if (definitionError) return definitionError;
      pi.definition = updates.definition.replace(/\s+/g, ' ').trim();
    }
    if (updates.rubric) {
      const rubricError =
        validateDescriptiveText(updates.rubric.below, 'Below expectations', TEXT_LIMITS.rubric)
        || validateDescriptiveText(updates.rubric.met, 'Meets expectations', TEXT_LIMITS.rubric)
        || validateDescriptiveText(updates.rubric.exceeds, 'Exceeds expectations', TEXT_LIMITS.rubric);
      if (rubricError) return rubricError;
      pi.rubric.below = updates.rubric.below.replace(/\s+/g, ' ').trim();
      pi.rubric.met = updates.rubric.met.replace(/\s+/g, ' ').trim();
      pi.rubric.exceeds = updates.rubric.exceeds.replace(/\s+/g, ' ').trim();
    }
    return null;
  }

  /*
   * Rubric modal "save": writes the outcome and PI to the backend immediately, then mirrors it locally.
   *  - new outcome / new PI  -> POST
   *  - Update Existing       -> PUT outcome + PUT PI
   *  - Create as New         -> POST a new PI (the original stays untouched)
   * Returns an error message, or null on success.
   */
  async function persistRubric(args: {
    outcomeId: number; piName: string; createAsNew: boolean;
    outcomeDescription: string; definition: string; rubric: PiRubric;
  }): Promise<string | null> {
    const so = soPiMap.find(s => s.id === args.outcomeId);
    const pi = findPi(args.outcomeId, args.piName);
    if (!so || !pi || programId.value == null) return 'Performance indicator was not found.';

    const asNew = args.createAsNew && pi.dbId != null;
    const description = asNew ? so.description : args.outcomeDescription;

    try {
      if (so.dbId == null) {
        const created = await scheduleApi.createOutcome(outcomePayload(so, description));
        so.dbId = created.id;
        so.semesterId = created.semesterId ?? so.semesterId;
      } else if (!asNew) {
        await scheduleApi.updateOutcome(so.dbId, outcomePayload(so, description));
      }

      if (asNew) {
        const number = nextIndicatorNumber(so);
        const created = await scheduleApi.createIndicator(piPayload(so, number, args.definition, args.rubric));
        const newPi = addPerformanceIndicator(so.id)!;
        newPi.dbId = created.id;
        newPi.indicatorNumber = number;
        so.maxIndicatorNumber = number;
        return updatePiDetails(so.id, newPi.name, { definition: args.definition, rubric: args.rubric });
      }

      if (pi.dbId == null) {
        const created = await scheduleApi.createIndicator(piPayload(so, pi.indicatorNumber, args.definition, args.rubric));
        pi.dbId = created.id;
        so.maxIndicatorNumber = Math.max(so.maxIndicatorNumber, pi.indicatorNumber);
      } else {
        await scheduleApi.updateIndicator(pi.dbId, piPayload(so, pi.indicatorNumber, args.definition, args.rubric));
      }
      return updateOutcomeDescription(so.id, description)
        || updatePiDetails(so.id, pi.name, { definition: args.definition, rubric: args.rubric });
    } catch (err) {
      return apiErrorMessage(err, 'Failed to save changes.');
    }
  }

  // ---------- courses ----------
  function findExistingCourse(courseName: string): string | undefined {
    return allAvailableCourses.value.find(course => courseCodesMatch(course, courseName));
  }

  /* Creates the course on the backend (name + description are required there). */
  async function createCourse(code: string, name: string, description: string):
    Promise<{ ok: true; code: string } | { ok: false; error: string }> {
    const parsed = parseCourseCode(code);
    if (!parsed.ok) return parsed;
    const existing = findExistingCourse(parsed.course.code);
    if (existing) return { ok: false, error: `${existing} already exists. Choose it from the list instead.` };
    try {
      const created = await scheduleApi.createCourse({
        courseCode: parsed.course.code, courseName: name.trim(), courseDescription: description.trim(), isActive: true,
      });
      allAvailableCourses.value.push(parsed.course.code);
      allAvailableCourses.value.sort(compareCourseCodes);
      courseIds[parsed.course.code] = created.id;
      return { ok: true, code: parsed.course.code };
    } catch (err) {
      return { ok: false, error: apiErrorMessage(err, 'Failed to create the course.') };
    }
  }

  return {
    programId, loading, saving, loadError, dirty,
    academicYears, scheduleColumns, allYearColumns, windowStart, earliestYear, latestYear, windowLabel,
    canShiftBack, canShiftForward, outsideWindowCount, shiftWindow, jumpToCurrent, jumpToEarliest, isLockedYear,
    outcomes, highlightQuery, soPiMap,
    allAvailableCourses, courses, mappedCourses, mappings, backendRows,
    load, save,
    piCountForOutcome, piName, formatSlot, describeMapping,
    coursesInCell, courseOutcomeEntries, courseOutcomePis, courseSummary, piUsage,
    addMapping, updateMapping, removeMapping,
    outcomeDescriptionError, updateOutcomeDescription,
    addStudentOutcome, addPerformanceIndicator, removePerformanceIndicator, findPi, updatePiDetails,
    persistRubric, findExistingCourse, createCourse,
  };
});
