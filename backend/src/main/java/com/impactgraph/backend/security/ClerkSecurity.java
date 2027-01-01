package com.impactgraph.backend.security;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.core.*;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.access.AccessDeniedException;

@Configuration
public class ClerkSecurity {
    @Bean
    SecurityFilterChain apiSecurity(HttpSecurity http) throws Exception {
        // This service accepts bearer tokens only. Browser cookies terminate in Next.js.
        return http.csrf(c -> c.disable())
            .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .authorizeHttpRequests(a -> a
                .requestMatchers(HttpMethod.GET, "/api/health").permitAll()
                .requestMatchers("/api/projects", "/api/projects/**").authenticated()
                .dispatcherTypeMatchers(jakarta.servlet.DispatcherType.ERROR).permitAll()
                .anyRequest().denyAll())
            .oauth2ResourceServer(o -> o.jwt(org.springframework.security.config.Customizer.withDefaults()))
            .build();
    }

    @Bean
    JwtDecoder clerkDecoder(@Value("${CLERK_ISSUER}") String issuer,
                            @Value("${IMPACTGRAPH_ORIGIN:http://localhost:3000}") String origin) {
        if (!issuer.matches("https://[a-zA-Z0-9.-]+"))
            throw new IllegalArgumentException("Use the exact Clerk HTTPS issuer without a trailing slash");
        var decoder = NimbusJwtDecoder.withJwkSetUri(issuer + "/.well-known/jwks.json").build();
        decoder.setJwtValidator(validators(issuer, origin));
        return decoder;
    }

    public static OAuth2TokenValidator<Jwt> validators(String issuer, String origin) {
        OAuth2TokenValidator<Jwt> session = jwt -> {
            var claims = jwt.getClaims();
            if (claims.get("sub") instanceof String user && user.startsWith("user_") && user.length() <= 255
                && claims.get("sid") instanceof String sid && !sid.isBlank()
                && origin.equals(claims.get("azp")) && jwt.getExpiresAt()!=null
                && !"pending".equals(claims.get("sts"))) return OAuth2TokenValidatorResult.success();
            return OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token"));
        };
        return new DelegatingOAuth2TokenValidator<>(JwtValidators.createDefaultWithIssuer(issuer), session);
    }

    public static String currentUser() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !auth.isAuthenticated() || !(auth instanceof org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken authenticated)
                || authenticated.getToken().getSubject() == null || authenticated.getToken().getSubject().isBlank())
            throw new AccessDeniedException("Clerk session required");
        return authenticated.getToken().getSubject();
    }
}
