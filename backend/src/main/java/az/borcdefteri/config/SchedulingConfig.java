package az.borcdefteri.config;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

/**
 * Turns on the scheduled jobs unless app.scheduling-enabled=false (SCHEDULING_ENABLED). While a second
 * server (e.g. the VPS under test) shares the production database, only one of them may run the jobs,
 * otherwise reminder SMS and Telegram reports go out twice.
 */
@Configuration
@EnableScheduling
@ConditionalOnProperty(name = "app.scheduling-enabled", havingValue = "true", matchIfMissing = true)
public class SchedulingConfig {
}
