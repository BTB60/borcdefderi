package az.borcdefteri.notifications;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.OffsetDateTime;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * Stored notifications for a store (e.g. "Ödənişiniz təsdiqləndi"). They are shown through the existing
 * GET /api/notifications list (DashboardService), which only returns the caller's own store.
 */
@Service
public class NotificationService {

    public record StoredNotification(UUID id, String kind, String title, String message, OffsetDateTime createdAt) {}

    private final JdbcClient jdbc;
    private final ObjectProvider<PushService> push;

    public NotificationService(JdbcClient jdbc, ObjectProvider<PushService> push) {
        this.jdbc = jdbc;
        this.push = push;
    }

    /** Called inside the caller's transaction, so the notification exists only if the action committed. */
    public void create(UUID storeId, String kind, String title, String message) {
        jdbc.sql("""
                INSERT INTO store_notifications (id, store_id, kind, title, message)
                VALUES (:id, :storeId, :kind, :title, :message)
                """)
                .param("id", UUID.randomUUID()).param("storeId", storeId).param("kind", kind)
                .param("title", title).param("message", message)
                .update();
        // wake the phones once the action is saved (a rolled-back action sends nothing)
        PushService p = push.getIfAvailable();
        if (p == null || !p.enabled()) return;
        Runnable send = () -> p.notifyStore(storeId, kind, title, message);
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    send.run();
                }
            });
        } else {
            send.run();
        }
    }

    public List<StoredNotification> recent(UUID storeId, OffsetDateTime since) {
        return jdbc.sql("""
                SELECT id, kind, title, message, created_at FROM store_notifications
                WHERE store_id = :s AND created_at >= :since ORDER BY created_at DESC LIMIT 10
                """)
                .param("s", storeId).param("since", since)
                .query((rs, n) -> new StoredNotification(rs.getObject("id", UUID.class), rs.getString("kind"), rs.getString("title"),
                        rs.getString("message"), rs.getObject("created_at", OffsetDateTime.class)))
                .list();
    }

    /** Stable key of a notification: the stored one's id, or a hash of what a computed one says. */
    public static String key(UUID storedId, String type, String title, String message, java.time.LocalDate date) {
        if (storedId != null) return "s" + storedId.toString().replace("-", "");
        try {
            byte[] h = java.security.MessageDigest.getInstance("SHA-256").digest(
                    (type + "|" + title + "|" + message + "|" + date).getBytes(java.nio.charset.StandardCharsets.UTF_8));
            return "c" + java.util.HexFormat.of().formatHex(h, 0, 16);
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /** The keys this user has marked as read in this store. */
    public Set<String> readKeys(UUID userId, UUID storeId) {
        return new HashSet<>(jdbc.sql("SELECT note_key FROM notification_reads WHERE user_id = :u AND store_id = :s")
                .param("u", userId).param("s", storeId).query(String.class).list());
    }

    /** "Oxundu": marks the given keys read for this user (idempotent) and prunes old reads. */
    @Transactional
    public void markRead(UUID userId, UUID storeId, Collection<String> keys) {
        for (String k : new HashSet<>(keys)) {
            if (k == null || k.isBlank() || k.length() > 64) continue;
            jdbc.sql("""
                    INSERT INTO notification_reads (user_id, store_id, note_key) VALUES (:u, :s, :k)
                    ON CONFLICT (user_id, store_id, note_key) DO NOTHING
                    """).param("u", userId).param("s", storeId).param("k", k).update();
        }
        jdbc.sql("DELETE FROM notification_reads WHERE user_id = :u AND store_id = :s AND read_at < :old")
                .param("u", userId).param("s", storeId).param("old", OffsetDateTime.now().minusDays(90)).update();
    }
}
