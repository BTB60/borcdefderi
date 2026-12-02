package az.borcdefteri.subscriptions;

import az.borcdefteri.audit.AuditService;
import az.borcdefteri.auth.PasswordResetMailer;
import az.borcdefteri.notifications.NotificationService;
import az.borcdefteri.notifications.TelegramService;
import az.borcdefteri.tenant.TenantService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Avtomatik abunə xatırlatması: 7, 3 and 1 day before the package ends, and the day after it ended, the store
 * gets a notification in the app, a Telegram message (when the owner linked Telegram) and an e-mail to the
 * owner. It is logged as SUBSCRIPTION_REMINDED, so the admin's "Bitən abunəliklər" shows the store was reminded.
 * A store with a payment request waiting for approval is skipped. Each stage is sent once, however often it runs.
 */
@Service
public class RenewalReminderService {

    private static final Logger log = LoggerFactory.getLogger(RenewalReminderService.class);
    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("dd.MM.yyyy");
    static final String AUTO = "Avtomatik xatırlatma";

    private final JdbcClient jdbc;
    private final TenantService tenant;
    private final NotificationService notifications;
    private final TelegramService telegram;
    private final PasswordResetMailer mailer;
    private final AuditService audit;

    public RenewalReminderService(JdbcClient jdbc, TenantService tenant, NotificationService notifications,
                                  TelegramService telegram, PasswordResetMailer mailer, AuditService audit) {
        this.jdbc = jdbc;
        this.tenant = tenant;
        this.notifications = notifications;
        this.telegram = telegram;
        this.mailer = mailer;
        this.audit = audit;
    }

    @Scheduled(cron = "0 0 10 * * *", zone = "Asia/Baku")
    public void daily() {
        try {
            run(tenant.today());
        } catch (RuntimeException e) {
            log.warn("renewal reminders failed: {}", e.getMessage());
        }
    }

    private record Due(UUID storeId, String storeName, LocalDate end, Long chat, String ownerEmail, String ownerName) {}

    /** Sends today's reminders; returns how many stores were reminded (public for the tests). */
    @Transactional
    public int run(LocalDate today) {
        List<Due> due = jdbc.sql("""
                SELECT s.id, s.name, s.telegram_chat_id, last.end_date, u.email, u.full_name
                FROM stores s
                JOIN LATERAL (SELECT MAX(sb.end_date) AS end_date FROM subscriptions sb
                              WHERE sb.store_id = s.id AND sb.status IN ('ACTIVE', 'EXPIRED')) last ON TRUE
                LEFT JOIN LATERAL (SELECT us.email, us.full_name FROM store_members m JOIN users us ON us.id = m.user_id
                                   WHERE m.store_id = s.id AND m.role = 'STORE_OWNER' AND m.active
                                   ORDER BY m.created_at LIMIT 1) u ON TRUE
                WHERE s.status = 'ACTIVE'
                  AND last.end_date IN (:d7, :d3, :d1, :yesterday)
                  AND NOT EXISTS (SELECT 1 FROM subscriptions p WHERE p.store_id = s.id AND p.status = 'PENDING')
                  AND NOT EXISTS (SELECT 1 FROM audit_logs a WHERE a.store_id = s.id AND a.action = 'SUBSCRIPTION_REMINDED'
                                  AND a.details LIKE :auto || ' [' || last.end_date || '/' || (last.end_date - CAST(:today AS date)) || ']%')
                """)
                .param("d7", today.plusDays(7)).param("d3", today.plusDays(3)).param("d1", today.plusDays(1))
                .param("yesterday", today.minusDays(1)).param("auto", AUTO).param("today", today)
                .query((rs, n) -> new Due(rs.getObject("id", UUID.class), rs.getString("name"),
                        rs.getObject("end_date", LocalDate.class), (Long) rs.getObject("telegram_chat_id"),
                        rs.getString("email"), rs.getString("full_name")))
                .list();
        for (Due d : due) {
            remind(d, today);
        }
        return due.size();
    }

    private void remind(Due d, LocalDate today) {
        long days = ChronoUnit.DAYS.between(today, d.end());
        boolean ended = days < 0;
        String when = ended ? "dünən (" + DAY.format(d.end()) + ") bitdi" : days + " gün sonra (" + DAY.format(d.end()) + ") bitir";
        String title = ended ? "Abunəliyin müddəti bitdi" : "Abunəlik " + days + " gün sonra bitir";
        String text = "“" + d.storeName() + "” mağazasının HesabPro abunəliyi " + when + ". "
                + (ended ? "Satış, borc və anbar bölmələri bağlıdır — " : "Bölmələr dayanmasın deyə ")
                + "“Abunəlik” bölməsindən paketi yeniləyin.";

        List<String> channels = new ArrayList<>();
        notifications.create(d.storeId(), "SUBSCRIPTION_REMINDER", title, text);
        channels.add("bildiriş");
        if (d.chat() != null && telegram.send(d.chat(), "<b>" + escape(title) + "</b>\n" + escape(text))) {
            channels.add("Telegram");
        }
        if (mailer.sendNotice(d.ownerEmail(), "HesabPro — " + title,
                "Salam" + (d.ownerName() == null ? "" : ", " + d.ownerName()) + "!\n\n" + text + "\n\nHesabPro")) {
            channels.add("e-poçt");
        }
        audit.log(d.storeId(), null, "SUBSCRIPTION_REMINDED", "STORE", d.storeId().toString(),
                // the [end/stage] key keeps one reminder per stage, however often the job runs
                AUTO + " [" + d.end() + "/" + days + "]: " + (ended ? "bitdi" : days + " gün qalıb") + " (" + String.join(", ", channels) + ")");
    }

    private static String escape(String s) {
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;");
    }
}
