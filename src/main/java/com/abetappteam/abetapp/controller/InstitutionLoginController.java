package com.abetappteam.abetapp.controller;

import com.abetappteam.abetapp.dto.ApiResponse;
import com.abetappteam.abetapp.service.InstitutionService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/institution")
public class InstitutionLoginController {

    @Autowired
    private InstitutionService institutionService;

    @PostMapping("/login")
    public ResponseEntity<ApiResponse<Boolean>> institutionLogin(@RequestParam Long institutionId) {
        boolean exists = institutionService.findByIdOptional(institutionId).isPresent();
        return ResponseEntity.ok(ApiResponse.success(
                exists,
                exists ? "Institution verified" : "Institution not found"));
    }
}