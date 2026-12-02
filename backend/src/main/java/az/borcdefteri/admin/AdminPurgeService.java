package az.borcdefteri.admin;

import az.borcdefteri.audit.AuditService;
import az.borcdefteri.common.ApiException;
import az.borcdefteri.common.Money;
import az.borcdefteri.tenant.TenantService;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Platform admin: deletes chosen parts of a store's data one by one (sales, customer debts, supplier debts, expenses,
 * cash, stock, products, customers, suppliers, pocket money)
 * and finds / deletes single operations by sale number, receipt number or party name. Every delete runs inside the
 * store's purge transaction (see V19) so the append-only tables let it through, and is written to the audit log.
 */
@Service
public class AdminPurgeService {

    /**
     * One part of a store's data the admin can delete on its own. {@code implies} are parts that must go with it
     * because their rows cannot live without this one ({@code why} says so in the UI). Listed in execution order.
     */
    public record Part(String key, String label, List<String> implies, String why) {}

    public static final List<Part> PART_DEFS = List.of(
            new Part("SALES", "Satışlar və qaytarmalar", List.of(), null),
            new Part("CUSTOMER_DEBTS", "Müştəri borcları və ödənişləri", List.of(), null),
            new Part("SUPPLIER_DEBTS", "Tədarükçü borcları və ödənişləri", List.of(), null),
            new Part("EXPENSES", "Xərclər, büdcə, təkrarlanan xərclər", List.of(), null),
            new Part("CASH", "Kassa əməliyyatları", List.of(), null),
            new Part("STOCK", "Anbar qalığı və hərəkətləri", List.of(), null),
            new Part("PRODUCTS", "Məhsullar və kateqoriyalar", List.of("STOCK", "SALES"),
                    "satış sətirləri və anbar hərəkətləri məhsullara bağlıdır"),
            new Part("CUSTOMERS", "Müştərilər", List.of("CUSTOMER_DEBTS"), "müştəri borcu müştərisiz qala bilməz"),
            new Part("SUPPLIERS", "Tədarükçülər", List.of("SUPPLIER_DEBTS"), "tədarükçü borcu tədarükçüsüz qala bilməz"),
            new Part("POCKET", "Cib pulu", List.of(), null));

    /** Keys an admin can send. */
    public static final List<String> PARTS = PART_DEFS.stream().map(Part::key).toList();

    /** Older clients (mobile admin) still send "DEBTS" for both kinds of debt. */
    private static final Map<String, List<String>> ALIASES = Map.of("DEBTS", List.of("CUSTOMER_DEBTS", "SUPPLIER_DEBTS"));

    private static final String CUSTOMER_DEBT_IDS = "SELECT id FROM debts WHERE store_id = :s AND debt_type = 'CUSTOMER_DEBT'";
    private static final String SUPPLIER_DEBT_IDS = "SELECT id FROM debts WHERE store_id = :s AND debt_type <> 'CUSTOMER_DEBT'";

    private final JdbcClient jdbc;
    private final TenantService tenant;
    private final AuditService audit;

    public AdminPurgeService(JdbcClient jdbc, TenantService tenant, AuditService audit) {
        this.jdbc = jdbc;
        this.tenant = tenant;
        this.audit = audit;
    }

    // ---------- selective wipe ----------

    /** What deleting the chosen parts would remove, part by part, with the parts pulled in and anything blocking it. */
    public Map<String, Object> preview(UUID storeId, List<String> requested) {
        tenant.requireSuperAdmin();
        String name = jdbc.sql("SELECT name FROM stores WHERE id = :id").param("id", storeId)
                .query(String.class).optional().orElseThrow(() -> ApiException.notFound("Mağaza tapılmadı"));
        Map<String, String> parts = resolve(requested);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", storeId);
        out.put("store", name);
        out.put("parts", describe(storeId, parts));
        out.put("blockers", blockers(storeId, parts.keySet()));
        return out;
    }

    @Transactional
    public Map<String, Object> purge(UUID storeId, List<String> requested, String confirmName) {
        tenant.requireSuperAdmin();
        String name = lockStore(storeId, true, confirmName);
        Map<String, String> parts = resolve(requested);
        List<String> blockers = blockers(storeId, parts.keySet());
        if (!blockers.isEmpty()) {
            throw ApiException.conflict("PURGE_BLOCKED", String.join(" ", blockers));
        }
        // counted before anything goes, so the audit log says what was there
        List<Map<String, Object>> summary = describe(storeId, parts);
        long rows = 0;
        for (Map<String, Object> s : summary) {
            String key = (String) s.get("key");
            long n = deletePart(storeId, key);
            rows += n;
            s.put("rows", n);
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> items = (List<Map<String, Object>>) s.get("items");
            String counts = String.join(", ", items.stream().map(i -> i.get("count") + " " + i.get("label")).toList());
            audit.log(storeId, tenant.currentUserId(), "STORE_DATA_PURGED", key, storeId.toString(),
                    s.get("label") + " silindi" + (s.get("reason") != null ? " (" + s.get("reason") + ")" : "")
                            + ": " + counts + " — " + n + " sətir");
        }
        endPurge();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", storeId);
        out.put("store", name);
        out.put("parts", parts.keySet());
        out.put("summary", summary);
        out.put("rows", rows);
        return out;
    }

    /** The chosen parts plus what they pull in, in execution order; the value says why a part was pulled in (null if chosen). */
    private static Map<String, String> resolve(List<String> requested) {
        if (requested == null || requested.isEmpty()) {
            throw ApiException.badRequest("NO_PARTS", "Silinəcək ən azı bir bölmə seçin");
        }
        Set<String> chosen = new LinkedHashSet<>();
        for (String p : requested) {
            if (ALIASES.containsKey(p)) {
                chosen.addAll(ALIASES.get(p));
            } else if (PARTS.contains(p)) {
                chosen.add(p);
            } else {
                throw ApiException.badRequest("INVALID_PART", "Naməlum bölmə: " + p);
            }
        }
        Map<String, String> why = new LinkedHashMap<>();
        for (Part d : PART_DEFS) {
            if (chosen.contains(d.key())) {
                for (String imp : d.implies()) {
                    if (!chosen.contains(imp)) {
                        why.putIfAbsent(imp, "“" + d.label() + "” seçildiyi üçün: " + d.why());
                    }
                }
            }
        }
        Map<String, String> out = new LinkedHashMap<>();
        for (Part d : PART_DEFS) {
            if (chosen.contains(d.key()) || why.containsKey(d.key())) {
                out.put(d.key(), why.get(d.key()));
            }
        }
        return out;
    }

    /** Reasons the delete must not run; the admin has to choose more first. */
    private List<String> blockers(UUID storeId, Set<String> parts) {
        List<String> out = new ArrayList<>();
        if (parts.contains("CUSTOMERS") && !parts.contains("SALES")) {
            long credit = count("SELECT COUNT(*) FROM sales WHERE store_id = :s AND customer_id IS NOT NULL AND credit_amount > 0", storeId);
            if (credit > 0) {
                out.add(credit + " nisyə satış müştərilərə bağlıdır — nisyə satış müştərisiz qala bilməz. "
                        + "Müştəriləri silmək üçün “Satışlar və qaytarmalar”ı da seçin.");
            }
        }
        return out;
    }

    private List<Map<String, Object>> describe(UUID storeId, Map<String, String> parts) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Part d : PART_DEFS) {
            if (!parts.containsKey(d.key())) {
                continue;
            }
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("key", d.key());
            m.put("label", d.label());
            m.put("reason", parts.get(d.key()));
            List<Map<String, Object>> items = new ArrayList<>();
            List<String> keeps = new ArrayList<>();
            switch (d.key()) {
                case "SALES" -> {
                    item(items, "satış", count("SELECT COUNT(*) FROM sales WHERE store_id = :s", storeId));
                    item(items, "qaytarma", count("SELECT COUNT(*) FROM sale_returns WHERE store_id = :s", storeId));
                    keeps.add("Mal anbara qayıdır, satışların kassa yazılışları silinir, nisyə satışların borc yazıları müştəri borcundan çıxılır.");
                }
                case "CUSTOMER_DEBTS" -> {
                    item(items, "müştəri borcu", count("SELECT COUNT(*) FROM (" + CUSTOMER_DEBT_IDS + ") x", storeId));
                    item(items, "ödəniş", count("SELECT COUNT(*) FROM payments WHERE store_id = :s AND debt_id IN (" + CUSTOMER_DEBT_IDS + ")", storeId));
                    item(items, "taksit planı", count("SELECT COUNT(*) FROM installment_plans WHERE store_id = :s", storeId));
                    item(items, "borc xatırlatması", count("SELECT COUNT(*) FROM debt_reminders WHERE store_id = :s", storeId));
                    m.put("amount", sumOf("SELECT COALESCE(SUM(remaining_amount), 0) FROM debts WHERE store_id = :s AND debt_type = 'CUSTOMER_DEBT'", storeId));
                    keeps.add("Ödənişlərin kassa yazılışları da silinir. Müştərilər, satışlar və tədarükçü borcları qalır.");
                }
                case "SUPPLIER_DEBTS" -> {
                    item(items, "tədarükçü borcu", count("SELECT COUNT(*) FROM (" + SUPPLIER_DEBT_IDS + ") x", storeId));
                    item(items, "ödəniş", count("SELECT COUNT(*) FROM payments WHERE store_id = :s AND debt_id IN (" + SUPPLIER_DEBT_IDS + ")", storeId));
                    m.put("amount", sumOf("SELECT COALESCE(SUM(remaining_amount), 0) FROM debts WHERE store_id = :s AND debt_type <> 'CUSTOMER_DEBT'", storeId));
                    keeps.add("Ödənişlərin kassa yazılışları da silinir. Tədarükçülər, mal qəbulları və müştəri borcları qalır.");
                }
                case "EXPENSES" -> {
                    item(items, "xərc", count("SELECT COUNT(*) FROM expenses WHERE store_id = :s", storeId));
                    item(items, "təkrarlanan xərc", count("SELECT COUNT(*) FROM recurring_expenses WHERE store_id = :s", storeId));
                    item(items, "büdcə", count("SELECT COUNT(*) FROM budgets WHERE store_id = :s", storeId));
                    item(items, "xərc kateqoriyası", count("SELECT COUNT(*) FROM expense_categories WHERE store_id = :s", storeId));
                    keeps.add("Xərclərin kassa yazılışları da silinir.");
                }
                case "CASH" -> {
                    item(items, "kassa əməliyyatı", count("SELECT COUNT(*) FROM cash_transactions WHERE store_id = :s", storeId));
                    keeps.add("Kassa hesabları qalır, balans 0 olur. Ödənişlər, satışlar və xərclər qalır.");
                }
                case "STOCK" -> {
                    item(items, "anbar hərəkəti", count("SELECT COUNT(*) FROM inventory_movements WHERE store_id = :s", storeId));
                    item(items, "mal qəbulu", count("SELECT COUNT(*) FROM purchases WHERE store_id = :s", storeId));
                    item(items, "inventarizasiya", count("SELECT COUNT(*) FROM stock_counts WHERE store_id = :s", storeId));
                    keeps.add("Məhsullar qalır, qalıq 0 olur.");
                }
                case "PRODUCTS" -> {
                    item(items, "məhsul", count("SELECT COUNT(*) FROM products WHERE store_id = :s", storeId));
                    item(items, "kateqoriya", count("SELECT COUNT(*) FROM product_categories WHERE store_id = :s", storeId));
                }
                case "CUSTOMERS" -> {
                    item(items, "müştəri", count("SELECT COUNT(*) FROM customers WHERE store_id = :s", storeId));
                    item(items, "bonus kartı", count("SELECT COUNT(*) FROM loyalty_cards WHERE store_id = :s", storeId));
                    item(items, "müştəri qeydi", count("SELECT COUNT(*) FROM customer_notes WHERE store_id = :s", storeId));
                    long sales = parts.containsKey("SALES") ? 0
                            : count("SELECT COUNT(*) FROM sales WHERE store_id = :s AND customer_id IS NOT NULL", storeId);
                    if (sales > 0) {
                        keeps.add(sales + " satış qalır, sadəcə müştəri adı satışdan çıxır.");
                    }
                    keeps.add("Tədarükçülər qalır.");
                }
                case "SUPPLIERS" -> {
                    item(items, "tədarükçü", count("SELECT COUNT(*) FROM companies WHERE store_id = :s", storeId));
                    long linked = count("SELECT COUNT(*) FROM products WHERE store_id = :s AND supplier_id IS NOT NULL", storeId);
                    if (linked > 0 && !parts.containsKey("PRODUCTS")) {
                        keeps.add(linked + " məhsul qalır, tədarükçü sahəsi boşalır.");
                    }
                    keeps.add("Mal qəbulları qalır (tədarükçüsüz). Müştərilər və müştəri borcları qalır.");
                }
                case "POCKET" -> item(items, "cib pulu yazısı", count("SELECT COUNT(*) FROM pocket_entries WHERE store_id = :s", storeId));
                default -> throw new IllegalStateException(d.key());
            }
            m.put("items", items);
            m.put("keeps", keeps);
            out.add(m);
        }
        return out;
    }

    private long deletePart(UUID storeId, String key) {
        return switch (key) {
            case "SALES" -> deleteSales(storeId, ids("SELECT id FROM sales WHERE store_id = :s", storeId));
            case "CUSTOMER_DEBTS" -> {
                long r = deleteDebts(storeId, ids(CUSTOMER_DEBT_IDS, storeId));
                // payment schedules and reminders are about the customer's debt
                r += del("DELETE FROM installment_plans WHERE store_id = :s", storeId);
                yield r + del("DELETE FROM debt_reminders WHERE store_id = :s", storeId);
            }
            case "SUPPLIER_DEBTS" -> deleteDebts(storeId, ids(SUPPLIER_DEBT_IDS, storeId)); // purchases.debt_id goes NULL
            case "EXPENSES" -> {
                long r = del("""
                        DELETE FROM cash_transactions WHERE store_id = :s AND (expense_id IS NOT NULL
                            OR reverses_id IN (SELECT id FROM cash_transactions WHERE store_id = :s AND expense_id IS NOT NULL))""", storeId);
                for (String t : List.of("expense_attachments", "expenses", "recurring_expenses", "budgets", "expense_categories")) {
                    r += del("DELETE FROM " + t + " WHERE store_id = :s", storeId);
                }
                yield r;
            }
            case "CASH" -> del("DELETE FROM cash_transactions WHERE store_id = :s", storeId);
            case "STOCK" -> {
                long r = del("DELETE FROM stock_count_lines WHERE store_id = :s", storeId);
                r += del("DELETE FROM inventory_movements WHERE store_id = :s", storeId);
                r += del("DELETE FROM stock_counts WHERE store_id = :s", storeId);
                r += del("DELETE FROM purchases WHERE store_id = :s", storeId); // mal qəbulu (items cascade)
                jdbc.sql("UPDATE products SET stock_qty = 0, updated_at = now(), version = version + 1 WHERE store_id = :s")
                        .param("s", storeId).update();
                yield r;
            }
            case "PRODUCTS" -> del("DELETE FROM products WHERE store_id = :s", storeId)
                    + del("DELETE FROM product_categories WHERE store_id = :s", storeId);
            case "CUSTOMERS" -> {
                // cash and card sales stay as walk-in sales; credit sales were checked (blockers) or deleted (SALES)
                jdbc.sql("UPDATE sales SET customer_id = NULL WHERE store_id = :s AND customer_id IS NOT NULL").param("s", storeId).update();
                jdbc.sql("UPDATE deliveries SET customer_id = NULL WHERE store_id = :s AND customer_id IS NOT NULL").param("s", storeId).update();
                long r = 0;
                for (String t : List.of("bonus_spend_codes", "loyalty_cards", "customer_bonus_entries", "debt_reminders",
                        "installment_plans", "customer_notes", "customer_portal_tokens", "customers")) {
                    r += del("DELETE FROM " + t + " WHERE store_id = :s", storeId);
                }
                yield r;
            }
            case "SUPPLIERS" -> {
                jdbc.sql("""
                        UPDATE products SET supplier_id = NULL, updated_at = now(), version = version + 1
                        WHERE store_id = :s AND supplier_id IS NOT NULL""").param("s", storeId).update();
                yield del("DELETE FROM companies WHERE store_id = :s", storeId); // purchases / purchase orders stay, company_id goes NULL
            }
            case "POCKET" -> del("DELETE FROM pocket_entries WHERE store_id = :s", storeId);
            default -> throw new IllegalStateException(key);
        };
    }

    private List<UUID> ids(String sql, UUID storeId) {
        return jdbc.sql(sql).param("s", storeId).query(UUID.class).list();
    }

    private long count(String sql, UUID storeId) {
        return jdbc.sql(sql).param("s", storeId).query(Long.class).single();
    }

    private BigDecimal sumOf(String sql, UUID storeId) {
        return Money.of(jdbc.sql(sql).param("s", storeId).query(BigDecimal.class).single());
    }

    private static void item(List<Map<String, Object>> items, String label, long count) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("label", label);
        m.put("count", count);
        items.add(m);
    }

    // ---------- find one operation ----------

    /** Sales (by number), debts (by receipt number) and payments, matching the text; the latest ones when it is empty. */
    public List<Map<String, Object>> findOperations(UUID storeId, String q) {
        tenant.requireSuperAdmin();
        String like = q == null || q.isBlank() ? "%" : "%" + q.trim().toLowerCase(Locale.ROOT) + "%";
        List<Map<String, Object>> out = new ArrayList<>();
        jdbc.sql("""
                SELECT s.id, s.number, s.total, s.status, s.created_at, c.name AS party
                FROM sales s LEFT JOIN customers c ON c.id = s.customer_id
                WHERE s.store_id = :s AND (LOWER(s.number) LIKE :q OR LOWER(COALESCE(c.name, '')) LIKE :q)
                ORDER BY s.created_at DESC LIMIT 40
                """).param("s", storeId).param("q", like).query((rs, n) -> op("SALE", rs.getObject("id", UUID.class),
                        rs.getString("number"), rs.getString("party"), rs.getBigDecimal("total"),
                        rs.getObject("created_at", OffsetDateTime.class), "CANCELLED".equals(rs.getString("status")) ? "Ləğv edilib" : "Satış"))
                .list().forEach(out::add);
        jdbc.sql("""
                SELECT d.id, d.amount, d.created_at, d.debt_type, d.cancelled_at, COALESCE(c.name, co.name) AS party,
                       (SELECT string_agg(t.receipt_number, ', ') FROM financial_transactions t
                         WHERE t.debt_id = d.id AND t.receipt_number IS NOT NULL) AS receipts
                FROM debts d LEFT JOIN customers c ON c.id = d.customer_id LEFT JOIN companies co ON co.id = d.company_id
                WHERE d.store_id = :s AND (LOWER(COALESCE(c.name, co.name, '')) LIKE :q
                      OR EXISTS (SELECT 1 FROM financial_transactions t WHERE t.debt_id = d.id AND LOWER(COALESCE(t.receipt_number, '')) LIKE :q))
                ORDER BY d.created_at DESC LIMIT 40
                """).param("s", storeId).param("q", like).query((rs, n) -> op("DEBT", rs.getObject("id", UUID.class),
                        rs.getString("receipts"), rs.getString("party"), rs.getBigDecimal("amount"),
                        rs.getObject("created_at", OffsetDateTime.class),
                        (rs.getObject("cancelled_at") != null ? "Ləğv edilmiş borc · " : "Borc · ") + typeLabel(rs.getString("debt_type"))))
                .list().forEach(out::add);
        jdbc.sql("""
                SELECT p.id, p.amount, p.paid_at, p.voided_at, COALESCE(c.name, co.name) AS party
                FROM payments p JOIN debts d ON d.id = p.debt_id
                LEFT JOIN customers c ON c.id = d.customer_id LEFT JOIN companies co ON co.id = d.company_id
                WHERE p.store_id = :s AND (LOWER(COALESCE(c.name, co.name, '')) LIKE :q OR CAST(p.amount AS text) LIKE :q)
                ORDER BY p.paid_at DESC LIMIT 40
                """).param("s", storeId).param("q", like).query((rs, n) -> op("PAYMENT", rs.getObject("id", UUID.class),
                        null, rs.getString("party"), rs.getBigDecimal("amount"), rs.getObject("paid_at", OffsetDateTime.class),
                        rs.getObject("voided_at") != null ? "Ləğv edilmiş ödəniş" : "Ödəniş"))
                .list().forEach(out::add);
        out.sort((a, b) -> ((OffsetDateTime) b.get("at")).compareTo((OffsetDateTime) a.get("at")));
        return out;
    }

    /** Deletes one sale (stock comes back, its money and its credit debt go), debt (with payments) or payment. */
    @Transactional
    public Map<String, Object> deleteOperation(UUID storeId, String type, UUID opId) {
        tenant.requireSuperAdmin();
        lockStore(storeId, false, null);
        long rows;
        String what;
        switch (type) {
            case "SALE" -> {
                what = jdbc.sql("SELECT number FROM sales WHERE id = :id AND store_id = :s").param("id", opId).param("s", storeId)
                        .query(String.class).optional().orElseThrow(() -> ApiException.notFound("Satış tapılmadı"));
                rows = deleteSales(storeId, List.of(opId));
            }
            case "DEBT" -> {
                what = "borc " + jdbc.sql("SELECT amount FROM debts WHERE id = :id AND store_id = :s").param("id", opId).param("s", storeId)
                        .query(BigDecimal.class).optional().orElseThrow(() -> ApiException.notFound("Borc tapılmadı")) + " AZN";
                rows = deleteDebts(storeId, List.of(opId));
            }
            case "PAYMENT" -> {
                record P(UUID debt, BigDecimal amount) {}
                P p = jdbc.sql("SELECT debt_id, amount FROM payments WHERE id = :id AND store_id = :s").param("id", opId).param("s", storeId)
                        .query((rs, n) -> new P(rs.getObject("debt_id", UUID.class), rs.getBigDecimal("amount")))
                        .optional().orElseThrow(() -> ApiException.notFound("Ödəniş tapılmadı"));
                what = "ödəniş " + p.amount() + " AZN";
                rows = deletePayments(storeId, List.of(opId));
                recomputeDebt(storeId, p.debt());
            }
            default -> throw ApiException.badRequest("INVALID_TYPE", "Naməlum əməliyyat növü");
        }
        endPurge();
        audit.log(storeId, tenant.currentUserId(), "OPERATION_DELETED", type, opId.toString(),
                "Admin əməliyyatı sildi: " + what + " (" + rows + " sətir)");
        return Map.of("id", opId, "rows", rows);
    }

    // ---------- helpers ----------

    /** Locks the store row, checks the typed name when asked, and opens the purge for this transaction. */
    private String lockStore(UUID storeId, boolean checkName, String confirmName) {
        String name = jdbc.sql("SELECT name FROM stores WHERE id = :id FOR UPDATE").param("id", storeId)
                .query(String.class).optional().orElseThrow(() -> ApiException.notFound("Mağaza tapılmadı"));
        if (checkName && (confirmName == null
                || !name.trim().toLowerCase(Locale.ROOT).equals(confirmName.trim().toLowerCase(Locale.ROOT)))) {
            throw ApiException.badRequest("CONFIRM_NAME_MISMATCH", "Təsdiq üçün mağazanın adını dəqiq yazın: " + name);
        }
        jdbc.sql("SELECT set_config('app.store_purge', :id, true)").param("id", storeId.toString()).query(String.class).single();
        return name;
    }

    private void endPurge() {
        jdbc.sql("SELECT set_config('app.store_purge', '', true)").query(String.class).single();
    }

    private long del(String sql, UUID storeId) {
        return jdbc.sql(sql).param("s", storeId).update();
    }

    /**
     * Sales with their items, returns, money and stock movements (stock is put back). A credit sale wrote its unpaid
     * part onto the customer's debt (a ledger row with the sale number as receipt); only those rows go, and the debt
     * is recomputed from what is left — or removed when nothing else was on it.
     */
    private long deleteSales(UUID storeId, List<UUID> saleIds) {
        if (saleIds.isEmpty()) {
            return 0;
        }
        record SaleDebt(UUID debt, String number) {}
        List<SaleDebt> debts = jdbc.sql("SELECT debt_id, number FROM sales WHERE store_id = :s AND id IN (:ids) AND debt_id IS NOT NULL")
                .param("s", storeId).param("ids", saleIds)
                .query((rs, n) -> new SaleDebt(rs.getObject("debt_id", UUID.class), rs.getString("number"))).list();
        jdbc.sql("""
                UPDATE products p SET stock_qty = p.stock_qty - x.q, updated_at = now(), version = p.version + 1
                FROM (SELECT product_id, SUM(quantity) AS q FROM inventory_movements
                      WHERE store_id = :s AND sale_id IN (:ids) GROUP BY product_id) x
                WHERE p.id = x.product_id AND p.store_id = :s
                """).param("s", storeId).param("ids", saleIds).update();
        long rows = jdbc.sql("DELETE FROM inventory_movements WHERE store_id = :s AND sale_id IN (:ids)")
                .param("s", storeId).param("ids", saleIds).update();
        rows += jdbc.sql("""
                DELETE FROM cash_transactions WHERE store_id = :s AND (sale_id IN (:ids)
                    OR reverses_id IN (SELECT id FROM cash_transactions WHERE store_id = :s AND sale_id IN (:ids)))
                """).param("s", storeId).param("ids", saleIds).update();
        // rows that point at the sales: warranty serials go, a delivery or online order keeps its record without the sale
        rows += jdbc.sql("DELETE FROM sale_item_serials WHERE store_id = :s AND sale_id IN (:ids)")
                .param("s", storeId).param("ids", saleIds).update();
        jdbc.sql("UPDATE deliveries SET sale_id = NULL WHERE store_id = :s AND sale_id IN (:ids)")
                .param("s", storeId).param("ids", saleIds).update();
        jdbc.sql("UPDATE online_orders SET sale_id = NULL WHERE store_id = :s AND sale_id IN (:ids)")
                .param("s", storeId).param("ids", saleIds).update();
        for (String t : List.of("sale_returns", "sale_items")) {
            rows += jdbc.sql("DELETE FROM " + t + " WHERE store_id = :s AND sale_id IN (:ids)")
                    .param("s", storeId).param("ids", saleIds).update();
        }
        rows += jdbc.sql("DELETE FROM sales WHERE store_id = :s AND id IN (:ids)").param("s", storeId).param("ids", saleIds).update();
        for (SaleDebt d : debts) {
            rows += removeSaleFromDebt(storeId, d.debt(), d.number());
        }
        return rows;
    }

    /** Drops a sale's rows from a debt's history (its charge and its returns) and recomputes the debt. */
    private long removeSaleFromDebt(UUID storeId, UUID debtId, String saleNumber) {
        String entries = """
                SELECT id FROM financial_transactions WHERE store_id = :s AND debt_id = :d AND payment_id IS NULL
                  AND (receipt_number = :no OR note LIKE :ret)""";
        long rows = jdbc.sql("DELETE FROM ledger_hidden WHERE store_id = :s AND entry_id IN (" + entries + ")")
                .param("s", storeId).param("d", debtId).param("no", saleNumber).param("ret", saleNumber + " qaytarma%").update();
        rows += jdbc.sql("DELETE FROM financial_transactions WHERE store_id = :s AND debt_id = :d AND (id IN (" + entries
                        + ") OR reverses_entry_id IN (" + entries + "))")
                .param("s", storeId).param("d", debtId).param("no", saleNumber).param("ret", saleNumber + " qaytarma%").update();
        long charges = jdbc.sql("""
                SELECT COUNT(*) FROM financial_transactions WHERE debt_id = :d AND transaction_type IN ('DEBT_CREATED', 'DEBT_INCREASED')
                """).param("d", debtId).query(Long.class).single();
        if (charges == 0) {
            return rows + deleteDebts(storeId, List.of(debtId));
        }
        jdbc.sql("""
                UPDATE debts d SET amount = GREATEST(x.amt, x.paid), paid_amount = x.paid,
                       remaining_amount = GREATEST(x.amt, x.paid) - x.paid,
                       status = CASE WHEN x.amt <= x.paid THEN 'PAID' WHEN x.paid > 0 THEN 'PARTIAL' ELSE 'OPEN' END,
                       updated_at = now(), version = d.version + 1
                FROM (SELECT (SELECT COALESCE(SUM(amount), 0) FROM financial_transactions WHERE debt_id = :d
                              AND transaction_type IN ('DEBT_CREATED', 'DEBT_INCREASED', 'DEBT_ADJUSTED')) AS amt,
                             (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE debt_id = :d AND voided_at IS NULL) AS paid) x
                WHERE d.id = :d AND d.store_id = :s
                """).param("d", debtId).param("s", storeId).update();
        return rows;
    }

    /** Debts with their history, payments and the payments' cash movements. */
    private long deleteDebts(UUID storeId, List<UUID> debtIds) {
        if (debtIds.isEmpty()) {
            return 0;
        }
        List<UUID> payments = jdbc.sql("SELECT id FROM payments WHERE store_id = :s AND debt_id IN (:ids)")
                .param("s", storeId).param("ids", debtIds).query(UUID.class).list();
        long rows = jdbc.sql("""
                DELETE FROM ledger_hidden WHERE store_id = :s
                  AND entry_id IN (SELECT id FROM financial_transactions WHERE debt_id IN (:ids))
                """).param("s", storeId).param("ids", debtIds).update();
        rows += jdbc.sql("DELETE FROM financial_transactions WHERE store_id = :s AND debt_id IN (:ids)")
                .param("s", storeId).param("ids", debtIds).update();
        rows += deletePaymentRows(storeId, payments);
        jdbc.sql("UPDATE sales SET debt_id = NULL WHERE store_id = :s AND debt_id IN (:ids)")
                .param("s", storeId).param("ids", debtIds).update();
        rows += jdbc.sql("DELETE FROM debts WHERE store_id = :s AND id IN (:ids)").param("s", storeId).param("ids", debtIds).update();
        return rows;
    }

    /** One or more payments with their ledger rows and cash movements (the debt is recomputed by the caller). */
    private long deletePayments(UUID storeId, List<UUID> paymentIds) {
        long rows = jdbc.sql("""
                DELETE FROM ledger_hidden WHERE store_id = :s
                  AND entry_id IN (SELECT id FROM financial_transactions WHERE payment_id IN (:ids))
                """).param("s", storeId).param("ids", paymentIds).update();
        rows += jdbc.sql("DELETE FROM financial_transactions WHERE store_id = :s AND payment_id IN (:ids)")
                .param("s", storeId).param("ids", paymentIds).update();
        return rows + deletePaymentRows(storeId, paymentIds);
    }

    private long deletePaymentRows(UUID storeId, List<UUID> paymentIds) {
        if (paymentIds.isEmpty()) {
            return 0;
        }
        long rows = jdbc.sql("""
                DELETE FROM cash_transactions WHERE store_id = :s AND (payment_id IN (:ids)
                    OR reverses_id IN (SELECT id FROM cash_transactions WHERE store_id = :s AND payment_id IN (:ids)))
                """).param("s", storeId).param("ids", paymentIds).update();
        return rows + jdbc.sql("DELETE FROM payments WHERE store_id = :s AND id IN (:ids)")
                .param("s", storeId).param("ids", paymentIds).update();
    }

    /** After a payment is gone: paid = live payments, remaining = amount − paid. */
    private void recomputeDebt(UUID storeId, UUID debtId) {
        jdbc.sql("""
                UPDATE debts d SET paid_amount = x.paid,
                       remaining_amount = GREATEST(d.amount - x.paid, 0),
                       status = CASE WHEN d.amount - x.paid <= 0 THEN 'PAID' WHEN x.paid > 0 THEN 'PARTIAL' ELSE 'OPEN' END,
                       updated_at = now(), version = d.version + 1
                FROM (SELECT COALESCE(SUM(amount), 0) AS paid FROM payments
                      WHERE debt_id = :d AND store_id = :s AND voided_at IS NULL) x
                WHERE d.id = :d AND d.store_id = :s
                """).param("d", debtId).param("s", storeId).update();
    }

    private static Map<String, Object> op(String type, UUID id, String number, String party, BigDecimal amount,
                                          OffsetDateTime at, String label) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("type", type);
        m.put("id", id);
        m.put("number", number);
        m.put("party", party);
        m.put("amount", Money.of(amount));
        m.put("at", at);
        m.put("label", label);
        return m;
    }

    private static String typeLabel(String debtType) {
        return switch (debtType) {
            case "CUSTOMER_DEBT" -> "müştəri";
            case "COMPANY_RECEIVABLE" -> "tədarükçünün bizə borcu";
            default -> "bizim tədarükçüyə borcumuz";
        };
    }
}
