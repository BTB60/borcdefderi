package az.borcdefteri.config;

import az.borcdefteri.common.AppProperties;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.Arrays;
import java.util.List;
import java.util.Map;

@Configuration
@EnableWebSecurity
public class SecurityConfig {

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder(12);
    }

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http,
                                                   JwtService jwtService,
                                                   AppProperties props,
                                                   ObjectMapper objectMapper,
                                                   org.springframework.jdbc.core.simple.JdbcClient jdbc) throws Exception {
        http
                .csrf(AbstractHttpConfigurer::disable)
                .cors(Customizer.withDefaults())
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .httpBasic(AbstractHttpConfigurer::disable)
                .formLogin(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable)
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()
                        .requestMatchers("/api/health", "/actuator/health", "/api/auth/**", "/api/public/**").permitAll()
                        // Error dispatches must keep their real status (404/500), not become 401.
                        .requestMatchers("/error").permitAll()
                        // Köməkçi admin (SUPPORT_ADMIN): only these admin calls; everything else under /api/admin stays SUPER_ADMIN
                        .requestMatchers(HttpMethod.GET, "/api/admin/stores", "/api/admin/stores/*", "/api/admin/subscriptions",
                                "/api/admin/subscriptions/*/receipt", "/api/admin/subscriptions/*/invoice", "/api/admin/follow-ups", "/api/admin/stores/*/notes")
                        .hasAnyRole("SUPER_ADMIN", "SUPPORT_ADMIN")
                        .requestMatchers(HttpMethod.POST, "/api/admin/subscriptions/*/approve", "/api/admin/subscriptions/*/reject",
                                "/api/admin/stores/*/remind", "/api/admin/stores/*/notes", "/api/admin/notes/*/done")
                        .hasAnyRole("SUPER_ADMIN", "SUPPORT_ADMIN")
                        .requestMatchers(HttpMethod.PUT, "/api/admin/stores/*/tags").hasAnyRole("SUPER_ADMIN", "SUPPORT_ADMIN")
                        .requestMatchers(HttpMethod.DELETE, "/api/admin/notes/*").hasAnyRole("SUPER_ADMIN", "SUPPORT_ADMIN")
                        // Dəstək müraciətləri: köməkçi admins answer them too
                        .requestMatchers("/api/admin/support", "/api/admin/support/**").hasAnyRole("SUPER_ADMIN", "SUPPORT_ADMIN")
                        .requestMatchers("/api/admin/**").hasRole("SUPER_ADMIN")
                        .anyRequest().authenticated())
                .exceptionHandling(ex -> ex
                        .authenticationEntryPoint((req, res, e) ->
                                writeError(res, objectMapper, 401, "UNAUTHORIZED", "Giriş tələb olunur"))
                        .accessDeniedHandler((req, res, e) ->
                                writeError(res, objectMapper, 403, "FORBIDDEN", "Bu əməliyyat üçün icazəniz yoxdur")))
                .addFilterBefore(new RateLimitFilter(props.rateLimit().authRequestsPerMinute(), objectMapper),
                        UsernamePasswordAuthenticationFilter.class)
                .addFilterBefore(new JwtAuthenticationFilter(jwtService, jdbc), UsernamePasswordAuthenticationFilter.class);
        return http.build();
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource(AppProperties props) {
        CorsConfiguration config = new CorsConfiguration();
        List<String> origins = Arrays.stream(props.cors().allowedOrigins().split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .toList();
        // Patterns allow entries like https://borcdefderi-*-btb60s-projects.vercel.app (Vercel preview
        // deployments) next to exact origins. Without credentials a pattern only widens which pages may call.
        config.setAllowedOriginPatterns(origins);
        config.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        config.setAllowedHeaders(List.of("Authorization", "Content-Type", "Accept"));
        config.setExposedHeaders(List.of("Content-Disposition"));
        config.setAllowCredentials(false);
        config.setMaxAge(3600L);
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/api/**", config);
        return source;
    }

    static void writeError(HttpServletResponse res, ObjectMapper mapper, int status, String code, String message)
            throws java.io.IOException {
        res.setStatus(status);
        res.setContentType(MediaType.APPLICATION_JSON_VALUE);
        res.setCharacterEncoding("UTF-8");
        mapper.writeValue(res.getOutputStream(), Map.of("error", code, "message", message));
    }
}
