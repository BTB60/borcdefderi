package az.borcdefteri.config;

import java.time.Instant;
import java.util.UUID;

/**
 * Principal placed in the security context from a verified JWT. Store membership is never taken from the token.
 * issuedAt is checked against users.password_changed_at, so changing the password logs out other sessions.
 * <p>
 * Admin "Mağazaya bax": a read-only view token acts as the store's owner in {@code viewStoreId} only;
 * {@code viewerId} is the platform admin who opened it. Such a request may only read (GET).
 */
public record AuthenticatedUser(UUID userId, String platformRole, Instant issuedAt, UUID viewStoreId, UUID viewerId) {

    public AuthenticatedUser(UUID userId, String platformRole, Instant issuedAt) {
        this(userId, platformRole, issuedAt, null, null);
    }

    public boolean viewOnly() {
        return viewStoreId != null;
    }
}
