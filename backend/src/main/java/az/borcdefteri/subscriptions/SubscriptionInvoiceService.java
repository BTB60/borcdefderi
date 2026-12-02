package az.borcdefteri.subscriptions;

import az.borcdefteri.common.ApiException;
import az.borcdefteri.common.FileResponses;
import az.borcdefteri.common.Money;
import az.borcdefteri.reports.ReportService;
import az.borcdefteri.tenant.TenantService;
import com.lowagie.text.Document;
import com.lowagie.text.Element;
import com.lowagie.text.Font;
import com.lowagie.text.Image;
import com.lowagie.text.PageSize;
import com.lowagie.text.Paragraph;
import com.lowagie.text.Phrase;
import com.lowagie.text.pdf.BaseFont;
import com.lowagie.text.pdf.PdfPCell;
import com.lowagie.text.pdf.PdfPTable;
import com.lowagie.text.pdf.PdfWriter;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import java.util.UUID;

/**
 * Abunə ödənişinin qəbzi (PDF): for an approved, paid package — the store keeps it for its own bookkeeping.
 * It confirms that HesabPro received the payment; it is not an official tax invoice (e-qaimə).
 */
@RestController
public class SubscriptionInvoiceService {

    private static final Color NAVY = new Color(0x0f, 0x24, 0x47);
    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("dd.MM.yyyy");
    private static final ZoneId BAKU = ZoneId.of("Asia/Baku");

    private final JdbcClient jdbc;
    private final TenantService tenant;

    public SubscriptionInvoiceService(JdbcClient jdbc, TenantService tenant) {
        this.jdbc = jdbc;
        this.tenant = tenant;
    }

    @GetMapping("/api/subscriptions/{id}/invoice")
    public ResponseEntity<byte[]> forStore(@PathVariable UUID id) {
        UUID store = tenant.requireMember().storeId();
        Row row = load(id);
        if (!row.storeId().equals(store)) throw ApiException.notFound("Qəbz tapılmadı");
        return pdf(row);
    }

    @GetMapping("/api/admin/subscriptions/{id}/invoice")
    public ResponseEntity<byte[]> forAdmin(@PathVariable UUID id) {
        tenant.requirePlatformAdmin();
        return pdf(load(id));
    }

    record Row(UUID id, UUID storeId, String storeName, String storePhone, String storeAddress, String ownerName,
               String ownerEmail, String planName, String periodCode, Integer months, Integer days, LocalDate start,
               LocalDate end, BigDecimal amount, BigDecimal discount, String promo, String method, LocalDate paidOn,
               OffsetDateTime approvedAt, String status, boolean trial) {}

    private Row load(UUID id) {
        Row r = jdbc.sql("""
                SELECT s.id, s.store_id, st.name AS store_name, st.phone AS store_phone, st.address AS store_address,
                       ow.full_name AS owner_name, ow.email AS owner_email, p.name AS plan_name,
                       s.period_code, s.period_months, s.period_days, s.start_date, s.end_date, s.amount, s.discount,
                       pc.code AS promo, s.payment_method, s.payment_date, s.reviewed_at, s.status, s.trial
                FROM subscriptions s
                JOIN subscription_plans p ON p.id = s.plan_id
                JOIN stores st ON st.id = s.store_id
                LEFT JOIN promo_codes pc ON pc.id = s.promo_code_id
                LEFT JOIN LATERAL (SELECT u.full_name, u.email FROM store_members m JOIN users u ON u.id = m.user_id
                                   WHERE m.store_id = s.store_id AND m.role = 'STORE_OWNER' ORDER BY m.created_at LIMIT 1) ow ON TRUE
                WHERE s.id = :id
                """).param("id", id).query((rs, n) -> new Row(rs.getObject("id", UUID.class), rs.getObject("store_id", UUID.class),
                        rs.getString("store_name"), rs.getString("store_phone"), rs.getString("store_address"),
                        rs.getString("owner_name"), rs.getString("owner_email"), rs.getString("plan_name"),
                        rs.getString("period_code"), (Integer) rs.getObject("period_months"), (Integer) rs.getObject("period_days"),
                        rs.getObject("start_date", LocalDate.class), rs.getObject("end_date", LocalDate.class),
                        Money.of(rs.getBigDecimal("amount")), Money.of(rs.getBigDecimal("discount")), rs.getString("promo"),
                        rs.getString("payment_method"), rs.getObject("payment_date", LocalDate.class),
                        rs.getObject("reviewed_at", OffsetDateTime.class), rs.getString("status"), rs.getBoolean("trial")))
                .optional().orElseThrow(() -> ApiException.notFound("Qəbz tapılmadı"));
        if (!("ACTIVE".equals(r.status()) || "EXPIRED".equals(r.status())) || r.trial()) {
            throw ApiException.notFound("Qəbz yalnız təsdiqlənmiş ödəniş üçün var");
        }
        return r;
    }

    /** HP-2026-1A2B3C4D: year of approval and the start of the payment's id. */
    static String number(Row r) {
        int year = r.approvedAt() != null ? r.approvedAt().atZoneSameInstant(BAKU).getYear() : r.start().getYear();
        return "HP-" + year + "-" + r.id().toString().substring(0, 8).toUpperCase(Locale.ROOT);
    }

    private ResponseEntity<byte[]> pdf(Row r) {
        try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            Document doc = new Document(PageSize.A5, 32, 32, 32, 32);
            PdfWriter.getInstance(doc, out);
            doc.open();
            BaseFont base = ReportService.baseFont(false);
            BaseFont bold = ReportService.baseFont(true);
            Font title = new Font(bold, 15, Font.NORMAL, NAVY);
            Font label = new Font(base, 8, Font.NORMAL, Color.GRAY);
            Font text = new Font(base, 9.5f, Font.NORMAL, Color.BLACK);
            Font strong = new Font(bold, 9.5f, Font.NORMAL, NAVY);
            Font total = new Font(bold, 13, Font.NORMAL, NAVY);
            Font note = new Font(base, 7.5f, Font.NORMAL, Color.DARK_GRAY);

            try {
                Image logo = Image.getInstance(new ClassPathResource("branding/logo.png").getContentAsByteArray());
                logo.scaleToFit(110, 44);
                doc.add(logo);
            } catch (Exception ignored) {
                doc.add(new Paragraph("HesabPro", title));
            }
            Paragraph head = new Paragraph("Ödəniş qəbzi — abunəlik", title);
            head.setSpacingBefore(8);
            doc.add(head);
            String number = number(r);
            LocalDate issued = r.approvedAt() != null ? r.approvedAt().atZoneSameInstant(BAKU).toLocalDate() : r.start();
            doc.add(new Paragraph("№ " + number + " · " + DAY.format(issued), label));

            PdfPTable parties = new PdfPTable(2);
            parties.setWidthPercentage(100);
            parties.setSpacingBefore(12);
            parties.addCell(block("Xidmət göstərən", "HesabPro\nhesabpro.cloud", label, text));
            StringBuilder buyer = new StringBuilder(nz(r.storeName()));
            if (r.ownerName() != null) buyer.append("\n").append(r.ownerName());
            if (r.storePhone() != null) buyer.append("\n").append(r.storePhone());
            if (r.storeAddress() != null) buyer.append("\n").append(r.storeAddress());
            parties.addCell(block("Ödəyən mağaza", buyer.toString(), label, text));
            doc.add(parties);

            PdfPTable lines = new PdfPTable(new float[]{2.2f, 1f});
            lines.setWidthPercentage(100);
            lines.setSpacingBefore(14);
            line(lines, "Paket", nz(r.planName()), label, strong);
            line(lines, "Müddət", SubscriptionService.periodLabel(r.periodCode(), r.months(), r.days()), label, text);
            if (r.start() != null) line(lines, "Dövr", DAY.format(r.start()) + " – " + DAY.format(r.end()), label, text);
            if (r.discount() != null && r.discount().signum() > 0) {
                line(lines, "Endirim" + (r.promo() != null ? " (" + r.promo() + ")" : ""), "−" + money(r.discount()), label, text);
            }
            if (r.method() != null) line(lines, "Ödəniş üsulu", method(r.method()), label, text);
            if (r.paidOn() != null) line(lines, "Ödəniş tarixi", DAY.format(r.paidOn()), label, text);
            line(lines, "Ödənilib", money(r.amount()), label, total);
            doc.add(lines);

            Paragraph foot = new Paragraph("Bu sənəd ödənişin HesabPro tərəfindən qəbul edildiyini təsdiq edir. "
                    + "Rəsmi vergi sənədi (e-qaimə) deyil.", note);
            foot.setSpacingBefore(18);
            doc.add(foot);
            doc.close();
            return FileResponses.attachment(out.toByteArray(), "application/pdf", "qebz-" + number + ".pdf");
        } catch (ApiException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalStateException("Qəbz hazırlanmadı", e);
        }
    }

    private static PdfPCell block(String caption, String body, Font label, Font text) {
        PdfPCell c = new PdfPCell();
        c.setBorder(0);
        c.setPaddingRight(8);
        c.addElement(new Paragraph(caption, label));
        c.addElement(new Paragraph(body, text));
        return c;
    }

    private static void line(PdfPTable t, String caption, String value, Font label, Font valueFont) {
        PdfPCell a = new PdfPCell(new Phrase(caption, label));
        PdfPCell b = new PdfPCell(new Phrase(value, valueFont));
        for (PdfPCell c : new PdfPCell[]{a, b}) {
            c.setBorder(PdfPCell.BOTTOM);
            c.setBorderColor(new Color(0xe2, 0xe8, 0xf0));
            c.setPaddingTop(5);
            c.setPaddingBottom(6);
        }
        b.setHorizontalAlignment(Element.ALIGN_RIGHT);
        t.addCell(a);
        t.addCell(b);
    }

    private static String money(BigDecimal v) {
        return String.format(Locale.ROOT, "%.2f AZN", v);
    }

    private static String method(String m) {
        return switch (m) {
            case "M10" -> "M10";
            case "CARD" -> "Bank kartı";
            default -> m;
        };
    }

    private static String nz(String s) {
        return s == null ? "" : s;
    }
}
