package inventory;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.web.bind.annotation.*;

@SpringBootApplication
public class Application {
    public static void main(String[] args) { SpringApplication.run(Application.class, args); }
}
@RestController
class InventoryController {
    @RequestMapping(path="/api/charge",method=RequestMethod.POST) String reserve() { return ""; }
}
