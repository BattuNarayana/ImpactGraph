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
    Billing billing;
    @PostMapping("/charge") String charge(@RequestBody String request) { return billing.charge(request); }
    @GetMapping("/duplicate") String first() { return ""; }
    @GetMapping("/duplicate") String second() { return ""; }
    @PutMapping("/refund/{id}") void refund(@PathVariable String id) {}
    @DeleteMapping("/history") void clear(@RequestParam String key) {}
    @PatchMapping("/adjust") void adjust() {}
}
class Billing {
    Pricing pricing;
    String charge(String request) { return pricing.total(request); }
}
class Pricing {
    String total(String request) { return request; }
}
class OrderCallback {
    org.springframework.web.reactive.function.client.WebClient webClient;
    void notifyOrder() { webClient.post().uri("http://orders/orders"); }
}
