package az.borcdefteri;

import az.borcdefteri.common.AppProperties;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;

@SpringBootApplication
@EnableConfigurationProperties(AppProperties.class)
public class BorcdefteriApplication {

    public static void main(String[] args) {
        SpringApplication.run(BorcdefteriApplication.class, args);
    }
}
