package az.borcdefteri;

import com.fasterxml.jackson.databind.JsonNode;
import az.borcdefteri.subscriptions.RenewalReminderService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Platform admin tools: branches in the store list, churn signals. */
class AdminToolsTest extends IntegrationTestBase {

    @Autowired
    RenewalReminderService renewals;

    private JsonNode storeRow(String admin, String name) throws Exception {
        for (JsonNode r : body(get(admin, "/api/admin/stores?q=" + name).andExpect(status().isOk()))) {
            if (r.get("name").asText().equals(name)) return r;
        }
        throw new AssertionError("no store " + name);
    }

    @Test
    void adminSeesBranchesAndChurnSignals() throws Exception {
        String owner = register("Ana Mağaza Q7");
        activateSubscription(owner, "MONTHLY");
        post(owner, "/api/branches", Map.of("name", "Q7 Yasamal filialı")).andExpect(status().isOk());
        String admin = adminToken();

        JsonNode main = storeRow(admin, "Ana Mağaza Q7");
        assertThat(main.get("branchCount").asLong()).isEqualTo(1);
        assertThat(main.hasNonNull("branchOf")).isFalse();
        JsonNode branch = storeRow(admin, "Q7 Yasamal filialı");
        assertThat(branch.get("branchOfName").asText()).isEqualTo("Ana Mağaza Q7");

        // five sales today, then nothing for weeks: "Satış dayanıb"; the package ends in days while the store
        // is still in use: "Bitir, amma istifadə edir"
        String water = body(post(owner, "/api/products", Map.of("name", "Su", "purchasePrice", "0.30", "salePrice", "0.50",
                "initialStock", "50")).andExpect(status().isCreated())).get("id").asText();
        for (int i = 0; i < 5; i++) {
            post(owner, "/api/sales", Map.of("items", List.of(Map.of("productId", water, "quantity", "1")), "paidCash", "0.50"))
                    .andExpect(status().isCreated());
        }
        JsonNode now = storeRow(admin, "Ana Mağaza Q7");
        assertThat(now.get("salesThisWeek").asLong()).isEqualTo(5);
        assertThat(now.get("salesStopped").asBoolean()).isFalse();
        assertThat(now.hasNonNull("lastSaleAt")).isTrue();

        clock.setDate(LocalDate.now(clock).plusDays(25));
        JsonNode later = storeRow(admin, "Ana Mağaza Q7");
        assertThat(later.get("salesThisWeek").asLong()).isZero();
        assertThat(later.get("salesStopped").asBoolean()).isTrue();
        assertThat(later.get("renewalDue").asBoolean()).isTrue();
    }

    @Test
    void storesAreRemindedBeforeTheirPackageEnds() throws Exception {
        String owner = register("Xatırlanan Mağaza R3");
        activateSubscription(owner, "MONTHLY");
        String admin = adminToken();
        LocalDate end = LocalDate.parse(storeRow(admin, "Xatırlanan Mağaza R3").get("subscriptionEnd").asText());

        LocalDate notYet = end.minusDays(5);
        clock.setDate(notYet);
        renewals.run(notYet);
        assertThat(storeRow(admin, "Xatırlanan Mağaza R3").hasNonNull("lastRemindedAt")).isFalse();

        LocalDate weekBefore = end.minusDays(7);
        clock.setDate(weekBefore);
        assertThat(renewals.run(weekBefore)).isGreaterThanOrEqualTo(1);
        assertThat(storeRow(admin, "Xatırlanan Mağaza R3").hasNonNull("lastRemindedAt")).isTrue();
        long logged = jdbcClient.sql("SELECT COUNT(*) FROM audit_logs a JOIN stores s ON s.id = a.store_id "
                + "WHERE s.name = 'Xatırlanan Mağaza R3' AND a.action = 'SUBSCRIPTION_REMINDED'").query(Long.class).single();
        assertThat(logged).isEqualTo(1);
        // the same day again: nothing new
        renewals.run(weekBefore);
        assertThat(jdbcClient.sql("SELECT COUNT(*) FROM audit_logs a JOIN stores s ON s.id = a.store_id "
                + "WHERE s.name = 'Xatırlanan Mağaza R3' AND a.action = 'SUBSCRIPTION_REMINDED'").query(Long.class).single()).isEqualTo(1);
        assertThat(jdbcClient.sql("SELECT COUNT(*) FROM store_notifications n JOIN stores s ON s.id = n.store_id "
                + "WHERE s.name = 'Xatırlanan Mağaza R3' AND n.kind = 'SUBSCRIPTION_REMINDER'").query(Long.class).single()).isEqualTo(1);
    }

    @Test
    void storeAsksAndTheTeamAnswers() throws Exception {
        String owner = register("Sual Verən Mağaza S1");
        String id = body(post(owner, "/api/support/tickets", Map.of("subject", "Printer çap etmir", "body", "Çek çıxmır, nə edim?"))
                .andExpect(status().isCreated())).get("ticket").get("id").asText();
        String admin = adminToken();
        JsonNode open = body(get(admin, "/api/admin/support?status=OPEN").andExpect(status().isOk()));
        assertThat(open.findValuesAsText("id")).contains(id);

        JsonNode answered = body(post(admin, "/api/admin/support/" + id + "/messages", Map.of("body", "Printeri yenidən qoşun."))
                .andExpect(status().isOk()));
        assertThat(answered.get("ticket").get("status").asText()).isEqualTo("ANSWERED");
        // the store sees the team's answer under "HesabPro dəstək" and gets a notification
        JsonNode mine = body(get(owner, "/api/support/tickets/" + id).andExpect(status().isOk()));
        assertThat(mine.get("messages")).hasSize(2);
        assertThat(mine.get("messages").get(1).get("authorName").asText()).isEqualTo("HesabPro dəstək");
        assertThat(jdbcClient.sql("SELECT COUNT(*) FROM store_notifications n JOIN stores s ON s.id = n.store_id "
                + "WHERE s.name = 'Sual Verən Mağaza S1' AND n.kind = 'SUPPORT_ANSWER'").query(Long.class).single()).isEqualTo(1);

        // the store writes again: waiting for the team again; then closes it
        post(owner, "/api/support/tickets/" + id + "/messages", Map.of("body", "Alındı, sağ olun")).andExpect(status().isOk());
        assertThat(body(get(owner, "/api/support/tickets")).get(0).get("status").asText()).isEqualTo("OPEN");
        post(owner, "/api/support/tickets/" + id + "/close", Map.of()).andExpect(status().isOk());

        // another store cannot read it; a store cannot use the admin side
        String other = register("Başqa Mağaza S1");
        get(other, "/api/support/tickets/" + id).andExpect(status().isNotFound());
        get(owner, "/api/admin/support").andExpect(status().isForbidden());
    }

    @Test
    void adminViewsAStoreReadOnly() throws Exception {
        String owner = register("Baxılan Mağaza V1");
        activateSubscription(owner, "MONTHLY");
        post(owner, "/api/products", Map.of("name", "Çay", "purchasePrice", "3", "salePrice", "5", "initialStock", "2"))
                .andExpect(status().isCreated());
        String branchId = body(post(owner, "/api/branches", Map.of("name", "V1 filialı")).andExpect(status().isOk())).get("id").asText();
        String mainId = body(get(owner, "/api/auth/me")).get("storeId").asText();
        String admin = adminToken();

        String view = body(post(admin, "/api/admin/stores/" + mainId + "/view", Map.of("reason", "Printer sualı"))
                .andExpect(status().isOk())).get("token").asText();
        // reads as the owner, in that store
        org.assertj.core.api.Assertions.assertThat(body(get(view, "/api/auth/me")).get("storeName").asText()).isEqualTo("Baxılan Mağaza V1");
        assertThat(body(get(view, "/api/products").andExpect(status().isOk()))).hasSize(1);
        // changes nothing, reaches no admin API
        post(view, "/api/products", Map.of("name", "Su", "purchasePrice", "1", "salePrice", "2"))
                .andExpect(status().isForbidden())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath("$.error").value("VIEW_ONLY"));
        put(view, "/api/profile", Map.of("fullName", "X")).andExpect(status().isForbidden());
        get(view, "/api/admin/stores").andExpect(status().isForbidden());
        // logged in the store's audit
        assertThat(jdbcClient.sql("SELECT COUNT(*) FROM audit_logs WHERE store_id = CAST(:s AS uuid) AND action = 'STORE_VIEWED_BY_ADMIN'")
                .param("s", mainId).query(Long.class).single()).isEqualTo(1);

        // a branch is viewed as itself, though the owner is in the main store
        String branchView = body(post(admin, "/api/admin/stores/" + branchId + "/view", Map.of()).andExpect(status().isOk())).get("token").asText();
        assertThat(body(get(branchView, "/api/auth/me")).get("storeName").asText()).isEqualTo("V1 filialı");
        assertThat(body(get(owner, "/api/auth/me")).get("storeName").asText()).isEqualTo("Baxılan Mağaza V1");

        // only the super admin may open a view
        post(owner, "/api/admin/stores/" + mainId + "/view", Map.of()).andExpect(status().isForbidden());
    }

    @Test
    void overviewShowsTheFunnelAndWhichModulesAreUsed() throws Exception {
        String owner = register("Funnel Mağaza F1");
        activateSubscription(owner, "MONTHLY");
        String water = body(post(owner, "/api/products", Map.of("name", "Su", "purchasePrice", "0.30", "salePrice", "0.50",
                "initialStock", "5")).andExpect(status().isCreated())).get("id").asText();
        post(owner, "/api/sales", Map.of("items", List.of(Map.of("productId", water, "quantity", "1")), "paidCash", "0.50"))
                .andExpect(status().isCreated());
        post(owner, "/api/support/tickets", Map.of("subject", "Sual", "body", "Salam")).andExpect(status().isCreated());

        JsonNode o = body(get(adminToken(), "/api/admin/overview").andExpect(status().isOk()));
        assertThat(o.get("funnel")).hasSize(4);
        long registered = o.get("funnel").get(0).get("count").asLong();
        long paid = o.get("funnel").get(3).get("count").asLong();
        assertThat(registered).isGreaterThanOrEqualTo(paid).isPositive();
        assertThat(paid).isPositive();
        assertThat(o.get("openTickets").asLong()).isPositive();
        JsonNode sales = null;
        for (JsonNode m : o.get("moduleUsage")) if (m.get("module").asText().equals("Satış kassası")) sales = m;
        assertThat(sales).isNotNull();
        assertThat(sales.get("stores").asLong()).isPositive();
    }

    @Test
    void anApprovedPaymentHasAPdfReceipt() throws Exception {
        String owner = register("Qəbzli Mağaza P1");
        java.util.UUID sub = activateSubscription(owner, "MONTHLY");
        byte[] pdf = get(owner, "/api/subscriptions/" + sub + "/invoice").andExpect(status().isOk())
                .andReturn().getResponse().getContentAsByteArray();
        assertThat(new String(pdf, 0, 5, java.nio.charset.StandardCharsets.US_ASCII)).isEqualTo("%PDF-");
        get(adminToken(), "/api/admin/subscriptions/" + sub + "/invoice").andExpect(status().isOk());
        // another store cannot download it
        String other = register("Başqa Mağaza P1");
        get(other, "/api/subscriptions/" + sub + "/invoice").andExpect(status().isNotFound());
    }

    @Test
    void bothStoresGetBonusDaysWhenTheInvitedStorePays() throws Exception {
        String inviter = register("Dəvət Edən D1");
        activateSubscription(inviter, "MONTHLY");
        String code = body(get(inviter, "/api/referrals").andExpect(status().isOk())).get("code").asText();
        assertThat(code).hasSize(6);
        String admin = adminToken();
        LocalDate inviterEnd = LocalDate.parse(storeRow(admin, "Dəvət Edən D1").get("subscriptionEnd").asText());

        String invited = body(postRaw("/api/auth/register", Map.of("email", uniqueEmail("dvt"), "password", OWNER_PASSWORD,
                "fullName", "Dəvətli", "storeName", "Dəvətli Mağaza D1", "referralCode", code.toLowerCase())))
                .get("token").asText();
        assertThat(body(get(inviter, "/api/referrals")).get("invited").asLong()).isEqualTo(1);

        activateSubscription(invited, "MONTHLY");
        JsonNode invitedRow = storeRow(admin, "Dəvətli Mağaza D1");
        LocalDate today = LocalDate.now(clock);
        // a month plus 30 bonus days
        assertThat(LocalDate.parse(invitedRow.get("subscriptionEnd").asText())).isEqualTo(today.plusMonths(1).minusDays(1).plusDays(30));
        assertThat(LocalDate.parse(storeRow(admin, "Dəvət Edən D1").get("subscriptionEnd").asText())).isEqualTo(inviterEnd.plusDays(30));
        assertThat(body(get(inviter, "/api/referrals")).get("rewarded").asLong()).isEqualTo(1);

        // the second payment of the invited store gives nothing more
        activateSubscription(invited, "MONTHLY");
        assertThat(LocalDate.parse(storeRow(admin, "Dəvət Edən D1").get("subscriptionEnd").asText())).isEqualTo(inviterEnd.plusDays(30));

        // an unknown code does not stop a sign-up
        postRaw("/api/auth/register", Map.of("email", uniqueEmail("dvt2"), "password", OWNER_PASSWORD,
                "fullName", "X", "storeName", "Kodsuz D1", "referralCode", "YOXDUR")).andExpect(status().isCreated());
    }

    @Test
    void adminDeletesAnyStoreAndAMainStoreTakesItsBranches() throws Exception {
        String owner = register("Silinəcək Ana M9");
        activateSubscription(owner, "MONTHLY");
        String mainId = body(get(owner, "/api/auth/me")).get("storeId").asText();
        String branchId = body(post(owner, "/api/branches", Map.of("name", "M9 filialı")).andExpect(status().isOk())).get("id").asText();
        post(owner, "/api/branches", Map.of("name", "M9 ikinci filial")).andExpect(status().isOk());
        String admin = adminToken();

        // the name must match; a suspended branch shows up under "Silinə bilənlər"
        post(admin, "/api/admin/stores/" + branchId + "/delete", Map.of("confirmName", "yanlış")).andExpect(status().isBadRequest());
        post(owner, "/api/branches/" + branchId + "/close", Map.of("confirmName", "M9 filialı", "password", OWNER_PASSWORD))
                .andExpect(status().isOk());
        assertThat(storeRow(admin, "M9 filialı").get("deletable").asBoolean()).isTrue();
        post(admin, "/api/admin/stores/" + branchId + "/delete", Map.of("confirmName", "m9 filialı")).andExpect(status().isOk());
        assertThat(body(get(admin, "/api/admin/stores?q=M9 filialı"))).isEmpty();
        get(owner, "/api/auth/me").andExpect(status().isOk()); // the owner still has the main store

        // a store in use (active package) can be deleted too; its remaining branch goes with it
        assertThat(storeRow(admin, "Silinəcək Ana M9").get("branchCount").asLong()).isEqualTo(1);
        JsonNode res = body(post(admin, "/api/admin/stores/" + mainId + "/delete", Map.of("confirmName", "Silinəcək Ana M9"))
                .andExpect(status().isOk()));
        assertThat(res.get("branches").asLong()).isEqualTo(1);
        assertThat(body(get(admin, "/api/admin/stores?q=Silinəcək Ana M9"))).isEmpty();
        assertThat(body(get(admin, "/api/admin/stores?q=M9 ikinci filial"))).isEmpty();
        get(owner, "/api/auth/me").andExpect(status().isUnauthorized());
        assertThat(jdbcClient.sql("SELECT COUNT(*) FROM products WHERE store_id = CAST(:s AS uuid)").param("s", mainId)
                .query(Long.class).single()).isZero();
    }

    @Test
    void aStoreUsingTheNewerSectionsCanBeResetAndDeleted() throws Exception {
        String owner = register("Dolu Mağaza Z5");
        giveCardCredits(activateSubscription(owner, "MONTHLY"), 10);
        String customer = createCustomer(owner, "Aysel", "0504442219").toString();
        post(owner, "/api/loyalty-cards", Map.of("firstName", "Aysel", "lastName", "Q", "phone", "050 444 22 19",
                "percent", "5", "sendSms", false)).andExpect(status().isCreated());
        createDebt(owner, "CUSTOMER_DEBT", java.util.UUID.fromString(customer), "90.00").andExpect(status().isCreated());
        post(owner, "/api/customers/" + customer + "/installments", Map.of("count", 3, "firstDate", LocalDate.now(clock).toString()))
                .andExpect(status().isOk());
        Map<String, Object> p = new java.util.HashMap<>(Map.of("name", "Telefon", "purchasePrice", "300.00", "salePrice", "400.00",
                "initialStock", "2", "trackSerial", true));
        String phone = body(post(owner, "/api/products", p).andExpect(status().isCreated())).get("id").asText();
        Map<String, Object> sale = new java.util.HashMap<>();
        sale.put("items", List.of(Map.of("productId", phone, "quantity", "1", "serials", List.of("356938035643801"))));
        sale.put("paidCash", "400.00");
        String saleId = body(post(owner, "/api/sales", sale).andExpect(status().isCreated())).get("id").asText();
        post(owner, "/api/deliveries", Map.of("saleId", saleId, "address", "Nizami 10", "recipientName", "Rauf",
                "recipientPhone", "0559998877", "fee", "3.00", "collectAmount", "0")).andExpect(status().isCreated());
        String store = body(get(owner, "/api/auth/me")).get("storeId").asText();
        String admin = adminToken();

        post(admin, "/api/admin/stores/" + store + "/reset-data", Map.of("confirmName", "Dolu Mağaza Z5")).andExpect(status().isOk());
        assertThat(jdbcClient.sql("SELECT COUNT(*) FROM loyalty_cards WHERE store_id = CAST(:s AS uuid)").param("s", store)
                .query(Long.class).single()).isZero();
        post(admin, "/api/admin/stores/" + store + "/delete", Map.of("confirmName", "Dolu Mağaza Z5")).andExpect(status().isOk());
        assertThat(body(get(admin, "/api/admin/stores?q=Dolu Mağaza Z5"))).isEmpty();
    }
}
