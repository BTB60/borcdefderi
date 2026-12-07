package az.borcdefteri.repairs;

import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

/** Təmir qəbzləri. */
@RestController
@RequestMapping("/api/repairs")
public class RepairController {

    private final RepairService repairs;

    public RepairController(RepairService repairs) {
        this.repairs = repairs;
    }

    @GetMapping
    public List<RepairService.Repair> list(@RequestParam(required = false) String status, @RequestParam(required = false) String q) {
        return repairs.list(status, q);
    }

    @GetMapping("/{id}")
    public RepairService.Repair get(@PathVariable UUID id) {
        return repairs.get(id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public RepairService.Repair create(@Valid @RequestBody RepairService.CreateRequest req) {
        return repairs.create(req);
    }

    @PutMapping("/{id}")
    public RepairService.Repair update(@PathVariable UUID id, @Valid @RequestBody RepairService.UpdateRequest req) {
        return repairs.update(id, req);
    }

    @PostMapping("/{id}/start")
    public RepairService.Repair start(@PathVariable UUID id) {
        return repairs.start(id);
    }

    @PostMapping("/{id}/ready")
    public RepairService.ReadyResult ready(@PathVariable UUID id, @Valid @RequestBody(required = false) RepairService.ReadyRequest req) {
        return repairs.ready(id, req);
    }

    @PostMapping("/{id}/deliver")
    public RepairService.Repair deliver(@PathVariable UUID id, @Valid @RequestBody(required = false) RepairService.DeliverRequest req) {
        return repairs.deliver(id, req);
    }

    @PostMapping("/{id}/cancel")
    public RepairService.Repair cancel(@PathVariable UUID id, @Valid @RequestBody(required = false) RepairService.CancelRequest req) {
        return repairs.cancel(id, req);
    }
}
