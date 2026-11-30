package az.borcdefteri.profile;

import az.borcdefteri.audit.AuditService;
import az.borcdefteri.common.ApiException;
import az.borcdefteri.common.AppProperties;
import az.borcdefteri.common.Passwords;
import az.borcdefteri.tenant.CurrentMember;
import az.borcdefteri.tenant.TenantService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

/**
 * "Hesabı sil" (Google Play requires it for apps with sign-up): the signed-in user asks for their account to be
 * deleted — for a store owner the whole store with all its data, for an employee only their own user. The request
 * is confirmed with the current password and kept for the platform admin, who is e-mailed when SMTP is configured,
 * sees it in GET /api/admin/account-deletions, deletes the data and marks it done.
 */
@RestController
public class AccountDeletionService {

    private static final Logger log = LoggerFactory.getLogger(AccountDeletionService.class);

    public record Request(@NotBlank @Size(max = 72) String currentPassword, @Size(max = 500) String reason) {}

    public record Status(boolean pending, UUID id, boolean wholeStore, OffsetDateTime requestedAt) {}

    public record AdminRow(UUID id, UUID userId, String fullName, String email, UUID storeId, String storeName,
                           boolean wholeStore, String reason, String status, OffsetDateTime createdAt,
                           OffsetDateTime handledAt) {}

    private final JdbcClient jdbc;
    private final TenantService tenant;
    private final PasswordEncoder passwordEncoder;
    private final AuditService audit;
    private final ObjectProvider<JavaMailSender> mail;
    private final String mailHost;
    private final AppProperties props;

    public AccountDeletionService(JdbcClient jdbc, TenantService tenant, PasswordEncoder passwordEncoder, AuditService audit,
                                  ObjectProvider<JavaMailSender> mail, @Value("${spring.mail.host:}") String mailHost,
                                  AppProperties props) {
        this.jdbc = jdbc;
        this.tenant = tenant;
        this.passwordEncoder = passwordEncoder;
        this.audit = audit;
        this.mail = mail;
        this.mailHost = mailHost;
        this.props = props;
    }

    /** Works without an active subscription too: a user whose subscription ended may still leave. */
    @GetMapping("/api/profile/deletion-request")
    public Status status() {
        CurrentMember m = tenant.requireMember();
        return open(m.userId());
    }

    @PostMapping("/api/profile/deletion-request")
    @Transactional
    public Status request(@Valid @RequestBody Request req) {
        CurrentMember m = tenant.requireMember();
        String hash = jdbc.sql("SELECT password_hash FROM users WHERE id = :id").param("id", m.userId())
                .query(String.class).single();
        if (!Passwords.fitsBcrypt(req.currentPassword()) || !passwordEncoder.matches(req.currentPassword(), hash)) {
            throw ApiException.badRequest("WRONG_PASSWORD", "Cari şifrə yanlışdır");
        }
        Status existing = open(m.userId());
        if (existing.pending()) {
            return existing;
        }
        boolean wholeStore = "STORE_OWNER".equals(m.role());
        String reason = req.reason() == null || req.reason().isBlank() ? null : req.reason().trim();
        jdbc.sql("""
                INSERT INTO account_deletion_requests (id, user_id, store_id, whole_store, reason)
                VALUES (:id, :userId, :storeId, :whole, :reason)
                """)
                .param("id", UUID.randomUUID()).param("userId", m.userId()).param("storeId", m.storeId())
                .param("whole", wholeStore).param("reason", reason).update();
        audit.log(m.storeId(), m.userId(), "ACCOUNT_DELETION_REQUESTED", "USER", m.userId().toString(),
                wholeStore ? "Mağaza və bütün məlumatları" : "Yalnız istifadəçi");
        notifyAdmin(m, wholeStore, reason);
        return open(m.userId());
    }

    @PostMapping("/api/profile/deletion-request/cancel")
    @Transactional
    public Status cancel() {
        CurrentMember m = tenant.requireMember();
        int n = jdbc.sql("""
                UPDATE account_deletion_requests SET status = 'CANCELLED', handled_at = now()
                WHERE user_id = :userId AND status = 'PENDING'
                """).param("userId", m.userId()).update();
        if (n > 0) {
            audit.log(m.storeId(), m.userId(), "ACCOUNT_DELETION_CANCELLED", "USER", m.userId().toString(), null);
        }
        return open(m.userId());
    }

    /** Platform admin: open requests first, then the latest handled ones. */
    @GetMapping("/api/admin/account-deletions")
    public List<AdminRow> list() {
        tenant.requireSuperAdmin();
        return jdbc.sql("""
                SELECT r.id, r.user_id, u.full_name, u.email, r.store_id, s.name AS store_name, r.whole_store, r.reason,
                       r.status, r.created_at, r.handled_at
                FROM account_deletion_requests r
                JOIN users u ON u.id = r.user_id
                LEFT JOIN stores s ON s.id = r.store_id
                ORDER BY (r.status = 'PENDING') DESC, r.created_at DESC
                LIMIT 200
                """)
                .query((rs, n) -> new AdminRow(rs.getObject("id", UUID.class), rs.getObject("user_id", UUID.class),
                        rs.getString("full_name"), rs.getString("email"), rs.getObject("store_id", UUID.class),
                        rs.getString("store_name"), rs.getBoolean("whole_store"), rs.getString("reason"),
                        rs.getString("status"), rs.getObject("created_at", OffsetDateTime.class),
                        rs.getObject("handled_at", OffsetDateTime.class)))
                .list();
    }

    /** Platform admin: the data is deleted — close the request. */
    @PostMapping("/api/admin/account-deletions/{id}/done")
    @Transactional
    public void done(@PathVariable UUID id) {
        tenant.requireSuperAdmin();
        int n = jdbc.sql("""
                UPDATE account_deletion_requests SET status = 'DONE', handled_at = now()
                WHERE id = :id AND status = 'PENDING'
                """).param("id", id).update();
        if (n == 0) {
            throw ApiException.notFound("Açıq silinmə istəyi tapılmadı");
        }
    }

    private Status open(UUID userId) {
        return jdbc.sql("""
                SELECT id, whole_store, created_at FROM account_deletion_requests
                WHERE user_id = :userId AND status = 'PENDING'
                """).param("userId", userId)
                .query((rs, n) -> new Status(true, rs.getObject("id", UUID.class), rs.getBoolean("whole_store"),
                        rs.getObject("created_at", OffsetDateTime.class)))
                .optional()
                .orElse(new Status(false, null, false, null));
    }

    private void notifyAdmin(CurrentMember m, boolean wholeStore, String reason) {
        String to = props.bootstrap() == null ? null : props.bootstrap().superAdminEmail();
        JavaMailSender sender = mail.getIfAvailable();
        if (mailHost == null || mailHost.isBlank() || sender == null || to == null || to.isBlank()) {
            log.info("Account deletion requested: user {} store {} wholeStore={}", m.userId(), m.storeId(), wholeStore);
            return;
        }
        try {
            String from = props.passwordReset() == null ? null : props.passwordReset().mailFrom();
            SimpleMailMessage msg = new SimpleMailMessage();
            if (from != null && !from.isBlank()) {
                msg.setFrom(from);
            }
            msg.setTo(to);
            msg.setSubject("HesabPro — hesabın silinməsi istənilib: " + m.storeName());
            msg.setText("Mağaza: " + m.storeName() + "\nİstifadəçi: " + m.userId()
                    + "\nSilinəcək: " + (wholeStore ? "mağaza və bütün məlumatları" : "yalnız bu istifadəçi")
                    + (reason == null ? "" : "\nSəbəb: " + reason)
                    + "\n\nAdmin: GET /api/admin/account-deletions");
            sender.send(msg);
        } catch (RuntimeException e) {
            log.warn("Account deletion e-mail failed: {}", e.getMessage());
        }
    }
}
