package az.borcdefteri.sales;

import az.borcdefteri.common.ApiException;
import az.borcdefteri.tenant.TenantService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * Müştəri özü qeydiyyat (QR): the store prints / shows its QR (hesabpro.cloud/kart-qeydiyyat/CODE); the customer
 * opens it, types name, phone and birthday, and gets a bonus card at once (one of the store's paid cards, made in the
 * owner's name). Only when the owner switched it on and the package includes bonus cards. A card number of another
 * customer of the same store may come along as {@code ref} (dəvət). At most {@link #PER_HOUR} sign-ups per store
 * per hour.
 */
@RestController
public class CardSignupService {

    static final int PER_HOUR = 30;

    public record StoreInfo(String storeName, BigDecimal percent, BigDecimal birthdayAmount, BigDecimal referralAmount) {}

    public record Signup(@NotBlank(message = "Adı daxil edin") @Size(max = 60) String firstName,
                         @NotBlank(message = "Soyadı daxil edin") @Size(max = 60) String lastName,
                         @NotBlank(message = "Telefon nömrəsini daxil edin")
                         @Pattern(regexp = "^[+0-9 ()-]{7,30}$", message = "Telefon nömrəsi düzgün deyil") String phone,
                         LocalDate birthday,
                         @Size(max = 20) String ref) {}

    public record Done(String number, String storeName, BigDecimal percent, String appLink) {}

    private record Store(UUID id, String name, BigDecimal percent, BigDecimal birthday, BigDecimal referral, UUID owner) {}

    private final JdbcClient jdbc;
    private final TenantService tenant;
    private final LoyaltyCardService cards;

    public CardSignupService(JdbcClient jdbc, TenantService tenant, LoyaltyCardService cards) {
        this.jdbc = jdbc;
        this.tenant = tenant;
        this.cards = cards;
    }

    private Store store(String code) {
        Store s = jdbc.sql("""
                SELECT s.id, s.name, COALESCE(s.card_signup_percent, s.bonus_percent) AS pct, s.bonus_birthday_amount,
                       s.bonus_referral_amount,
                       (SELECT m.user_id FROM store_members m WHERE m.store_id = s.id AND m.role = 'STORE_OWNER' AND m.active
                        ORDER BY m.created_at LIMIT 1) AS owner
                FROM stores s WHERE s.card_signup_code = :c AND s.card_signup_enabled AND s.status = 'ACTIVE' AND s.deleted_at IS NULL
                """).param("c", code == null ? "" : code.trim().toUpperCase())
                .query((rs, n) -> new Store(rs.getObject("id", UUID.class), rs.getString("name"), rs.getBigDecimal("pct"),
                        rs.getBigDecimal("bonus_birthday_amount"), rs.getBigDecimal("bonus_referral_amount"), rs.getObject("owner", UUID.class)))
                .optional().orElseThrow(() -> ApiException.notFound("Qeydiyyat linki tapılmadı və ya bağlıdır"));
        if (s.owner() == null || !tenant.hasActiveSubscription(s.id()) || tenant.lockedModulesOf(s.id()).contains("LOYALTY")) {
            throw ApiException.notFound("Qeydiyyat linki tapılmadı və ya bağlıdır");
        }
        return s;
    }

    @GetMapping("/api/public/card-signup/{code}")
    public StoreInfo info(@PathVariable String code) {
        Store s = store(code);
        return new StoreInfo(s.name(), s.percent(), s.birthday(), s.referral());
    }

    @PostMapping("/api/public/card-signup/{code}")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Done signup(@PathVariable String code, @Valid @RequestBody Signup req) {
        Store s = store(code);
        long lastHour = jdbc.sql("SELECT COUNT(*) FROM loyalty_cards WHERE store_id = :s AND self_signup AND created_at >= :t")
                .param("s", s.id()).param("t", OffsetDateTime.now().minusHours(1)).query(Long.class).single();
        if (lastHour >= PER_HOUR) throw ApiException.conflict("TOO_MANY", "Çox qeydiyyat var — bir az sonra yenidən cəhd edin və ya kassaya yaxınlaşın");
        if (req.birthday() != null && (req.birthday().isAfter(tenant.today()) || req.birthday().getYear() < 1900)) {
            throw ApiException.badRequest("INVALID_BIRTHDAY", "Doğum tarixi düzgün deyil");
        }
        UUID referredBy = null;
        if (req.ref() != null && !req.ref().isBlank()) {
            // the inviting card of the same store, by its number (the customer's code, e.g. HP-000123)
            referredBy = jdbc.sql("""
                    SELECT lc.id FROM loyalty_cards lc JOIN customers c ON c.id = lc.customer_id
                    WHERE lc.store_id = :s AND LOWER(c.code) = LOWER(:r) AND lc.active
                    """).param("s", s.id()).param("r", req.ref().trim()).query(UUID.class).optional().orElse(null);
        }
        var card = cards.createFor(s.id(), s.owner(), new LoyaltyCardService.CardRequest(req.firstName(), req.lastName(), null,
                req.phone(), s.percent(), null, true), true, referredBy, req.birthday());
        return new Done(card.number(), s.name(), card.percent(), LoyaltyCardService.APP_LINK);
    }
}
