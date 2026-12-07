package az.borcdefteri.sales;

import az.borcdefteri.common.ApiException;
import az.borcdefteri.common.Money;
import az.borcdefteri.tenant.CurrentMember;
import az.borcdefteri.tenant.TenantService;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Profit and loss from correctly classified figures only:
 * net sales = sales − returns; cost of goods = purchase price of goods sold − of goods returned;
 * gross profit = net sales − cost of goods; net result = gross profit − expenses.
 * Debt collections, supplier payments, transfers and owner deposits are shown separately and never counted.
 */
@Service
public class ProfitService {

    public record Pnl(LocalDate from, LocalDate to, BigDecimal sales, BigDecimal returns, BigDecimal netSales, BigDecimal costOfGoods,
                      BigDecimal grossProfit, BigDecimal expenses, BigDecimal netResult, long saleCount,
                      BigDecimal salesPaidNow, BigDecimal salesOnCredit, BigDecimal debtCollections, BigDecimal supplierPayments,
                      Comparison previous) {}

    public record Comparison(LocalDate from, LocalDate to, BigDecimal netSales, BigDecimal expenses, BigDecimal netResult) {}

    public record TopProduct(UUID productId, String name, BigDecimal quantity, BigDecimal revenue, BigDecimal profit) {}

    /**
     * One calendar month of sales. The first five fields are the original profit-and-loss series; the rest is the owner's monthly
     * sales statistics: completed sales count, gross sales, returns booked that month, gross profit, average check
     * (net sales / completed sales) and the same month a year earlier for comparison.
     */
    public record MonthPoint(String month, BigDecimal netSales, BigDecimal costOfGoods, BigDecimal expenses, BigDecimal netResult,
                             long saleCount, BigDecimal sales, BigDecimal returns, BigDecimal grossProfit, BigDecimal averageCheck,
                             YearAgo previousYear) {}

    /** The same calendar month one year earlier. */
    public record YearAgo(String month, long saleCount, BigDecimal sales, BigDecimal returns, BigDecimal netSales,
                          BigDecimal costOfGoods, BigDecimal grossProfit, BigDecimal averageCheck) {}

    /** Profit per product: revenue (after line and returned quantities) − cost of the goods sold; margin on revenue. */
    public record ProductProfit(UUID productId, String name, String unit, BigDecimal quantity, BigDecimal revenue, BigDecimal cost,
                                BigDecimal profit, BigDecimal marginPct) {}

    private final JdbcClient jdbc;
    private final TenantService tenant;

    public ProfitService(JdbcClient jdbc, TenantService tenant) {
        this.jdbc = jdbc;
        this.tenant = tenant;
    }

    private CurrentMember require() {
        return tenant.requirePermission(TenantService.PERM_REPORTS);
    }

    public Pnl pnl(LocalDate from, LocalDate to) {
        CurrentMember m = require();
        LocalDate today = tenant.today();
        LocalDate lo = from != null ? from : today.withDayOfMonth(1);
        LocalDate hi = to != null ? to : today;
        if (lo.isAfter(hi)) throw ApiException.badRequest("INVALID_RANGE", "Başlanğıc tarix son tarixdən sonra ola bilməz");
        return pnlFor(m.storeId(), lo, hi, today);
    }

    /** {@link #pnl} for a given store without a signed-in user (the Telegram monthly report). */
    public Pnl pnlFor(UUID s, LocalDate lo, LocalDate hi, LocalDate today) {
        Totals t = totals(s, lo, hi);
        long days = ChronoUnit.DAYS.between(lo, hi) + 1;
        LocalDate pHi = lo.minusDays(1), pLo = pHi.minusDays(days - 1);
        if (lo.getDayOfMonth() == 1 && hi.equals(hi.withDayOfMonth(hi.lengthOfMonth())) || (lo.getDayOfMonth() == 1 && hi.equals(today))) {
            // a calendar month (or this month so far) is compared with the same days of the previous month
            pLo = lo.minusMonths(1);
            pHi = pLo.plusDays(Math.min(days, pLo.lengthOfMonth()) - 1);
        }
        Totals p = totals(s, pLo, pHi);
        BigDecimal paidNow = sum("SELECT COALESCE(SUM(paid_cash + paid_card), 0) FROM sales WHERE store_id = :s AND sold_on BETWEEN :f AND :t", s, lo, hi);
        BigDecimal credit = sum("SELECT COALESCE(SUM(credit_amount), 0) FROM sales WHERE store_id = :s AND sold_on BETWEEN :f AND :t", s, lo, hi);
        // cancelled / corrected debt payments are booked back as PAYMENT_REVERSAL in the opposite direction
        BigDecimal collections = sum("SELECT COALESCE(SUM(CASE WHEN kind = 'DEBT_COLLECTION' THEN amount ELSE -amount END), 0) FROM cash_transactions WHERE store_id = :s AND (kind = 'DEBT_COLLECTION' OR (kind = 'PAYMENT_REVERSAL' AND direction = 'OUT')) AND occurred_on BETWEEN :f AND :t", s, lo, hi);
        BigDecimal supplier = sum("SELECT COALESCE(SUM(CASE WHEN kind = 'SUPPLIER_PAYMENT' THEN amount ELSE -amount END), 0) FROM cash_transactions WHERE store_id = :s AND (kind = 'SUPPLIER_PAYMENT' OR (kind = 'PAYMENT_REVERSAL' AND direction = 'IN')) AND occurred_on BETWEEN :f AND :t", s, lo, hi);
        long count = jdbc.sql("SELECT COUNT(*) FROM sales WHERE store_id = :s AND sold_on BETWEEN :f AND :t")
                .param("s", s).param("f", lo).param("t", hi).query(Long.class).single();
        return new Pnl(lo, hi, t.sales, t.returns, t.netSales(), t.cogs(), t.gross(), t.expenses, t.net(), count, paidNow, credit,
                collections, supplier, new Comparison(pLo, pHi, p.netSales(), p.expenses, p.net()));
    }

    /**
     * Monthly sales statistics: the last {@code months} calendar months (current month so far included), or, with
     * {@code year}, January to December of that year (the current year stops at this month). Every month carries the
     * same month of the previous year. Store-scoped; needs REPORTS (the owner has it).
     */
    public List<MonthPoint> monthly(int months, Integer year) {
        CurrentMember m = require();
        YearMonth now = YearMonth.from(tenant.today());
        YearMonth first, last;
        if (year != null) {
            if (year < 2000 || year > now.getYear()) throw ApiException.badRequest("INVALID_YEAR", "İl düzgün deyil");
            first = YearMonth.of(year, 1);
            last = year == now.getYear() ? now : YearMonth.of(year, 12);
        } else {
            int n = Math.min(Math.max(months, 1), 36);
            last = now;
            first = now.minusMonths(n - 1);
        }
        Map<String, Agg> agg = aggregate(m.storeId(), first.minusYears(1).atDay(1), last.atEndOfMonth());
        List<MonthPoint> out = new ArrayList<>();
        for (YearMonth ym = first; !ym.isAfter(last); ym = ym.plusMonths(1)) {
            Agg a = agg.getOrDefault(ym.toString(), Agg.EMPTY);
            YearMonth py = ym.minusYears(1);
            Agg p = agg.getOrDefault(py.toString(), Agg.EMPTY);
            out.add(new MonthPoint(ym.toString(), a.netSales(), a.cogs(), Money.of(a.expenses), a.net(),
                    a.count, Money.of(a.sales), Money.of(a.returns), a.gross(), a.averageCheck(),
                    new YearAgo(py.toString(), p.count, Money.of(p.sales), Money.of(p.returns), p.netSales(), p.cogs(), p.gross(),
                            p.averageCheck())));
        }
        return out;
    }

    private static final class Agg {
        static final Agg EMPTY = new Agg();
        long count;
        BigDecimal sales = BigDecimal.ZERO, saleCost = BigDecimal.ZERO, returns = BigDecimal.ZERO, returnCost = BigDecimal.ZERO,
                expenses = BigDecimal.ZERO;

        BigDecimal netSales() { return Money.of(sales.subtract(returns)); }
        BigDecimal cogs() { return Money.of(saleCost.subtract(returnCost)); }
        BigDecimal gross() { return Money.of(netSales().subtract(cogs())); }
        BigDecimal net() { return Money.of(gross().subtract(expenses)); }
        BigDecimal averageCheck() {
            return count == 0 ? Money.zero() : Money.of(netSales().divide(BigDecimal.valueOf(count), 2, java.math.RoundingMode.HALF_UP));
        }
    }

    /**
     * Sales, returns and expenses of one store grouped by calendar month, in three grouped queries. A return is booked in
     * the month it happened (as in {@link #pnl}); a cancelled sale is fully returned, so it drops out of the net figures and
     * out of the sale count.
     */
    private Map<String, Agg> aggregate(UUID s, LocalDate f, LocalDate t) {
        Map<String, Agg> out = new HashMap<>();
        jdbc.sql("""
                        SELECT to_char(sold_on, 'YYYY-MM') AS m, COALESCE(SUM(total), 0) AS total, COALESCE(SUM(cost_total), 0) AS cost,
                               COUNT(*) FILTER (WHERE status = 'COMPLETED') AS n
                        FROM sales WHERE store_id = :s AND sold_on BETWEEN :f AND :t GROUP BY 1
                        """).param("s", s).param("f", f).param("t", t)
                .query((rs, i) -> {
                    Agg a = out.computeIfAbsent(rs.getString("m"), k -> new Agg());
                    a.sales = rs.getBigDecimal("total");
                    a.saleCost = rs.getBigDecimal("cost");
                    a.count = rs.getLong("n");
                    return a;
                }).list();
        jdbc.sql("""
                        SELECT to_char(returned_on, 'YYYY-MM') AS m, COALESCE(SUM(amount), 0) AS amount, COALESCE(SUM(cost_amount), 0) AS cost
                        FROM sale_returns WHERE store_id = :s AND returned_on BETWEEN :f AND :t GROUP BY 1
                        """).param("s", s).param("f", f).param("t", t)
                .query((rs, i) -> {
                    Agg a = out.computeIfAbsent(rs.getString("m"), k -> new Agg());
                    a.returns = rs.getBigDecimal("amount");
                    a.returnCost = rs.getBigDecimal("cost");
                    return a;
                }).list();
        jdbc.sql("""
                        SELECT to_char(expense_date, 'YYYY-MM') AS m, COALESCE(SUM(amount), 0) AS amount
                        FROM expenses WHERE store_id = :s AND deleted_at IS NULL AND expense_date BETWEEN :f AND :t GROUP BY 1
                        """).param("s", s).param("f", f).param("t", t)
                .query((rs, i) -> {
                    Agg a = out.computeIfAbsent(rs.getString("m"), k -> new Agg());
                    a.expenses = rs.getBigDecimal("amount");
                    return a;
                }).list();
        return out;
    }

    /** Best-selling products in the period by sales amount, net of returned quantities; cancelled sales excluded. */
    public List<TopProduct> topProducts(LocalDate from, LocalDate to, int limit) {
        CurrentMember m = require();
        LocalDate today = tenant.today();
        LocalDate lo = from != null ? from : today.withDayOfMonth(1);
        LocalDate hi = to != null ? to : today;
        if (lo.isAfter(hi)) throw ApiException.badRequest("INVALID_RANGE", "Başlanğıc tarix son tarixdən sonra ola bilməz");
        return topProductsFor(m.storeId(), lo, hi, limit);
    }

    /** {@link #topProducts} for a given store without a signed-in user (the Telegram monthly report). */
    public List<TopProduct> topProductsFor(UUID storeId, LocalDate lo, LocalDate hi, int limit) {
        int n = Math.min(Math.max(limit, 1), 50);
        return jdbc.sql("""
                        SELECT si.product_id,
                               MAX(si.name) AS name,
                               SUM(si.quantity - si.returned_qty) AS qty,
                               SUM(si.line_total * (si.quantity - si.returned_qty) / si.quantity) AS revenue,
                               SUM((si.quantity - si.returned_qty) * si.unit_cost) AS cost
                        FROM sale_items si
                        JOIN sales s ON s.id = si.sale_id AND s.store_id = si.store_id
                        WHERE s.store_id = :s AND s.status = 'COMPLETED' AND s.sold_on BETWEEN :f AND :t
                        GROUP BY si.product_id
                        HAVING SUM(si.quantity - si.returned_qty) > 0
                        ORDER BY revenue DESC
                        LIMIT :n
                        """)
                .param("s", storeId).param("f", lo).param("t", hi).param("n", n)
                .query((rs, i) -> {
                    BigDecimal revenue = Money.of(rs.getBigDecimal("revenue"));
                    return new TopProduct(rs.getObject("product_id", UUID.class), rs.getString("name"),
                            rs.getBigDecimal("qty"), revenue,
                            Money.of(revenue.subtract(rs.getBigDecimal("cost"))));
                })
                .list();
    }

    /**
     * Profit of every product sold in the period (cancelled sales and returned quantities excluded), most profitable
     * first. The sale-level discount is not spread over products, so the sum can be slightly above the gross profit.
     */
    public List<ProductProfit> productProfit(LocalDate from, LocalDate to, int limit) {
        CurrentMember m = require();
        LocalDate today = tenant.today();
        LocalDate lo = from != null ? from : today.withDayOfMonth(1);
        LocalDate hi = to != null ? to : today;
        if (lo.isAfter(hi)) throw ApiException.badRequest("INVALID_RANGE", "Başlanğıc tarix son tarixdən sonra ola bilməz");
        int n = Math.min(Math.max(limit, 1), 500);
        return jdbc.sql("""
                        SELECT si.product_id, MAX(si.name) AS name, MAX(p.unit) AS unit,
                               SUM(si.quantity - si.returned_qty) AS qty,
                               SUM(si.line_total * (si.quantity - si.returned_qty) / si.quantity) AS revenue,
                               SUM((si.quantity - si.returned_qty) * si.unit_cost) AS cost
                        FROM sale_items si
                        JOIN sales s ON s.id = si.sale_id AND s.store_id = si.store_id
                        LEFT JOIN products p ON p.id = si.product_id
                        WHERE s.store_id = :s AND s.status = 'COMPLETED' AND s.sold_on BETWEEN :f AND :t
                        GROUP BY si.product_id
                        HAVING SUM(si.quantity - si.returned_qty) > 0
                        ORDER BY SUM(si.line_total * (si.quantity - si.returned_qty) / si.quantity)
                                 - SUM((si.quantity - si.returned_qty) * si.unit_cost) DESC
                        LIMIT :n
                        """)
                .param("s", m.storeId()).param("f", lo).param("t", hi).param("n", n)
                .query((rs, i) -> {
                    BigDecimal revenue = Money.of(rs.getBigDecimal("revenue"));
                    BigDecimal cost = Money.of(rs.getBigDecimal("cost"));
                    BigDecimal prof = Money.of(revenue.subtract(cost));
                    BigDecimal margin = revenue.signum() == 0 ? BigDecimal.ZERO
                            : prof.multiply(BigDecimal.valueOf(100)).divide(revenue, 1, java.math.RoundingMode.HALF_UP);
                    return new ProductProfit(rs.getObject("product_id", UUID.class), rs.getString("name"), rs.getString("unit"),
                            rs.getBigDecimal("qty").stripTrailingZeros(), revenue, cost, prof, margin);
                })
                .list();
    }

    private record Totals(BigDecimal sales, BigDecimal returns, BigDecimal saleCost, BigDecimal returnCost, BigDecimal expenses) {
        BigDecimal netSales() { return Money.of(sales.subtract(returns)); }
        BigDecimal cogs() { return Money.of(saleCost.subtract(returnCost)); }
        BigDecimal gross() { return Money.of(netSales().subtract(cogs())); }
        BigDecimal net() { return Money.of(gross().subtract(expenses)); }
    }

    private Totals totals(UUID s, LocalDate f, LocalDate t) {
        return new Totals(
                sum("SELECT COALESCE(SUM(total), 0) FROM sales WHERE store_id = :s AND sold_on BETWEEN :f AND :t", s, f, t),
                sum("SELECT COALESCE(SUM(amount), 0) FROM sale_returns WHERE store_id = :s AND returned_on BETWEEN :f AND :t", s, f, t),
                sum("SELECT COALESCE(SUM(cost_total), 0) FROM sales WHERE store_id = :s AND sold_on BETWEEN :f AND :t", s, f, t),
                sum("SELECT COALESCE(SUM(cost_amount), 0) FROM sale_returns WHERE store_id = :s AND returned_on BETWEEN :f AND :t", s, f, t),
                sum("SELECT COALESCE(SUM(amount), 0) FROM expenses WHERE store_id = :s AND deleted_at IS NULL AND expense_date BETWEEN :f AND :t", s, f, t));
    }

    private BigDecimal sum(String sql, UUID s, LocalDate f, LocalDate t) {
        return Money.of(jdbc.sql(sql).param("s", s).param("f", f).param("t", t).query(BigDecimal.class).single());
    }
}
