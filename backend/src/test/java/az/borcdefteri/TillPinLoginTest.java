package az.borcdefteri;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** HesabPro Kassa: a computer is bound to the store once, then cashiers sign in with their PIN only. */
class TillPinLoginTest extends IntegrationTestBase {

    @Test
    void aBoundTillOpensWithAPinAndStopsAfterUnbinding() throws Exception {
        String owner = register("PIN Kassa");
        activateSubscription(owner, "MONTHLY");
        put(owner, "/api/profile/pin", Map.of("pin", "2468", "currentPassword", OWNER_PASSWORD)).andExpect(status().isOk());

        JsonNode till = body(post(owner, "/api/till/devices", Map.of("name", "Kassa 1")).andExpect(status().isOk()));
        String deviceId = till.get("deviceId").asText();
        String secret = till.get("secret").asText();
        assertThat(till.get("storeName").asText()).isEqualTo("PIN Kassa");

        JsonNode in = body(postRaw("/api/auth/till-pin", Map.of("deviceId", deviceId, "secret", secret, "pin", "2468"))
                .andExpect(status().isOk()));
        assertThat(in.get("token").asText()).isNotBlank();
        assertThat(in.get("me").get("fullName").asText()).isEqualTo("Sahib PIN Kassa");

        postRaw("/api/auth/till-pin", Map.of("deviceId", deviceId, "secret", secret, "pin", "1111")).andExpect(status().isBadRequest());
        postRaw("/api/auth/till-pin", Map.of("deviceId", deviceId, "secret", "wrong-secret", "pin", "2468")).andExpect(status().isUnauthorized());

        // another store's owner can neither see nor unbind this till
        String other = register("Başqa Kassa");
        activateSubscription(other, "MONTHLY");
        assertThat(body(get(other, "/api/till/devices")).size()).isZero();
        mvc.perform(delete("/api/till/devices/" + deviceId).header("Authorization", "Bearer " + other)).andExpect(status().isNotFound());

        assertThat(body(get(owner, "/api/till/devices")).get(0).get("name").asText()).isEqualTo("Kassa 1");
        mvc.perform(delete("/api/till/devices/" + deviceId).header("Authorization", "Bearer " + owner)).andExpect(status().isNoContent());
        postRaw("/api/auth/till-pin", Map.of("deviceId", deviceId, "secret", secret, "pin", "2468")).andExpect(status().isUnauthorized());
    }
}
