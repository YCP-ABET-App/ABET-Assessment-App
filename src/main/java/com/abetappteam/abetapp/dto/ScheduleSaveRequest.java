package com.abetappteam.abetapp.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.util.List;

public record ScheduleSaveRequest(
        @NotNull @Valid List<ScheduleRowDTO> entries,
        boolean confirmCurrent   // must be true to change a semester that is currently in progress
) {}
