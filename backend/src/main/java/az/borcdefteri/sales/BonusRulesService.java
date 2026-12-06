package az.borcdefteri.sales;

import az.borcdefteri.audit.AuditService;
import az.borcdefteri.common.ApiException;
import az.borcdefteri.common.Money;
import az.borcdefteri.notifications.SmsService;
import az.borcdefteri.tenant.CurrentMember;
import az.borcdefteri.tenant.TenantService;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.security.SecureRandom;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;

/**
 * Bonus kart qaydaları — everything on top of "a card's percent of each purchase":
 * <ul>
 *   <li>səviyyələr (tiers): the percent rises with what the customer has bought in total;</li>
 *   <li>həftə günü əmsalı: e.g. Sunday x2;</li>
 *   <li>bonusla ödəniş limiti: at most this share of a check;</li>
 *   <li>ad günü hədiyyəsi and the burning of bonus after months without a purchase (with a warning SMS), daily;</li>
 *   <li>möhür kartı: every N units of one product give one unit's price as bonus;</li>
 *   <li>dəvət: a customer brought by another one — both get bonus at the first purchase;</li>
 *   <li>the owner's numbers (cards, active, returning, bonus owed).</li>
 * </ul>
 * All rules are off until the owner sets them. Automatic entries are written in the owner's name.
 */
@RestController
public class BonusRulesService {

    private static final Logger log = LoggerFactory.getLogger(BonusRulesService.class);
    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("dd.MM.yyyy");
    private static final String ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    public record Tier(@NotBlank @Size(max = 30) String name, @NotNull @DecimalMin("0") BigDecimal min,
                       @NotNull @DecimalMin("0") @DecimalMax("50") BigDecimal percent) {}

    public record Rules(
            @Min(0) @Max(36) int expiryMonths,
            @NotNull @DecimalMin("0") @Digits(integer = 12, fraction = 2) BigDecimal birthdayAmount,
            @Min(1) @Max(100) int maxPayPercent,
            /** Mon..Sun multipliers 1–5, e.g. "1111112"; null = x1 every day. */
            @jakarta.validation.constraints.Pattern(regexp = "^[1-5]{7}$") String weekdays,
            @Size(max = 6) List<@Valid Tier> tiers,
            @NotNull @DecimalMin("0") @Digits(integer = 12, fraction = 2) BigDecimal referralAmount,
            UUID stampProductId,
            String stampProductName,
            @Min(0) @Max(100) int stampGoal,
            boolean signupEnabled,
            String signupCode,
            @DecimalMin("0") @DecimalMax("50") BigDecimal signupPercent) {}

    public record Stats(long cards, long activeCards, long active30, long returning90, BigDecimal owed,
                        BigDecimal earnedMonth, BigDecimal usedMonth, BigDecimal giftsMonth, BigDecimal expiredMonth,
                        List<TopCustomer> top) {}

    public record TopCustomer(UUID cardId, String name, BigDecimal spent, long purchases, BigDecimal balance) {}

    /** What the card's owner sees about the program (card page, customers' app). */
    public record CardProgram(String tierName, BigDecimal tierPercent, String nextTierName, BigDecimal toNextTier,
                              int stamps, int stampGoal, String stampProductName, LocalDate expiresOn,
                              /** All levels (cheapest first) and what the customer bought so far: the level ladder. */
                              List<Tier> tiers, BigDecimal spent,
                              /** Mon..Sun multipliers, e.g. "1111122"; null = x1 every day. */
                              String weekdays, int maxPayPercent, BigDecimal birthdayAmount, boolean birthdaySet,
                              int expiryMonths, BigDecimal referralAmount) {}

    private final JdbcClient jdbc;
    private final TenantService tenant;
    private final AuditService audit;
    private final SmsService sms;
    private final ObjectMapper json;

    public BonusRulesService(JdbcClient jdbc, TenantService tenant, AuditService audit, SmsService sms, ObjectMapper json) {
        this.jdbc = jdbc;
        this.tenant = tenant;
        this.audit = audit;
        this.sms = sms;
        this.json = json;
    }

    // ---------- the owner's settings ----------

    @GetMapping("/api/bonus/rules")
    public Rules rules() {
        return rulesOf(tenant.requireModule("LOYALTY").storeId());
    }

    Rules rulesOf(UUID storeId) {
        return jdbc.sql("""
                SELECT s.bonus_expiry_months, s.bonus_birthday_amount, s.bonus_max_pay_percent, s.bonus_weekdays, s.bonus_tiers,
                       s.bonus_referral_amount, s.stamp_product_id, p.name AS stamp_name, s.stamp_goal,
                       s.card_signup_enabled, s.card_signup_code, s.card_signup_percent
                FROM stores s LEFT JOIN products p ON p.id = s.stamp_product_id WHERE s.id = :s
                """).param("s", storeId).query((rs, n) -> new Rules(rs.getInt("bonus_expiry_months"),
                        Money.of(rs.getBigDecimal("bonus_birthday_amount")), rs.getInt("bonus_max_pay_percent"),
                        rs.getString("bonus_weekdays"), tiers(rs.getString("bonus_tiers")),
                        Money.of(rs.getBigDecimal("bonus_referral_amount")), rs.getObject("stamp_product_id", UUID.class),
                        rs.getString("stamp_name"), rs.getInt("stamp_goal"), rs.getBoolean("card_signup_enabled"),
                        rs.getString("card_signup_code"), rs.getBigDecimal("card_signup_percent"))).single();
    }

    @PutMapping("/api/bonus/rules")
    @Transactional
    public Rules update(@Valid @RequestBody Rules r) {
        CurrentMember m = tenant.requireModule("LOYALTY");
        if (!m.isOwner()) throw ApiException.forbidden("OWNER_ONLY", "Bonus qaydalarını yalnız mağaza sahibi dəyişə bilər");
        List<Tier> tiers = r.tiers() == null ? List.of() : r.tiers().stream()
                .sorted(Comparator.comparing(Tier::min)).toList();
        if (r.stampGoal() > 0 && r.stampProductId() == null) {
            throw ApiException.badRequest("STAMP_PRODUCT", "Möhür kartı üçün məhsulu seçin");
        }
        if (r.stampProductId() != null && jdbc.sql("SELECT COUNT(*) FROM products WHERE id = :p AND store_id = :s")
                .param("p", r.stampProductId()).param("s", m.storeId()).query(Long.class).single() == 0) {
            throw ApiException.notFound("Məhsul tapılmadı");
        }
        String code = jdbc.sql("SELECT card_signup_code FROM stores WHERE id = :s").param("s", m.storeId())
                .query(String.class).optional().orElse(null);
        if (r.signupEnabled() && code == null) code = newSignupCode();
        try {
            jdbc.sql("""
                    UPDATE stores SET bonus_expiry_months = :e, bonus_birthday_amount = :b, bonus_max_pay_percent = :mp,
                           bonus_weekdays = :w, bonus_tiers = :t, bonus_referral_amount = :ra, stamp_product_id = :sp,
                           stamp_goal = :sg, card_signup_enabled = :se, card_signup_code = :sc, card_signup_percent = :spc
                    WHERE id = :s
                    """).param("e", r.expiryMonths()).param("b", Money.of(r.birthdayAmount())).param("mp", r.maxPayPercent())
                    .param("w", r.weekdays() == null || r.weekdays().equals("1111111") ? null : r.weekdays())
                    .param("t", tiers.isEmpty() ? null : json.writeValueAsString(tiers))
                    .param("ra", Money.of(r.referralAmount())).param("sp", r.stampGoal() > 0 ? r.stampProductId() : null)
                    .param("sg", r.stampGoal()).param("se", r.signupEnabled()).param("sc", code)
                    .param("spc", r.signupPercent()).param("s", m.storeId()).update();
        } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
        audit.log(m.storeId(), m.userId(), "BONUS_RULES_SET", "STORE", m.storeId().toString(), "Bonus qaydaları dəyişdi");
        return rulesOf(m.storeId());
    }

    private String newSignupCode() {
        SecureRandom r = new SecureRandom();
        for (int attempt = 0; attempt < 20; attempt++) {
            StringBuilder b = new StringBuilder(8);
            for (int i = 0; i < 8; i++) b.append(ALPHABET.charAt(r.nextInt(ALPHABET.length())));
            String c = b.toString();
            if (jdbc.sql("SELECT COUNT(*) FROM stores WHERE card_signup_code = :c").param("c", c).query(Long.class).single() == 0) return c;
        }
        throw new IllegalStateException("signup code");
    }

    private List<Tier> tiers(String raw) {
        if (raw == null || raw.isBlank()) return List.of();
        try {
            return json.readValue(raw, new TypeReference<List<Tier>>() {});
        } catch (Exception e) {
            return List.of();
        }
    }

    // ---------- used at the till ----------

    /** Today's bonus multiplier (1 unless the owner set a weekday). */
    BigDecimal multiplier(UUID storeId) {
        String w = jdbc.sql("SELECT bonus_weekdays FROM stores WHERE id = :s").param("s", storeId).query(String.class).optional().orElse(null);
        if (w == null || w.length() != 7) return BigDecimal.ONE;
        int day = tenant.today().getDayOfWeek().getValue(); // 1 = Monday
        return BigDecimal.valueOf(w.charAt(day - 1) - '0');
    }

    int maxPayPercent(UUID storeId) {
        return jdbc.sql("SELECT bonus_max_pay_percent FROM stores WHERE id = :s").param("s", storeId).query(Integer.class).single();
    }

    /** Everything the customer has bought (completed sales, returns taken off). */
    BigDecimal lifetimeSpent(UUID customerId) {
        return Money.of(jdbc.sql("""
                SELECT COALESCE(SUM(total - returned_amount), 0) FROM sales WHERE customer_id = :c AND status = 'COMPLETED'
                """).param("c", customerId).query(BigDecimal.class).single());
    }

    /** The tier a card holder is in (null when the store has no tiers or the customer is below the first). */
    Tier tierFor(UUID storeId, UUID customerId) {
        List<Tier> tiers = rulesTiers(storeId);
        if (tiers.isEmpty()) return null;
        BigDecimal spent = lifetimeSpent(customerId);
        Tier best = null;
        for (Tier t : tiers) if (spent.compareTo(t.min()) >= 0) best = t;
        return best;
    }

    private List<Tier> rulesTiers(UUID storeId) {
        return tiers(jdbc.sql("SELECT bonus_tiers FROM stores WHERE id = :s").param("s", storeId).query(String.class).optional().orElse(null))
                .stream().sorted(Comparator.comparing(Tier::min)).toList();
    }

    /**
     * After a sale with a card holder: stamps for the stamp product (a full card turns into one unit's price as
     * bonus) and, at the first purchase of a customer brought by another card, the referral bonus for both.
     */
    void afterSale(CurrentMember m, UUID customerId, UUID saleId, String number, Map<UUID, BigDecimal> qtyByProduct) {
        if (customerId == null) return;
        record Card(UUID id, int stamps, UUID referredBy, boolean rewarded, boolean active) {}
        Card card = jdbc.sql("SELECT id, stamps, referred_by, referral_rewarded, active FROM loyalty_cards WHERE customer_id = :c FOR UPDATE")
                .param("c", customerId).query((rs, n) -> new Card(rs.getObject("id", UUID.class), rs.getInt("stamps"),
                        rs.getObject("referred_by", UUID.class), rs.getBoolean("referral_rewarded"), rs.getBoolean("active")))
                .optional().orElse(null);
        if (card == null || !card.active()) return;
        record Store(UUID stampProduct, int goal, BigDecimal referral) {}
        Store st = jdbc.sql("SELECT stamp_product_id, stamp_goal, bonus_referral_amount FROM stores WHERE id = :s")
                .param("s", m.storeId()).query((rs, n) -> new Store(rs.getObject("stamp_product_id", UUID.class), rs.getInt("stamp_goal"),
                        rs.getBigDecimal("bonus_referral_amount"))).single();

        if (st.stampProduct() != null && st.goal() > 0) {
            BigDecimal q = qtyByProduct.getOrDefault(st.stampProduct(), BigDecimal.ZERO);
            int add = q.setScale(0, RoundingMode.DOWN).intValue();
            if (add > 0) {
                int total = card.stamps() + add;
                int rewards = total / st.goal();
                jdbc.sql("UPDATE loyalty_cards SET stamps = :n WHERE id = :id").param("n", total % st.goal()).param("id", card.id()).update();
                if (rewards > 0) {
                    record P(String name, BigDecimal price) {}
                    P p = jdbc.sql("SELECT name, sale_price FROM products WHERE id = :p").param("p", st.stampProduct())
                            .query((rs, n) -> new P(rs.getString("name"), rs.getBigDecimal("sale_price"))).single();
                    gift(m.storeId(), m.userId(), customerId, saleId, Money.of(p.price().multiply(BigDecimal.valueOf(rewards))),
                            "Möhür kartı: " + rewards + " " + p.name() + " hədiyyə (" + number + ")");
                }
            }
        }

        if (card.referredBy() != null && !card.rewarded() && st.referral().signum() > 0) {
            jdbc.sql("UPDATE loyalty_cards SET referral_rewarded = TRUE WHERE id = :id").param("id", card.id()).update();
            gift(m.storeId(), m.userId(), customerId, saleId, st.referral(), "Dəvət bonusu (ilk alış)");
            jdbc.sql("SELECT customer_id FROM loyalty_cards WHERE id = :r AND active").param("r", card.referredBy())
                    .query(UUID.class).optional().ifPresent(inviter ->
                            gift(m.storeId(), m.userId(), inviter, null, st.referral(), "Dəvət bonusu: dəvət etdiyiniz müştəri alış etdi"));
        }
    }

    void gift(UUID storeId, UUID by, UUID customerId, UUID saleId, BigDecimal amount, String note) {
        BigDecimal a = Money.of(amount);
        if (a.signum() <= 0) return;
        jdbc.sql("""
                INSERT INTO customer_bonus_entries (id, store_id, customer_id, sale_id, kind, amount, note, created_by)
                VALUES (:id, :s, :c, :sale, 'GIFT', :a, :n, :by)
                """).param("id", UUID.randomUUID()).param("s", storeId).param("c", customerId).param("sale", saleId)
                .param("a", a).param("n", note).param("by", by).update();
    }

    // ---------- what a card shows ----------

    /** Tier, stamps and when the bonus burns, for the card page and the customers' app. */
    public CardProgram programFor(UUID storeId, UUID customerId) {
        List<Tier> tiers = rulesTiers(storeId);
        BigDecimal spent = tiers.isEmpty() ? BigDecimal.ZERO : lifetimeSpent(customerId);
        Tier now = null, next = null;
        for (Tier t : tiers) {
            if (spent.compareTo(t.min()) >= 0) now = t;
            else if (next == null) next = t;
        }
        record Info(int stamps, int goal, String product, int months, String weekdays, int maxPay, BigDecimal birthday,
                    boolean birthdaySet, BigDecimal referral, boolean signup) {}
        Info i = jdbc.sql("""
                SELECT COALESCE(lc.stamps, 0) AS stamps, s.stamp_goal, p.name, s.bonus_expiry_months, s.bonus_weekdays,
                       s.bonus_max_pay_percent, s.bonus_birthday_amount, s.bonus_referral_amount, s.card_signup_enabled,
                       (SELECT c.birthday IS NOT NULL FROM customers c WHERE c.id = :c) AS birthday_set
                FROM stores s LEFT JOIN loyalty_cards lc ON lc.customer_id = :c LEFT JOIN products p ON p.id = s.stamp_product_id
                WHERE s.id = :s
                """).param("s", storeId).param("c", customerId)
                .query((rs, n) -> new Info(rs.getInt("stamps"), rs.getInt("stamp_goal"), rs.getString("name"), rs.getInt("bonus_expiry_months"),
                        rs.getString("bonus_weekdays"), rs.getInt("bonus_max_pay_percent"), Money.of(rs.getBigDecimal("bonus_birthday_amount")),
                        rs.getBoolean("birthday_set"), Money.of(rs.getBigDecimal("bonus_referral_amount")), rs.getBoolean("card_signup_enabled")))
                .single();
        LocalDate expires = null;
        if (i.months() > 0 && balance(customerId).signum() > 0) expires = lastActivity(customerId).plusMonths(i.months());
        return new CardProgram(now == null ? null : now.name(), now == null ? null : now.percent(),
                next == null ? null : next.name(), next == null ? null : Money.of(next.min().subtract(spent)),
                i.goal() > 0 ? i.stamps() : 0, i.goal(), i.goal() > 0 ? i.product() : null, expires,
                tiers, tiers.isEmpty() ? null : spent, i.weekdays(), i.maxPay() <= 0 ? 100 : i.maxPay(), i.birthday(),
                i.birthdaySet(), i.months(), i.signup() ? i.referral() : BigDecimal.ZERO);
    }

    private BigDecimal balance(UUID customerId) {
        return Money.of(jdbc.sql("SELECT COALESCE(SUM(amount), 0) FROM customer_bonus_entries WHERE customer_id = :c")
                .param("c", customerId).query(BigDecimal.class).single());
    }

    /** Last purchase or bonus spending with the card (or when the card was made). */
    private LocalDate lastActivity(UUID customerId) {
        OffsetDateTime at = jdbc.sql("""
                SELECT GREATEST(
                    (SELECT MAX(created_at) FROM customer_bonus_entries WHERE customer_id = :c AND kind IN ('EARN', 'USE')),
                    (SELECT created_at FROM loyalty_cards WHERE customer_id = :c))
                """).param("c", customerId).query(OffsetDateTime.class).optional().orElse(null);
        return at == null ? tenant.today() : at.atZoneSameInstant(java.time.ZoneId.of("Asia/Baku")).toLocalDate();
    }

    // ---------- daily: birthdays, burning bonus ----------

    @Scheduled(cron = "0 30 9 * * *", zone = "Asia/Baku")
    public void daily() {
        try {
            runDaily(tenant.today());
        } catch (RuntimeException e) {
            log.warn("bonus daily job failed: {}", e.getMessage());
        }
    }

    private record Due(UUID cardId, UUID customerId, UUID storeId, String storeName, UUID owner, String phone, String firstName) {}

    /** Birthday gifts and burning / warning about old bonus for this day; returns how many entries were written. */
    @Transactional
    public int runDaily(LocalDate today) {
        int written = 0;
        boolean leapGap = today.getMonthValue() == 2 && today.getDayOfMonth() == 28 && !today.isLeapYear();
        // birthdays (a 29 February birthday is celebrated on 28 February in other years)
        var birthdays = jdbc.sql(SELECT_DUE + """
                  AND s.bonus_birthday_amount > 0 AND c.birthday IS NOT NULL
                  AND EXTRACT(MONTH FROM c.birthday) = :m
                  AND (EXTRACT(DAY FROM c.birthday) = :d OR (:leapGap AND EXTRACT(DAY FROM c.birthday) = 29))
                  AND (lc.birthday_year IS NULL OR lc.birthday_year < :y)
                """).param("m", today.getMonthValue()).param("d", today.getDayOfMonth()).param("leapGap", leapGap)
                .param("y", today.getYear()).query(this::due).list();
        for (Due d : birthdays) {
            BigDecimal amount = jdbc.sql("SELECT bonus_birthday_amount FROM stores WHERE id = :s").param("s", d.storeId()).query(BigDecimal.class).single();
            jdbc.sql("UPDATE loyalty_cards SET birthday_year = :y WHERE id = :id").param("y", today.getYear()).param("id", d.cardId()).update();
            gift(d.storeId(), d.owner(), d.customerId(), null, amount, "Ad günü hədiyyəsi");
            written++;
            text(d, "Ad gününüz mübarək, " + d.firstName() + "! " + d.storeName() + " sizə " + money(amount)
                    + " bonus hədiyyə etdi. Növbəti alışda istifadə edin.");
        }
        // bonus that burns
        var stores = jdbc.sql("SELECT id, bonus_expiry_months FROM stores WHERE bonus_expiry_months > 0 AND status = 'ACTIVE' AND deleted_at IS NULL")
                .query((rs, n) -> Map.entry(rs.getObject("id", UUID.class), rs.getInt("bonus_expiry_months"))).list();
        for (var st : stores) {
            var cards = jdbc.sql(SELECT_DUE + " AND s.id = :store").param("store", st.getKey()).query(this::due).list();
            for (Due d : cards) {
                BigDecimal bal = balance(d.customerId());
                if (bal.signum() <= 0) continue;
                LocalDate last = lastActivity(d.customerId());
                LocalDate burns = last.plusMonths(st.getValue());
                if (!today.isBefore(burns)) {
                    jdbc.sql("""
                            INSERT INTO customer_bonus_entries (id, store_id, customer_id, kind, amount, note, created_by)
                            VALUES (:id, :s, :c, 'EXPIRE', :a, :n, :by)
                            """).param("id", UUID.randomUUID()).param("s", d.storeId()).param("c", d.customerId())
                            .param("a", bal.negate()).param("n", st.getValue() + " ay alış olmadığı üçün bonus yandı").param("by", d.owner()).update();
                    jdbc.sql("UPDATE loyalty_cards SET expiry_warned_on = NULL WHERE id = :id").param("id", d.cardId()).update();
                    written++;
                } else if (!today.isBefore(burns.minusDays(7))) {
                    LocalDate warned = jdbc.sql("SELECT expiry_warned_on FROM loyalty_cards WHERE id = :id").param("id", d.cardId())
                            .query(LocalDate.class).optional().orElse(null);
                    if (warned == null || warned.isBefore(last)) {
                        jdbc.sql("UPDATE loyalty_cards SET expiry_warned_on = :t WHERE id = :id").param("t", today).param("id", d.cardId()).update();
                        text(d, d.storeName() + ": " + money(bal) + " bonusunuz " + DAY.format(burns)
                                + " tarixində yanacaq. Ondan əvvəl alış edin və bonusla ödəyin.");
                    }
                }
            }
        }
        return written;
    }

    private static final String SELECT_DUE = """
            SELECT lc.id, lc.customer_id, s.id AS store_id, s.name AS store_name, lc.phone, lc.first_name,
                   (SELECT m.user_id FROM store_members m WHERE m.store_id = s.id AND m.role = 'STORE_OWNER' ORDER BY m.created_at LIMIT 1) AS owner
            FROM loyalty_cards lc JOIN stores s ON s.id = lc.store_id JOIN customers c ON c.id = lc.customer_id
            WHERE lc.active AND s.status = 'ACTIVE' AND s.deleted_at IS NULL
            """;

    private Due due(java.sql.ResultSet rs, int n) throws java.sql.SQLException {
        return new Due(rs.getObject("id", UUID.class), rs.getObject("customer_id", UUID.class), rs.getObject("store_id", UUID.class),
                rs.getString("store_name"), rs.getObject("owner", UUID.class), rs.getString("phone"), rs.getString("first_name"));
    }

    /** An SMS to the card's phone — only when the store switched automatic SMS on. */
    private void text(Due d, String message) {
        try {
            if (sms.autoRemindersOn(d.storeId())) sms.send(d.storeId(), d.phone(), message, "BONUS", d.cardId());
        } catch (RuntimeException e) {
            log.warn("bonus SMS failed: {}", e.getMessage());
        }
    }

    private static String money(BigDecimal v) {
        return v.setScale(2, RoundingMode.HALF_UP).toPlainString() + " AZN";
    }

    // ---------- the owner's numbers ----------

    @GetMapping("/api/bonus/stats")
    public Stats stats() {
        UUID s = tenant.requireModule("LOYALTY").storeId();
        LocalDate today = tenant.today();
        OffsetDateTime d30 = OffsetDateTime.now().minusDays(30), d90 = OffsetDateTime.now().minusDays(90);
        long cards = count("SELECT COUNT(*) FROM loyalty_cards WHERE store_id = :s", s);
        long activeCards = count("SELECT COUNT(*) FROM loyalty_cards WHERE store_id = :s AND active", s);
        long active30 = jdbc.sql("""
                SELECT COUNT(DISTINCT lc.id) FROM loyalty_cards lc JOIN sales sa ON sa.customer_id = lc.customer_id
                WHERE lc.store_id = :s AND sa.status = 'COMPLETED' AND sa.created_at >= :d
                """).param("s", s).param("d", d30).query(Long.class).single();
        long returning = jdbc.sql("""
                SELECT COUNT(*) FROM (SELECT lc.id FROM loyalty_cards lc JOIN sales sa ON sa.customer_id = lc.customer_id
                WHERE lc.store_id = :s AND sa.status = 'COMPLETED' AND sa.created_at >= :d GROUP BY lc.id HAVING COUNT(*) >= 2) x
                """).param("s", s).param("d", d90).query(Long.class).single();
        BigDecimal owed = sum("""
                SELECT COALESCE(SUM(e.amount), 0) FROM customer_bonus_entries e JOIN loyalty_cards lc ON lc.customer_id = e.customer_id
                WHERE lc.store_id = :s""", s, null);
        LocalDate month = today.withDayOfMonth(1);
        String monthly = "SELECT COALESCE(SUM(amount), 0) FROM customer_bonus_entries WHERE store_id = :s AND kind = '%s' AND created_at >= :from";
        BigDecimal earned = sum(monthly.formatted("EARN"), s, month);
        BigDecimal used = sum(monthly.formatted("USE"), s, month).negate();
        BigDecimal gifts = sum(monthly.formatted("GIFT"), s, month);
        BigDecimal expired = sum(monthly.formatted("EXPIRE"), s, month).negate();
        List<TopCustomer> top = jdbc.sql("""
                SELECT lc.id, lc.first_name || ' ' || lc.last_name AS name, COALESCE(SUM(sa.total - sa.returned_amount), 0) AS spent,
                       COUNT(sa.id) AS purchases,
                       (SELECT COALESCE(SUM(amount), 0) FROM customer_bonus_entries e WHERE e.customer_id = lc.customer_id) AS balance
                FROM loyalty_cards lc LEFT JOIN sales sa ON sa.customer_id = lc.customer_id AND sa.status = 'COMPLETED' AND sa.created_at >= :d
                WHERE lc.store_id = :s GROUP BY lc.id, lc.first_name, lc.last_name, lc.customer_id
                HAVING COUNT(sa.id) > 0 ORDER BY spent DESC LIMIT 5
                """).param("s", s).param("d", d90).query((rs, n) -> new TopCustomer(rs.getObject("id", UUID.class), rs.getString("name"),
                        Money.of(rs.getBigDecimal("spent")), rs.getLong("purchases"), Money.of(rs.getBigDecimal("balance")))).list();
        return new Stats(cards, activeCards, active30, returning, owed, earned, used, gifts, expired, top);
    }

    private long count(String sql, UUID s) {
        return jdbc.sql(sql).param("s", s).query(Long.class).single();
    }

    private BigDecimal sum(String sql, UUID s, LocalDate from) {
        var q = jdbc.sql(sql).param("s", s);
        if (from != null) q = q.param("from", from.atStartOfDay(java.time.ZoneId.of("Asia/Baku")).toOffsetDateTime());
        return Money.of(q.query(BigDecimal.class).single());
    }
}
