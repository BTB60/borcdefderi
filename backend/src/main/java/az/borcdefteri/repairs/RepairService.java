package az.borcdefteri.repairs;

import az.borcdefteri.audit.AuditService;
import az.borcdefteri.cash.CashService;
import az.borcdefteri.common.ApiException;
import az.borcdefteri.common.Money;
import az.borcdefteri.notifications.SmsService;
import az.borcdefteri.tenant.CurrentMember;
import az.borcdefteri.tenant.TenantService;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

/**
 * Təmir qəbzi: a device taken in for repair. Status RECEIVED -> IN_PROGRESS -> READY -> DELIVERED, or CANCELLED.
 * Money goes through the cash desk: a prepayment at intake, the rest when the device is handed back (REPAIR_PAYMENT),
 * and whatever is given back on a cancel or a lower final price (REPAIR_REFUND). When the device is ready the
 * customer gets an SMS (if the store has SMS).
 */
@Service
public class RepairService {

    static final String PERM_SALES = "SALES";
    private static final List<String> OPEN = List.of("RECEIVED", "IN_PROGRESS", "READY");

    public record Repair(UUID id, String number, String status, UUID customerId, String customerName, String customerPhone,
                         String device, String imei, String problem, String conditionNote, String accessories,
                         String passcode, BigDecimal estimatedPrice, BigDecimal finalPrice, BigDecimal prepaid,
                         BigDecimal paid, BigDecimal due, LocalDate dueDate, String workNote, Integer warrantyDays,
                         String cancelReason, boolean readySmsSent, String createdByName, OffsetDateTime createdAt,
                         OffsetDateTime startedAt, OffsetDateTime readyAt, OffsetDateTime deliveredAt,
                         OffsetDateTime cancelledAt) {}

    public record CreateRequest(
            UUID customerId,
            @Size(max = 150) String customerName,
            @Size(max = 30) String customerPhone,
            @NotBlank(message = "Cihazın modelini yazın") @Size(max = 150) String device,
            @Size(max = 40) String imei,
            @NotBlank(message = "Problemi yazın") @Size(max = 1000) String problem,
            @Size(max = 500) String conditionNote,
            @Size(max = 300) String accessories,
            @Size(max = 50) String passcode,
            @DecimalMin("0.00") @Digits(integer = 12, fraction = 2) BigDecimal estimatedPrice,
            @DecimalMin("0.00") @Digits(integer = 12, fraction = 2) BigDecimal prepaid,
            /** CASH or CARD, for the prepayment. */
            String paymentMethod,
            LocalDate dueDate) {}

    public record UpdateRequest(
            @NotBlank(message = "Cihazın modelini yazın") @Size(max = 150) String device,
            @Size(max = 40) String imei,
            @NotBlank(message = "Problemi yazın") @Size(max = 1000) String problem,
            @Size(max = 500) String conditionNote,
            @Size(max = 300) String accessories,
            @Size(max = 50) String passcode,
            @DecimalMin("0.00") @Digits(integer = 12, fraction = 2) BigDecimal estimatedPrice,
            LocalDate dueDate,
            @Size(max = 1000) String workNote) {}

    public record ReadyRequest(@DecimalMin("0.00") @Digits(integer = 12, fraction = 2) BigDecimal finalPrice,
                               @Size(max = 1000) String workNote,
                               @Min(0) @Max(3650) Integer warrantyDays,
                               /** Send the customer an SMS (default true). */
                               Boolean sendSms) {}

    public record DeliverRequest(@DecimalMin("0.00") @Digits(integer = 12, fraction = 2) BigDecimal finalPrice,
                                 String paymentMethod) {}

    public record CancelRequest(@Size(max = 300) String reason, /** Give the prepayment back (default true). */ Boolean refund,
                                String paymentMethod) {}

    public record ReadyResult(Repair repair, boolean smsSent) {}

    private final JdbcClient jdbc;
    private final TenantService tenant;
    private final AuditService audit;
    private final CashService cash;
    private final SmsService sms;

    public RepairService(JdbcClient jdbc, TenantService tenant, AuditService audit, CashService cash, SmsService sms) {
        this.jdbc = jdbc;
        this.tenant = tenant;
        this.audit = audit;
        this.cash = cash;
        this.sms = sms;
    }

    private CurrentMember requireSales() {
        return tenant.requirePermission(PERM_SALES);
    }

    // ---------- read ----------

    /** {@code status}: OPEN (default: not yet handed back), ALL, or one status. {@code q}: number, name, phone, device, IMEI. */
    public List<Repair> list(String status, String q) {
        CurrentMember m = requireSales();
        String st = status == null || status.isBlank() ? "OPEN" : status.toUpperCase(Locale.ROOT);
        StringBuilder where = new StringBuilder(" WHERE r.store_id = :s");
        if ("OPEN".equals(st)) where.append(" AND r.status IN ('RECEIVED', 'IN_PROGRESS', 'READY')");
        else if (!"ALL".equals(st)) where.append(" AND r.status = :st");
        String text = blank(q);
        String digits = text == null ? "" : text.replaceAll("[^0-9]", "");
        if (text != null) {
            where.append(" AND (r.number ILIKE :q OR r.customer_name ILIKE :q OR r.device ILIKE :q OR r.imei ILIKE :q");
            if (digits.length() >= 3) where.append(" OR regexp_replace(r.customer_phone, '[^0-9]', '', 'g') LIKE :d");
            where.append(")");
        }
        var spec = jdbc.sql(SELECT + where + " ORDER BY CASE r.status WHEN 'READY' THEN 0 WHEN 'IN_PROGRESS' THEN 1"
                + " WHEN 'RECEIVED' THEN 2 ELSE 3 END, r.created_at DESC LIMIT 500").param("s", m.storeId());
        if (!"OPEN".equals(st) && !"ALL".equals(st)) spec = spec.param("st", st);
        if (text != null) spec = spec.param("q", "%" + text + "%");
        if (text != null && digits.length() >= 3) spec = spec.param("d", "%" + digits + "%");
        return spec.query((rs, n) -> map(rs)).list();
    }

    public Repair get(UUID id) {
        return load(requireSales().storeId(), id);
    }

    // ---------- intake ----------

    @Transactional
    public Repair create(CreateRequest req) {
        CurrentMember m = requireSales();
        String name = blank(req.customerName());
        String phone = blank(req.customerPhone());
        if (req.customerId() != null) {
            String[] c = jdbc.sql("SELECT name, phone FROM customers WHERE id = :id AND store_id = :s")
                    .param("id", req.customerId()).param("s", m.storeId())
                    .query((rs, n) -> new String[]{rs.getString("name"), rs.getString("phone")}).optional()
                    .orElseThrow(() -> ApiException.notFound("Müştəri tapılmadı"));
            if (name == null) name = c[0];
            if (phone == null) phone = blank(c[1]);
        }
        if (name == null) throw ApiException.badRequest("CUSTOMER_REQUIRED", "Müştərinin adını yazın");
        if (phone == null) throw ApiException.badRequest("PHONE_REQUIRED", "Müştərinin telefonunu yazın");
        BigDecimal prepaid = Money.of(req.prepaid() == null ? BigDecimal.ZERO : req.prepaid());
        UUID id = UUID.randomUUID();
        String number = "TM-" + String.format("%06d", jdbc.sql("SELECT nextval('repair_number_seq')").query(Long.class).single());
        jdbc.sql("""
                INSERT INTO repair_orders (id, store_id, number, customer_id, customer_name, customer_phone, device, imei, problem,
                                           condition_note, accessories, passcode, estimated_price, prepaid, paid, due_date, created_by)
                VALUES (:id, :s, :no, :c, :n, :p, :d, :imei, :pr, :cond, :acc, :pass, :est, :pre, :pre, :due, :by)""")
                .param("id", id).param("s", m.storeId()).param("no", number).param("c", req.customerId())
                .param("n", name).param("p", phone).param("d", req.device().trim()).param("imei", blank(req.imei()))
                .param("pr", req.problem().trim()).param("cond", blank(req.conditionNote())).param("acc", blank(req.accessories()))
                .param("pass", blank(req.passcode()))
                .param("est", req.estimatedPrice() == null ? null : Money.of(req.estimatedPrice()))
                .param("pre", prepaid).param("due", req.dueDate()).param("by", m.userId()).update();
        if (prepaid.signum() > 0) {
            money(m, "IN", prepaid, "REPAIR_PAYMENT", req.paymentMethod(), "Təmir beh: " + number + " " + name);
        }
        audit.log(m.storeId(), m.userId(), "REPAIR_RECEIVED", "REPAIR", id.toString(), number + " " + name + ", " + req.device().trim());
        return load(m.storeId(), id);
    }

    @Transactional
    public Repair update(UUID id, UpdateRequest req) {
        CurrentMember m = requireSales();
        Repair r = lock(m.storeId(), id);
        requireOpen(r);
        jdbc.sql("""
                UPDATE repair_orders SET device = :d, imei = :imei, problem = :pr, condition_note = :cond, accessories = :acc,
                       passcode = :pass, estimated_price = :est, due_date = :due, work_note = :w WHERE id = :id""")
                .param("d", req.device().trim()).param("imei", blank(req.imei())).param("pr", req.problem().trim())
                .param("cond", blank(req.conditionNote())).param("acc", blank(req.accessories())).param("pass", blank(req.passcode()))
                .param("est", req.estimatedPrice() == null ? null : Money.of(req.estimatedPrice()))
                .param("due", req.dueDate()).param("w", blank(req.workNote())).param("id", id).update();
        return load(m.storeId(), id);
    }

    // ---------- moves ----------

    /** Təmirə başlanıldı. */
    @Transactional
    public Repair start(UUID id) {
        CurrentMember m = requireSales();
        Repair r = lock(m.storeId(), id);
        if (!"RECEIVED".equals(r.status())) throw ApiException.conflict("INVALID_STATUS", "Təmir artıq başlanıb və ya bağlanıb");
        jdbc.sql("UPDATE repair_orders SET status = 'IN_PROGRESS', started_at = now() WHERE id = :id").param("id", id).update();
        audit.log(m.storeId(), m.userId(), "REPAIR_STARTED", "REPAIR", id.toString(), r.number());
        return load(m.storeId(), id);
    }

    /** Hazırdır: the final price and what was done; the customer gets an SMS. */
    @Transactional
    public ReadyResult ready(UUID id, ReadyRequest req) {
        CurrentMember m = requireSales();
        Repair r = lock(m.storeId(), id);
        if (!List.of("RECEIVED", "IN_PROGRESS").contains(r.status())) {
            throw ApiException.conflict("INVALID_STATUS", "Bu təmir artıq hazırdır və ya bağlanıb");
        }
        BigDecimal price = req == null || req.finalPrice() == null ? r.estimatedPrice() : Money.of(req.finalPrice());
        String work = req == null || blank(req.workNote()) == null ? r.workNote() : blank(req.workNote());
        Integer warranty = req == null ? null : req.warrantyDays();
        jdbc.sql("""
                UPDATE repair_orders SET status = 'READY', ready_at = now(), started_at = COALESCE(started_at, now()),
                       final_price = :p, work_note = :w, warranty_days = :wd WHERE id = :id""")
                .param("p", price).param("w", work).param("wd", warranty).param("id", id).update();
        audit.log(m.storeId(), m.userId(), "REPAIR_READY", "REPAIR", id.toString(), r.number() + (price == null ? "" : ", " + price + " AZN"));
        boolean sent = false;
        if (req == null || req.sendSms() == null || req.sendSms()) {
            sent = sms.send(m.storeId(), r.customerPhone(), readyText(m.storeId(), r, price), "REPAIR_READY", id);
            if (sent) jdbc.sql("UPDATE repair_orders SET ready_sms_sent = TRUE WHERE id = :id").param("id", id).update();
        }
        return new ReadyResult(load(m.storeId(), id), sent);
    }

    /** Verildi: the device goes back to the customer, who pays what is left (or gets back what was over-paid). */
    @Transactional
    public Repair deliver(UUID id, DeliverRequest req) {
        CurrentMember m = requireSales();
        Repair r = lock(m.storeId(), id);
        if (!List.of("IN_PROGRESS", "READY").contains(r.status())) {
            throw ApiException.conflict("INVALID_STATUS", "RECEIVED".equals(r.status())
                    ? "Əvvəlcə təmiri başladın və ya hazır edin" : "Bu təmir artıq bağlanıb");
        }
        BigDecimal price = req != null && req.finalPrice() != null ? Money.of(req.finalPrice())
                : r.finalPrice() != null ? r.finalPrice() : r.estimatedPrice();
        if (price == null) throw ApiException.badRequest("PRICE_REQUIRED", "Təmirin yekun qiymətini yazın");
        BigDecimal rest = price.subtract(r.paid());
        String method = req == null ? null : req.paymentMethod();
        if (rest.signum() > 0) money(m, "IN", rest, "REPAIR_PAYMENT", method, "Təmir: " + r.number() + " " + r.customerName());
        else if (rest.signum() < 0) money(m, "OUT", rest.negate(), "REPAIR_REFUND", method, "Təmir qaytarma: " + r.number() + " " + r.customerName());
        jdbc.sql("""
                UPDATE repair_orders SET status = 'DELIVERED', delivered_at = now(), final_price = :p, paid = :p,
                       ready_at = COALESCE(ready_at, now()) WHERE id = :id""").param("p", price).param("id", id).update();
        audit.log(m.storeId(), m.userId(), "REPAIR_DELIVERED", "REPAIR", id.toString(), r.number() + ", " + price + " AZN");
        return load(m.storeId(), id);
    }

    /** Ləğv: the device goes back unrepaired; the prepayment is given back unless told not to. */
    @Transactional
    public Repair cancel(UUID id, CancelRequest req) {
        CurrentMember m = requireSales();
        Repair r = lock(m.storeId(), id);
        requireOpen(r);
        boolean refund = req == null || req.refund() == null || req.refund();
        BigDecimal back = refund ? r.paid() : BigDecimal.ZERO;
        if (back.signum() > 0) {
            money(m, "OUT", back, "REPAIR_REFUND", req == null ? null : req.paymentMethod(), "Təmir ləğvi: " + r.number() + " " + r.customerName());
        }
        jdbc.sql("UPDATE repair_orders SET status = 'CANCELLED', cancelled_at = now(), cancel_reason = :c, paid = paid - :b WHERE id = :id")
                .param("c", req == null ? null : blank(req.reason())).param("b", back).param("id", id).update();
        audit.log(m.storeId(), m.userId(), "REPAIR_CANCELLED", "REPAIR", id.toString(), r.number());
        return load(m.storeId(), id);
    }

    // ---------- helpers ----------

    private void money(CurrentMember m, String direction, BigDecimal amount, String kind, String method, String note) {
        String pm = "CARD".equals(method) ? "CARD" : "CASH";
        UUID account = cash.accountFor(m.storeId(), pm, null, m.userId());
        cash.post(m.storeId(), account, direction, amount, kind, tenant.today(), null, null, note, m.userId());
    }

    private String readyText(UUID storeId, Repair r, BigDecimal price) {
        String[] store = jdbc.sql("SELECT name, phone FROM stores WHERE id = :s").param("s", storeId)
                .query((rs, n) -> new String[]{rs.getString("name"), rs.getString("phone")}).single();
        BigDecimal rest = price == null ? null : price.subtract(r.paid());
        StringBuilder t = new StringBuilder();
        t.append(store[0]).append(": ").append(r.device()).append(" temiri hazirdir. Qebz ").append(r.number()).append('.');
        if (rest != null && rest.signum() > 0) t.append(" Odenilecek: ").append(rest.toPlainString()).append(" AZN.");
        if (store[1] != null && !store[1].isBlank()) t.append(" Tel: ").append(store[1]);
        return t.toString();
    }

    private static void requireOpen(Repair r) {
        if (!OPEN.contains(r.status())) throw ApiException.conflict("REPAIR_CLOSED", "Bu təmir artıq bağlanıb");
    }

    private Repair lock(UUID storeId, UUID id) {
        jdbc.sql("SELECT id FROM repair_orders WHERE id = :id AND store_id = :s FOR UPDATE").param("id", id).param("s", storeId)
                .query(UUID.class).optional().orElseThrow(() -> ApiException.notFound("Təmir qəbzi tapılmadı"));
        return load(storeId, id);
    }

    private Repair load(UUID storeId, UUID id) {
        return jdbc.sql(SELECT + " WHERE r.store_id = :s AND r.id = :id").param("s", storeId).param("id", id)
                .query((rs, n) -> map(rs)).optional().orElseThrow(() -> ApiException.notFound("Təmir qəbzi tapılmadı"));
    }

    private static String blank(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    private static final String SELECT = """
            SELECT r.*, cb.full_name AS created_by_name FROM repair_orders r JOIN users cb ON cb.id = r.created_by""";

    private static Repair map(java.sql.ResultSet rs) throws java.sql.SQLException {
        BigDecimal est = rs.getBigDecimal("estimated_price");
        BigDecimal fin = rs.getBigDecimal("final_price");
        BigDecimal paid = Money.of(rs.getBigDecimal("paid"));
        BigDecimal price = fin != null ? fin : est;
        String status = rs.getString("status");
        BigDecimal due = price == null || "CANCELLED".equals(status) ? null : Money.of(price.subtract(paid).max(BigDecimal.ZERO));
        int wd = rs.getInt("warranty_days");
        Integer warranty = rs.wasNull() ? null : wd;
        return new Repair(rs.getObject("id", UUID.class), rs.getString("number"), status,
                rs.getObject("customer_id", UUID.class), rs.getString("customer_name"), rs.getString("customer_phone"),
                rs.getString("device"), rs.getString("imei"), rs.getString("problem"), rs.getString("condition_note"),
                rs.getString("accessories"), rs.getString("passcode"), est == null ? null : Money.of(est),
                fin == null ? null : Money.of(fin), Money.of(rs.getBigDecimal("prepaid")), paid, due,
                rs.getObject("due_date", LocalDate.class), rs.getString("work_note"), warranty,
                rs.getString("cancel_reason"), rs.getBoolean("ready_sms_sent"), rs.getString("created_by_name"),
                rs.getObject("created_at", OffsetDateTime.class), rs.getObject("started_at", OffsetDateTime.class),
                rs.getObject("ready_at", OffsetDateTime.class), rs.getObject("delivered_at", OffsetDateTime.class),
                rs.getObject("cancelled_at", OffsetDateTime.class));
    }
}
