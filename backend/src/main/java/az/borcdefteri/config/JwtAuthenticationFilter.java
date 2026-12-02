package az.borcdefteri.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.time.OffsetDateTime;
import java.time.temporal.ChronoUnit;
import java.util.List;

/**
 * Reads "Authorization: Bearer &lt;jwt&gt;" and populates the security context. Not a Spring bean on purpose.
 * A valid signature is not enough: the user must still exist and be enabled, and the token must have been issued
 * after the last password change (changing the password signs out every other device).
 */
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private final JwtService jwtService;
    private final JdbcClient jdbc;

    public JwtAuthenticationFilter(JwtService jwtService, JdbcClient jdbc) {
        this.jwtService = jwtService;
        this.jdbc = jdbc;
    }

    private record UserState(boolean enabled, OffsetDateTime passwordChangedAt) {}

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String header = request.getHeader("Authorization");
        if (header != null && header.startsWith("Bearer ")) {
            AuthenticatedUser user = jwtService.parse(header.substring(7).trim()).filter(this::stillValid).orElse(null);
            if (user != null) {
                if (user.viewOnly() && !READ_METHODS.contains(request.getMethod())) {
                    // Admin "Mağazaya bax" is read-only: nothing may be changed in the store with this token
                    response.setStatus(HttpServletResponse.SC_FORBIDDEN);
                    response.setContentType("application/json;charset=UTF-8");
                    response.getWriter().write("{\"error\":\"VIEW_ONLY\",\"message\":\"Baxış rejimi: burada heç nə dəyişmək olmaz\"}");
                    return;
                }
                String authority = user.viewOnly() ? "ROLE_USER"
                        : "SUPER_ADMIN".equals(user.platformRole()) ? "ROLE_SUPER_ADMIN"
                        : "SUPPORT_ADMIN".equals(user.platformRole()) ? "ROLE_SUPPORT_ADMIN" : "ROLE_USER";
                var auth = new UsernamePasswordAuthenticationToken(
                        user, null, List.of(new SimpleGrantedAuthority(authority)));
                SecurityContextHolder.getContext().setAuthentication(auth);
            }
        }
        chain.doFilter(request, response);
    }

    private static final java.util.Set<String> READ_METHODS = java.util.Set.of("GET", "HEAD", "OPTIONS");

    private boolean stillValid(AuthenticatedUser user) {
        UserState state = jdbc.sql("SELECT enabled, password_changed_at FROM users WHERE id = :id")
                .param("id", user.userId())
                .query((rs, n) -> new UserState(rs.getBoolean("enabled"), rs.getObject("password_changed_at", OffsetDateTime.class)))
                .optional().orElse(null);
        if (state == null || !state.enabled()) {
            return false;
        }
        if (user.viewOnly()) {
            // the admin who opened the view must still be an enabled platform super admin, and the owner must
            // still own that store
            boolean viewer = jdbc.sql("SELECT COUNT(*) FROM users WHERE id = :id AND enabled AND platform_role = 'SUPER_ADMIN'")
                    .param("id", user.viewerId()).query(Long.class).single() > 0;
            boolean owner = jdbc.sql("""
                    SELECT COUNT(*) FROM store_members WHERE user_id = :u AND store_id = :s AND role = 'STORE_OWNER' AND active
                    """).param("u", user.userId()).param("s", user.viewStoreId()).query(Long.class).single() > 0;
            if (!viewer || !owner) return false;
        }
        // JWT "iat" has whole-second precision; the token issued together with the password change stays valid.
        return state.passwordChangedAt() == null
                || !user.issuedAt().isBefore(state.passwordChangedAt().toInstant().truncatedTo(ChronoUnit.SECONDS));
    }
}
