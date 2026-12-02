package az.borcdefteri.subscriptions;

import az.borcdefteri.audit.AuditService;
import az.borcdefteri.notifications.NotificationService;
import az.borcdefteri.tenant.CurrentMember;
import az.borcdefteri.tenant.TenantService;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.security.SecureRandom;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * Dəvət proqramı: every main store has a code; a store that registers with it (/register?ref=CODE) is linked to
 * the inviter. When the invited store's first paid package is approved, both stores get {@code referral_days}
 * bonus days (platform setting; 0 = off). The inviter's active package is extended; without one the days wait in
 * {@code referral_bonus_days} and are added to its next paid package. Free trials never count.
 */
@RestController
public class ReferralService {

    static final String DAYS_KEY = "referral_days";
    private static final String ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I
    private static final SecureRandom RANDOM = new SecureRandom();

    public record MyReferrals(String code, int days, long invited, long rewarded, int pendingBonusDays) {}

    public record Settings(@Min(0) @Max(365) int days) {}

    public record Reward(String referrer, String referee, int days, OffsetDateTime createdAt) {}

    private final JdbcClient jdbc;
    private final TenantService tenant;
    private final NotificationService notifications;
    private final AuditService audit;

    public ReferralService(JdbcClient jdbc, TenantService tenant, NotificationService notifications, AuditService audit) {
        this.jdbc = jdbc;
        this.tenant = tenant;
        this.notifications = notifications;
        this.audit = audit;
    }

    // ---------- store side ----------

    @GetMapping("/api/referrals")
    @Transactional
    public MyReferrals mine() {
        CurrentMember m = tenant.requireOwner();
        UUID root = jdbc.sql("SELECT COALESCE(branch_of, id) FROM stores WHERE id = :s").param("s", m.storeId()).query(UUID.class).single();
        String code = jdbc.sql("SELECT referral_code FROM stores WHERE id = :s").param("s", root).query(String.class).optional().orElse(null);
        if (code == null) code = newCode(root);
        long invited = jdbc.sql("SELECT COUNT(*) FROM stores WHERE referred_by = :s").param("s", root).query(Long.class).single();
        long rewarded = jdbc.sql("SELECT COUNT(*) FROM referral_rewards WHERE referrer_store = :s").param("s", root).query(Long.class).single();
        int pending = jdbc.sql("SELECT referral_bonus_days FROM stores WHERE id = :s").param("s", root).query(Integer.class).single();
        return new MyReferrals(code, days(), invited, rewarded, pending);
    }

    private String newCode(UUID storeId) {
        for (int attempt = 0; attempt < 20; attempt++) {
            StringBuilder sb = new StringBuilder(6);
            for (int i = 0; i < 6; i++) sb.append(ALPHABET.charAt(RANDOM.nextInt(ALPHABET.length())));
            String code = sb.toString();
            int set = jdbc.sql("""
                    UPDATE stores SET referral_code = :c WHERE id = :s AND referral_code IS NULL
                    AND NOT EXISTS (SELECT 1 FROM stores o WHERE o.referral_code = :c)
                    """).param("c", code).param("s", storeId).update();
            if (set == 1) return code;
        }
        throw new IllegalStateException("referral code");
    }

    /** At registration: links the new store to the inviter's code; an unknown code is ignored (sign-up goes on). */
    public void linkAtRegistration(UUID newStoreId, String code) {
        if (code == null || code.isBlank()) return;
        jdbc.sql("""
                UPDATE stores SET referred_by = (SELECT o.id FROM stores o WHERE o.referral_code = :c AND o.branch_of IS NULL)
                WHERE id = :s AND EXISTS (SELECT 1 FROM stores o WHERE o.referral_code = :c AND o.branch_of IS NULL AND o.id <> :s)
                """).param("c", code.trim().toUpperCase(Locale.ROOT)).param("s", newStoreId).update();
    }

    // ---------- the reward ----------

    /**
     * Called when a paid package of {@code storeId} is approved (in the approval's transaction). Adds the store's
     * waiting bonus days, and on the invited store's first payment rewards both stores.
     */
    public void onPaid(UUID storeId, UUID subscriptionId) {
        int waiting = jdbc.sql("SELECT referral_bonus_days FROM stores WHERE id = :s").param("s", storeId).query(Integer.class).single();
        if (waiting > 0) {
            addDays(subscriptionId, waiting);
            jdbc.sql("UPDATE stores SET referral_bonus_days = 0 WHERE id = :s").param("s", storeId).update();
            audit.log(storeId, null, "REFERRAL_BONUS", "SUBSCRIPTION", subscriptionId.toString(), "Dəvət bonusu: +" + waiting + " gün");
        }
        int days = days();
        if (days <= 0) return;
        UUID referrer = jdbc.sql("SELECT referred_by FROM stores WHERE id = :s").param("s", storeId).query(UUID.class).optional().orElse(null);
        if (referrer == null) return;
        int inserted = jdbc.sql("""
                INSERT INTO referral_rewards (id, referrer_store, referee_store, subscription_id, days)
                VALUES (:id, :r, :e, :sub, :d) ON CONFLICT (referee_store) DO NOTHING
                """).param("id", UUID.randomUUID()).param("r", referrer).param("e", storeId).param("sub", subscriptionId)
                .param("d", days).update();
        if (inserted == 0) return; // only the first payment counts

        String refereeName = name(storeId);
        String referrerName = name(referrer);
        addDays(subscriptionId, days);
        audit.log(storeId, null, "REFERRAL_BONUS", "SUBSCRIPTION", subscriptionId.toString(),
                "Dəvətlə gəldiyi üçün +" + days + " gün (" + referrerName + ")");
        notifications.create(storeId, "REFERRAL_BONUS", "Dəvət bonusu: +" + days + " gün",
                "“" + referrerName + "” sizi dəvət etdiyi üçün paketinizə " + days + " gün əlavə olundu.");

        UUID active = jdbc.sql("""
                SELECT id FROM subscriptions WHERE store_id = :s AND status = 'ACTIVE' AND end_date >= :today
                ORDER BY end_date DESC LIMIT 1
                """).param("s", referrer).param("today", tenant.today()).query(UUID.class).optional().orElse(null);
        String text;
        if (active != null) {
            addDays(active, days);
            text = "“" + refereeName + "” sizin linklə qoşulub ödəniş etdi — paketinizə " + days + " gün əlavə olundu.";
        } else {
            jdbc.sql("UPDATE stores SET referral_bonus_days = referral_bonus_days + :d WHERE id = :s")
                    .param("d", days).param("s", referrer).update();
            text = "“" + refereeName + "” sizin linklə qoşulub ödəniş etdi — " + days + " gün növbəti paketinizə əlavə olunacaq.";
        }
        audit.log(referrer, null, "REFERRAL_BONUS", "STORE", referrer.toString(), "Dəvət bonusu: +" + days + " gün (" + refereeName + ")");
        notifications.create(referrer, "REFERRAL_BONUS", "Dəvət bonusu: +" + days + " gün", text);
    }

    private void addDays(UUID subscriptionId, int days) {
        jdbc.sql("UPDATE subscriptions SET end_date = end_date + :d WHERE id = :id").param("d", days).param("id", subscriptionId).update();
    }

    private String name(UUID storeId) {
        return jdbc.sql("SELECT name FROM stores WHERE id = :s").param("s", storeId).query(String.class).single();
    }

    int days() {
        return jdbc.sql("SELECT value FROM platform_settings WHERE key = :k").param("k", DAYS_KEY).query(String.class)
                .optional().map(v -> {
                    try { return Integer.parseInt(v.trim()); } catch (NumberFormatException e) { return 0; }
                }).orElse(30);
    }

    // ---------- admin side ----------

    @GetMapping("/api/admin/referrals")
    public Map<String, Object> adminView() {
        tenant.requireSuperAdmin();
        List<Reward> recent = jdbc.sql("""
                SELECT r1.name AS referrer, r2.name AS referee, rr.days, rr.created_at FROM referral_rewards rr
                JOIN stores r1 ON r1.id = rr.referrer_store JOIN stores r2 ON r2.id = rr.referee_store
                ORDER BY rr.created_at DESC LIMIT 20
                """).query((rs, n) -> new Reward(rs.getString("referrer"), rs.getString("referee"), rs.getInt("days"),
                        rs.getObject("created_at", OffsetDateTime.class))).list();
        long invited = jdbc.sql("SELECT COUNT(*) FROM stores WHERE referred_by IS NOT NULL").query(Long.class).single();
        long rewarded = jdbc.sql("SELECT COUNT(*) FROM referral_rewards").query(Long.class).single();
        return Map.of("days", days(), "invited", invited, "rewarded", rewarded, "recent", recent);
    }

    @PutMapping("/api/admin/referrals/settings")
    @Transactional
    public Map<String, Object> updateSettings(@jakarta.validation.Valid @RequestBody Settings req) {
        tenant.requireSuperAdmin();
        jdbc.sql("""
                INSERT INTO platform_settings (key, value, updated_at, updated_by) VALUES (:k, :v, now(), :u)
                ON CONFLICT (key) DO UPDATE SET value = :v, updated_at = now(), updated_by = :u
                """).param("k", DAYS_KEY).param("v", String.valueOf(req.days())).param("u", tenant.currentUserId()).update();
        audit.log(null, tenant.currentUserId(), "REFERRAL_SETTINGS", "PLATFORM", DAYS_KEY, "Dəvət bonusu: " + req.days() + " gün");
        return adminView();
    }

    static boolean paid(boolean trial, java.math.BigDecimal amount) {
        return !trial && amount != null && amount.signum() > 0;
    }
}
