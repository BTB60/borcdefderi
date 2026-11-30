package az.borcdefteri;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;

import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Reklam hekayələri: admin manages, every signed-in user sees only live stories, views and taps are counted. */
class AdStoryTest extends IntegrationTestBase {

    private Map<String, Object> story(String title) {
        Map<String, Object> b = new HashMap<>();
        b.put("title", title);
        b.put("subtitle", "Bu həftə 20% endirim");
        b.put("whatsapp", "+994 50 123 45 67");
        return b;
    }

    private void upload(String admin, String id) throws Exception {
        mvc.perform(multipart("/api/admin/ads/" + id + "/image")
                        .file(new MockMultipartFile("file", "ad.png", "image/png", pngBytes()))
                        .header("Authorization", "Bearer " + admin))
                .andExpect(status().isOk()).andExpect(jsonPath("$.hasImage", is(true)));
    }

    @Test
    void adminPublishesStoresSeeOnlyLiveStories() throws Exception {
        String admin = adminToken();
        String owner = register("Reklam Bir");

        // only the platform admin manages stories
        post(owner, "/api/admin/ads", story("Hack")).andExpect(status().isForbidden());

        JsonNode a = body(post(admin, "/api/admin/ads", story("Vizit kartları -20%")).andExpect(status().isCreated()));
        String id = a.get("id").asText();
        assertEquals("WhatsApp-da yaz", a.get("buttonLabel").asText(), "a WhatsApp-only story gets a default button");
        assertEquals("+994501234567", a.get("whatsapp").asText());
        assertFalse(a.get("live").asBoolean(), "no picture yet: not live");

        // without a picture nobody sees it; with one it is live
        get(owner, "/api/ads").andExpect(jsonPath("$[?(@.id == '" + id + "')]", empty()));
        upload(admin, id);
        get(owner, "/api/ads").andExpect(jsonPath("$[?(@.id == '" + id + "')].title", contains("Vizit kartları -20%")))
                .andExpect(jsonPath("$[?(@.id == '" + id + "')].imageVersion", contains(1)));
        byte[] img = get(owner, "/api/ads/" + id + "/image").andExpect(status().isOk())
                .andReturn().getResponse().getContentAsByteArray();
        assertArrayEquals(pngBytes(), img);

        // views and taps are counted for the admin
        post(owner, "/api/ads/" + id + "/view", Map.of()).andExpect(status().isNoContent());
        post(owner, "/api/ads/" + id + "/view", Map.of()).andExpect(status().isNoContent());
        post(owner, "/api/ads/" + id + "/click", Map.of()).andExpect(status().isNoContent());
        get(admin, "/api/admin/ads").andExpect(jsonPath("$[?(@.id == '" + id + "')].views", contains(2)))
                .andExpect(jsonPath("$[?(@.id == '" + id + "')].clicks", contains(1)));

        // switched off: gone for stores, its picture too, and views are no longer counted
        Map<String, Object> off = story("Vizit kartları -20%");
        off.put("active", false);
        put(admin, "/api/admin/ads/" + id, off).andExpect(status().isOk()).andExpect(jsonPath("$.live", is(false)));
        get(owner, "/api/ads").andExpect(jsonPath("$[?(@.id == '" + id + "')]", empty()));
        get(owner, "/api/ads/" + id + "/image").andExpect(status().isNotFound());
        get(admin, "/api/ads/" + id + "/image").andExpect(status().isOk());

        mvc.perform(delete("/api/admin/ads/" + id).header("Authorization", "Bearer " + admin)).andExpect(status().isNoContent());
        get(admin, "/api/admin/ads").andExpect(jsonPath("$[?(@.id == '" + id + "')]", empty()));
    }

    @Test
    void datesOrderAndValidation() throws Exception {
        String admin = adminToken();
        String owner = register("Reklam İki");

        Map<String, Object> later = story("Gələcək");
        later.put("startsOn", "2099-01-01");
        String future = body(post(admin, "/api/admin/ads", later)).get("id").asText();
        upload(admin, future);
        Map<String, Object> ended = story("Bitib");
        ended.put("endsOn", "2000-01-01");
        String past = body(post(admin, "/api/admin/ads", ended)).get("id").asText();
        upload(admin, past);
        Map<String, Object> first = story("Birinci");
        first.put("sortOrder", -500);
        first.put("linkUrl", "https://premiumreklam.az");
        JsonNode f = body(post(admin, "/api/admin/ads", first));
        assertEquals("Ətraflı", f.get("buttonLabel").asText(), "a story with a link gets the link button");
        upload(admin, f.get("id").asText());

        get(owner, "/api/ads")
                .andExpect(jsonPath("$[?(@.id == '" + future + "')]", empty()))
                .andExpect(jsonPath("$[?(@.id == '" + past + "')]", empty()))
                .andExpect(jsonPath("$[0].title", is("Birinci")));
        post(owner, "/api/ads/" + past + "/view", Map.of()).andExpect(status().isNoContent());
        get(admin, "/api/admin/ads").andExpect(jsonPath("$[?(@.id == '" + past + "')].views", contains(0)));

        Map<String, Object> bad = story("Pis link");
        bad.put("linkUrl", "javascript:alert(1)");
        post(admin, "/api/admin/ads", bad).andExpect(status().isBadRequest()).andExpect(jsonPath("$.error", is("INVALID_LINK")));
        Map<String, Object> badWa = story("Pis nömrə");
        badWa.put("whatsapp", "zəng edin");
        post(admin, "/api/admin/ads", badWa).andExpect(status().isBadRequest()).andExpect(jsonPath("$.error", is("INVALID_WHATSAPP")));
        Map<String, Object> badDates = story("Tarix");
        badDates.put("startsOn", "2030-02-01");
        badDates.put("endsOn", "2030-01-01");
        post(admin, "/api/admin/ads", badDates).andExpect(status().isBadRequest()).andExpect(jsonPath("$.error", is("INVALID_DATES")));
        post(admin, "/api/admin/ads", Map.of("title", " ")).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error", is("INVALID_TITLE")));
    }

    // ----- picture and video uploads -----

    private static byte[] mp4Bytes(int size) {
        byte[] b = new byte[size];
        byte[] head = {0, 0, 0, 0x18, 'f', 't', 'y', 'p', 'i', 's', 'o', 'm', 0, 0, 2, 0};
        System.arraycopy(head, 0, b, 0, head.length);
        for (int i = head.length; i < size; i++) b[i] = (byte) (i % 251);
        return b;
    }

    private static byte[] webpBytes() {
        return new byte[]{'R', 'I', 'F', 'F', 0x24, 0, 0, 0, 'W', 'E', 'B', 'P', 'V', 'P', '8', ' '};
    }

    private ResultActions media(String admin, String id, String name, String type, byte[] bytes) throws Exception {
        return mvc.perform(multipart("/api/admin/ads/" + id + "/media")
                .file(new MockMultipartFile("file", name, type, bytes))
                .header("Authorization", "Bearer " + admin));
    }

    private String videoFile(String id) {
        return jdbcClient.sql("SELECT video_file FROM ad_stories WHERE id = CAST(:id AS uuid)").param("id", id)
                .query(String.class).single();
    }

    @Test
    void validPicturesAreAccepted() throws Exception {
        String admin = adminToken();
        String owner = register("Reklam Şəkil");
        String id = body(post(admin, "/api/admin/ads", story("WebP reklam"))).get("id").asText();

        media(admin, id, "ad.webp", "image/webp", webpBytes()).andExpect(status().isOk())
                .andExpect(jsonPath("$.hasImage", is(true))).andExpect(jsonPath("$.mediaType", is("IMAGE")))
                .andExpect(jsonPath("$.live", is(true)));
        get(owner, "/api/ads/" + id + "/image").andExpect(status().isOk())
                .andExpect(header().string("Content-Type", "image/webp"));

        byte[] jpg = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 0, 0x10, 'J', 'F', 'I', 'F'};
        media(admin, id, "ad.jpg", "image/jpeg", jpg).andExpect(status().isOk()).andExpect(jsonPath("$.imageVersion", is(2)));
        get(owner, "/api/ads").andExpect(jsonPath("$[?(@.id == '" + id + "')].mediaType", contains("IMAGE")));
    }

    @Test
    void validVideoIsStoredOnDiskAndStreamedWithRanges() throws Exception {
        String admin = adminToken();
        String owner = register("Reklam Video");
        String id = body(post(admin, "/api/admin/ads", story("Video reklam"))).get("id").asText();
        byte[] video = mp4Bytes(200_000);

        JsonNode s = body(media(admin, id, "ad.mp4", "video/mp4", video).andExpect(status().isOk()));
        assertEquals("VIDEO", s.get("mediaType").asText());
        assertTrue(s.get("hasVideo").asBoolean());
        assertFalse(s.get("hasImage").asBoolean(), "no cover picture yet");
        assertEquals(200_000, s.get("videoSize").asLong());
        assertTrue(s.get("live").asBoolean(), "a video alone makes the story live");
        Path onDisk = Path.of("target/test-uploads/ad-stories", videoFile(id));
        assertTrue(Files.isRegularFile(onDisk), "the video is kept under the upload dir");

        get(owner, "/api/ads").andExpect(jsonPath("$[?(@.id == '" + id + "')].mediaType", contains("VIDEO")))
                .andExpect(jsonPath("$[?(@.id == '" + id + "')].hasImage", contains(false)));
        byte[] whole = get(owner, "/api/ads/" + id + "/video").andExpect(status().isOk())
                .andExpect(header().string("Content-Type", "video/mp4"))
                .andReturn().getResponse().getContentAsByteArray();
        assertArrayEquals(video, whole);
        // players ask for parts of the file
        byte[] part = mvc.perform(MockMvcRequestBuilders.get("/api/ads/" + id + "/video")
                        .header("Authorization", "Bearer " + owner).header("Range", "bytes=100-199"))
                .andExpect(status().isPartialContent()).andReturn().getResponse().getContentAsByteArray();
        assertArrayEquals(Arrays.copyOfRange(video, 100, 200), part);

        // a cover picture keeps it a video story
        mvc.perform(multipart("/api/admin/ads/" + id + "/media?cover=true")
                        .file(new MockMultipartFile("file", "cover.png", "image/png", pngBytes()))
                        .header("Authorization", "Bearer " + admin))
                .andExpect(status().isOk()).andExpect(jsonPath("$.mediaType", is("VIDEO")))
                .andExpect(jsonPath("$.hasImage", is(true)));
        assertTrue(Files.isRegularFile(onDisk), "the video stays");
        // a video is not a cover
        mvc.perform(multipart("/api/admin/ads/" + id + "/media?cover=true")
                        .file(new MockMultipartFile("file", "c.mp4", "video/mp4", mp4Bytes(100)))
                        .header("Authorization", "Bearer " + admin))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error", is("INVALID_FILE_TYPE")));
        get(owner, "/api/ads").andExpect(jsonPath("$[?(@.id == '" + id + "')].mediaType", contains("VIDEO")))
                .andExpect(jsonPath("$[?(@.id == '" + id + "')].hasImage", contains(true)));
    }

    @Test
    void newVideoReplacesTheOldFileAndDeleteRemovesIt() throws Exception {
        String admin = adminToken();
        String owner = register("Reklam Video İki");
        String id = body(post(admin, "/api/admin/ads", story("Video iki"))).get("id").asText();
        media(admin, id, "ad.mp4", "video/mp4", mp4Bytes(5000)).andExpect(status().isOk());
        Path first = Path.of("target/test-uploads/ad-stories", videoFile(id));

        media(admin, id, "ad2.mp4", "video/mp4", mp4Bytes(1000)).andExpect(status().isOk())
                .andExpect(jsonPath("$.videoSize", is(1000)));
        assertFalse(Files.exists(first), "the replaced video is deleted");
        Path second = Path.of("target/test-uploads/ad-stories", videoFile(id));
        assertTrue(Files.isRegularFile(second));

        // switched off: the video is gone for stores, the admin still sees it
        Map<String, Object> off = story("Video iki");
        off.put("active", false);
        put(admin, "/api/admin/ads/" + id, off).andExpect(status().isOk());
        get(owner, "/api/ads/" + id + "/video").andExpect(status().isNotFound());
        get(admin, "/api/ads/" + id + "/video").andExpect(status().isOk());

        mvc.perform(delete("/api/admin/ads/" + id).header("Authorization", "Bearer " + admin)).andExpect(status().isNoContent());
        assertFalse(Files.exists(second), "deleting the story deletes its video");
    }

    @Test
    void wrongTypesAreRejected() throws Exception {
        String admin = adminToken();
        String owner = register("Reklam Tip");
        String id = body(post(admin, "/api/admin/ads", story("Pis fayl"))).get("id").asText();

        // the name and header say video, the bytes are text
        media(admin, id, "ad.mp4", "video/mp4", "salam, bu video deyil".getBytes())
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error", is("INVALID_FILE_TYPE")));
        // a PDF is fine for receipts, not for stories
        media(admin, id, "ad.pdf", "application/pdf", "%PDF-1.4 test".getBytes())
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error", is("INVALID_FILE_TYPE")));
        // QuickTime .mov may not play on phones
        byte[] mov = mp4Bytes(100);
        mov[8] = 'q';
        mov[9] = 't';
        mov[10] = ' ';
        mov[11] = ' ';
        media(admin, id, "ad.mov", "video/quicktime", mov)
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error", is("INVALID_FILE_TYPE")));
        media(admin, id, "empty.png", "image/png", new byte[0])
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error", is("FILE_REQUIRED")));
        // only the platform admin uploads
        media(owner, id, "ad.png", "image/png", pngBytes()).andExpect(status().isForbidden());

        get(admin, "/api/admin/ads").andExpect(jsonPath("$[?(@.id == '" + id + "')].live", contains(false)));
    }

    @Test
    void pictureAfterVideoMakesItAPictureStoryAgain() throws Exception {
        String admin = adminToken();
        String id = body(post(admin, "/api/admin/ads", story("Geri şəkil"))).get("id").asText();
        media(admin, id, "ad.mp4", "video/mp4", mp4Bytes(5000)).andExpect(status().isOk());
        Path file = Path.of("target/test-uploads/ad-stories", videoFile(id));
        media(admin, id, "ad.png", "image/png", pngBytes()).andExpect(status().isOk())
                .andExpect(jsonPath("$.mediaType", is("IMAGE"))).andExpect(jsonPath("$.hasVideo", is(false)));
        assertFalse(Files.exists(file));
        get(admin, "/api/ads/" + id + "/video").andExpect(status().isNotFound());
    }

    @Test
    void tooBigFilesAreRejected() throws Exception {
        String admin = adminToken();
        String id = body(post(admin, "/api/admin/ads", story("Böyük fayl"))).get("id").asText();

        byte[] bigPng = Arrays.copyOf(pngBytes(), 5 * 1024 * 1024 + 1);
        media(admin, id, "big.png", "image/png", bigPng)
                .andExpect(status().isPayloadTooLarge()).andExpect(jsonPath("$.error", is("FILE_TOO_LARGE")));
        media(admin, id, "big.mp4", "video/mp4", mp4Bytes(30 * 1024 * 1024 + 1))
                .andExpect(status().isPayloadTooLarge()).andExpect(jsonPath("$.error", is("FILE_TOO_LARGE")));
        get(admin, "/api/admin/ads").andExpect(jsonPath("$[?(@.id == '" + id + "')].live", contains(false)));
        // a 6 MB video is fine (more than a picture may be)
        media(admin, id, "ok.mp4", "video/mp4", mp4Bytes(6 * 1024 * 1024)).andExpect(status().isOk())
                .andExpect(jsonPath("$.mediaType", is("VIDEO")));
    }
}
