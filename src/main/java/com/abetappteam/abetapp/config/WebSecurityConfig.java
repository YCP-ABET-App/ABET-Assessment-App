package com.abetappteam.abetapp.config;

import com.abetappteam.abetapp.filter.RateLimitingFilter;
import com.abetappteam.abetapp.security.JwtAuthenticationFilter;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.annotation.web.configurers.HeadersConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;

@Configuration
@EnableWebSecurity
public class WebSecurityConfig {

    @Autowired
    private JwtAuthenticationFilter jwtAuthFilter;

    @Autowired
    private RateLimitingFilter rateLimitingFilter;

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        http
                .csrf(AbstractHttpConfigurer::disable)
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth
                        // Public endpoints
                        .requestMatchers(
                                "/", "/index.html",
                                "/favicon.ico",
                                "/assets/**",
                                "/css/**",
                                "/js/**",
                                "/images/**",
                                "/fonts/**",
                                "/signup",
                                "/login",
                                "/test-connection",
                                "/h2-console/**"
                        ).permitAll()
                        // Public API endpoints
                        .requestMatchers(
                                "/api/users/login",
                                "/api/users/signup",
                                "/api/institution/login",
                                "/api/institution/public",
                                "/api/auth/recovery/send",
                                "/api/auth/recovery/reset",
                                "/api/setup/status",
                                "/api/setup"
                        ).permitAll()
                        // Protected API endpoints
                        .requestMatchers("/api/admin/**").hasAnyRole("ADMIN", "SUPER")
                        .requestMatchers("/api/instructor/**").hasAnyRole("ADMIN", "INSTRUCTOR", "SUPER")
                        .requestMatchers("/api/hello").authenticated()
                        // Writes require instructor/admin/super — observers are read-only
                        .requestMatchers(HttpMethod.POST, "/api/**")
                            .hasAnyRole("ADMIN", "INSTRUCTOR", "SUPER")
                        .requestMatchers(HttpMethod.PUT, "/api/**")
                            .hasAnyRole("ADMIN", "INSTRUCTOR", "SUPER")
                        .requestMatchers(HttpMethod.PATCH, "/api/**")
                            .hasAnyRole("ADMIN", "INSTRUCTOR", "SUPER")
                        .requestMatchers(HttpMethod.DELETE, "/api/**")
                            .hasAnyRole("ADMIN", "INSTRUCTOR", "SUPER")
                        .requestMatchers(HttpMethod.GET, "/api/**").authenticated()
                        .requestMatchers("/api/**").authenticated()
                        // Everything else (for Vue routing)
                        .anyRequest().permitAll()
                )
                .headers(headers -> headers.frameOptions(HeadersConfigurer.FrameOptionsConfig::disable))
                .formLogin(AbstractHttpConfigurer::disable)
                .httpBasic(AbstractHttpConfigurer::disable)
                .addFilterBefore(rateLimitingFilter, UsernamePasswordAuthenticationFilter.class)
                .addFilterBefore(jwtAuthFilter, UsernamePasswordAuthenticationFilter.class);

        return http.build();
    }

    @Bean
    public BCryptPasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }
}