package az.borcdefteri.inventory;

import jakarta.validation.Valid;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api")
public class InventoryController {

    private final InventoryService inventory;
    private final ExpiryService expiry;

    public InventoryController(InventoryService inventory, ExpiryService expiry) {
        this.inventory = inventory;
        this.expiry = expiry;
    }

    /** Son istifadə tarixi: batches on the shelf that expire within {@code days} days (or already have). */
    /** Yatmış mallar: in stock, not sold for {@code days} days. */
    @GetMapping("/inventory/idle")
    public List<ExpiryService.IdleProduct> idle(@RequestParam(defaultValue = "60") int days) {
        return expiry.idle(days);
    }

    @GetMapping("/inventory/expiring")
    public List<ExpiryService.ExpiringBatch> expiring(@RequestParam(defaultValue = "30") int days) {
        return expiry.expiring(days);
    }

    @GetMapping("/product-categories")
    public List<InventoryService.Category> categories() {
        return inventory.categories();
    }

    @PostMapping("/product-categories")
    @ResponseStatus(HttpStatus.CREATED)
    public InventoryService.Category createCategory(@RequestBody Map<String, String> body) {
        return inventory.createCategory(body.get("name"));
    }

    @GetMapping("/products")
    public List<InventoryService.Product> products(@RequestParam(required = false) String q,
                                                   @RequestParam(required = false) UUID categoryId,
                                                   @RequestParam(required = false) String stock,
                                                   @RequestParam(required = false) Boolean active) {
        return inventory.view(inventory.products(q, categoryId, stock, active));
    }

    @GetMapping("/products/summary")
    public InventoryService.Summary summary() {
        return inventory.summary();
    }

    @GetMapping("/products/free-item")
    public InventoryService.Product freeItem() {
        return inventory.view(inventory.freeItem());
    }

    @GetMapping("/products/by-code/{code}")
    public InventoryService.Product byCode(@PathVariable String code) {
        return inventory.view(inventory.byBarcode(code));
    }

    @GetMapping("/products/{id}")
    public InventoryService.Product product(@PathVariable UUID id) {
        return inventory.view(inventory.product(id));
    }

    /** Ölçü / rəng variantları of a model product. */
    @GetMapping("/products/{id}/variants")
    public List<InventoryService.Product> variants(@PathVariable UUID id) {
        return inventory.view(inventory.variants(id));
    }

    @PostMapping("/products/{id}/variants")
    @ResponseStatus(HttpStatus.CREATED)
    public List<InventoryService.Product> createVariants(@PathVariable UUID id, @Valid @RequestBody InventoryService.VariantsRequest req) {
        return inventory.createVariants(id, req);
    }

    @PostMapping("/products")
    @ResponseStatus(HttpStatus.CREATED)
    public InventoryService.Product create(@Valid @RequestBody InventoryService.ProductRequest req) {
        return inventory.create(req);
    }

    @PutMapping("/products/{id}")
    public InventoryService.Product update(@PathVariable UUID id, @Valid @RequestBody InventoryService.ProductRequest req) {
        return inventory.update(id, req);
    }

    @DeleteMapping("/products/{id}")
    public Map<String, Object> delete(@PathVariable UUID id) {
        boolean deleted = inventory.delete(id);
        return Map.of("deleted", deleted, "deactivated", !deleted);
    }

    @PostMapping(value = "/products/{id}/image", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public InventoryService.Product image(@PathVariable UUID id, @RequestParam("file") MultipartFile file) {
        return inventory.setImage(id, file);
    }

    @GetMapping("/products/{id}/image")
    public ResponseEntity<byte[]> getImage(@PathVariable UUID id) {
        InventoryService.Image img = inventory.image(id);
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(img.contentType()))
                .cacheControl(CacheControl.noStore()).body(img.content());
    }

    @PostMapping("/inventory/movements")
    @ResponseStatus(HttpStatus.CREATED)
    public InventoryService.Movement stock(@Valid @RequestBody InventoryService.StockRequest req) {
        return inventory.stock(req);
    }

    @GetMapping("/inventory/movements")
    public List<InventoryService.Movement> movements(@RequestParam(required = false) UUID productId,
                                                     @RequestParam(defaultValue = "300") int limit) {
        return inventory.movements(productId, limit);
    }
}
