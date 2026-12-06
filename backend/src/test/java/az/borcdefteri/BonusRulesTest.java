package az.borcdefteri;

import az.borcdefteri.sales.BonusRulesService;
import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Bonus kart qaydaları: tiers, weekday x2, pay limit, stamp card, QR sign-up with referral, birthday, burning, numbers. */
class BonusRulesTest extends IntegrationTestBase {

    @Autowired BonusRulesService rules;

    private record Shop(String owner, String product) {}

    private Shop shop(String name) throws Exception {
        String owner = register(name);
        giveCardCredits(activateSubscription(owner, "SEMI_ANNUAL"), 20);
        String product = body(post(owner, "/api/products", new HashMap<>(Map.of("name", "Qəhvə", "purchasePrice", "4.00",
                "salePrice", "10.00", "initialStock", "100"))).andExpect(status().isCreated())).get("id").asText();
        return new Shop(owner, product);
    }

    private JsonNode card(String owner, String first, String phone, String percent) throws Exception {
        return body(post(owner, "/api/loyalty-cards", Map.of("firstName", first, "lastName", "Test", "phone", phone,
                "percent", percent, "sendSms", false)).andExpect(status().isCreated()));
    }

    private JsonNode sell(String owner, String product, String customer, int qty, String bonusUsed) throws Exception {
        Map<String, Object> sale = new HashMap<>();
        sale.put("items", List.of(Map.of("productId", product, "quantity", String.valueOf(qty))));
        sale.put("customerId", customer);
        double total = qty * 10.0 - (bonusUsed == null ? 0 : Double.parseDouble(bonusUsed));
        sale.put("paidCash", String.format(java.util.Locale.ROOT, "%.2f", total));
        if (bonusUsed != null) sale.put("bonusUsed", bonusUsed);
        return body(post(owner, "/api/sales", sale).andExpect(status().isCreated()));
    }

    private double balance(String owner, String cardId) throws Exception {
        return body(get(owner, "/api/loyalty-cards/" + cardId)).get("card").get("balance").asDouble();
    }

    private Map<String, Object> rulesBody(Map<String, Object> over) {
        Map<String, Object> r = new HashMap<>(Map.of("expiryMonths", 0, "birthdayAmount", "0", "maxPayPercent", 100,
                "referralAmount", "0", "stampGoal", 0, "signupEnabled", false));
        r.putAll(over);
        return r;
    }

    @Test
    void tiersWeekdayMultiplierAndThePayLimit() throws Exception {
        Shop s = shop("Səviyyə Mağaza");
        JsonNode c = card(s.owner(), "Aysel", "0501110001", "2");
        String cust = c.get("customerId").asText(), id = c.get("id").asText();
        put(s.owner(), "/api/bonus/rules", rulesBody(Map.of("tiers", List.of(Map.of("name", "Gümüş", "min", "20", "percent", "5")))))
                .andExpect(status().isOk());

        sell(s.owner(), s.product(), cust, 3, null);              // 30 at 2% (bought nothing before)
        assertThat(balance(s.owner(), id)).isEqualTo(0.60);
        sell(s.owner(), s.product(), cust, 1, null);              // total 30 ≥ 20: Gümüş, 5%
        assertThat(balance(s.owner(), id)).isEqualTo(1.10);
        JsonNode program = body(get(s.owner(), "/api/loyalty-cards/" + id)).get("program");
        assertThat(program.get("tierName").asText()).isEqualTo("Gümüş");
        // the whole program goes to the card: the level ladder, what was bought, the pay limit
        assertThat(program.get("tiers").get(0).get("name").asText()).isEqualTo("Gümüş");
        assertThat(program.get("spent").asDouble()).isEqualTo(40.0);
        assertThat(program.get("maxPayPercent").asInt()).isEqualTo(100);
        assertThat(program.get("birthdaySet").asBoolean()).isFalse();

        // every day x2
        put(s.owner(), "/api/bonus/rules", rulesBody(Map.of("weekdays", "2222222", "maxPayPercent", 10))).andExpect(status().isOk());
        sell(s.owner(), s.product(), cust, 1, null);              // 10 × 2% × 2
        assertThat(balance(s.owner(), id)).isEqualTo(1.50);
        // at most 10% of a check with bonus
        Map<String, Object> sale = new HashMap<>(Map.of("items", List.of(Map.of("productId", s.product(), "quantity", "1")),
                "customerId", cust, "bonusUsed", "1.50", "paidCash", "8.50"));
        post(s.owner(), "/api/sales", sale).andExpect(status().isBadRequest())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.error").value("BONUS_LIMIT"));
        sell(s.owner(), s.product(), cust, 1, "1.00");
    }

    @Test
    void stampCardQrSignupAndReferral() throws Exception {
        Shop s = shop("Möhür Mağaza");
        JsonNode inviter = card(s.owner(), "Rauf", "0501110002", "0");
        JsonNode r = body(put(s.owner(), "/api/bonus/rules", rulesBody(Map.of("stampProductId", s.product(), "stampGoal", 3,
                "referralAmount", "5", "signupEnabled", true, "signupPercent", "3"))).andExpect(status().isOk()));
        String code = r.get("signupCode").asText();
        assertThat(code).hasSize(8);

        // the customer signs up from the QR, invited by Rauf's card
        JsonNode info = body(get(null, "/api/public/card-signup/" + code));
        assertThat(info.get("storeName").asText()).isEqualTo("Möhür Mağaza");
        JsonNode done = body(postRaw("/api/public/card-signup/" + code, Map.of("firstName", "Nərgiz", "lastName", "Əliyeva",
                "phone", "0501110003", "birthday", "1995-05-04", "ref", inviter.get("number").asText())).andExpect(status().isCreated()));
        assertThat(done.get("number").asText()).startsWith("HP-");
        JsonNode nergiz = body(get(s.owner(), "/api/loyalty-cards?q=Nərgiz")).get(0);
        assertThat(nergiz.get("percent").asDouble()).isEqualTo(3.0);
        postRaw("/api/public/card-signup/" + code, Map.of("firstName", "Nərgiz", "lastName", "Əliyeva", "phone", "0501110003"))
                .andExpect(status().isConflict()); // one card per phone

        // first purchase: 3 coffees → a full stamp card (one coffee as bonus) and the referral bonus for both
        sell(s.owner(), s.product(), nergiz.get("customerId").asText(), 3, null);
        assertThat(balance(s.owner(), nergiz.get("id").asText())).isEqualTo(0.90 + 10.00 + 5.00);
        assertThat(balance(s.owner(), inviter.get("id").asText())).isEqualTo(5.00);
        // the second purchase: no second referral bonus; 2 stamps on the card
        sell(s.owner(), s.product(), nergiz.get("customerId").asText(), 2, null);
        assertThat(balance(s.owner(), inviter.get("id").asText())).isEqualTo(5.00);
        assertThat(body(get(s.owner(), "/api/loyalty-cards/" + nergiz.get("id").asText())).get("program").get("stamps").asInt()).isEqualTo(2);

        // switched off: the link is gone
        put(s.owner(), "/api/bonus/rules", rulesBody(Map.of())).andExpect(status().isOk());
        get(null, "/api/public/card-signup/" + code).andExpect(status().isNotFound());
    }

    @Test
    void birthdayGiftOnceAndOldBonusBurns() throws Exception {
        Shop s = shop("Ad günü Mağaza");
        JsonNode c = card(s.owner(), "Leyla", "0501110004", "10");
        String cust = c.get("customerId").asText(), id = c.get("id").asText();
        put(s.owner(), "/api/bonus/rules", rulesBody(Map.of("birthdayAmount", "7", "expiryMonths", 1))).andExpect(status().isOk());
        LocalDate today = LocalDate.now(clock);
        jdbcClient.sql("UPDATE customers SET birthday = :b WHERE id = CAST(:c AS uuid)").param("b", today.minusYears(30)).param("c", cust).update();

        rules.runDaily(today);
        rules.runDaily(today); // once a year
        assertThat(balance(s.owner(), id)).isEqualTo(7.00);
        sell(s.owner(), s.product(), cust, 1, null);
        assertThat(balance(s.owner(), id)).isEqualTo(8.00);
        assertThat(body(get(s.owner(), "/api/loyalty-cards/" + id)).get("program").get("expiresOn").asText())
                .isEqualTo(today.plusMonths(1).toString());

        // a month and more without a purchase: the bonus burns
        LocalDate later = today.plusDays(40);
        clock.setDate(later);
        rules.runDaily(later);
        assertThat(balance(s.owner(), id)).isZero();
        JsonNode entries = body(get(s.owner(), "/api/loyalty-cards/" + id)).get("entries");
        assertThat(entries.findValuesAsText("kind")).contains("EXPIRE", "GIFT");

        JsonNode stats = body(get(s.owner(), "/api/bonus/stats").andExpect(status().isOk()));
        assertThat(stats.get("cards").asLong()).isEqualTo(1);
        assertThat(stats.get("owed").asDouble()).isZero();
    }
}
