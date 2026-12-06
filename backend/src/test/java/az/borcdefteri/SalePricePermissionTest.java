package az.borcdefteri;

import org.junit.jupiter.api.Test;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import static org.hamcrest.Matchers.is;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** A cashier sells at the product's own price; raising or lowering it needs the owner's TILL_LINE_EDIT. */
class SalePricePermissionTest extends IntegrationTestBase {

    private String cashier(String owner, String... permissions) throws Exception {
        String email = uniqueEmail("kassir-qiymet");
        post(owner, "/api/employees", Map.of("email", email, "password", EMPLOYEE_PASSWORD, "fullName", "Kassir Lalə",
                "permissions", perms(permissions))).andExpect(status().isCreated());
        return login(email, EMPLOYEE_PASSWORD);
    }

    private Map<String, Object> sale(String productId, String unitPrice, String paid) {
        Map<String, Object> item = new HashMap<>(Map.of("productId", productId, "quantity", "2"));
        if (unitPrice != null) item.put("unitPrice", unitPrice);
        return Map.of("items", List.of(item), "paidCash", paid);
    }

    @Test
    void onlyPermittedMembersMayChangeThePrice() throws Exception {
        String owner = register("Qiymət Market");
        activateSubscription(owner, "SEMI_ANNUAL");
        Map<String, Object> p = new HashMap<>(Map.of("name", "Kofe", "purchasePrice", "3.00", "salePrice", "5.00",
                "wholesalePrice", "4.50", "initialStock", "100"));
        String product = body(post(owner, "/api/products", p).andExpect(status().isCreated())).get("id").asText();

        String plain = cashier(owner, "SALES");
        post(plain, "/api/sales", sale(product, "5.00", "10.00")).andExpect(status().isCreated());
        post(plain, "/api/sales", sale(product, null, "10.00")).andExpect(status().isCreated());
        Map<String, Object> wholesale = new HashMap<>(sale(product, "4.50", "9.00"));
        wholesale.put("priceLevel", "WHOLESALE");
        post(plain, "/api/sales", wholesale).andExpect(status().isCreated());
        post(plain, "/api/sales", sale(product, "4.00", "8.00"))
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.error", is("PRICE_CHANGE_FORBIDDEN")));
        post(plain, "/api/sales", sale(product, "6.00", "12.00"))
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.error", is("PRICE_CHANGE_FORBIDDEN")));

        String trusted = cashier(owner, "SALES", "TILL_LINE_EDIT");
        post(trusted, "/api/sales", sale(product, "4.00", "8.00")).andExpect(status().isCreated());
        post(owner, "/api/sales", sale(product, "6.00", "12.00")).andExpect(status().isCreated());
    }

    @Test
    void discountsNeedThePermissionExceptTheCustomersOwn() throws Exception {
        String owner = register("Endirim Market");
        activateSubscription(owner, "SEMI_ANNUAL");
        Map<String, Object> p = new HashMap<>(Map.of("name", "Çay", "purchasePrice", "3.00", "salePrice", "10.00", "initialStock", "100"));
        String product = body(post(owner, "/api/products", p).andExpect(status().isCreated())).get("id").asText();
        String customer = createCustomer(owner, "Daimi Müştəri", "+994501112233").toString();
        put(owner, "/api/customers/" + customer, Map.of("name", "Daimi Müştəri", "discountPercent", 10)).andExpect(status().isOk())
                .andExpect(jsonPath("$.discountPercent", is(10.0)));

        String plain = cashier(owner, "SALES");
        Map<String, Object> lineOff = Map.of("items", List.of(Map.of("productId", product, "quantity", "2", "discount", "1.00")),
                "paidCash", "19.00");
        post(plain, "/api/sales", lineOff)
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.error", is("DISCOUNT_FORBIDDEN")));
        Map<String, Object> receiptOff = Map.of("items", List.of(Map.of("productId", product, "quantity", "2")),
                "discount", "2.00", "paidCash", "18.00");
        post(plain, "/api/sales", receiptOff)
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.error", is("DISCOUNT_FORBIDDEN")));

        Map<String, Object> standing = new HashMap<>(receiptOff);
        standing.put("customerId", customer);
        post(plain, "/api/sales", standing).andExpect(status().isCreated());
        Map<String, Object> more = new HashMap<>(standing);
        more.put("discount", "3.00");
        more.put("paidCash", "17.00");
        post(plain, "/api/sales", more)
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.error", is("DISCOUNT_FORBIDDEN")));

        String trusted = cashier(owner, "SALES", "TILL_DISCOUNT");
        post(trusted, "/api/sales", lineOff).andExpect(status().isCreated());
        post(trusted, "/api/sales", receiptOff).andExpect(status().isCreated());
        post(owner, "/api/sales", lineOff).andExpect(status().isCreated());
    }
}
