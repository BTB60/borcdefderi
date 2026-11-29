package az.borcdefteri;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.is;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** "Oxundu": notifications carry a stable key and a per-user read state. */
class NotificationReadTest extends IntegrationTestBase {

    private JsonNode overdue(String token) throws Exception {
        for (JsonNode n : body(get(token, "/api/notifications").andExpect(status().isOk()))) {
            if ("DEBT_OVERDUE".equals(n.get("type").asText())) return n;
        }
        throw new AssertionError("no DEBT_OVERDUE notification");
    }

    @Test
    void markingANotificationReadIsRememberedPerUser() throws Exception {
        String owner = register("Oxundu Mağaza");
        activateSubscription(owner, "MONTHLY");
        UUID c = createCustomer(owner, "Gecikən Nərmin", "+994501310001");
        Map<String, Object> b = new HashMap<>(Map.of("amount", "40.00",
                "date", LocalDate.now(clock).minusDays(10).toString(),
                "dueDate", LocalDate.now(clock).minusDays(2).toString()));
        post(owner, "/api/customers/" + c + "/charge", b).andExpect(status().isOk());

        String email = uniqueEmail("oxundu");
        post(owner, "/api/employees", Map.of("email", email, "password", EMPLOYEE_PASSWORD, "fullName", "Kassir",
                "permissions", perms("CUSTOMER_DEBTS"))).andExpect(status().isCreated());
        String kassir = login(email, EMPLOYEE_PASSWORD);

        JsonNode n = overdue(owner);
        String key = n.get("key").asText();
        assertThat(key).isNotBlank();
        assertThat(n.get("read").asBoolean()).isFalse();
        // the same notification has the same key on every call and for every user
        assertThat(overdue(owner).get("key").asText()).isEqualTo(key);
        assertThat(overdue(kassir).get("key").asText()).isEqualTo(key);

        long before = body(get(owner, "/api/notifications")).findValues("read").stream().filter(r -> !r.asBoolean()).count();
        post(owner, "/api/notifications/read", Map.of("keys", List.of(key, "unknown-key")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.unread", is((int) before - 1)));
        assertThat(overdue(owner).get("read").asBoolean()).isTrue();
        // marking again is harmless
        post(owner, "/api/notifications/read", Map.of("keys", List.of(key))).andExpect(status().isOk());
        // the employee still sees it unread
        assertThat(overdue(kassir).get("read").asBoolean()).isFalse();

        post(kassir, "/api/notifications/read-all", Map.of()).andExpect(status().isOk()).andExpect(jsonPath("$.unread", is(0)));
        assertThat(body(get(kassir, "/api/notifications")).findValues("read")).allMatch(JsonNode::asBoolean);

        // read ones are listed after unread ones
        JsonNode list = body(get(owner, "/api/notifications"));
        boolean seenRead = false;
        for (JsonNode x : list) {
            if (x.get("read").asBoolean()) seenRead = true;
            else assertThat(seenRead).as("unread after read").isFalse();
        }
    }
}
