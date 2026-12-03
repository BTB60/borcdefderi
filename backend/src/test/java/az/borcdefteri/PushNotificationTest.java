package az.borcdefteri;

import az.borcdefteri.notifications.PushService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.lang.reflect.Method;
import java.security.KeyPairGenerator;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Push bildirişlər: phones register their FCM token; who is woken for what; the service account; till differences. */
class PushNotificationTest extends IntegrationTestBase {

    @Autowired PushService push;
    @Autowired ObjectMapper mapper;

    @SuppressWarnings("unchecked")
    private List<String> recipients(PushService p, UUID store, String kind) throws Exception {
        Method m = PushService.class.getDeclaredMethod("recipients", UUID.class, String.class);
        m.setAccessible(true);
        return (List<String>) m.invoke(p, store, kind);
    }

    @Test
    void phonesRegisterAndTheRightPeopleAreWoken() throws Exception {
        String owner = register("Push Mağaza");
        activateSubscription(owner, "MONTHLY");
        UUID store = UUID.fromString(body(get(owner, "/api/auth/me")).get("storeId").asText());
        String email = uniqueEmail("kassir");
        post(owner, "/api/employees", Map.of("email", email, "password", EMPLOYEE_PASSWORD, "fullName", "Kassir Push",
                "permissions", perms("SALES"))).andExpect(status().isCreated());
        String cashier = login(email, EMPLOYEE_PASSWORD);

        post(owner, "/api/devices", Map.of("token", "owner-phone-token", "platform", "android")).andExpect(status().isNoContent());
        post(cashier, "/api/devices", Map.of("token", "cashier-phone-token", "platform", "android")).andExpect(status().isNoContent());
        // the same phone registering again is not a second row
        post(owner, "/api/devices", Map.of("token", "owner-phone-token", "platform", "android")).andExpect(status().isNoContent());
        assertThat(jdbcClient.sql("SELECT COUNT(*) FROM device_tokens WHERE token = 'owner-phone-token'").query(Long.class).single()).isOne();

        // the owner hears about everything, the cashier only about orders and announcements
        assertThat(recipients(push, store, "PAYMENT_APPROVED")).containsExactly("owner-phone-token");
        assertThat(recipients(push, store, "ONLINE_ORDER")).containsExactlyInAnyOrder("owner-phone-token", "cashier-phone-token");

        // signing out on the phone removes it
        post(cashier, "/api/devices/remove", Map.of("token", "cashier-phone-token")).andExpect(status().isNoContent());
        assertThat(recipients(push, store, "ONLINE_ORDER")).containsExactly("owner-phone-token");
        post(owner, "/api/devices", Map.of("token", "")).andExpect(status().isBadRequest());
    }

    @Test
    void theServiceAccountTurnsPushOn() throws Exception {
        // no FIREBASE_SERVICE_ACCOUNT in tests: off
        assertThat(push.enabled()).isFalse();
        var kp = KeyPairGenerator.getInstance("RSA");
        kp.initialize(2048);
        String pem = "-----BEGIN PRIVATE KEY-----\n" + Base64.getMimeEncoder().encodeToString(kp.generateKeyPair().getPrivate().getEncoded())
                + "\n-----END PRIVATE KEY-----\n";
        String sa = mapper.writeValueAsString(Map.of("project_id", "hesabpro-test", "client_email", "push@hesabpro-test.iam.gserviceaccount.com",
                "private_key", pem));
        assertThat(new PushService(jdbcClient, null, mapper, sa).enabled()).isTrue();
        assertThat(new PushService(jdbcClient, null, mapper, Base64.getEncoder().encodeToString(sa.getBytes())).enabled()).isTrue();
        assertThat(new PushService(jdbcClient, null, mapper, "{not json").enabled()).isFalse();
    }

    @Test
    void aTillThatDoesNotAddUpNotifiesTheOwner() throws Exception {
        String owner = register("Fərqli Kassa");
        activateSubscription(owner, "MONTHLY");
        String shift = body(post(owner, "/api/shifts/open", Map.of("openingCash", "50.00")).andExpect(status().is2xxSuccessful())).get("id").asText();
        post(owner, "/api/shifts/" + shift + "/close", Map.of("countedCash", "45.00")).andExpect(status().isOk());
        assertThat(jdbcClient.sql("SELECT title FROM store_notifications n JOIN stores s ON s.id = n.store_id "
                + "WHERE s.name = 'Fərqli Kassa' AND n.kind = 'CASH_DIFFERENCE'").query(String.class).single())
                .isEqualTo("Kassa fərqi: əskik −5.00 ₼");
    }
}
