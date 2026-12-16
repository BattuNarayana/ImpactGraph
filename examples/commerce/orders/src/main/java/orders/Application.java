package orders;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.web.bind.annotation.*;
import org.springframework.cloud.openfeign.FeignClient;

@SpringBootApplication
public class Application {
    public static void main(String[] args) { SpringApplication.run(Application.class, args); }
}
@RestController
class OrderController {
    PaymentClient payments;
    @PostMapping("/orders") String place(@RequestBody String order) { return payments.charge(order); }
}
@FeignClient(name="payments", path="/api")
interface PaymentClient {
    @PostMapping("/charge") String charge(@RequestBody String request);
    @GetMapping("/duplicate") String uncertain();
}
@FeignClient(name="${unknown}")
interface UnknownClient { @GetMapping("/missing") String missing(); }
