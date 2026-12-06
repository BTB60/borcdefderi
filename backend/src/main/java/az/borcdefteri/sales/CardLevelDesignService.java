package az.borcdefteri.sales;

import az.borcdefteri.audit.AuditService;
import az.borcdefteri.common.ApiException;
import az.borcdefteri.subscriptions.ReceiptStorage;
import az.borcdefteri.tenant.CurrentMember;
import az.borcdefteri.tenant.TenantService;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.rendering.ImageType;
import org.apache.pdfbox.rendering.PDFRenderer;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageInputStream;
import javax.imageio.stream.ImageOutputStream;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.*;

/**
 * Bonus kartının səviyyəyə görə dizaynı və mağazanın öz dizaynları.
 * <ul>
 *   <li>The owner uploads a card front made in CorelDRAW, Illustrator, Canva...: PNG, JPG or PDF (SVG is turned into
 *   PNG in the browser). ID-1 card, 85.6 × 54 mm, landscape, at 300 dpi: 1011 × 638 px, or with 3 mm bleed on every
 *   side 91.6 × 60 mm = 1082 × 709 px. The proportions and the resolution are checked; the bleed is cut off for the
 *   apps and the original is kept for the print shop.</li>
 *   <li>For every bonus level (BonusRulesService tiers) the owner picks a look: one of these pictures and / or other
 *   colours and title. Once a customer reaches the level, their card shows that look in HesabPro Kart, in the web
 *   kabinet and on the printed card; below every level (or a level without a look) the store's own design stays.</li>
 * </ul>
 * Levels are matched by name: a renamed level needs its look picked again.
 */
@RestController
public class CardLevelDesignService {

    public record Artwork(UUID id, String name, String originalType, String originalName, int widthPx, int heightPx,
                          boolean bleed, int dpi, OffsetDateTime createdAt) {}

    /** The look of one level; every field is optional (null = the store's own design for that part). */
    public record LevelDesign(UUID artworkId,
                              @Pattern(regexp = COLOR, message = "Rəng #RRGGBB olmalıdır") String color1,
                              @Pattern(regexp = COLOR, message = "Rəng #RRGGBB olmalıdır") String color2,
                              @Pattern(regexp = COLOR, message = "Rəng #RRGGBB olmalıdır") String textColor,
                              @Size(max = 30, message = "Başlıq ən çox 30 simvol") String title,
                              /** The picture already has the store's name and logo: the card draws only the holder, balance and barcode. */
                              Boolean plain) {}

    public record Levels(List<BonusRulesService.Tier> tiers, Map<String, LevelDesign> designs, List<Artwork> artworks) {}

    static final String COLOR = "^#[0-9a-fA-F]{6}$";
    static final int MAX_ARTWORKS = 20;
    /** ID-1 card and the same with 3 mm bleed on every side. */
    static final double CARD_W = 85.6, CARD_H = 54.0, BLEED = 3.0;
    static final double TRIM_RATIO = CARD_W / CARD_H, BLEED_RATIO = (CARD_W + 2 * BLEED) / (CARD_H + 2 * BLEED);
    /** 300 dpi: 1011 × 638 px (bleed: 1082 × 709 px); a few pixels less is still accepted. */
    static final int MIN_W = 1000, MIN_W_BLEED = 1070, MAX_SIDE = 6000, APP_W = 1011;
    static final String SIZE_HINT = "1011×638 px (85.6×54 mm, 300 dpi) və ya 3 mm bleed ilə 1082×709 px (91.6×60 mm)";

    private final JdbcClient jdbc;
    private final TenantService tenant;
    private final AuditService audit;
    private final ReceiptStorage files;
    private final BonusRulesService rules;
    private final ObjectMapper json;

    public CardLevelDesignService(JdbcClient jdbc, TenantService tenant, AuditService audit, ReceiptStorage files,
                                  BonusRulesService rules, ObjectMapper json) {
        this.jdbc = jdbc;
        this.tenant = tenant;
        this.audit = audit;
        this.files = files;
        this.rules = rules;
        this.json = json;
    }

    private CurrentMember requireEdit() {
        CurrentMember m = tenant.requireBusinessMember();
        if (!m.isOwner() && !m.has("TILL_SETTINGS")) {
            throw ApiException.forbidden("PERMISSION_DENIED", "Kart dizaynını yalnız mağaza sahibi və ya kassa parametrləri icazəsi olan dəyişə bilər");
        }
        return m;
    }

    // ---------- the owner's page ----------

    @GetMapping("/api/card-studio/levels")
    public Levels levels() {
        CurrentMember m = tenant.requireBusinessMember();
        return view(m.storeId());
    }

    /** Replaces every level's look; a level left out goes back to the store's own design. */
    @PutMapping("/api/card-studio/levels")
    @Transactional
    public Levels saveLevels(@RequestBody Map<String, LevelDesign> body) {
        CurrentMember m = requireEdit();
        Set<String> tiers = new HashSet<>();
        for (BonusRulesService.Tier t : rules.rulesTiers(m.storeId())) tiers.add(t.name());
        Map<String, LevelDesign> clean = new LinkedHashMap<>();
        for (Map.Entry<String, LevelDesign> e : (body == null ? Map.<String, LevelDesign>of() : body).entrySet()) {
            if (!tiers.contains(e.getKey())) {
                throw ApiException.badRequest("UNKNOWN_LEVEL", "\"" + e.getKey() + "\" adlı bonus səviyyəsi yoxdur");
            }
            LevelDesign d = e.getValue();
            if (d == null) continue;
            validate(d);
            if (d.artworkId() != null && !artworkExists(m.storeId(), d.artworkId())) {
                throw ApiException.badRequest("UNKNOWN_ARTWORK", "Seçilən dizayn tapılmadı");
            }
            if (isEmpty(d)) continue;
            String title = d.title() == null || d.title().isBlank() ? null : d.title().trim();
            clean.put(e.getKey(), new LevelDesign(d.artworkId(), d.color1(), d.color2(), d.textColor(), title,
                    Boolean.TRUE.equals(d.plain()) ? Boolean.TRUE : null));
        }
        write(m.storeId(), clean);
        audit.log(m.storeId(), m.userId(), "CARD_LEVEL_DESIGNS_SAVED", "STORE", m.storeId().toString(),
                clean.isEmpty() ? "Səviyyə dizaynları sıfırlandı" : String.join(", ", clean.keySet()));
        return view(m.storeId());
    }

    @GetMapping("/api/card-studio/artworks")
    public List<Artwork> artworks() {
        CurrentMember m = tenant.requireBusinessMember();
        return artworks(m.storeId());
    }

    @PostMapping(value = "/api/card-studio/artworks", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Artwork upload(@RequestParam("file") MultipartFile file, @RequestParam(value = "name", required = false) String name) {
        CurrentMember m = requireEdit();
        long count = jdbc.sql("SELECT COUNT(*) FROM card_artworks WHERE store_id = :s").param("s", m.storeId()).query(Long.class).single();
        if (count >= MAX_ARTWORKS) {
            throw ApiException.conflict("ARTWORK_LIMIT", "Ən çox " + MAX_ARTWORKS + " dizayn yükləmək olar. Köhnələrini silin");
        }
        ReceiptStorage.Stored stored;
        try {
            stored = files.store(file);
        } catch (ApiException e) {
            throw switch (e.getCode()) {
                case "RECEIPT_REQUIRED" -> ApiException.badRequest("FILE_REQUIRED", "Dizayn faylını seçin");
                case "INVALID_FILE_TYPE" -> ApiException.badRequest("INVALID_FILE_TYPE",
                        "Yalnız PNG, JPG, PDF və ya SVG dizayn faylı qəbul olunur (CorelDRAW: Fayl → İxrac → PNG və ya PDF). .cdr faylı birbaşa oxunmur");
                default -> e;
            };
        }
        Prepared p = prepare(stored.content(), stored.contentType());
        UUID id = UUID.randomUUID();
        String title = name == null || name.isBlank() ? baseName(stored.originalName()) : name.trim();
        if (title.length() > 80) title = title.substring(0, 80);
        jdbc.sql("""
                INSERT INTO card_artworks (id, store_id, name, original, original_type, original_name, card, card_type,
                                           width_px, height_px, bleed, created_by)
                VALUES (:id, :s, :n, :o, :ot, :on, :c, 'image/jpeg', :w, :h, :b, :by)""")
                .param("id", id).param("s", m.storeId()).param("n", title).param("o", stored.content())
                .param("ot", stored.contentType()).param("on", stored.originalName()).param("c", p.card())
                .param("w", p.width()).param("h", p.height()).param("b", p.bleed()).param("by", m.userId()).update();
        audit.log(m.storeId(), m.userId(), "CARD_ARTWORK_UPLOADED", "CARD_ARTWORK", id.toString(), title);
        return artworks(m.storeId()).stream().filter(a -> a.id().equals(id)).findFirst().orElseThrow();
    }

    /** Deletes the picture; the levels that used it go back to the store's own design for the background. */
    @DeleteMapping("/api/card-studio/artworks/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void deleteArtwork(@PathVariable UUID id) {
        CurrentMember m = requireEdit();
        String name = jdbc.sql("SELECT name FROM card_artworks WHERE id = :id AND store_id = :s").param("id", id).param("s", m.storeId())
                .query(String.class).optional().orElseThrow(() -> ApiException.notFound("Dizayn tapılmadı"));
        Map<String, LevelDesign> designs = read(m.storeId());
        Map<String, LevelDesign> next = new LinkedHashMap<>();
        designs.forEach((k, d) -> {
            LevelDesign nd = id.equals(d.artworkId()) ? new LevelDesign(null, d.color1(), d.color2(), d.textColor(), d.title(), null) : d;
            if (!isEmpty(nd)) next.put(k, nd);
        });
        write(m.storeId(), next);
        jdbc.sql("DELETE FROM card_artworks WHERE id = :id AND store_id = :s").param("id", id).param("s", m.storeId()).update();
        audit.log(m.storeId(), m.userId(), "CARD_ARTWORK_DELETED", "CARD_ARTWORK", id.toString(), name);
    }

    /** The file as it was uploaded (PDF / PNG / JPG with bleed), for the print shop. */
    @GetMapping("/api/card-studio/artworks/{id}/original")
    public ResponseEntity<byte[]> original(@PathVariable UUID id) {
        CurrentMember m = tenant.requireBusinessMember();
        record F(byte[] bytes, String type, String name) {}
        F f = jdbc.sql("SELECT original, original_type, name FROM card_artworks WHERE id = :id AND store_id = :s")
                .param("id", id).param("s", m.storeId())
                .query((rs, n) -> new F(rs.getBytes("original"), rs.getString("original_type"), rs.getString("name"))).optional()
                .orElseThrow(() -> ApiException.notFound("Dizayn tapılmadı"));
        String ext = switch (f.type()) {
            case "application/pdf" -> ".pdf";
            case "image/jpeg" -> ".jpg";
            default -> ".png";
        };
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(f.type()))
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment()
                        .filename(f.name().replaceAll("[^\\p{L}\\p{N} ._-]", "_") + ext, StandardCharsets.UTF_8).build().toString())
                .header("X-Content-Type-Options", "nosniff").body(f.bytes());
    }

    /**
     * The card front (bleed cut off) for the apps and the printed card. Public by its random id, like the promo
     * pictures: a card design is shown to every holder anyway. A picture never changes (a new upload is a new id).
     */
    @GetMapping("/api/public/card-artworks/{id}")
    public ResponseEntity<byte[]> picture(@PathVariable UUID id) {
        record Img(byte[] bytes, String type) {}
        Img img = jdbc.sql("SELECT card, card_type FROM card_artworks WHERE id = :id").param("id", id)
                .query((rs, n) -> new Img(rs.getBytes("card"), rs.getString("card_type"))).optional()
                .orElseThrow(() -> ApiException.notFound("Şəkil tapılmadı"));
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(img.type()))
                .cacheControl(CacheControl.maxAge(Duration.ofDays(30)).cachePublic().immutable())
                .header("X-Content-Type-Options", "nosniff").body(img.bytes());
    }

    // ---------- what a card shows ----------

    /** The store's design for a customer's card: the base design with the look of the level the customer is in. */
    public JsonNode designForCustomer(UUID storeId, UUID customerId, JsonNode base) {
        BonusRulesService.Tier tier = rules.tierFor(storeId, customerId);
        return designFor(storeId, tier == null ? null : tier.name(), base);
    }

    /**
     * The base design (stores.print_design.card, may be null) with the level's look on top. A picture comes as
     * "artwork": the path of its public URL on the API, which the apps draw over the whole card instead of the
     * background picture; "plain" hides the store's name, the title and the logo (the picture has its own).
     */
    public JsonNode designFor(UUID storeId, String tierName, JsonNode base) {
        if (tierName == null) return base;
        LevelDesign d = read(storeId).get(tierName);
        if (d == null) return base;
        ObjectNode out = base != null && base.isObject() ? ((ObjectNode) base).deepCopy() : json.createObjectNode();
        if (d.color1() != null) out.put("color1", d.color1());
        if (d.color2() != null) out.put("color2", d.color2());
        if (d.textColor() != null) out.put("textColor", d.textColor());
        if (d.title() != null) out.put("title", d.title());
        if (d.artworkId() != null && artworkExists(storeId, d.artworkId())) {
            out.remove("backgroundImage");
            out.put("artwork", "/api/public/card-artworks/" + d.artworkId());
            out.put("shade", 0);
            if (Boolean.TRUE.equals(d.plain())) {
                out.put("plain", true);
                out.put("showStore", false);
                out.remove("logo");
            }
        }
        out.put("level", tierName);
        return out;
    }

    /** The store's own card design (Bonus kartları → Kart dizaynı); null when it never set one. */
    public JsonNode baseDesign(UUID storeId) {
        String raw = jdbc.sql("SELECT print_design -> 'card' FROM stores WHERE id = :s").param("s", storeId)
                .query(String.class).optional().orElse(null);
        if (raw == null) return null;
        try {
            return json.readTree(raw);
        } catch (JsonProcessingException e) {
            return null;
        }
    }

    // ---------- the picture ----------

    record Prepared(byte[] card, int width, int height, boolean bleed) {}

    /** Checks a PNG / JPG / PDF card front and makes the app picture (bleed cut off, at most 1011 px wide, JPEG). */
    static Prepared prepare(byte[] bytes, String type) {
        BufferedImage img = "application/pdf".equals(type) ? renderPdf(bytes) : readImage(bytes);
        int w = img.getWidth(), h = img.getHeight();
        boolean bleed = checkSize(w, h);
        int x0 = 0, y0 = 0, cw = w, ch = h;
        if (bleed) {
            x0 = (int) Math.round(w * BLEED / (CARD_W + 2 * BLEED));
            y0 = (int) Math.round(h * BLEED / (CARD_H + 2 * BLEED));
            cw = w - 2 * x0;
            ch = h - 2 * y0;
        }
        int tw = Math.min(cw, APP_W), th = (int) Math.round((double) ch * tw / cw);
        BufferedImage out = new BufferedImage(tw, th, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = out.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
        g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, tw, th);
        g.drawImage(img, 0, 0, tw, th, x0, y0, x0 + cw, y0 + ch, null);
        g.dispose();
        return new Prepared(jpeg(out), w, h, bleed);
    }

    /** True when the picture has the 3 mm bleed; throws when it is not a landscape ID-1 card at about 300 dpi. */
    public static boolean checkSize(int w, int h) {
        if (h > w) {
            throw ApiException.badRequest("ARTWORK_PORTRAIT", "Kart üfüqi olmalıdır (en hündürlükdən böyük). Dizaynı 90° döndərib ixrac edin: " + SIZE_HINT);
        }
        double r = (double) w / h;
        double toTrim = Math.abs(r / TRIM_RATIO - 1), toBleed = Math.abs(r / BLEED_RATIO - 1);
        if (Math.min(toTrim, toBleed) > 0.015) {
            throw ApiException.badRequest("ARTWORK_RATIO", "Ölçü kart ölçüsünə uyğun deyil (" + w + "×" + h + " px). Lazımdır: " + SIZE_HINT);
        }
        boolean bleed = toBleed < toTrim;
        if (w < (bleed ? MIN_W_BLEED : MIN_W)) {
            throw ApiException.badRequest("ARTWORK_TOO_SMALL", "Şəkil çap üçün çox kiçikdir (" + w + "×" + h + " px, ~"
                    + dpi(w, bleed) + " dpi). 300 dpi lazımdır: " + SIZE_HINT);
        }
        return bleed;
    }

    static int dpi(int w, boolean bleed) {
        return (int) Math.round(w / ((bleed ? CARD_W + 2 * BLEED : CARD_W) / 25.4));
    }

    private static BufferedImage readImage(byte[] bytes) {
        try (ImageInputStream in = ImageIO.createImageInputStream(new ByteArrayInputStream(bytes))) {
            Iterator<ImageReader> it = in == null ? Collections.emptyIterator() : ImageIO.getImageReaders(in);
            if (!it.hasNext()) throw ApiException.badRequest("INVALID_IMAGE", "Şəkil oxunmadı");
            ImageReader r = it.next();
            try {
                r.setInput(in, true, true);
                int w = r.getWidth(0), h = r.getHeight(0);
                if (w > MAX_SIDE || h > MAX_SIDE) {
                    throw ApiException.badRequest("ARTWORK_TOO_BIG", "Şəkil çox böyükdür (" + w + "×" + h + " px). Lazımdır: " + SIZE_HINT);
                }
                return r.read(0);
            } finally {
                r.dispose();
            }
        } catch (ApiException e) {
            throw e;
        } catch (IOException | RuntimeException e) {
            // ImageIO reads no CMYK JPEG, which CorelDRAW makes when the document is in CMYK
            throw ApiException.badRequest("INVALID_IMAGE", "Şəkil oxunmadı. JPG CMYK rejimindədirsə, RGB ilə ixrac edin və ya PNG / PDF seçin");
        }
    }

    /** The first page of the PDF at 300 dpi (CorelDRAW: Fayl → PDF kimi dərc et; page = the card, with or without bleed). */
    private static BufferedImage renderPdf(byte[] bytes) {
        try (PDDocument doc = Loader.loadPDF(bytes)) {
            if (doc.getNumberOfPages() < 1) throw ApiException.badRequest("INVALID_PDF", "PDF boşdur");
            PDPage page = doc.getPage(0);
            PDRectangle box = page.getCropBox();
            double wmm = box.getWidth() / 72.0 * 25.4, hmm = box.getHeight() / 72.0 * 25.4;
            if (wmm > 150 || hmm > 150 || wmm < 20 || hmm < 20) {
                throw ApiException.badRequest("ARTWORK_RATIO", String.format(Locale.ROOT,
                        "PDF səhifəsi kart ölçüsündə deyil (%.1f×%.1f mm). Səhifə ölçüsü 85.6×54 mm və ya bleed ilə 91.6×60 mm olmalıdır", wmm, hmm));
            }
            return new PDFRenderer(doc).renderImageWithDPI(0, 300, ImageType.RGB);
        } catch (ApiException e) {
            throw e;
        } catch (IOException | RuntimeException e) {
            throw ApiException.badRequest("INVALID_PDF", "PDF oxunmadı (şifrəli və ya zədəli ola bilər)");
        }
    }

    private static byte[] jpeg(BufferedImage img) {
        ImageWriter w = ImageIO.getImageWritersByFormatName("jpeg").next();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (ImageOutputStream ios = ImageIO.createImageOutputStream(out)) {
            w.setOutput(ios);
            ImageWriteParam p = w.getDefaultWriteParam();
            p.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
            p.setCompressionQuality(0.9f);
            w.write(null, new IIOImage(img, null, null), p);
        } catch (IOException e) {
            throw new IllegalStateException(e);
        } finally {
            w.dispose();
        }
        return out.toByteArray();
    }

    // ---------- storage ----------

    private Levels view(UUID storeId) {
        List<BonusRulesService.Tier> tiers = rules.rulesTiers(storeId);
        Map<String, LevelDesign> all = read(storeId), shown = new LinkedHashMap<>();
        for (BonusRulesService.Tier t : tiers) if (all.containsKey(t.name())) shown.put(t.name(), all.get(t.name()));
        return new Levels(tiers, shown, artworks(storeId));
    }

    private List<Artwork> artworks(UUID storeId) {
        return jdbc.sql("""
                SELECT id, name, original_type, original_name, width_px, height_px, bleed, created_at
                FROM card_artworks WHERE store_id = :s ORDER BY created_at DESC""").param("s", storeId)
                .query((rs, n) -> new Artwork(rs.getObject("id", UUID.class), rs.getString("name"), rs.getString("original_type"),
                        rs.getString("original_name"), rs.getInt("width_px"), rs.getInt("height_px"), rs.getBoolean("bleed"),
                        dpi(rs.getInt("width_px"), rs.getBoolean("bleed")), rs.getObject("created_at", OffsetDateTime.class))).list();
    }

    private boolean artworkExists(UUID storeId, UUID id) {
        return jdbc.sql("SELECT COUNT(*) FROM card_artworks WHERE id = :id AND store_id = :s").param("id", id).param("s", storeId)
                .query(Long.class).single() > 0;
    }

    private Map<String, LevelDesign> read(UUID storeId) {
        String raw = jdbc.sql("SELECT card_level_designs::text FROM stores WHERE id = :s").param("s", storeId)
                .query(String.class).optional().orElse(null);
        if (raw == null || raw.isBlank()) return Map.of();
        try {
            Map<String, LevelDesign> m = json.readValue(raw, new TypeReference<LinkedHashMap<String, LevelDesign>>() {});
            return m == null ? Map.of() : m;
        } catch (JsonProcessingException e) {
            return Map.of();
        }
    }

    private void write(UUID storeId, Map<String, LevelDesign> designs) {
        String text;
        try {
            text = designs.isEmpty() ? null : json.writeValueAsString(designs);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
        jdbc.sql("UPDATE stores SET card_level_designs = CAST(:d AS jsonb) WHERE id = :s").param("d", text).param("s", storeId).update();
    }

    private static void validate(LevelDesign d) {
        for (String c : new String[]{d.color1(), d.color2(), d.textColor()}) {
            if (c != null && !c.matches(COLOR)) throw ApiException.badRequest("INVALID_COLOR", "Rəng #RRGGBB olmalıdır");
        }
        if (d.title() != null && d.title().trim().length() > 30) throw ApiException.badRequest("INVALID_TITLE", "Başlıq ən çox 30 simvol");
    }

    private static boolean isEmpty(LevelDesign d) {
        return d.artworkId() == null && d.color1() == null && d.color2() == null && d.textColor() == null
                && (d.title() == null || d.title().isBlank());
    }

    private static String baseName(String original) {
        if (original == null || original.isBlank()) return "Kart dizaynı";
        int dot = original.lastIndexOf('.');
        String s = (dot > 0 ? original.substring(0, dot) : original).trim();
        return s.isEmpty() ? "Kart dizaynı" : s;
    }
}
