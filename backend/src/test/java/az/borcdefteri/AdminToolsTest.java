package az.borcdefteri;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Platform admin tools: branches in the store list, churn signals. */
class AdminToolsTest extends IntegrationTestBase {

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
}
