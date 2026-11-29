package com.abetappteam.abetapp.controller;

import com.abetappteam.abetapp.dto.*;
import com.abetappteam.abetapp.entity.ScheduleEntry;
import com.abetappteam.abetapp.entity.Requests.ScheduleEntry.ScheduleEntrySearchRequest;
import com.abetappteam.abetapp.exception.ForbiddenException;
import com.abetappteam.abetapp.security.JwtUtil;
import com.abetappteam.abetapp.service.ScheduleEntryService;

import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/schedule-entry")
public class ScheduleEntryController extends BaseController {

    @Autowired private ScheduleEntryService scheduleEntryService;
    @Autowired private JwtUtil jwtUtil;

    @GetMapping
    public ResponseEntity<ApiResponse<List<ScheduleEntry>>> searchScheduleEntry(
            @RequestParam(required = false) Integer id,
            @RequestParam(required = false) Integer semesterId,
            @RequestParam(required = false) Integer courseId,
            @RequestParam(required = false) Integer programId,
            @RequestParam(required = false) Integer indicatorId) {
        ScheduleEntrySearchRequest request = new ScheduleEntrySearchRequest(id, semesterId, courseId, programId, indicatorId);
        logger.info("Fetching ScheduleEntry with request: {}", request);
        return success(scheduleEntryService.searchScheduleEntry(request), "ScheduleEntry results retrieved successfully");
    }

    /** Load the 6-year schedule for a program (active entries only, in frontend terms). */
    @GetMapping("/program/{programId}/schedule")
    public ResponseEntity<ApiResponse<List<ScheduleRowDTO>>> loadSchedule(@PathVariable int programId) {
        return success(scheduleEntryService.loadSchedule(programId), "Schedule retrieved successfully");
    }

    /** Versioned save: diffs against the active schedule, deactivates removed rows, inserts new ones. */
    @PutMapping("/program/{programId}/schedule")
    public ResponseEntity<ApiResponse<ScheduleSaveResult>> saveSchedule(
            @PathVariable int programId,
            @RequestHeader("Authorization") String authHeader,
            @Valid @RequestBody ScheduleSaveRequest body) {
        requireCurrentProgram(programId, authHeader);
        ScheduleSaveResult result = scheduleEntryService.replaceSchedule(programId, body.entries(), body.confirmCurrent());
        return success(result, "Schedule saved successfully");
    }

    @PostMapping
    public ResponseEntity<?> createScheduleEntry(@RequestBody ScheduleEntry body) {
        logger.info("Creating ScheduleEntry mapping: {}", body);
        ScheduleEntry created = scheduleEntryService.createScheduleEntry(
                body.getSemesterId(), body.getCourseId(), body.getProgramId(), body.getIndicatorId());
        return success(created, "ScheduleEntry created successfully");
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<?> deleteScheduleEntry(@PathVariable Long id) {
        logger.info("Deleting ScheduleEntry with id: {}", id);
        validateId(id);
        scheduleEntryService.removeScheduleEntry(id);
        return success(null, "ScheduleEntry deleted successfully");
    }

    private void requireCurrentProgram(int programId, String authHeader) {
        Long tokenProgramId = jwtUtil.extractProgramId(authHeader.substring(7));
        if (tokenProgramId == null || tokenProgramId.intValue() != programId) {
            throw new ForbiddenException("You can only change the schedule of your current program");
        }
    }
}
