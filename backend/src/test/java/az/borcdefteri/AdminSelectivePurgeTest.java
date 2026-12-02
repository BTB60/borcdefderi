package az.borcdefteri;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Platform admin deletes one kind of a store's data at a time: suppliers, supplier debts, customer debts, customers,
 * sales, stock, products, cash, expenses, pocket money. Each must leave every other kind as it was.
 */
class AdminSelectivePurgeTest extends IntegrationTestBase {

    /** What a filled store holds, so each test can name what it put in. */
    private record Store(String owner, UUID sub, UUID id, String name, UUID customer, UUID supplier, UUID customerDebt,
                         UUID supplierDebt, String product) {}

    /**
     * A customer with a 100 debt (30 paid in cash) and a cash sale, a supplier with a 50 debt (20 paid in cash) and
     * a goods receipt for 10 (4 paid) that goes onto that same open debt, a product from that supplier, an expense and pocket money.
     */
    private Store fill(String name) throws Exception {
        String owner = register(name);
        UUID sub = activateSubscription(owner, "SEMI_ANNUAL");
        UUID id = UUID.fromString(body(get(owner, "/api/auth/me")).get("storeId").asText());
        UUID customer = createCustomer(owner, name + " Müştəri", "+99450" + (1000000 + (int) (Math.random() * 8999999)));
        UUID supplier = createCompany(owner, name + " MMC");
        UUID customerDebt = debtIdOf(owner, "CUSTOMER_DEBT", customer, "100.00");
        pay(owner, customerDebt, "30.00", "CASH").andExpect(status().isCreated());
        UUID supplierDebt = debtIdOf(owner, "COMPANY_PAYABLE", supplier, "50.00");
        pay(owner, supplierDebt, "20.00", "CASH").andExpect(status().isCreated());

        Map<String, Object> p = new HashMap<>(Map.of("name", "Çay", "purchasePrice", "1.00", "salePrice", "2.00",
                "initialStock", "10", "supplierId", supplier.toString()));
        String product = body(post(owner, "/api/products", p).andExpect(status().isCreated())).get("id").asText();
        post(owner, "/api/purchases", Map.of("companyId", supplier.toString(), "paid", "4.00", "paymentMethod", "CASH",
                "items", List.of(Map.of("productId", product, "quantity", "5", "unitCost", "2.00"))))
                .andExpect(status().isCreated());

        Map<String, Object> sale = new HashMap<>();
        sale.put("items", List.of(Map.of("productId", product, "quantity", "2")));
        sale.put("paidCash", "4.00");
        sale.put("customerId", customer.toString());
        post(owner, "/api/sales", sale).andExpect(status().isCreated());

        post(owner, "/api/expenses", Map.of("title", "İcarə", "categoryId", "10000000-0000-0000-0000-000000000003",
                "amount", "20.00", "paymentMethod", "CASH")).andExpect(status().isCreated());
        post(owner, "/api/pocket", Map.of("kind", "IN", "amount", "5.00")).andExpect(status().is2xxSuccessful());
        return new Store(owner, sub, id, name, customer, supplier, customerDebt, supplierDebt, product);
    }

    private long count(String sql, UUID storeId) {
        return jdbcClient.sql(sql).param("s", storeId).query(Long.class).single();
    }

    private long rows(String table, UUID storeId) {
        return count("SELECT COUNT(*) FROM " + table + " WHERE store_id = :s", storeId);
    }

    private long debts(UUID storeId, String type) {
        return count("SELECT COUNT(*) FROM debts WHERE store_id = :s AND debt_type " + type, storeId);
    }

    private BigDecimal remaining(UUID debtId) {
        return jdbcClient.sql("SELECT remaining_amount FROM debts WHERE id = :d").param("d", debtId).query(BigDecimal.class).single();
    }

    private UUID supplierOf(String product) {
        return jdbcClient.sql("SELECT supplier_id FROM products WHERE id = CAST(:p AS uuid)").param("p", product)
                .query((rs, n) -> rs.getObject(1, UUID.class)).list().get(0);
    }

    private double cashBalance(String owner) throws Exception {
        double sum = 0;
        for (JsonNode a : body(get(owner, "/api/cash/accounts"))) sum += a.get("balance").asDouble();
        return sum;
    }

    private JsonNode purge(Store s, String... parts) throws Exception {
        return body(post(adminToken(), "/api/admin/stores/" + s.id() + "/purge",
                Map.of("parts", List.of(parts), "confirmName", s.name())).andExpect(status().isOk()));
    }

    private long purgeAudits(UUID storeId, String part) {
        return jdbcClient.sql("SELECT COUNT(*) FROM audit_logs WHERE store_id = :s AND action = 'STORE_DATA_PURGED' AND entity_type = :p")
                .param("s", storeId).param("p", part).query(Long.class).single();
    }

    @Test
    void suppliersGoWithTheirDebtsAndCustomerDataStays() throws Exception {
        Store s = fill("Təchizatçı Silmə");
        BigDecimal customerLeft = remaining(s.customerDebt());
        long customerPayments = count("SELECT COUNT(*) FROM payments p JOIN debts d ON d.id = p.debt_id WHERE p.store_id = :s AND d.debt_type = 'CUSTOMER_DEBT'", s.id());
        long purchases = rows("purchases", s.id());
        double cash = cashBalance(s.owner());

        JsonNode res = purge(s, "SUPPLIERS");
        assertEquals(List.of("SUPPLIER_DEBTS", "SUPPLIERS"),
                List.of(res.get("parts").get(0).asText(), res.get("parts").get(1).asText()));

        assertEquals(0, rows("companies", s.id()));
        assertEquals(0, debts(s.id(), "<> 'CUSTOMER_DEBT'"));
        // the customer side is untouched
        assertEquals(1, rows("customers", s.id()));
        assertEquals(customerLeft, remaining(s.customerDebt()));
        assertEquals(customerPayments, rows("payments", s.id()));
        assertEquals(1, rows("sales", s.id()));
        // the product and the goods receipt stay without a supplier
        assertEquals(1, rows("products", s.id()));
        assertNull(supplierOf(s.product()));
        assertEquals(purchases, rows("purchases", s.id()));
        assertEquals(0, count("SELECT COUNT(*) FROM purchases WHERE store_id = :s AND (company_id IS NOT NULL OR debt_id IS NOT NULL)", s.id()));
        // the 20 + 4 paid to the supplier come back to the till; nothing else moves
        assertEquals(cash + 24.0, cashBalance(s.owner()), 0.001);
        get(s.owner(), "/api/debts?type=CUSTOMER_DEBT").andExpect(jsonPath("$.total", is(1)));
        get(s.owner(), "/api/debts?type=COMPANY_PAYABLE").andExpect(jsonPath("$.total", is(0)));

        assertEquals(1, purgeAudits(s.id(), "SUPPLIERS"));
        assertEquals(1, purgeAudits(s.id(), "SUPPLIER_DEBTS"));
    }

    @Test
    void customerDebtsGoAndTheCustomerAndSupplierStay() throws Exception {
        Store s = fill("Müştəri Borcu Silmə");
        BigDecimal supplierLeft = remaining(s.supplierDebt());
        post(s.owner(), "/api/customers/" + s.customer() + "/installments", Map.of("count", 3, "firstDate", java.time.LocalDate.now(clock).toString())).andExpect(status().isOk());
        double cash = cashBalance(s.owner());

        purge(s, "CUSTOMER_DEBTS");

        assertEquals(0, debts(s.id(), "= 'CUSTOMER_DEBT'"));
        assertEquals(0, rows("installment_plans", s.id()));
        assertEquals(1, rows("customers", s.id()));
        assertEquals(1, rows("companies", s.id()));
        assertEquals(supplierLeft, remaining(s.supplierDebt()));
        assertEquals(1, rows("sales", s.id()));
        // the 30 the customer paid leaves the till with the payment
        assertEquals(cash - 30.0, cashBalance(s.owner()), 0.001);
        get(s.owner(), "/api/customers").andExpect(jsonPath("$", hasSize(1)));
        get(s.owner(), "/api/debts?type=CUSTOMER_DEBT").andExpect(jsonPath("$.total", is(0)));
        get(s.owner(), "/api/debts?type=COMPANY_PAYABLE").andExpect(jsonPath("$.total", is(1)));
        assertEquals(1, purgeAudits(s.id(), "CUSTOMER_DEBTS"));
        assertEquals(0, purgeAudits(s.id(), "CUSTOMERS"));
    }

    @Test
    void supplierDebtsGoAndTheSupplierStays() throws Exception {
        Store s = fill("Tədarükçü Borcu Silmə");
        BigDecimal customerLeft = remaining(s.customerDebt());

        purge(s, "SUPPLIER_DEBTS");

        assertEquals(0, debts(s.id(), "<> 'CUSTOMER_DEBT'"));
        assertEquals(1, rows("companies", s.id()));
        get(s.owner(), "/api/companies").andExpect(jsonPath("$", hasSize(1)));
        assertEquals(1, debts(s.id(), "= 'CUSTOMER_DEBT'"));
        assertEquals(customerLeft, remaining(s.customerDebt()));
        assertEquals(1, rows("customers", s.id()));
        assertEquals(s.supplier(), supplierOf(s.product()));
    }

    @Test
    void customersGoWithTheirDebtsCardsAndNotesWhileCashSalesAndSuppliersStay() throws Exception {
        Store s = fill("Müştəri Silmə");
        giveCardCredits(s.sub(), 5);
        post(s.owner(), "/api/loyalty-cards", Map.of("firstName", "Aysel", "lastName", "Quliyeva", "phone", "050 444 22 19",
                "percent", "5", "sendSms", false)).andExpect(status().isCreated());
        post(s.owner(), "/api/customers/" + s.customer() + "/notes", Map.of("body", "Zəng etmək")).andExpect(status().is2xxSuccessful());

        JsonNode res = purge(s, "CUSTOMERS");
        assertEquals("CUSTOMER_DEBTS", res.get("parts").get(0).asText());

        assertEquals(0, rows("customers", s.id()));
        assertEquals(0, rows("loyalty_cards", s.id()));
        assertEquals(0, rows("customer_notes", s.id()));
        assertEquals(0, debts(s.id(), "= 'CUSTOMER_DEBT'"));
        // the cash sale stays as a walk-in sale
        assertEquals(1, rows("sales", s.id()));
        assertEquals(0, count("SELECT COUNT(*) FROM sales WHERE store_id = :s AND customer_id IS NOT NULL", s.id()));
        // suppliers and their debts stay
        assertEquals(1, rows("companies", s.id()));
        assertEquals(1, debts(s.id(), "<> 'CUSTOMER_DEBT'"));
        get(s.owner(), "/api/sales").andExpect(jsonPath("$.total", is(1)));
    }

    @Test
    void customersWithACreditSaleAreRefusedUntilSalesGoToo() throws Exception {
        Store s = fill("Nisyə Bloku");
        Map<String, Object> sale = new HashMap<>();
        sale.put("items", List.of(Map.of("productId", s.product(), "quantity", "1")));
        sale.put("paidCash", "0.00");
        sale.put("customerId", s.customer().toString());
        post(s.owner(), "/api/sales", sale).andExpect(status().isCreated());
        String admin = adminToken();

        JsonNode preview = body(post(admin, "/api/admin/stores/" + s.id() + "/purge/preview", Map.of("parts", List.of("CUSTOMERS")))
                .andExpect(status().isOk()));
        assertEquals(1, preview.get("blockers").size());
        assertTrue(preview.get("blockers").get(0).asText().contains("nisyə"));

        post(admin, "/api/admin/stores/" + s.id() + "/purge", Map.of("parts", List.of("CUSTOMERS"), "confirmName", s.name()))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.error", is("PURGE_BLOCKED")));
        // nothing was touched
        assertEquals(1, rows("customers", s.id()));
        assertEquals(2, rows("sales", s.id()));
        assertEquals(0, purgeAudits(s.id(), "CUSTOMERS"));

        purge(s, "CUSTOMERS", "SALES");
        assertEquals(0, rows("customers", s.id()));
        assertEquals(0, rows("sales", s.id()));
        assertEquals(1, rows("companies", s.id()));
    }

    @Test
    void thePreviewCountsWhatWouldGoAndDeletesNothing() throws Exception {
        Store s = fill("Önizləmə");
        JsonNode p = body(post(adminToken(), "/api/admin/stores/" + s.id() + "/purge/preview",
                Map.of("parts", List.of("SUPPLIERS", "CUSTOMER_DEBTS"))).andExpect(status().isOk()));
        assertEquals("Önizləmə", p.get("store").asText());
        assertEquals(0, p.get("blockers").size());
        JsonNode parts = p.get("parts");
        assertEquals(3, parts.size());
        assertEquals("CUSTOMER_DEBTS", parts.get(0).get("key").asText());
        assertEquals(1, parts.get(0).get("items").get(0).get("count").asLong());
        assertEquals(70.0, parts.get(0).get("amount").asDouble());
        assertTrue(parts.get(0).path("reason").isMissingNode() || parts.get(0).get("reason").isNull());
        // the supplier's debts come in because suppliers were chosen, and say why
        assertEquals("SUPPLIER_DEBTS", parts.get(1).get("key").asText());
        assertEquals(1, parts.get(1).get("items").get(0).get("count").asLong());
        assertEquals(2, parts.get(1).get("items").get(1).get("count").asLong()); // 20 paid by hand, 4 with the goods
        assertTrue(parts.get(1).get("reason").asText().contains("Tədarükçülər"));
        assertEquals("SUPPLIERS", parts.get(2).get("key").asText());
        assertEquals(1, parts.get(2).get("items").get(0).get("count").asLong());

        assertEquals(1, rows("companies", s.id()));
        assertEquals(2, rows("debts", s.id()));
        assertEquals(0, count("SELECT COUNT(*) FROM audit_logs WHERE store_id = :s AND action = 'STORE_DATA_PURGED'", s.id()));
    }

    @Test
    void eachRemainingPartLeavesTheOthers() throws Exception {
        Store s = fill("Qalan Bölmələr");
        long debts = rows("debts", s.id());

        purge(s, "POCKET");
        assertEquals(0, rows("pocket_entries", s.id()));
        assertEquals(1, rows("expenses", s.id()));

        purge(s, "EXPENSES");
        assertEquals(0, rows("expenses", s.id()));
        assertEquals(0, count("SELECT COUNT(*) FROM cash_transactions WHERE store_id = :s AND expense_id IS NOT NULL", s.id()));
        assertTrue(rows("cash_transactions", s.id()) > 0);

        purge(s, "CASH");
        assertEquals(0, rows("cash_transactions", s.id()));
        assertEquals(0.0, cashBalance(s.owner()));
        assertEquals(debts, rows("debts", s.id()));
        assertTrue(rows("payments", s.id()) > 0);

        purge(s, "STOCK");
        assertEquals(0, rows("inventory_movements", s.id()));
        assertEquals(0, rows("purchases", s.id()));
        assertEquals(1, rows("products", s.id()));
        assertEquals(1, rows("sales", s.id()));

        purge(s, "SALES");
        assertEquals(0, rows("sales", s.id()));
        assertEquals(1, rows("products", s.id()));
        assertEquals(debts, rows("debts", s.id()));

        purge(s, "PRODUCTS");
        assertEquals(0, rows("products", s.id()));
        assertEquals(1, rows("customers", s.id()));
        assertEquals(1, rows("companies", s.id()));
        assertEquals(debts, rows("debts", s.id()));
        for (String part : List.of("POCKET", "EXPENSES", "CASH", "STOCK", "SALES", "PRODUCTS")) {
            assertTrue(purgeAudits(s.id(), part) >= 1, part);
        }
    }

    @Test
    void salesWithSerialsAndADeliveryCanBeDeleted() throws Exception {
        Store s = fill("Seriya Satış");
        Map<String, Object> p = new HashMap<>(Map.of("name", "Telefon", "purchasePrice", "300.00", "salePrice", "400.00",
                "initialStock", "2", "trackSerial", true));
        String phone = body(post(s.owner(), "/api/products", p).andExpect(status().isCreated())).get("id").asText();
        Map<String, Object> sale = new HashMap<>();
        sale.put("items", List.of(Map.of("productId", phone, "quantity", "1", "serials", List.of("356938035643809"))));
        sale.put("paidCash", "400.00");
        String saleId = body(post(s.owner(), "/api/sales", sale).andExpect(status().isCreated())).get("id").asText();
        post(s.owner(), "/api/deliveries", Map.of("saleId", saleId, "address", "Nizami küç. 10",
                "recipientName", "Rauf", "recipientPhone", "0559998877", "fee", "3.00", "collectAmount", "0")).andExpect(status().isCreated());

        purge(s, "SALES");
        assertEquals(0, rows("sales", s.id()));
        assertEquals(0, rows("sale_item_serials", s.id()));
        assertEquals(1, rows("deliveries", s.id()));
        assertEquals(2.0, body(get(s.owner(), "/api/products/" + phone)).get("stockQty").asDouble());
    }

    @Test
    void theOldDebtsKeyStillMeansBothKinds() throws Exception {
        Store s = fill("Köhnə Açar");
        purge(s, "DEBTS");
        assertEquals(0, rows("debts", s.id()));
        assertEquals(1, rows("customers", s.id()));
        assertEquals(1, rows("companies", s.id()));
    }

    @Test
    void onlyThePlatformAdminMayPreviewOrDelete() throws Exception {
        Store s = fill("İcazə Yoxlaması");
        String email = uniqueEmail("kassir");
        post(s.owner(), "/api/employees", Map.of("email", email, "password", EMPLOYEE_PASSWORD, "fullName", "Kassir",
                "permissions", perms("CUSTOMER_DEBTS", "COMPANY_PAYABLES"))).andExpect(status().isCreated());
        String employee = login(email, EMPLOYEE_PASSWORD);
        String helperEmail = "helper-" + UUID.randomUUID() + "@test.az";
        String helper = login(helperEmail, body(post(adminToken(), "/api/admin/support-admins",
                Map.of("email", helperEmail, "fullName", "Köməkçi")).andExpect(status().isCreated())).get("temporaryPassword").asText());

        Map<String, Object> purgeBody = Map.of("parts", List.of("SUPPLIERS"), "confirmName", s.name());
        Map<String, Object> previewBody = Map.of("parts", List.of("SUPPLIERS"));
        for (String token : List.of(s.owner(), employee, helper)) {
            post(token, "/api/admin/stores/" + s.id() + "/purge", purgeBody).andExpect(status().isForbidden());
            post(token, "/api/admin/stores/" + s.id() + "/purge/preview", previewBody).andExpect(status().isForbidden());
        }
        assertEquals(1, rows("companies", s.id()));

        // the admin must type the store's name, and only known parts
        post(adminToken(), "/api/admin/stores/" + s.id() + "/purge", Map.of("parts", List.of("SUPPLIERS"), "confirmName", "başqa"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error", is("CONFIRM_NAME_MISMATCH")));
        post(adminToken(), "/api/admin/stores/" + s.id() + "/purge/preview", Map.of("parts", List.of("NOPE")))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error", is("INVALID_PART")));
        assertEquals(1, rows("companies", s.id()));
    }
}
