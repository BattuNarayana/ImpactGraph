package payments;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.web.bind.annotation.*;

@SpringBootApplication
public class Application {
    public static void main(String[] args) { SpringApplication.run(Application.class, args); }
}
@RestController
@RequestMapping("/api")
class PaymentController {
    @PostMapping("/charge") String charge(@RequestBody String request) { return request; }
    @GetMapping("/duplicate") String first() { return ""; }
    @GetMapping("/duplicate") String second() { return ""; }
    @PutMapping("/refund/{id}") void refund(@PathVariable String id) {}
    @DeleteMapping("/history") void clear(@RequestParam String key) {}
    @PatchMapping("/adjust") void adjust() {}
}
