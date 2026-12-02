package az.borcdefteri.admin;

import az.borcdefteri.audit.AuditService;
import az.borcdefteri.common.ApiException;
import az.borcdefteri.config.JwtService;
import az.borcdefteri.tenant.TenantService;
import jakarta.validation.constraints.Size;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.Duration;
import java.util.Map;
import java.util.UUID;

/**
 * "Mağazaya bax": the super admin sees a store's screens as its owner does, to help with a support question.
 * The token is read-only (the filter refuses everything but GET), works only in that store, carries no admin
 * rights and lasts {@link #MINUTES} minutes. Every view is written to the store's audit log with the admin's name.
 */
@RestController
public class AdminViewService {

    static final int MINUTES = 30;

    public record ViewRequest(@Size(max = 300) String reason) {}

    private final JdbcClient jdbc;
    private final TenantService tenant;
    private final JwtService jwt;
    private final AuditService audit;

    public AdminViewService(JdbcClient jdbc, TenantService tenant, JwtService jwt, AuditService audit) {
        this.jdbc = jdbc;
        this.tenant = tenant;
        this.jwt = jwt;
        this.audit = audit;
    }

    @PostMapping("/api/admin/stores/{id}/view")
    @Transactional
    public Map<String, Object> view(@PathVariable UUID id, @RequestBody(required = false) ViewRequest req) {
        tenant.requireSuperAdmin();
        record Owner(UUID userId, String storeName) {}
        Owner owner = jdbc.sql("""
                SELECT m.user_id, s.name FROM store_members m JOIN stores s ON s.id = m.store_id
                WHERE m.store_id = :s AND m.role = 'STORE_OWNER' AND m.active ORDER BY m.created_at LIMIT 1
                """).param("s", id).query((rs, n) -> new Owner(rs.getObject("user_id", UUID.class), rs.getString("name")))
                .optional().orElseThrow(() -> ApiException.notFound("Mağazanın aktiv sahibi tapılmadı"));
        UUID admin = tenant.currentUserId();
        String reason = req == null || req.reason() == null || req.reason().isBlank() ? "" : ": " + req.reason().trim();
        audit.log(id, admin, "STORE_VIEWED_BY_ADMIN", "STORE", id.toString(),
                "Platforma administratoru mağazaya baxdı (yalnız oxumaq, " + MINUTES + " dəq)" + reason);
        return Map.of("token", jwt.issueView(owner.userId(), id, admin, Duration.ofMinutes(MINUTES)),
                "storeName", owner.storeName(), "minutes", MINUTES);
    }
}
