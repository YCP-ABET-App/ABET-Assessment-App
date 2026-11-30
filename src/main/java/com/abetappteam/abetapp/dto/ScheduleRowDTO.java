package com.abetappteam.abetapp.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

/*
 * One cell of the 6-year schedule, in frontend terms (no semester IDs).
 *  - Normal row: semesterType FALL/SPRING/SUMMER + academicYear (START year) + indicatorId
 *  - TBD row:    semesterType TBD, academicYear null, indicatorId null, outcomeId set
 * Used for both GET (load) and PUT (save).
 */
public record ScheduleRowDTO(
        @NotNull Integer courseId,
        @NotBlank String semesterType,
        Integer academicYear,
        Integer indicatorId,
        Integer outcomeId
) {}
