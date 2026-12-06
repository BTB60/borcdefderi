package az.borcdefteri;

import az.borcdefteri.common.ApiException;
import az.borcdefteri.config.JwtService;
import com.fasterxml.jackson.databind.JsonNode;
import com.lowagie.text.Document;
import com.lowagie.text.Rectangle;
import com.lowagie.text.pdf.PdfWriter;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** Bonus kart: a look per bonus level and the store's own uploaded card designs (size and type checked). */
class CardLevelDesignTest extends IntegrationTestBase {

    @Autowired JwtService jwt;

    private static byte[] png(int w, int h) throws Exception {
        BufferedImage img = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        g.setColor(Color.RED);         // the bleed
        g.fillRect(0, 0, w, h);
        g.setColor(new Color(20, 40, 160));
        int bx = (int) Math.round(w * 3 / 91.6), by = (int) Math.round(h * 3 / 60.0);
        g.fillRect(bx, by, w - 2 * bx, h - 2 * by);
        g.dispose();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(img, "png", out);
        return out.toByteArray();
    }

    /** A one-page PDF of the given size in mm (what CorelDRAW's "PDF kimi dərc et" makes). */
    private static byte[] pdf(float wmm, float hmm) throws Exception {
        float mm = 72f / 25.4f;
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        Document doc = new Document(new Rectangle(wmm * mm, hmm * mm), 0, 0, 0, 0);
        PdfWriter writer = PdfWriter.getInstance(doc, out);
        doc.open();
        writer.getDirectContent().setColorFill(new Color(200, 160, 20));
        writer.getDirectContent().rectangle(0, 0, wmm * mm, hmm * mm);
        writer.getDirectContent().fill();
        doc.close();
        return out.toByteArray();
    }

    private ResultActions upload(String token, String name, String type, byte[] bytes) throws Exception {
        return mvc.perform(multipart("/api/card-studio/artworks").file(new MockMultipartFile("file", name, type, bytes))
                .param("name", name).header("Authorization", "Bearer " + token));
    }

    @Test
    void theCardSizeIsChecked() {
        assertThat(az.borcdefteri.sales.CardLevelDesignService.checkSize(1011, 638)).isFalse();
        assertThat(az.borcdefteri.sales.CardLevelDesignService.checkSize(1082, 709)).isTrue();
        assertThat(az.borcdefteri.sales.CardLevelDesignService.checkSize(2022, 1276)).isFalse(); // 600 dpi
        assertThatThrownBy(() -> az.borcdefteri.sales.CardLevelDesignService.checkSize(856, 540)).isInstanceOf(ApiException.class)
                .hasFieldOrPropertyWithValue("code", "ARTWORK_TOO_SMALL");
        assertThatThrownBy(() -> az.borcdefteri.sales.CardLevelDesignService.checkSize(1200, 1200)).hasFieldOrPropertyWithValue("code", "ARTWORK_RATIO");
        assertThatThrownBy(() -> az.borcdefteri.sales.CardLevelDesignService.checkSize(638, 1011)).hasFieldOrPropertyWithValue("code", "ARTWORK_PORTRAIT");
    }

    @Test
    void uploadedDesignsGoToLevelsAndTheCardFollowsTheLevel() throws Exception {
        String owner = register("Səviyyə Dizayn");
        giveCardCredits(activateSubscription(owner, "SEMI_ANNUAL"), 20);
        String other = register("Başqa Mağaza");
        activateSubscription(other, "SEMI_ANNUAL");
        String product = body(post(owner, "/api/products", new HashMap<>(Map.of("name", "Çay", "purchasePrice", "4.00",
                "salePrice", "10.00", "initialStock", "100"))).andExpect(status().isCreated())).get("id").asText();
        JsonNode card = body(post(owner, "/api/loyalty-cards", Map.of("firstName", "Leyla", "lastName", "Test", "phone", "0507770011",
                "percent", "2", "sendSms", false)).andExpect(status().isCreated()));
        String cardId = card.get("id").asText(), customer = card.get("customerId").asText();
        put(owner, "/api/bonus/rules", new HashMap<>(Map.of("expiryMonths", 0, "birthdayAmount", "0", "maxPayPercent", 100,
                "referralAmount", "0", "stampGoal", 0, "signupEnabled", false,
                "tiers", List.of(Map.of("name", "Gümüş", "min", "20", "percent", "3"), Map.of("name", "Qızıl", "min", "500", "percent", "5")))))
                .andExpect(status().isOk());

        // type and size are checked
        upload(owner, "kart.txt", "text/plain", "salam".getBytes()).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("INVALID_FILE_TYPE"));
        upload(owner, "kicik.png", "image/png", png(500, 316)).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("ARTWORK_TOO_SMALL"));
        upload(owner, "kvadrat.png", "image/png", png(1200, 1200)).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("ARTWORK_RATIO"));
        upload(owner, "a4.pdf", "application/pdf", pdf(210, 297)).andExpect(status().isBadRequest());

        // PNG with 3 mm bleed (CorelDRAW export at 300 dpi) and a PDF the size of the card
        JsonNode silver = body(upload(owner, "Gümüş kart", "image/png", png(1082, 709)).andExpect(status().isCreated()));
        assertThat(silver.get("bleed").asBoolean()).isTrue();
        assertThat(silver.get("dpi").asInt()).isEqualTo(300);
        JsonNode gold = body(upload(owner, "Qızıl kart", "application/pdf", pdf(85.6f, 54f)).andExpect(status().isCreated()));
        assertThat(gold.get("bleed").asBoolean()).isFalse();
        assertThat(gold.get("widthPx").asInt()).isBetween(1009, 1013);
        get(owner, "/api/card-studio/artworks").andExpect(jsonPath("$.length()").value(2));
        get(other, "/api/card-studio/artworks").andExpect(jsonPath("$.length()").value(0));

        // the app picture: bleed cut off, 1011 px wide, the red edge gone
        byte[] pic = mvc.perform(MockMvcRequestBuilders.get("/api/public/card-artworks/" + silver.get("id").asText()))
                .andExpect(status().isOk()).andExpect(content().contentType("image/jpeg")).andReturn().getResponse().getContentAsByteArray();
        BufferedImage shown = ImageIO.read(new ByteArrayInputStream(pic));
        assertThat(shown.getWidth()).isLessThanOrEqualTo(1011);
        Color corner = new Color(shown.getRGB(2, 2));
        assertThat(corner.getBlue()).isGreaterThan(corner.getRed());
        mvc.perform(MockMvcRequestBuilders.get("/api/card-studio/artworks/" + gold.get("id").asText() + "/original")
                .header("Authorization", "Bearer " + owner)).andExpect(status().isOk()).andExpect(content().contentType("application/pdf"));
        mvc.perform(MockMvcRequestBuilders.get("/api/card-studio/artworks/" + gold.get("id").asText() + "/original")
                .header("Authorization", "Bearer " + other)).andExpect(status().isNotFound());

        // a look per level; only the store's own levels and pictures
        put(owner, "/api/card-studio/levels", Map.of("Platin", Map.of("color1", "#000000"))).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("UNKNOWN_LEVEL"));
        put(other, "/api/card-studio/levels", Map.of()).andExpect(status().isOk());
        put(owner, "/api/card-studio/levels", Map.of("Gümüş", Map.of("color1", "red"))).andExpect(status().isBadRequest());
        put(owner, "/api/card-studio/levels", Map.of("Gümüş", Map.of("artworkId", UUID.randomUUID().toString())))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").value("UNKNOWN_ARTWORK"));
        JsonNode levels = body(put(owner, "/api/card-studio/levels", Map.of(
                "Gümüş", Map.of("artworkId", silver.get("id").asText(), "plain", true, "textColor", "#111111"),
                "Qızıl", Map.of("artworkId", gold.get("id").asText(), "title", "GOLD"))).andExpect(status().isOk()));
        assertThat(levels.get("tiers").size()).isEqualTo(2);
        assertThat(levels.get("designs").get("Gümüş").get("plain").asBoolean()).isTrue();

        // below every level: the store's own design
        JsonNode detail = body(get(owner, "/api/loyalty-cards/" + cardId));
        assertThat(!detail.hasNonNull("design") || !detail.get("design").has("level")).isTrue();

        // 30 ₼ bought: Gümüş — the card takes the Gümüş look everywhere
        Map<String, Object> sale = new HashMap<>();
        sale.put("items", List.of(Map.of("productId", product, "quantity", "3")));
        sale.put("customerId", customer);
        sale.put("paidCash", "30.00");
        post(owner, "/api/sales", sale).andExpect(status().isCreated());
        JsonNode design = body(get(owner, "/api/loyalty-cards/" + cardId)).get("design");
        assertThat(design.get("level").asText()).isEqualTo("Gümüş");
        assertThat(design.get("artwork").asText()).isEqualTo("/api/public/card-artworks/" + silver.get("id").asText());
        assertThat(design.get("plain").asBoolean()).isTrue();
        assertThat(design.get("textColor").asText()).isEqualTo("#111111");

        String app = jwt.issueCustomer(UUID.randomUUID(), "994507770011");
        JsonNode me = body(mvc.perform(MockMvcRequestBuilders.get("/api/public/customer-app/me").header("Authorization", "Bearer " + app)));
        JsonNode appCard = me.get("cards").get(0);
        assertThat(appCard.get("program").get("tierName").asText()).isEqualTo("Gümüş");
        assertThat(appCard.get("design").get("artwork").asText()).endsWith(silver.get("id").asText());

        // a deleted picture leaves the level with the rest of its look; another store cannot delete it
        mvc.perform(MockMvcRequestBuilders.delete("/api/card-studio/artworks/" + silver.get("id").asText())
                .header("Authorization", "Bearer " + other)).andExpect(status().isNotFound());
        mvc.perform(MockMvcRequestBuilders.delete("/api/card-studio/artworks/" + silver.get("id").asText())
                .header("Authorization", "Bearer " + owner)).andExpect(status().isNoContent());
        design = body(get(owner, "/api/loyalty-cards/" + cardId)).get("design");
        assertThat(design.has("artwork")).isFalse();
        assertThat(design.get("textColor").asText()).isEqualTo("#111111");
        assertThat(body(get(owner, "/api/card-studio/levels")).get("designs").get("Gümüş").hasNonNull("artworkId")).isFalse();
    }
}
