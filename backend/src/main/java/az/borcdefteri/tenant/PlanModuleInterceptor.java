package az.borcdefteri.tenant;

import az.borcdefteri.common.ApiException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.context.annotation.Configuration;
import org.springframework.util.AntPathMatcher;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.util.List;
import java.util.Set;

/**
 * Package sections by URL: when the store's package leaves a section out, its API answers 403 PLAN_MODULE
 * ("Bu bölmə paketinizə daxil deyil"). One table for the newer sections, instead of a check in every service.
 * Calls without a store (platform admin, not signed in) are left to the controller.
 */
@Configuration
public class PlanModuleInterceptor implements HandlerInterceptor, WebMvcConfigurer {

    private record Rule(String module, String method, List<String> patterns) {}

    private static final List<Rule> RULES = List.of(
            new Rule("LOYALTY", null, List.of("/api/loyalty-cards", "/api/loyalty-cards/**", "/api/card-studio/**")),
            new Rule("INSTALLMENTS", null, List.of("/api/installments", "/api/installments/**", "/api/customers/*/installments")),
            new Rule("WARRANTY", null, List.of("/api/warranty", "/api/warranty/**")),
            new Rule("DELIVERY", null, List.of("/api/deliveries", "/api/deliveries/**")),
            new Rule("ONLINE_ORDERS", null, List.of("/api/online-orders", "/api/online-orders/**", "/api/catalog/settings")),
            new Rule("CAMPAIGN", null, List.of("/api/campaign/**")),
            new Rule("ADS", null, List.of("/api/promos", "/api/promos/**")),
            new Rule("ASSISTANT", null, List.of("/api/assistant", "/api/assistant/**")),
            // the branch list and switching stay open, so an owner can always move between existing branches
            new Rule("BRANCHES", "POST", List.of("/api/branches", "/api/branches/transfer")),
            new Rule("TELEGRAM", null, List.of("/api/telegram", "/api/telegram/**")));

    private static final AntPathMatcher MATCHER = new AntPathMatcher();

    private final TenantService tenant;

    public PlanModuleInterceptor(TenantService tenant) {
        this.tenant = tenant;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(this).addPathPatterns("/api/**");
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        String module = moduleFor(request.getMethod(), request.getRequestURI().substring(request.getContextPath().length()));
        if (module == null) return true;
        Set<String> locked;
        try {
            locked = tenant.requireMember().lockedModules();
        } catch (ApiException e) {
            return true; // no store context: the controller answers as usual
        }
        if (locked.contains(module)) {
            throw ApiException.forbidden("PLAN_MODULE", "Bu bölmə paketinizə daxil deyil. Paketi yüksəldin");
        }
        return true;
    }

    static String moduleFor(String method, String path) {
        for (Rule r : RULES) {
            if (r.method() != null && !r.method().equalsIgnoreCase(method)) continue;
            for (String p : r.patterns()) {
                if (MATCHER.match(p, path)) return r.module();
            }
        }
        return null;
    }
}
