package az.borcdefteri;

import org.junit.jupiter.api.Test;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import static org.hamcrest.Matchers.is;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Credit sales, cancelling, closing the shift, reprinting and seeing the cost: each one the owner hands out. */
class TillPermissionsTest extends IntegrationTestBase {

    private String member(String owner, String... permissions) throws Exception {
        String email = uniqueEmail("kassir-icaze");
        post(owner, "/api/employees", Map.of("email", email, "password", EMPLOYEE_PASSWORD, "fullName", "Kassir Səbinə",
                "permissions", perms(permissions))).andExpect(status().isCreated());
        return login(email, EMPLOYEE_PASSWORD);
    }

    private String product(String owner) throws Exception {
        Map<String, Object> p = new HashMap<>(Map.of("name", "Un", "purchasePrice", "3.00", "salePrice", "5.00", "initialStock", "100"));
        return body(post(owner, "/api/products", p).andExpect(status().isCreated())).get("id").asText();
    }

    private Map<String, Object> sale(String product, String paid, String customer) {
        Map<String, Object> s = new HashMap<>(Map.of("items", List.of(Map.of("productId", product, "quantity", "2")), "paidCash", paid));
        if (customer != null) s.put("customerId", customer);
        return s;
    }

    @Test
    void creditSalesAndCancellingNeedThePermission() throws Exception {
        String owner = register("Nisyə Market");
        activateSubscription(owner, "SEMI_ANNUAL");
        String product = product(owner);
        String customer = createCustomer(owner, "Borclu Müştəri", "+994502223344").toString();

        String plain = member(owner, "SALES", "CUSTOMER_DEBTS");
        post(plain, "/api/sales", sale(product, "4.00", customer))
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.error", is("CREDIT_FORBIDDEN")));
        String own = body(post(plain, "/api/sales", sale(product, "10.00", null)).andExpect(status().isCreated())).get("id").asText();
        post(plain, "/api/sales/" + own + "/cancel", Map.of())
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.error", is("VOID_FORBIDDEN")));

        String trusted = member(owner, "SALES", "CUSTOMER_DEBTS", "SALES_CREDIT", "TILL_VOID");
        post(trusted, "/api/sales", sale(product, "4.00", customer)).andExpect(status().isCreated());
        String mine = body(post(trusted, "/api/sales", sale(product, "10.00", null)).andExpect(status().isCreated())).get("id").asText();
        // past the permission, the store's manager approval for money going back still applies
        post(trusted, "/api/sales/" + mine + "/cancel", Map.of())
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.error", is("APPROVAL_REQUIRED")));
        post(owner, "/api/sales", sale(product, "0", customer)).andExpect(status().isCreated());
    }

    @Test
    void closingTheShiftReprintingAndTheCostNeedThePermission() throws Exception {
        String owner = register("Növbə Market");
        activateSubscription(owner, "SEMI_ANNUAL");
        String product = product(owner);

        String plain = member(owner, "SALES");
        String shift = body(post(plain, "/api/shifts/open", Map.of("openingCash", "0")).andExpect(status().isOk())).get("id").asText();
        post(plain, "/api/shifts/" + shift + "/close", Map.of("countedCash", "0"))
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.error", is("SHIFT_CLOSE_FORBIDDEN")));
        post(owner, "/api/shifts/" + shift + "/close", Map.of("countedCash", "0")).andExpect(status().isOk());

        // one's own receipt right after the sale prints; the owner's (an old one for this cashier) needs TILL_REPRINT
        String own = body(post(plain, "/api/sales", sale(product, "10.00", null)).andExpect(status().isCreated())).get("id").asText();
        get(plain, "/api/sales/" + own + "/receipt").andExpect(status().isOk());
        String ownersSale = body(post(owner, "/api/sales", sale(product, "10.00", null)).andExpect(status().isCreated())).get("id").asText();
        get(plain, "/api/sales/" + ownersSale + "/receipt")
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.error", is("REPRINT_FORBIDDEN")));
        get(member(owner, "SALES", "TILL_REPRINT"), "/api/sales/" + ownersSale + "/receipt").andExpect(status().isOk());

        // the cashier sells without seeing what the goods cost
        get(plain, "/api/products/" + product).andExpect(status().isOk()).andExpect(jsonPath("$.purchasePrice").doesNotExist());
        get(plain, "/api/sales/" + own).andExpect(status().isOk()).andExpect(jsonPath("$.costTotal").doesNotExist())
                .andExpect(jsonPath("$.items[0].unitCost").doesNotExist());
        get(member(owner, "SALES", "COST_VIEW"), "/api/products/" + product).andExpect(jsonPath("$.purchasePrice", is(3.0)));
        get(owner, "/api/products/" + product).andExpect(jsonPath("$.purchasePrice", is(3.0)));
    }
}
