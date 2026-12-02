package az.borcdefteri.support;

import az.borcdefteri.audit.AuditService;
import az.borcdefteri.common.ApiException;
import az.borcdefteri.notifications.NotificationService;
import az.borcdefteri.tenant.CurrentMember;
import az.borcdefteri.tenant.TenantService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

/**
 * Dəstək müraciətləri: a store writes to the platform team from the app ("Kömək"); the admin answers in the
 * admin panel ("Dəstək"). Any member of the store may write (also when the subscription has run out — that is
 * when help is needed most). Status: OPEN = waiting for the team, ANSWERED = waiting for the store, CLOSED.
 */
@RestController
public class SupportService {

    public record Ticket(UUID id, UUID storeId, String storeName, String subject, String status, String createdByName,
                         OffsetDateTime createdAt, OffsetDateTime updatedAt, String lastMessage, boolean lastFromAdmin) {}

    public record Message(UUID id, String authorName, boolean fromAdmin, String body, OffsetDateTime createdAt) {}

    public record Thread(Ticket ticket, List<Message> messages) {}

    public record NewTicket(@NotBlank @Size(max = 150) String subject, @NotBlank @Size(max = 4000) String body) {}

    public record Reply(@NotBlank @Size(max = 4000) String body) {}

    public record StatusChange(@NotBlank @Pattern(regexp = "OPEN|ANSWERED|CLOSED") String status) {}

    private static final String SELECT = """
            SELECT t.id, t.store_id, s.name AS store_name, t.subject, t.status, u.full_name AS created_by_name,
                   t.created_at, t.updated_at, lm.body AS last_body, lm.from_admin AS last_from_admin
            FROM support_tickets t
            JOIN stores s ON s.id = t.store_id
            JOIN users u ON u.id = t.created_by
            LEFT JOIN LATERAL (SELECT m.body, m.from_admin FROM support_messages m WHERE m.ticket_id = t.id
                               ORDER BY m.created_at DESC LIMIT 1) lm ON TRUE
            """;

    private final JdbcClient jdbc;
    private final TenantService tenant;
    private final NotificationService notifications;
    private final AuditService audit;

    public SupportService(JdbcClient jdbc, TenantService tenant, NotificationService notifications, AuditService audit) {
        this.jdbc = jdbc;
        this.tenant = tenant;
        this.notifications = notifications;
        this.audit = audit;
    }

    // ---------- store side ----------

    @GetMapping("/api/support/tickets")
    public List<Ticket> myTickets() {
        CurrentMember m = tenant.requireMember();
        return jdbc.sql(SELECT + " WHERE t.store_id = :s ORDER BY t.updated_at DESC LIMIT 100")
                .param("s", m.storeId()).query(this::map).list();
    }

    @PostMapping("/api/support/tickets")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Thread open(@Valid @RequestBody NewTicket req) {
        CurrentMember m = tenant.requireMember();
        long open = jdbc.sql("SELECT COUNT(*) FROM support_tickets WHERE store_id = :s AND status <> 'CLOSED'")
                .param("s", m.storeId()).query(Long.class).single();
        if (open >= 10) throw ApiException.conflict("TOO_MANY_TICKETS", "Açıq müraciətləriniz çoxdur — əvvəlkilərə cavab gözləyin");
        UUID id = UUID.randomUUID();
        jdbc.sql("INSERT INTO support_tickets (id, store_id, created_by, subject) VALUES (:id, :s, :u, :subj)")
                .param("id", id).param("s", m.storeId()).param("u", m.userId()).param("subj", req.subject().trim()).update();
        addMessage(id, m.userId(), false, req.body());
        audit.log(m.storeId(), m.userId(), "SUPPORT_TICKET_OPENED", "SUPPORT_TICKET", id.toString(), req.subject().trim());
        return thread(id);
    }

    @GetMapping("/api/support/tickets/{id}")
    public Thread mine(@PathVariable UUID id) {
        ownTicket(id);
        return thread(id);
    }

    @PostMapping("/api/support/tickets/{id}/messages")
    @Transactional
    public Thread reply(@PathVariable UUID id, @Valid @RequestBody Reply req) {
        CurrentMember m = ownTicket(id);
        addMessage(id, m.userId(), false, req.body());
        jdbc.sql("UPDATE support_tickets SET status = 'OPEN', closed_at = NULL, updated_at = now() WHERE id = :id")
                .param("id", id).update();
        return thread(id);
    }

    @PostMapping("/api/support/tickets/{id}/close")
    @Transactional
    public Thread close(@PathVariable UUID id) {
        ownTicket(id);
        jdbc.sql("UPDATE support_tickets SET status = 'CLOSED', closed_at = now(), updated_at = now() WHERE id = :id")
                .param("id", id).update();
        return thread(id);
    }

    private CurrentMember ownTicket(UUID id) {
        CurrentMember m = tenant.requireMember();
        boolean mine = jdbc.sql("SELECT COUNT(*) FROM support_tickets WHERE id = :id AND store_id = :s")
                .param("id", id).param("s", m.storeId()).query(Long.class).single() > 0;
        if (!mine) throw ApiException.notFound("Müraciət tapılmadı");
        return m;
    }

    // ---------- admin side ----------

    @GetMapping("/api/admin/support")
    public List<Ticket> all(@RequestParam(required = false) String status) {
        tenant.requirePlatformAdmin();
        String where = status == null || status.isBlank() ? "" : " WHERE t.status = :st";
        var q = jdbc.sql(SELECT + where + " ORDER BY CASE t.status WHEN 'OPEN' THEN 0 WHEN 'ANSWERED' THEN 1 ELSE 2 END, t.updated_at DESC LIMIT 300");
        if (!where.isEmpty()) q = q.param("st", status);
        return q.query(this::map).list();
    }

    @GetMapping("/api/admin/support/{id}")
    public Thread adminThread(@PathVariable UUID id) {
        tenant.requirePlatformAdmin();
        return thread(id);
    }

    @PostMapping("/api/admin/support/{id}/messages")
    @Transactional
    public Thread answer(@PathVariable UUID id, @Valid @RequestBody Reply req) {
        tenant.requirePlatformAdmin();
        Ticket t = ticket(id);
        UUID admin = tenant.currentUserId();
        addMessage(id, admin, true, req.body());
        jdbc.sql("UPDATE support_tickets SET status = 'ANSWERED', closed_at = NULL, updated_at = now() WHERE id = :id")
                .param("id", id).update();
        notifications.create(t.storeId(), "SUPPORT_ANSWER", "Dəstək cavab verdi",
                "“" + t.subject() + "” müraciətinizə cavab var — “Kömək” bölməsində baxın.");
        audit.log(t.storeId(), admin, "SUPPORT_TICKET_ANSWERED", "SUPPORT_TICKET", id.toString(), t.subject());
        return thread(id);
    }

    @PostMapping("/api/admin/support/{id}/status")
    @Transactional
    public Thread setStatus(@PathVariable UUID id, @Valid @RequestBody StatusChange req) {
        tenant.requirePlatformAdmin();
        ticket(id);
        jdbc.sql("""
                UPDATE support_tickets SET status = :st, updated_at = now(),
                       closed_at = CASE WHEN :st = 'CLOSED' THEN now() ELSE NULL END
                WHERE id = :id
                """).param("st", req.status()).param("id", id).update();
        return thread(id);
    }

    /** How many tickets wait for the team (the admin overview's badge). */
    public long openCount() {
        return jdbc.sql("SELECT COUNT(*) FROM support_tickets WHERE status = 'OPEN'").query(Long.class).single();
    }

    // ---------- helpers ----------

    private void addMessage(UUID ticketId, UUID author, boolean fromAdmin, String body) {
        jdbc.sql("""
                INSERT INTO support_messages (id, ticket_id, author_id, from_admin, body)
                VALUES (:id, :t, :a, :adm, :b)
                """).param("id", UUID.randomUUID()).param("t", ticketId).param("a", author).param("adm", fromAdmin)
                .param("b", body.trim()).update();
    }

    private Ticket ticket(UUID id) {
        return jdbc.sql(SELECT + " WHERE t.id = :id").param("id", id).query(this::map).optional()
                .orElseThrow(() -> ApiException.notFound("Müraciət tapılmadı"));
    }

    private Thread thread(UUID id) {
        boolean admin = tenant.isPlatformAdmin();
        List<Message> messages = jdbc.sql("""
                SELECT m.id, u.full_name, m.from_admin, m.body, m.created_at FROM support_messages m
                JOIN users u ON u.id = m.author_id WHERE m.ticket_id = :t ORDER BY m.created_at
                """).param("t", id).query((rs, n) -> new Message(rs.getObject("id", UUID.class),
                        // the store sees "HesabPro dəstək", not the admin's own name
                        rs.getBoolean("from_admin") && !admin ? "HesabPro dəstək" : rs.getString("full_name"),
                        rs.getBoolean("from_admin"), rs.getString("body"), rs.getObject("created_at", OffsetDateTime.class)))
                .list();
        return new Thread(ticket(id), messages);
    }

    private Ticket map(java.sql.ResultSet rs, int n) throws java.sql.SQLException {
        return new Ticket(rs.getObject("id", UUID.class), rs.getObject("store_id", UUID.class), rs.getString("store_name"),
                rs.getString("subject"), rs.getString("status"), rs.getString("created_by_name"),
                rs.getObject("created_at", OffsetDateTime.class), rs.getObject("updated_at", OffsetDateTime.class),
                rs.getString("last_body"), rs.getBoolean("last_from_admin"));
    }
}
