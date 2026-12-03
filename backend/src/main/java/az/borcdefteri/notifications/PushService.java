package az.borcdefteri.notifications;

import az.borcdefteri.tenant.TenantService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.jsonwebtoken.Jwts;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.*;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.PrivateKey;
import java.security.spec.PKCS8EncodedKeySpec;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Push bildirişlər (Firebase Cloud Messaging, HTTP v1). Phones register their FCM token here; when a store gets a
 * notification, its people's phones are woken at once with a high-priority data message. The app itself then shows
 * it the usual way (HesabPro sound, "Oxundu", nothing twice), so a push only removes the 15-minute wait.
 * <p>
 * Off until FIREBASE_SERVICE_ACCOUNT holds the Firebase service account JSON (raw or base64). The owner gets every
 * notification of the store; employees only new online orders and announcements.
 */
@RestController
public class PushService {

    private static final Logger log = LoggerFactory.getLogger(PushService.class);
    /** What employees are woken for; everything else is the owner's business. */
    private static final Set<String> FOR_EVERYONE = Set.of("ONLINE_ORDER", "ANNOUNCEMENT");

    public record Register(@NotBlank @Size(max = 512) String token, @Pattern(regexp = "android|ios|web") String platform) {}

    public record Unregister(@NotBlank @Size(max = 512) String token) {}

    private final JdbcClient jdbc;
    private final TenantService tenant;
    private final ObjectMapper json;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
    private final ExecutorService sender = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "fcm-push");
        t.setDaemon(true);
        return t;
    });

    private final String projectId;
    private final String clientEmail;
    private final PrivateKey key;
    private String accessToken;
    private Instant accessTokenUntil = Instant.EPOCH;

    public PushService(JdbcClient jdbc, TenantService tenant, ObjectMapper json,
                       @Value("${app.push.firebase-service-account:}") String serviceAccount) {
        this.jdbc = jdbc;
        this.tenant = tenant;
        this.json = json;
        String pid = null, email = null;
        PrivateKey pk = null;
        try {
            if (serviceAccount != null && !serviceAccount.isBlank()) {
                String raw = serviceAccount.trim();
                if (!raw.startsWith("{")) raw = new String(Base64.getDecoder().decode(raw), StandardCharsets.UTF_8);
                JsonNode sa = json.readTree(raw);
                pid = sa.path("project_id").asText(null);
                email = sa.path("client_email").asText(null);
                String pem = sa.path("private_key").asText("")
                        .replace("-----BEGIN PRIVATE KEY-----", "").replace("-----END PRIVATE KEY-----", "").replaceAll("\\s", "");
                pk = KeyFactory.getInstance("RSA").generatePrivate(new PKCS8EncodedKeySpec(Base64.getDecoder().decode(pem)));
            }
        } catch (Exception e) {
            log.warn("FIREBASE_SERVICE_ACCOUNT could not be read, push is off: {}", e.getMessage());
            pid = null;
        }
        this.projectId = pid;
        this.clientEmail = email;
        this.key = pid == null ? null : pk;
    }

    public boolean enabled() {
        return projectId != null && clientEmail != null && key != null;
    }

    // ---------- the phone registers ----------

    /** The signed-in user's phone: its FCM token (moved to this user if another account used the phone before). */
    @PostMapping("/api/devices")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void register(@Valid @RequestBody Register req) {
        UUID user = tenant.currentUserId();
        jdbc.sql("""
                INSERT INTO device_tokens (id, user_id, token, platform) VALUES (:id, :u, :t, :p)
                ON CONFLICT (token) DO UPDATE SET user_id = :u, platform = :p, last_seen_at = now()
                """).param("id", UUID.randomUUID()).param("u", user).param("t", req.token().trim())
                .param("p", req.platform() == null ? "android" : req.platform()).update();
    }

    /** Signing out on that phone: no more pushes there. */
    @PostMapping("/api/devices/remove")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void unregister(@Valid @RequestBody Unregister req) {
        jdbc.sql("DELETE FROM device_tokens WHERE token = :t AND user_id = :u")
                .param("t", req.token().trim()).param("u", tenant.currentUserId()).update();
    }

    // ---------- sending ----------

    /** Wakes the phones of the store's people for a new notification (in the background, never fails the caller). */
    public void notifyStore(UUID storeId, String kind, String title, String body) {
        if (!enabled()) return;
        List<String> tokens = recipients(storeId, kind);
        if (tokens.isEmpty()) return;
        sender.submit(() -> {
            for (String t : tokens) send(t, kind, title, body);
        });
    }

    /** FCM tokens of the store's active people who should hear about {@code kind}. */
    List<String> recipients(UUID storeId, String kind) {
        return jdbc.sql("""
                SELECT DISTINCT dt.token FROM device_tokens dt
                JOIN store_members m ON m.user_id = dt.user_id
                JOIN users u ON u.id = dt.user_id AND u.enabled
                WHERE m.store_id = :s AND m.active AND (m.role = 'STORE_OWNER' OR :everyone)
                """).param("s", storeId).param("everyone", FOR_EVERYONE.contains(kind)).query(String.class).list();
    }

    private void send(String token, String kind, String title, String body) {
        try {
            Map<String, Object> data = new LinkedHashMap<>();
            data.put("type", kind == null ? "" : kind);
            data.put("title", cut(title, 200));
            data.put("body", cut(body, 900));
            Map<String, Object> message = Map.of("message", Map.of(
                    "token", token,
                    "data", data,
                    "android", Map.of("priority", "high", "ttl", "86400s"),
                    // iOS: wake the app in the background to fetch and show it
                    "apns", Map.of("headers", Map.of("apns-priority", "5", "apns-push-type", "background"),
                            "payload", Map.of("aps", Map.of("content-available", 1)))));
            HttpRequest req = HttpRequest.newBuilder(URI.create("https://fcm.googleapis.com/v1/projects/" + projectId + "/messages:send"))
                    .timeout(Duration.ofSeconds(15)).header("Authorization", "Bearer " + accessToken())
                    .header("Content-Type", "application/json; charset=UTF-8")
                    .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(message))).build();
            HttpResponse<String> res = http.send(req, HttpResponse.BodyHandlers.ofString());
            if (res.statusCode() == 404 || (res.statusCode() == 400 && res.body().contains("registration token"))) {
                // the app was removed or the token replaced: forget it
                jdbc.sql("DELETE FROM device_tokens WHERE token = :t").param("t", token).update();
            } else if (res.statusCode() >= 300) {
                log.warn("FCM send failed: {} {}", res.statusCode(), cut(res.body(), 300));
            }
        } catch (Exception e) {
            log.warn("FCM send failed: {}", e.getMessage());
        }
    }

    /** Google OAuth2 access token from the service account (cached for most of its hour). */
    private synchronized String accessToken() throws Exception {
        if (accessToken != null && Instant.now().isBefore(accessTokenUntil)) return accessToken;
        Instant now = Instant.now();
        String assertion = Jwts.builder().issuer(clientEmail).audience().add("https://oauth2.googleapis.com/token").and()
                .claim("scope", "https://www.googleapis.com/auth/firebase.messaging")
                .issuedAt(Date.from(now)).expiration(Date.from(now.plusSeconds(3600))).signWith(key).compact();
        String form = "grant_type=" + URLEncoder.encode("urn:ietf:params:oauth:grant-type:jwt-bearer", StandardCharsets.UTF_8)
                + "&assertion=" + assertion;
        HttpResponse<String> res = http.send(HttpRequest.newBuilder(URI.create("https://oauth2.googleapis.com/token"))
                .timeout(Duration.ofSeconds(15)).header("Content-Type", "application/x-www-form-urlencoded")
                .POST(HttpRequest.BodyPublishers.ofString(form)).build(), HttpResponse.BodyHandlers.ofString());
        if (res.statusCode() != 200) throw new IllegalStateException("Google token: " + res.statusCode() + " " + cut(res.body(), 200));
        JsonNode t = json.readTree(res.body());
        accessToken = t.path("access_token").asText();
        accessTokenUntil = now.plusSeconds(Math.max(60, t.path("expires_in").asLong(3600) - 300));
        return accessToken;
    }

    private static String cut(String s, int max) {
        return s == null ? "" : s.length() <= max ? s : s.substring(0, max);
    }
}
