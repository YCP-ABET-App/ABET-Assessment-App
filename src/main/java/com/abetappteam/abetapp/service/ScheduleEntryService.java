package com.abetappteam.abetapp.service;

import com.abetappteam.abetapp.dto.ScheduleRowDTO;
import com.abetappteam.abetapp.dto.ScheduleSaveResult;
import com.abetappteam.abetapp.entity.PerformanceIndicator;
import com.abetappteam.abetapp.entity.Requests.ScheduleEntry.ScheduleEntrySearchRequest;
import com.abetappteam.abetapp.entity.ScheduleEntry;
import com.abetappteam.abetapp.entity.Semester;
import com.abetappteam.abetapp.entity.Semester.SemesterType;
import com.abetappteam.abetapp.exception.BadRequestException;
import com.abetappteam.abetapp.exception.BusinessException;
import com.abetappteam.abetapp.repository.ScheduleEntryRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.*;

@Service
public class ScheduleEntryService extends BaseService<ScheduleEntry, Long, ScheduleEntryRepository> {

    @Autowired private SemesterService semesterService;
    @Autowired private PerformanceIndicatorService performanceIndicatorService;

    @Autowired
    public ScheduleEntryService(ScheduleEntryRepository repository) { super(repository); }

    @Override
    protected String getEntityName() { return "ScheduleEntry"; }

    private record Key(int semesterId, int courseId, int indicatorId) {}

    @Transactional
    public ScheduleEntry createScheduleEntry(int semesterId, int courseId, int programId, int indicatorId) {
        if (repository.existsBySemesterIdAndCourseIdAndProgramIdAndIndicatorId(semesterId, courseId, indicatorId, programId)) {
            throw new IllegalArgumentException("This schedule entry already exists.");
        }
        ScheduleEntry scheduleEntry = new ScheduleEntry(semesterId, courseId, programId, indicatorId);
        logger.info("Creating new ScheduleEntry mapping: {}", scheduleEntry);
        return repository.save(scheduleEntry);
    }

    @Transactional
    public void removeScheduleEntry(Long id) {
        ScheduleEntry scheduleEntry = findById(id);
        logger.info("Removing ScheduleEntry mapping with id {}: {}", id, scheduleEntry);
        repository.delete(scheduleEntry);
    }

    @Transactional(readOnly = true)
    public List<ScheduleEntry> searchScheduleEntry(ScheduleEntrySearchRequest request) {
        logger.info("Searching ScheduleEntry with criteria: {}", request);
        return repository.searchScheduleEntry(request);
    }

    // ------------------------------------------------------------------
    // 6-year schedule: load
    // ------------------------------------------------------------------
    @Transactional(readOnly = true)
    public List<ScheduleRowDTO> loadSchedule(int programId) {
        Map<Integer, Semester> semesters = new HashMap<>();
        Map<Integer, PerformanceIndicator> indicators = new HashMap<>();
        List<ScheduleRowDTO> rows = new ArrayList<>();

        for (ScheduleEntry e : repository.findByProgramIdAndActiveTrue(programId)) {
            Semester s = semesters.computeIfAbsent(e.getSemesterId(),
                    id -> semesterService.findById((long) id));

            if (s.getType() == SemesterType.TBD) {
                // TBD rows store the outcome's placeholder PI; translate back to the outcome.
                PerformanceIndicator pi = indicators.computeIfAbsent(e.getIndicatorId(),
                        id -> performanceIndicatorService.findById((long) id));
                rows.add(new ScheduleRowDTO(e.getCourseId(), "TBD", null, null,
                        pi.getStudentOutcomeId().intValue()));
            } else {
                rows.add(new ScheduleRowDTO(e.getCourseId(), s.getType().name(),
                        s.getAcademicYear(), e.getIndicatorId(), null));
            }
        }
        return rows;
    }

    // ------------------------------------------------------------------
    // 6-year schedule: versioned save (diff, never delete)
    // ------------------------------------------------------------------
    @Transactional
    public ScheduleSaveResult replaceSchedule(int programId, List<ScheduleRowDTO> rows, boolean confirmCurrent) {
        Long pid = (long) programId;

        // 1) Resolve every submitted row to concrete IDs (auto-creating semesters / placeholder PIs).
        Map<Key, Semester> desired = new LinkedHashMap<>();
        for (ScheduleRowDTO row : rows) {
            Semester semester;
            int indicatorId;

            if ("TBD".equalsIgnoreCase(row.semesterType())) {
                if (row.outcomeId() == null) {
                    throw new BadRequestException("TBD rows must include an outcomeId");
                }
                semester = semesterService.getOrCreateTbdSemester(pid);
                indicatorId = performanceIndicatorService
                        .getOrCreateOutcomePlaceholder(row.outcomeId().longValue(), pid)
                        .getId().intValue();
            } else {
                if (row.indicatorId() == null || row.academicYear() == null) {
                    throw new BadRequestException("Scheduled rows must include academicYear and indicatorId");
                }
                SemesterType type;
                try {
                    type = SemesterType.valueOf(row.semesterType().toUpperCase());
                } catch (IllegalArgumentException ex) {
                    throw new BadRequestException("Unknown semester type: " + row.semesterType());
                }
                semester = semesterService.findOrCreateScheduledSemester(pid, type, row.academicYear());
                indicatorId = row.indicatorId();
            }
            desired.putIfAbsent(new Key(semester.getId().intValue(), row.courseId(), indicatorId), semester);
        }

        // 2) Current active entries for this program.
        Map<Key, ScheduleEntry> existing = new HashMap<>();
        for (ScheduleEntry e : repository.findByProgramIdAndActiveTrue(programId)) {
            existing.put(new Key(e.getSemesterId(), e.getCourseId(), e.getIndicatorId()), e);
        }

        int created = 0, deactivated = 0, unchanged = 0;

        // 3) Deactivate entries that are no longer wanted (history is kept).
        for (Map.Entry<Key, ScheduleEntry> entry : existing.entrySet()) {
            if (desired.containsKey(entry.getKey())) continue;
            Semester s = semesterService.findById((long) entry.getKey().semesterId());
            assertEditable(s, confirmCurrent);
            entry.getValue().setActive(false);
            repository.save(entry.getValue());
            deactivated++;
        }

        // 4) Insert new entries; untouched entries keep their IDs (so measures stay attached).
        for (Map.Entry<Key, Semester> d : desired.entrySet()) {
            if (existing.containsKey(d.getKey())) { unchanged++; continue; }
            assertEditable(d.getValue(), confirmCurrent);
            Key k = d.getKey();
            repository.save(new ScheduleEntry(k.semesterId(), k.courseId(), programId, k.indicatorId()));
            created++;
        }

        logger.info("Schedule saved for program {}: {} created, {} deactivated, {} unchanged",
                programId, created, deactivated, unchanged);
        return new ScheduleSaveResult(created, deactivated, unchanged);
    }

    /** Past = locked. In progress = needs confirmation. Future / TBD = free. */
    private void assertEditable(Semester s, boolean confirmCurrent) {
        if (s.getType() == SemesterType.TBD || s.getStartDate() == null || s.getEndDate() == null) return;
        LocalDate today = LocalDate.now();
        if (s.getEndDate().isBefore(today)) {
            throw new BusinessException(s.getName() + " has ended; its schedule is locked and cannot be changed");
        }
        if (!s.getStartDate().isAfter(today) && !confirmCurrent) {
            throw new BusinessException(s.getName() + " is currently in progress; confirm to change its schedule");
        }
    }
}