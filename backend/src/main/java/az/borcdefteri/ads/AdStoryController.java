package az.borcdefteri.ads;

import az.borcdefteri.ads.AdStoryService.AdminView;
import az.borcdefteri.ads.AdStoryService.Input;
import az.borcdefteri.ads.AdStoryService.StoryView;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.time.Duration;
import java.util.List;
import java.util.UUID;

/** Reklam hekayələri: the phone reads live stories; the platform admin manages them. */
@RestController
public class AdStoryController {

    private final AdStoryService stories;

    public AdStoryController(AdStoryService stories) {
        this.stories = stories;
    }

    @GetMapping("/api/ads")
    public List<StoryView> live() {
        return stories.live();
    }

    /** The picture changes only with a new image_version (the phone adds ?v=), so it may be cached. */
    @GetMapping("/api/ads/{id}/image")
    public ResponseEntity<byte[]> image(@PathVariable UUID id) {
        AdStoryService.Image img = stories.image(id);
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(img.contentType()))
                .cacheControl(CacheControl.maxAge(Duration.ofDays(1)).cachePrivate())
                .header("X-Content-Type-Options", "nosniff")
                .body(img.content());
    }

    /**
     * The story's MP4. A file resource lets Spring answer Range requests (206), which video players need to start
     * playing before the whole file is downloaded and to seek.
     */
    @GetMapping("/api/ads/{id}/video")
    public ResponseEntity<Resource> video(@PathVariable UUID id) {
        return ResponseEntity.ok().contentType(MediaType.parseMediaType("video/mp4"))
                .cacheControl(CacheControl.maxAge(Duration.ofDays(1)).cachePrivate())
                .header("X-Content-Type-Options", "nosniff")
                .body(new FileSystemResource(stories.video(id)));
    }

    @PostMapping("/api/ads/{id}/view")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void view(@PathVariable UUID id) {
        stories.view(id);
    }

    @PostMapping("/api/ads/{id}/click")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void click(@PathVariable UUID id) {
        stories.click(id);
    }

    @GetMapping("/api/admin/ads")
    public List<AdminView> all() {
        return stories.all();
    }

    @PostMapping("/api/admin/ads")
    @ResponseStatus(HttpStatus.CREATED)
    public AdminView create(@RequestBody Input in) {
        return stories.create(in);
    }

    @PutMapping("/api/admin/ads/{id}")
    public AdminView update(@PathVariable UUID id, @RequestBody Input in) {
        return stories.update(id, in);
    }

    /**
     * A picture (JPG, PNG, WebP) or an MP4 video; "/image" is the older name, kept for older web pages.
     * With cover=true the picture is only the circle's cover and a video story stays a video story.
     */
    @PostMapping(value = {"/api/admin/ads/{id}/media", "/api/admin/ads/{id}/image"},
            consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public AdminView setMedia(@PathVariable UUID id, @RequestParam("file") MultipartFile file,
                              @RequestParam(defaultValue = "false") boolean cover) {
        return stories.setMedia(id, file, cover);
    }

    @DeleteMapping("/api/admin/ads/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable UUID id) {
        stories.delete(id);
    }
}
