package com.abetappteam.abetapp.dto;

import com.abetappteam.abetapp.entity.Outcome;
import com.abetappteam.abetapp.entity.PerformanceIndicator;
import java.util.List;

/* One outcome plus its ACTIVE indicators. maxIndicatorNumber includes inactive PIs (numbers are never reused). */
public record OutcomeWithIndicatorsDTO(
        Outcome outcome,
        List<PerformanceIndicator> indicators,
        int maxIndicatorNumber
) {}
