package az.borcdefteri;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static org.hamcrest.Matchers.*;

/** Təmir qəbzi: intake with a prepayment, ready, handed back with the rest paid; cancel gives the prepayment back. */
class RepairTest extends IntegrationTestBase {

    private double cashTotal(String token) throws Exception {
        double sum = 0;
        for (JsonNode a : body(get(token, "/api/cash/accounts"))) sum += a.get("balance").asDouble();
        return sum;
    }

    @Test
    void aRepairGoesFromIntakeToHandBackThroughTheCashDesk() throws Exception {
        String owner = register("Telefon Servis");
        activateSubscription(owner, "MONTHLY");
        double before = cashTotal(owner);

        Map<String, Object> req = new HashMap<>(Map.of("customerName", "Elvin Məmmədov", "customerPhone", "050 123 45 67",
                "device", "iPhone 13", "imei", "356789012345678", "problem", "Ekran sınıb",
                "conditionNote", "Arxa qapaqda cızıq", "accessories", "Qab", "estimatedPrice", "120", "prepaid", "20"));
        JsonNode r = body(post(owner, "/api/repairs", req).andExpect(status().isCreated()));
        String id = r.get("id").asText();
        assertTrue(r.get("number").asText().startsWith("TM-"));
        assertEquals("RECEIVED", r.get("status").asText());
        assertEquals(100.0, r.get("due").asDouble());
        assertEquals(before + 20, cashTotal(owner), 0.001);

        get(owner, "/api/repairs?q=12345").andExpect(jsonPath("$[0].id", is(id)));
        get(owner, "/api/repairs?q=iphone").andExpect(jsonPath("$", hasSize(1)));

        post(owner, "/api/repairs/" + id + "/deliver", Map.of()).andExpect(status().isConflict());
        post(owner, "/api/repairs/" + id + "/start", Map.of()).andExpect(jsonPath("$.status", is("IN_PROGRESS")));
        JsonNode ready = body(post(owner, "/api/repairs/" + id + "/ready",
                Map.of("finalPrice", "150", "workNote", "Ekran dəyişdirildi", "warrantyDays", 30)).andExpect(status().isOk()));
        assertEquals("READY", ready.get("repair").get("status").asText());
        assertEquals(130.0, ready.get("repair").get("due").asDouble());
        assertEquals(30, ready.get("repair").get("warrantyDays").asInt());

        JsonNode done = body(post(owner, "/api/repairs/" + id + "/deliver", Map.of("paymentMethod", "CASH")).andExpect(status().isOk()));
        assertEquals("DELIVERED", done.get("status").asText());
        assertEquals(150.0, done.get("paid").asDouble());
        assertEquals(0.0, done.get("due").asDouble());
        assertEquals(before + 150, cashTotal(owner), 0.001);

        get(owner, "/api/repairs").andExpect(jsonPath("$", hasSize(0)));
        get(owner, "/api/repairs?status=ALL").andExpect(jsonPath("$", hasSize(1)));
        post(owner, "/api/repairs/" + id + "/cancel", Map.of()).andExpect(status().isConflict());
    }

    @Test
    void cancellingGivesThePrepaymentBackAndStaffNeedSales() throws Exception {
        String owner = register("Servis Ləğv");
        activateSubscription(owner, "MONTHLY");
        double before = cashTotal(owner);
        String id = body(post(owner, "/api/repairs", Map.of("customerName", "Aysel", "customerPhone", "0551112233",
                "device", "Samsung A52", "problem", "Şarj olmur", "prepaid", "15")).andExpect(status().isCreated())).get("id").asText();
        assertEquals(before + 15, cashTotal(owner), 0.001);
        JsonNode c = body(post(owner, "/api/repairs/" + id + "/cancel", Map.of("reason", "Hissə yoxdur")).andExpect(status().isOk()));
        assertEquals("CANCELLED", c.get("status").asText());
        assertEquals(0.0, c.get("paid").asDouble());
        assertEquals(before, cashTotal(owner), 0.001);

        post(owner, "/api/repairs", Map.of("customerName", "X", "customerPhone", "0551112233", "device", "", "problem", "p"))
                .andExpect(status().isBadRequest());

        String email = uniqueEmail("stock");
        post(owner, "/api/employees", Map.of("email", email, "password", EMPLOYEE_PASSWORD, "fullName", "Anbarçı",
                "permissions", perms("INVENTORY"), "jobTitle", "SELLER")).andExpect(status().isCreated());
        get(login(email, EMPLOYEE_PASSWORD), "/api/repairs").andExpect(status().isForbidden());
    }
}
