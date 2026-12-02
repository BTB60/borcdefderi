package az.borcdefteri.notifications;

import az.borcdefteri.common.ApiException;
import az.borcdefteri.reports.DaySummaryService;
import az.borcdefteri.reports.DaySummaryService.DaySummary;
import az.borcdefteri.tenant.CurrentMember;
import az.borcdefteri.tenant.TenantService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.YearMonth;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Hər axşam sahibə Telegram hesabatı. The owner opens the bot with a one-time code (t.me/bot?start=CODE), the bot
 * remembers that chat, and every evening at the chosen hour the day summary of the store goes there.
 * One platform bot (TELEGRAM_BOT_TOKEN); updates are read by polling, so no webhook has to be set up.
 * <p>
 * Aylıq hesabat: on the 1st (up to the 3rd, if the server was down) at the same hour the month before goes out —
 * sales, profit and expenses with the change against the month before it, debts, best sellers and the stock.
 * The owner can switch it off. In the chat "/bugun" and "/ay" send today's / this month's report on demand.
 */
@Service
@RestController
public class TelegramService {

    private static final Logger log = LoggerFactory.getLogger(TelegramService.class);
    private static final ZoneId BAKU = ZoneId.of("Asia/Baku");

    public record Status(boolean configured, String botUsername, boolean linked, int hour, LocalDate lastSent,
                         boolean monthly, LocalDate monthlySent) {}

    public record Link(String url, String code) {}

    public record Settings(Integer hour, Boolean monthly) {}

    private static final String[] MONTHS = {"Yanvar", "Fevral", "Mart", "Aprel", "May", "İyun", "İyul", "Avqust",
            "Sentyabr", "Oktyabr", "Noyabr", "Dekabr"};

    private final JdbcClient jdbc;
    private final TenantService tenant;
    private final DaySummaryService days;
    private final az.borcdefteri.customers.InstallmentService installments;
    private final az.borcdefteri.sales.ProfitService profit;
    private final ObjectMapper json;
    private final String token;
    private final String username;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
    private long offset = 0;

    public TelegramService(JdbcClient jdbc, TenantService tenant, DaySummaryService days,
                           az.borcdefteri.customers.InstallmentService installments,
                           az.borcdefteri.sales.ProfitService profit, ObjectMapper json,
                           @Value("${app.telegram.bot-token:}") String token, @Value("${app.telegram.bot-username:}") String username) {
        this.jdbc = jdbc;
        this.tenant = tenant;
        this.days = days;
        this.installments = installments;
        this.profit = profit;
        this.json = json;
        this.token = token == null ? "" : token.trim();
        this.username = username == null ? "" : username.trim().replaceFirst("^@", "");
    }

    boolean configured() {
        return !token.isEmpty() && !username.isEmpty();
    }

    // ---------- owner settings ----------

    @GetMapping("/api/telegram")
    public Status status() {
        CurrentMember m = tenant.requireOwner();
        return jdbc.sql("""
                SELECT telegram_chat_id, telegram_report_hour, telegram_last_sent, telegram_monthly, telegram_monthly_sent
                FROM stores WHERE id = :s""")
                .param("s", m.storeId()).query((rs, n) -> new Status(configured(), username, rs.getObject("telegram_chat_id") != null,
                        rs.getInt("telegram_report_hour"), rs.getObject("telegram_last_sent", LocalDate.class),
                        rs.getBoolean("telegram_monthly"), rs.getObject("telegram_monthly_sent", LocalDate.class))).single();
    }

    /** A new one-time code and the link that opens the bot with it. */
    @PostMapping("/api/telegram/link")
    public Link link() {
        CurrentMember m = tenant.requireOwner();
        if (!configured()) throw ApiException.conflict("TELEGRAM_OFF", "Telegram botu hələ qoşulmayıb (administrator)");
        String code = code();
        jdbc.sql("UPDATE stores SET telegram_link_code = :c WHERE id = :s").param("c", code).param("s", m.storeId()).update();
        return new Link("https://t.me/" + username + "?start=" + code, code);
    }

    @PutMapping("/api/telegram")
    public Status settings(@RequestBody Settings req) {
        CurrentMember m = tenant.requireOwner();
        if (req.hour() == null && req.monthly() == null) throw ApiException.badRequest("NOTHING_TO_SAVE", "Dəyişiklik yoxdur");
        if (req.hour() != null) {
            if (req.hour() < 0 || req.hour() > 23) throw ApiException.badRequest("INVALID_HOUR", "Saat 0–23 olmalıdır");
            jdbc.sql("UPDATE stores SET telegram_report_hour = :h WHERE id = :s").param("h", req.hour()).param("s", m.storeId()).update();
        }
        if (req.monthly() != null) {
            jdbc.sql("UPDATE stores SET telegram_monthly = :v WHERE id = :s").param("v", req.monthly()).param("s", m.storeId()).update();
        }
        return status();
    }

    @DeleteMapping("/api/telegram")
    public Status unlink() {
        CurrentMember m = tenant.requireOwner();
        jdbc.sql("UPDATE stores SET telegram_chat_id = NULL, telegram_link_code = NULL WHERE id = :s").param("s", m.storeId()).update();
        return status();
    }

    /** Sends today's report now (to try it). */
    @PostMapping("/api/telegram/test")
    public Map<String, Boolean> test() {
        CurrentMember m = tenant.requireOwner();
        Long chat = jdbc.sql("SELECT telegram_chat_id FROM stores WHERE id = :s").param("s", m.storeId()).query(Long.class).optional().orElse(null);
        if (chat == null) throw ApiException.conflict("TELEGRAM_NOT_LINKED", "Əvvəlcə Telegram-ı qoşun");
        return Map.of("sent", send(chat, report(m.storeId(), m.storeName(), tenant.today())));
    }

    /** Sends this month's report so far now (to see how the monthly one looks). */
    @PostMapping("/api/telegram/test-monthly")
    public Map<String, Boolean> testMonthly() {
        CurrentMember m = tenant.requireOwner();
        Long chat = jdbc.sql("SELECT telegram_chat_id FROM stores WHERE id = :s").param("s", m.storeId()).query(Long.class).optional().orElse(null);
        if (chat == null) throw ApiException.conflict("TELEGRAM_NOT_LINKED", "Əvvəlcə Telegram-ı qoşun");
        return Map.of("sent", send(chat, monthlyReport(m.storeId(), m.storeName(), YearMonth.from(tenant.today()), tenant.today())));
    }

    private static String code() {
        String abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        SecureRandom r = new SecureRandom();
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < 10; i++) b.append(abc.charAt(r.nextInt(abc.length())));
        return b.toString();
    }

    // ---------- the bot ----------

    /** Reads new messages: "/start CODE" links that chat to the store with that code. */
    @Scheduled(fixedDelay = 15_000, initialDelay = 20_000)
    public void poll() {
        if (!configured()) return;
        try {
            JsonNode res = call("getUpdates?timeout=0&allowed_updates=%5B%22message%22%5D&offset=" + offset);
            if (res == null || !res.path("ok").asBoolean()) return;
            for (JsonNode u : res.path("result")) {
                offset = Math.max(offset, u.path("update_id").asLong() + 1);
                handle(u);
            }
        } catch (Exception e) {
            log.debug("telegram poll failed: {}", e.getMessage());
        }
    }

    /** One update from Telegram (also used by the tests). */
    public void handle(JsonNode update) {
        JsonNode msg = update.path("message");
        long chat = msg.path("chat").path("id").asLong(0);
        String text = msg.path("text").asText("").trim();
        if (chat == 0) return;
        String cmd = text.toLowerCase().split("[\\s@]")[0];
        if (cmd.equals("/bugun") || cmd.equals("/ay") || cmd.equals("/help") || cmd.equals("/komek")) {
            command(chat, cmd);
            return;
        }
        // "/start CODE" from the link, or the code typed / pasted on its own
        boolean bare = text.toUpperCase().matches("[A-Z0-9]{10}");
        if (!text.startsWith("/start") && !bare) return;
        String code = (bare ? text : text.substring("/start".length())).trim().toUpperCase();
        if (code.isEmpty()) {
            send(chat, "Salam! Mağazanızın hesabatı üçün HesabPro-da <b>Parametrlər → Telegram hesabatı</b> bölməsindən “Qoş” düyməsinə basın.");
            return;
        }
        var store = jdbc.sql("SELECT id, name FROM stores WHERE telegram_link_code = :c")
                .param("c", code).query((rs, n) -> Map.entry(rs.getObject("id", UUID.class), rs.getString("name"))).optional();
        if (store.isEmpty()) {
            send(chat, "Bu kod artıq işlədilib və ya səhvdir. HesabPro-da “Qoş” düyməsinə yenidən basın.");
            return;
        }
        jdbc.sql("UPDATE stores SET telegram_chat_id = :c, telegram_link_code = NULL WHERE id = :s")
                .param("c", chat).param("s", store.get().getKey()).update();
        int hour = jdbc.sql("SELECT telegram_report_hour FROM stores WHERE id = :s").param("s", store.get().getKey()).query(Integer.class).single();
        send(chat, "✅ <b>" + esc(store.get().getValue()) + "</b> qoşuldu.\nHər gün saat <b>" + hour + ":00</b>-da günün hesabatı, "
                + "hər ayın 1-i isə keçən ayın hesabatı (satış, mənfəət, mal stoku) bura gələcək.\n\n" + HELP);
    }

    private static final String HELP = "Əmrlər:\n/bugun — bu günün hesabatı\n/ay — bu ayın hesabatı (indiyədək)";

    /** "/bugun", "/ay": the report now, for every store linked to this chat (a package without Telegram is skipped). */
    private void command(long chat, String cmd) {
        var stores = jdbc.sql("SELECT id, name FROM stores WHERE telegram_chat_id = :c AND status = 'ACTIVE'")
                .param("c", chat).query((rs, n) -> Map.entry(rs.getObject("id", UUID.class), rs.getString("name"))).list();
        if (stores.isEmpty()) {
            send(chat, "Bu çat heç bir mağazaya qoşulmayıb. HesabPro-da <b>Parametrlər → Telegram hesabatı</b> → “Qoş”.");
            return;
        }
        if (cmd.equals("/help") || cmd.equals("/komek")) {
            send(chat, HELP);
            return;
        }
        LocalDate today = tenant.today();
        for (var st : stores) {
            if (tenant.lockedModulesOf(st.getKey()).contains("TELEGRAM")) continue;
            send(chat, cmd.equals("/ay") ? monthlyReport(st.getKey(), st.getValue(), YearMonth.from(today), today)
                    : report(st.getKey(), st.getValue(), today));
        }
    }

    /** Every 10 minutes: stores whose report hour has come and that did not get today's report yet. */
    @Scheduled(cron = "0 */10 * * * *", zone = "Asia/Baku")
    public void evening() {
        if (!configured()) return;
        sendDue(ZonedDateTime.now(BAKU));
    }

    /** Sends the due reports for this moment; returns how many went (public for the tests). */
    public int sendDue(ZonedDateTime now) {
        LocalDate today = now.toLocalDate();
        record Due(UUID id, String name, long chat) {}
        var due = jdbc.sql("""
                SELECT id, name, telegram_chat_id FROM stores
                WHERE telegram_chat_id IS NOT NULL AND telegram_report_hour <= :h
                  AND (telegram_last_sent IS NULL OR telegram_last_sent < :d)
                """).param("h", now.getHour()).param("d", today)
                .query((rs, n) -> new Due(rs.getObject("id", UUID.class), rs.getString("name"), rs.getLong("telegram_chat_id"))).list();
        int sent = 0;
        for (Due d : due) {
            if (tenant.lockedModulesOf(d.id()).contains("TELEGRAM")) continue; // not in the store's package
            // marked first, so a slow Telegram never sends the same report twice
            jdbc.sql("UPDATE stores SET telegram_last_sent = :d WHERE id = :s").param("d", today).param("s", d.id()).update();
            try {
                if (send(d.chat(), report(d.id(), d.name(), today))) sent++;
            } catch (Exception e) {
                log.warn("telegram report for store {} failed: {}", d.id(), e.getMessage());
            }
        }
        return sent + sendMonthlyDue(now);
    }

    /** On the 1st–3rd of a month, from the report hour: last month's report, once per store. */
    int sendMonthlyDue(ZonedDateTime now) {
        LocalDate today = now.toLocalDate();
        if (today.getDayOfMonth() > 3) return 0;
        YearMonth last = YearMonth.from(today).minusMonths(1);
        record Due(UUID id, String name, long chat) {}
        var due = jdbc.sql("""
                SELECT id, name, telegram_chat_id FROM stores
                WHERE telegram_chat_id IS NOT NULL AND telegram_monthly AND status = 'ACTIVE' AND telegram_report_hour <= :h
                  AND (telegram_monthly_sent IS NULL OR telegram_monthly_sent < :m)
                """).param("h", now.getHour()).param("m", last.atDay(1))
                .query((rs, n) -> new Due(rs.getObject("id", UUID.class), rs.getString("name"), rs.getLong("telegram_chat_id"))).list();
        int sent = 0;
        for (Due d : due) {
            if (tenant.lockedModulesOf(d.id()).contains("TELEGRAM")) continue;
            jdbc.sql("UPDATE stores SET telegram_monthly_sent = :m WHERE id = :s").param("m", last.atDay(1)).param("s", d.id()).update();
            try {
                if (send(d.chat(), monthlyReport(d.id(), d.name(), last, today))) sent++;
            } catch (Exception e) {
                log.warn("telegram monthly report for store {} failed: {}", d.id(), e.getMessage());
            }
        }
        return sent;
    }

    // ---------- the message ----------

    /** The evening report as Telegram HTML. */
    public String report(UUID storeId, String storeName, LocalDate day) {
        DaySummary s = days.summaryFor(storeId, storeName, day);
        long low = jdbc.sql("""
                SELECT COUNT(*) FROM products WHERE store_id = :s AND active AND system_kind IS NULL AND min_stock > 0 AND stock_qty <= min_stock
                """).param("s", storeId).query(Long.class).single();
        record Gap(String name, BigDecimal diff) {}
        var gaps = jdbc.sql("""
                SELECT u.full_name, SUM(sh.difference) AS diff FROM cash_shifts sh JOIN users u ON u.id = sh.user_id
                WHERE sh.store_id = :s AND sh.closed_at IS NOT NULL AND CAST(sh.closed_at AT TIME ZONE 'Asia/Baku' AS date) = :d
                  AND sh.difference <> 0
                GROUP BY u.full_name
                """).param("s", storeId).param("d", day)
                .query((rs, n) -> new Gap(rs.getString("full_name"), rs.getBigDecimal("diff"))).list();

        StringBuilder b = new StringBuilder();
        b.append("📊 <b>").append(esc(storeName)).append("</b> — ").append(day.getDayOfMonth()).append(".")
                .append(String.format("%02d", day.getMonthValue())).append(".").append(day.getYear()).append("\n\n");
        if (s.salesCount() == 0) {
            b.append("Bu gün satış olmayıb.\n");
        } else {
            b.append("🛒 Satış: <b>").append(money(s.salesTotal())).append("</b> (").append(s.salesCount()).append(" çek)\n");
            b.append("   💵 Nağd: ").append(money(s.paidCash())).append("\n");
            b.append("   💳 Kart: ").append(money(s.paidCard())).append("\n");
            if (s.credit().signum() > 0) b.append("   📒 Nisyə: ").append(money(s.credit())).append("\n");
            b.append("📈 Mənfəət (təxmini): <b>").append(money(s.grossProfit())).append("</b>\n");
        }
        if (s.returnsCount() > 0) b.append("↩️ Qaytarma: ").append(money(s.returnsTotal())).append(" (").append(s.returnsCount()).append(")\n");
        if (s.expensesTotal().signum() > 0) b.append("💸 Xərclər: ").append(money(s.expensesTotal())).append("\n");
        if (s.debtsCollected().signum() > 0) b.append("✅ Yığılan borc: ").append(money(s.debtsCollected())).append("\n");
        if (s.supplierPaid().signum() > 0) b.append("🚚 Tədarükçüyə ödəniş: ").append(money(s.supplierPaid())).append("\n");
        if (!gaps.isEmpty()) {
            b.append("\n⚠️ <b>Kassa fərqi</b>\n");
            for (Gap g : gaps) {
                b.append("   ").append(esc(g.name())).append(": ").append(g.diff().signum() > 0 ? "artıq +" : "əskik −")
                        .append(money(g.diff().abs())).append("\n");
            }
        }
        if (!s.accounts().isEmpty()) {
            b.append("\n🏦 <b>Kassa və hesablar</b>\n");
            for (var a : s.accounts()) b.append("   ").append(esc(a.name())).append(": ").append(money(a.balance())).append("\n");
        }
        if (!s.topProducts().isEmpty()) {
            b.append("\n🏆 <b>Ən çox satılan</b>\n");
            int i = 1;
            for (var p : s.topProducts()) {
                b.append("   ").append(i++).append(". ").append(esc(String.valueOf(p.get("name")))).append(" — ")
                        .append(money((BigDecimal) p.get("total"))).append("\n");
            }
        }
        if (low > 0) b.append("\n📦 Bitmək üzrə olan mal: <b>").append(low).append("</b>\n");
        var late = installments.plans(storeId, day).stream().filter(p -> p.overdue().signum() > 0).toList();
        if (!late.isEmpty()) {
            b.append("⏰ Gecikən taksit: <b>").append(late.size()).append(" müştəri</b>, ")
                    .append(money(late.stream().map(p -> p.overdue()).reduce(BigDecimal.ZERO, BigDecimal::add))).append("\n");
        }
        return b.toString();
    }

    /**
     * The monthly report: sales and profit of {@code month} (up to {@code today} when it is the running month) with
     * the change against the month before, money collected and paid, customer debts, best sellers and the stock.
     */
    public String monthlyReport(UUID storeId, String storeName, YearMonth month, LocalDate today) {
        LocalDate from = month.atDay(1);
        LocalDate to = month.atEndOfMonth().isAfter(today) ? today : month.atEndOfMonth();
        boolean running = to.isBefore(month.atEndOfMonth());
        var p = profit.pnlFor(storeId, from, to, today);
        var top = profit.topProductsFor(storeId, from, to, 5);
        record Stock(long kinds, BigDecimal cost, BigDecimal retail, long low, long out) {}
        Stock st = jdbc.sql("""
                SELECT COUNT(*) FILTER (WHERE stock_qty > 0) AS kinds,
                       COALESCE(SUM(stock_qty * purchase_price), 0) AS cost, COALESCE(SUM(stock_qty * sale_price), 0) AS retail,
                       COUNT(*) FILTER (WHERE min_stock > 0 AND stock_qty > 0 AND stock_qty <= min_stock) AS low,
                       COUNT(*) FILTER (WHERE stock_qty = 0) AS out
                FROM products WHERE store_id = :s AND active AND system_kind IS NULL
                """).param("s", storeId).query((rs, n) -> new Stock(rs.getLong("kinds"), rs.getBigDecimal("cost"),
                        rs.getBigDecimal("retail"), rs.getLong("low"), rs.getLong("out"))).single();
        BigDecimal owed = jdbc.sql("""
                SELECT COALESCE(SUM(remaining_amount), 0) FROM debts WHERE store_id = :s AND debt_type = 'CUSTOMER_DEBT' AND status <> 'PAID'
                """).param("s", storeId).query(BigDecimal.class).single();

        StringBuilder b = new StringBuilder();
        b.append("📅 <b>").append(esc(storeName)).append("</b> — ").append(MONTHS[month.getMonthValue() - 1]).append(" ")
                .append(month.getYear()).append(running ? " (" + to.getDayOfMonth() + "-dək)" : "").append(" aylıq hesabat\n\n");
        if (p.saleCount() == 0) {
            b.append("Bu ay satış olmayıb.\n");
        } else {
            b.append("🛒 Satış: <b>").append(money(p.netSales())).append("</b> (").append(p.saleCount()).append(" çek)")
                    .append(change(p.netSales(), p.previous().netSales())).append("\n");
            b.append("   💵 Ödənilib: ").append(money(p.salesPaidNow())).append("\n");
            if (p.salesOnCredit().signum() > 0) b.append("   📒 Nisyə: ").append(money(p.salesOnCredit())).append("\n");
            if (p.returns().signum() > 0) b.append("   ↩️ Qaytarma: ").append(money(p.returns())).append("\n");
            b.append("📦 Malın maya dəyəri: ").append(money(p.costOfGoods())).append("\n");
            b.append("📈 Ümumi mənfəət: <b>").append(money(p.grossProfit())).append("</b>\n");
        }
        if (p.expenses().signum() > 0) b.append("💸 Xərclər: ").append(money(p.expenses())).append("\n");
        b.append(p.netResult().signum() >= 0 ? "✅ Xalis mənfəət: <b>" : "🔻 Xalis zərər: <b>").append(money(p.netResult().abs()))
                .append("</b>").append(change(p.netResult(), p.previous().netResult())).append("\n");
        if (p.debtCollections().signum() > 0) b.append("💰 Yığılan borc: ").append(money(p.debtCollections())).append("\n");
        if (p.supplierPayments().signum() > 0) b.append("🚚 Tədarükçüyə ödəniş: ").append(money(p.supplierPayments())).append("\n");
        if (owed.signum() > 0) b.append("📒 Müştərilərin borcu (cəmi): ").append(money(owed)).append("\n");

        if (!top.isEmpty()) {
            b.append("\n🏆 <b>Ən çox satılan</b>\n");
            int i = 1;
            for (var t : top) {
                b.append("   ").append(i++).append(". ").append(esc(t.name())).append(" — ").append(money(t.revenue()))
                        .append(" (mənfəət ").append(money(t.profit())).append(")\n");
            }
        }
        b.append("\n🏬 <b>Anbar (mal stoku)</b>\n");
        b.append("   Stokda: ").append(st.kinds()).append(" növ mal\n");
        b.append("   Alış qiyməti ilə: <b>").append(money(st.cost())).append("</b>\n");
        b.append("   Satış qiyməti ilə: ").append(money(st.retail())).append("\n");
        if (st.low() > 0) b.append("   ⚠️ Bitmək üzrə: ").append(st.low()).append("\n");
        if (st.out() > 0) b.append("   ⛔ Bitib (0): ").append(st.out()).append("\n");
        return b.toString();
    }

    /** " (+12% keçən aya görə)" — nothing when there is nothing to compare with. */
    private static String change(BigDecimal now, BigDecimal before) {
        if (before == null || before.signum() == 0) return "";
        BigDecimal pct = now.subtract(before).multiply(BigDecimal.valueOf(100)).divide(before.abs(), 0, RoundingMode.HALF_UP);
        return " (" + (pct.signum() >= 0 ? "+" : "") + pct.toPlainString() + "% keçən aya görə)";
    }

    private static String money(BigDecimal v) {
        return v.setScale(2, RoundingMode.HALF_UP).toPlainString() + " ₼";
    }

    private static String esc(String s) {
        return s == null ? "" : s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;");
    }

    // ---------- Telegram API ----------

    public boolean send(long chat, String html) {
        if (!configured()) return false;
        try {
            String body = "chat_id=" + chat + "&parse_mode=HTML&disable_web_page_preview=true&text="
                    + URLEncoder.encode(html, StandardCharsets.UTF_8);
            HttpRequest req = HttpRequest.newBuilder(URI.create("https://api.telegram.org/bot" + token + "/sendMessage"))
                    .timeout(Duration.ofSeconds(15)).header("Content-Type", "application/x-www-form-urlencoded")
                    .POST(HttpRequest.BodyPublishers.ofString(body)).build();
            HttpResponse<String> res = http.send(req, HttpResponse.BodyHandlers.ofString());
            if (res.statusCode() == 403) {
                // the owner blocked the bot: stop sending there
                jdbc.sql("UPDATE stores SET telegram_chat_id = NULL WHERE telegram_chat_id = :c").param("c", chat).update();
            }
            return res.statusCode() == 200;
        } catch (Exception e) {
            log.warn("telegram send failed: {}", e.getMessage());
            return false;
        }
    }

    private JsonNode call(String method) throws Exception {
        HttpRequest req = HttpRequest.newBuilder(URI.create("https://api.telegram.org/bot" + token + "/" + method))
                .timeout(Duration.ofSeconds(15)).GET().build();
        HttpResponse<String> res = http.send(req, HttpResponse.BodyHandlers.ofString());
        return json.readTree(res.body());
    }
}
