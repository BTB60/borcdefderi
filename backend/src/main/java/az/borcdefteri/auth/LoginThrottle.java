package az.borcdefteri.auth;

import az.borcdefteri.common.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Per-account brute-force guard for the password login: after {@link #MAX_FAILURES} wrong passwords within
 * {@link #WINDOW_MINUTES} minutes the e-mail is locked for {@link #LOCK_MINUTES} minutes, whatever IP the attempts
 * come from. The IP rate limit (RateLimitFilter) stays in front of it. Each call runs in its own transaction, so a
 * failed login (which rolls back the login transaction) still keeps its count.
 */
@Service
public class LoginThrottle {

    static final int MAX_FAILURES = 10;
    static final int WINDOW_MINUTES = 15;
    static final int LOCK_MINUTES = 15;

    private final JdbcClient jdbc;

    public LoginThrottle(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** 429 while the e-mail is locked; the password is not checked at all then. */
    @Transactional(propagation = Propagation.REQUIRES_NEW, readOnly = true)
    public void requireNotLocked(String email) {
        boolean locked = jdbc.sql("SELECT COUNT(*) FROM login_throttle WHERE email = :e AND locked_until > now()")
                .param("e", email).query(Long.class).single() > 0;
        if (locked) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "ACCOUNT_LOCKED",
                    "Çox sayda səhv şifrə yazılıb. " + LOCK_MINUTES + " dəqiqə sonra yenidən cəhd edin və ya şifrəni bərpa edin");
        }
    }

    /** Counts a wrong password; the count restarts when the last window has passed. */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void recordFailure(String email) {
        jdbc.sql("""
                INSERT INTO login_throttle (email, failures, first_failure) VALUES (:e, 1, now())
                ON CONFLICT (email) DO UPDATE SET
                    failures = CASE WHEN login_throttle.first_failure < now() - make_interval(mins => :w)
                                    THEN 1 ELSE login_throttle.failures + 1 END,
                    first_failure = CASE WHEN login_throttle.first_failure < now() - make_interval(mins => :w)
                                         THEN now() ELSE login_throttle.first_failure END
                """).param("e", email).param("w", WINDOW_MINUTES).update();
        jdbc.sql("""
                UPDATE login_throttle SET locked_until = now() + make_interval(mins => :l), failures = 0, first_failure = now()
                WHERE email = :e AND failures >= :max
                """).param("e", email).param("l", LOCK_MINUTES).param("max", MAX_FAILURES).update();
    }

    /** Successful login or a new password: the slate is wiped. */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void clear(String email) {
        jdbc.sql("DELETE FROM login_throttle WHERE email = :e").param("e", email).update();
    }
}
