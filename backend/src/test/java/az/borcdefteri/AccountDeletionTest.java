package az.borcdefteri;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;

import java.util.Map;
import java.util.UUID;

import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** "Hesabı sil": the request needs the current password, stays single while open, can be cancelled, admin sees it. */
class AccountDeletionTest extends IntegrationTestBase {

    @Test
    void ownerAsksToDeleteTheStoreAndTheAdminClosesIt() throws Exception {
        String store = "Silinən Mağaza " + UUID.randomUUID();
        String owner = register(store);

        get(owner, "/api/profile/deletion-request").andExpect(status().isOk()).andExpect(jsonPath("$.pending", is(false)));
        post(owner, "/api/profile/deletion-request", Map.of("currentPassword", "yanlış-şifrə"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error", is("WRONG_PASSWORD")));

        JsonNode first = body(post(owner, "/api/profile/deletion-request",
                Map.of("currentPassword", OWNER_PASSWORD, "reason", "Bağlayırıq")).andExpect(status().isOk()));
        org.junit.jupiter.api.Assertions.assertTrue(first.get("pending").asBoolean());
        org.junit.jupiter.api.Assertions.assertTrue(first.get("wholeStore").asBoolean());
        // asking again keeps the same open request
        post(owner, "/api/profile/deletion-request", Map.of("currentPassword", OWNER_PASSWORD))
                .andExpect(jsonPath("$.id", is(first.get("id").asText())));

        // only the platform admin sees the list
        get(owner, "/api/admin/account-deletions").andExpect(status().isForbidden());
        get(adminToken(), "/api/admin/account-deletions").andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.storeName == '" + store + "')].status", contains("PENDING")))
                .andExpect(jsonPath("$[?(@.storeName == '" + store + "')].reason", contains("Bağlayırıq")));

        post(adminToken(), "/api/admin/account-deletions/" + first.get("id").asText() + "/done", Map.of())
                .andExpect(status().isOk());
        get(owner, "/api/profile/deletion-request").andExpect(jsonPath("$.pending", is(false)));
        post(adminToken(), "/api/admin/account-deletions/" + first.get("id").asText() + "/done", Map.of())
                .andExpect(status().isNotFound());
    }

    @Test
    void aRequestCanBeCancelledEvenWithoutASubscription() throws Exception {
        String owner = register("Ləğv Mağazası " + UUID.randomUUID());
        post(owner, "/api/profile/deletion-request", Map.of("currentPassword", OWNER_PASSWORD))
                .andExpect(status().isOk()).andExpect(jsonPath("$.pending", is(true)));
        post(owner, "/api/profile/deletion-request/cancel", Map.of())
                .andExpect(status().isOk()).andExpect(jsonPath("$.pending", is(false)));
        // a new one can be made after cancelling
        post(owner, "/api/profile/deletion-request", Map.of("currentPassword", OWNER_PASSWORD))
                .andExpect(jsonPath("$.pending", is(true)));
    }
}
