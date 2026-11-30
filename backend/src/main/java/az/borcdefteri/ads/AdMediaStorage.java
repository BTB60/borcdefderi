package az.borcdefteri.ads;

import az.borcdefteri.common.ApiException;
import az.borcdefteri.common.AppProperties;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.UUID;

/**
 * Files of the ad stories. The type is checked by the file's own bytes (not the name or the client's header):
 * pictures (PNG, JPG, WebP, up to 5 MB) go to the database like before; videos (MP4, up to 30 MB) are too big
 * for that and are written under UPLOAD_DIR/ad-stories/ (a Docker volume on the VPS, so they survive rebuilds).
 * Nothing is served statically: the API streams them to signed-in users only.
 */
@Component
public class AdMediaStorage {

    static final long IMAGE_MAX_BYTES = 5L * 1024 * 1024;
    static final long VIDEO_MAX_BYTES = 30L * 1024 * 1024;

    public sealed interface Media permits Picture, Video {}

    public record Picture(byte[] content, String contentType) implements Media {}

    public record Video(String fileName, long sizeBytes) implements Media {}

    private final Path dir;

    public AdMediaStorage(AppProperties props) {
        this.dir = Path.of(props.upload().dir()).toAbsolutePath().normalize().resolve("ad-stories");
    }

    /** Checks the upload and keeps it: a picture comes back as bytes, a video is already written to disk. */
    public Media accept(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw ApiException.badRequest("FILE_REQUIRED", "Şəkil və ya video seçin");
        }
        byte[] head;
        try (InputStream in = file.getInputStream()) {
            head = in.readNBytes(16);
        } catch (IOException e) {
            throw ApiException.badRequest("INVALID_FILE_TYPE", "Fayl oxuna bilmədi");
        }
        String type = detect(head);
        if (type == null) {
            throw ApiException.badRequest("INVALID_FILE_TYPE", "Yalnız şəkil (JPG, PNG, WebP) və ya MP4 video yükləmək olar");
        }
        return type.startsWith("image/") ? picture(file, type) : video(file);
    }

    private Picture picture(MultipartFile file, String type) {
        if (file.getSize() > IMAGE_MAX_BYTES) throw tooBig();
        byte[] bytes;
        try (InputStream in = file.getInputStream()) {
            bytes = in.readNBytes((int) IMAGE_MAX_BYTES + 1);
        } catch (IOException e) {
            throw ApiException.badRequest("INVALID_FILE_TYPE", "Fayl oxuna bilmədi");
        }
        if (bytes.length > IMAGE_MAX_BYTES) throw tooBig();
        return new Picture(bytes, type);
    }

    private Video video(MultipartFile file) {
        if (file.getSize() > VIDEO_MAX_BYTES) throw tooBig();
        String name = UUID.randomUUID() + ".mp4";
        Path target = dir.resolve(name);
        Path tmp = dir.resolve(name + ".part");
        long size = 0;
        try {
            Files.createDirectories(dir);
            try (InputStream in = file.getInputStream(); OutputStream out = Files.newOutputStream(tmp)) {
                byte[] buf = new byte[64 * 1024];
                for (int n; (n = in.read(buf)) > 0; ) {
                    size += n;
                    if (size > VIDEO_MAX_BYTES) break;
                    out.write(buf, 0, n);
                }
            }
            if (size > VIDEO_MAX_BYTES) {
                Files.deleteIfExists(tmp);
                throw tooBig();
            }
            Files.move(tmp, target, StandardCopyOption.ATOMIC_MOVE);
        } catch (IOException e) {
            try {
                Files.deleteIfExists(tmp);
            } catch (IOException ignored) {
                // nothing more to do
            }
            throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "UPLOAD_FAILED", "Video saxlanıla bilmədi");
        }
        return new Video(name, size);
    }

    /** The stored video, or null when the file is gone (e.g. a lost disk). */
    public Path video(String fileName) {
        if (fileName == null) return null;
        Path p = dir.resolve(fileName).normalize();
        return p.startsWith(dir) && Files.isRegularFile(p) ? p : null;
    }

    public void delete(String fileName) {
        Path p = video(fileName);
        if (p == null) return;
        try {
            Files.deleteIfExists(p);
        } catch (IOException ignored) {
            // an orphan file is harmless; the story no longer points to it
        }
    }

    private static ApiException tooBig() {
        return new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "FILE_TOO_LARGE",
                "Şəkil 5 MB-dan, video 30 MB-dan böyük ola bilməz");
    }

    static String detect(byte[] h) {
        if (h.length >= 4 && (h[0] & 0xFF) == 0x89 && h[1] == 'P' && h[2] == 'N' && h[3] == 'G') return "image/png";
        if (h.length >= 3 && (h[0] & 0xFF) == 0xFF && (h[1] & 0xFF) == 0xD8 && (h[2] & 0xFF) == 0xFF) return "image/jpeg";
        if (h.length >= 12 && h[0] == 'R' && h[1] == 'I' && h[2] == 'F' && h[3] == 'F'
                && h[8] == 'W' && h[9] == 'E' && h[10] == 'B' && h[11] == 'P') return "image/webp";
        // ISO base media: [size]["ftyp"][brand]. QuickTime (.mov, brand "qt  ") is left out: phones may not play it.
        if (h.length >= 12 && h[4] == 'f' && h[5] == 't' && h[6] == 'y' && h[7] == 'p'
                && !(h[8] == 'q' && h[9] == 't')) return "video/mp4";
        return null;
    }
}
