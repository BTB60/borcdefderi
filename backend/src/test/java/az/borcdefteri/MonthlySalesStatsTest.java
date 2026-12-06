package az.borcdefteri;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Aylara görə satış statistikası: /api/finance/monthly for the store owner, with the same month a year earlier. */
class MonthlySalesStatsTest extends IntegrationTestBase {

    private JsonNode sell(String token, String product, String qty, String paid) throws Exception {
        Map<String, Object> sale = new HashMap<>(Map.of("items", List.of(Map.of("productId", product, "quantity", qty)), "paidCash", paid));
        return body(post(token, "/api/sales", sale).andExpect(status().isCreated()));
    }

    private void moveSale(JsonNode sale, String day) {
        jdbcClient.sql("UPDATE sales SET sold_on = CAST(:d AS date) WHERE id = :id")
                .param("d", day).param("id", java.util.UUID.fromString(sale.get("id").asText())).update();
    }

    @Test
    void monthsCarrySalesReturnsProfitAverageCheckAndTheYearBefore() throws Exception {
        clock.setDate(LocalDate.of(2026, 6, 15));
        String owner = register("Aylıq Statistika");
        activateSubscription(owner, "MONTHLY");
        String p = body(post(owner, "/api/products", Map.of("name", "Su", "purchasePrice", "4.00", "salePrice", "10.00", "initialStock", "100"))
                .andExpect(status().isCreated())).get("id").asText();

        sell(owner, p, "3", "30.00");                                                  // 30, cost 12
        JsonNode cancelled = sell(owner, p, "1", "10.00");                             // cancelled: returned in full
        post(owner, "/api/sales/" + cancelled.get("id").asText() + "/cancel", Map.of()).andExpect(status().isOk());
        JsonNode partly = sell(owner, p, "2", "20.00");                                // 20, one unit back
        post(owner, "/api/sales/" + partly.get("id").asText() + "/returns",
                Map.of("items", List.of(Map.of("saleItemId", partly.get("items").get(0).get("id").asText(), "quantity", "1"))))
                .andExpect(status().isOk());
        moveSale(sell(owner, p, "5", "50.00"), "2025-06-03");                          // the same month last year
        moveSale(sell(owner, p, "1", "10.00"), "2026-03-10");

        // last 12 months: 2025-07 … 2026-06
        get(owner, "/api/finance/monthly").andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(12)))
                .andExpect(jsonPath("$[0].month", is("2025-07")))
                .andExpect(jsonPath("$[11].month", is("2026-06")))
                .andExpect(jsonPath("$[11].saleCount", is(2)))                         // the cancelled sale is not counted
                .andExpect(jsonPath("$[11].sales", is(60.0)))
                .andExpect(jsonPath("$[11].returns", is(20.0)))
                .andExpect(jsonPath("$[11].netSales", is(40.0)))
                .andExpect(jsonPath("$[11].costOfGoods", is(16.0)))                    // 12 + 4 + 8 − 4 − 4
                .andExpect(jsonPath("$[11].grossProfit", is(24.0)))
                .andExpect(jsonPath("$[11].averageCheck", is(20.0)))
                .andExpect(jsonPath("$[11].previousYear.month", is("2025-06")))
                .andExpect(jsonPath("$[11].previousYear.saleCount", is(1)))
                .andExpect(jsonPath("$[11].previousYear.netSales", is(50.0)))
                .andExpect(jsonPath("$[11].previousYear.grossProfit", is(30.0)))
                .andExpect(jsonPath("$[11].previousYear.averageCheck", is(50.0)))
                .andExpect(jsonPath("$[8].month", is("2026-03")))
                .andExpect(jsonPath("$[8].netSales", is(10.0)))
                .andExpect(jsonPath("$[8].saleCount", is(1)))
                .andExpect(jsonPath("$[7].saleCount", is(0)))
                .andExpect(jsonPath("$[7].averageCheck", is(0.0)));

        // a chosen year: the current one stops at this month, a past one is January–December
        get(owner, "/api/finance/monthly?year=2026").andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(6)))
                .andExpect(jsonPath("$[0].month", is("2026-01")))
                .andExpect(jsonPath("$[2].netSales", is(10.0)));
        get(owner, "/api/finance/monthly?year=2025").andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(12)))
                .andExpect(jsonPath("$[5].month", is("2025-06")))
                .andExpect(jsonPath("$[5].netSales", is(50.0)))
                .andExpect(jsonPath("$[5].previousYear.month", is("2024-06")))
                .andExpect(jsonPath("$[5].previousYear.netSales", is(0.0)));
        get(owner, "/api/finance/monthly?year=2027").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error", is("INVALID_YEAR")));
        get(owner, "/api/finance/monthly?months=3").andExpect(jsonPath("$", hasSize(3)))
                .andExpect(jsonPath("$[2].netSales", is(40.0)));

        // another store sees only its own (empty) months
        String other = register("Başqa Mağaza");
        activateSubscription(other, "MONTHLY");
        get(other, "/api/finance/monthly").andExpect(status().isOk())
                .andExpect(jsonPath("$[11].saleCount", is(0)))
                .andExpect(jsonPath("$[11].netSales", is(0.0)))
                .andExpect(jsonPath("$[11].previousYear.netSales", is(0.0)));

        // employees: only with REPORTS
        String sellerEmail = uniqueEmail("satici");
        post(owner, "/api/employees", Map.of("email", sellerEmail, "password", EMPLOYEE_PASSWORD, "fullName", "Satıcı",
                "permissions", perms("SALES"))).andExpect(status().isCreated());
        get(login(sellerEmail, EMPLOYEE_PASSWORD), "/api/finance/monthly").andExpect(status().isForbidden());
        String managerEmail = uniqueEmail("menecer");
        post(owner, "/api/employees", Map.of("email", managerEmail, "password", EMPLOYEE_PASSWORD, "fullName", "Menecer",
                "permissions", perms("SALES", "REPORTS"))).andExpect(status().isCreated());
        get(login(managerEmail, EMPLOYEE_PASSWORD), "/api/finance/monthly").andExpect(status().isOk())
                .andExpect(jsonPath("$[11].netSales", is(40.0)));
    }
}
