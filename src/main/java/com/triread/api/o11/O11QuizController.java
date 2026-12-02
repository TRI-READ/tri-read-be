package com.triread.api.o11;

import com.triread.api.auth.AuthPrincipal;
import com.triread.api.common.ApiException;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@RestController
@RequestMapping("/api/o11")
public class O11QuizController {
    private static final int MAX_BYTES = 2 * 1024 * 1024;
    private final JdbcTemplate jdbc;
    private final ObjectMapper json;
    private final Set<String> allowedLogins;
    private final String htmlPath;

    public O11QuizController(JdbcTemplate jdbc, ObjectMapper json,
            @Value("${app.o11.owner:}") String owner,
            @Value("${app.o11.allowed-logins:}") String additionalLogins,
            @Value("${app.o11.html-path:}") String htmlPath) {
        this.jdbc = jdbc;
        this.json = json;
        this.allowedLogins = Arrays.stream((owner + "," + additionalLogins).split(","))
                .map(String::strip)
                .filter(login -> !login.isEmpty())
                .collect(Collectors.toUnmodifiableSet());
        this.htmlPath = htmlPath;
    }

    @GetMapping({"", "/"})
    public ResponseEntity<String> page(@AuthenticationPrincipal AuthPrincipal user) throws IOException {
        requireAllowedLogin(user);
        Path file = Path.of(htmlPath);
        if (!Files.isRegularFile(file)) {
            throw new ApiException(HttpStatus.NOT_FOUND, "O11_PAGE_MISSING", "O11 page file is missing.");
        }
        String html = Files.readString(file);
        String nonce = UUID.randomUUID().toString();
        return ResponseEntity.ok().contentType(new MediaType("text", "html", StandardCharsets.UTF_8))
                .cacheControl(CacheControl.noStore())
                .header("Content-Security-Policy", "default-src 'none'; script-src 'nonce-" + nonce
                        + "'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; "
                        + "base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
                .body(html.replace("<script>", "<script nonce=\"" + nonce + "\">"));
    }

    @GetMapping("/progress")
    public ResponseEntity<Progress> read(@AuthenticationPrincipal AuthPrincipal user) {
        requireAllowedLogin(user);
        var rows = jdbc.query("SELECT revision, progress::text FROM o11_quiz_progress WHERE user_id = ?",
                (rs, index) -> new Progress(rs.getLong(1), json.readTree(rs.getString(2))), user.userId());
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(rows.isEmpty() ? new Progress(0, null) : rows.getFirst());
    }

    @PutMapping(value = "/progress", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Saved> save(@AuthenticationPrincipal AuthPrincipal user,
            @RequestHeader("X-Progress-Revision") long revision, HttpServletRequest request)
            throws IOException {
        requireAllowedLogin(user);
        byte[] bytes = request.getInputStream().readNBytes(MAX_BYTES + 1);
        if (bytes.length > MAX_BYTES) {
            throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "O11_PROGRESS_TOO_LARGE",
                    "Progress exceeds the 2 MiB limit.");
        }
        JsonNode state = parseProgress(bytes);
        int changed = revision == 0
                ? jdbc.update("""
                        INSERT INTO o11_quiz_progress (user_id, revision, progress)
                        VALUES (?, 1, CAST(? AS jsonb)) ON CONFLICT (user_id) DO NOTHING
                        """, user.userId(), state.toString())
                : jdbc.update("""
                        UPDATE o11_quiz_progress
                        SET revision = revision + 1, progress = CAST(? AS jsonb), updated_at = CURRENT_TIMESTAMP
                        WHERE user_id = ? AND revision = ?
                        """, state.toString(), user.userId(), revision);
        if (changed == 0) {
            throw new ApiException(HttpStatus.CONFLICT, "O11_PROGRESS_CONFLICT",
                    "Progress was saved in another session.");
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(new Saved(revision + 1));
    }

    private JsonNode parseProgress(byte[] bytes) {
        JsonNode state;
        try {
            state = json.readTree(bytes);
        } catch (tools.jackson.core.JacksonException exception) {
            throw invalidProgress();
        }
        if (state == null || !state.isObject() || !state.path("v").isIntegralNumber()
                || state.path("v").asInt() != 2 || !state.path("history").isArray()
                || !state.path("wrong").isArray() || !state.path("config").isObject()
                || !(state.path("run").isNull() || state.path("run").isObject())) {
            throw invalidProgress();
        }
        return state;
    }

    private ApiException invalidProgress() {
        return new ApiException(HttpStatus.BAD_REQUEST, "O11_PROGRESS_INVALID", "Invalid O11 progress.");
    }

    private void requireAllowedLogin(AuthPrincipal user) {
        if (user == null || htmlPath.isBlank() || !allowedLogins.contains(user.loginName())) {
            throw new ApiException(HttpStatus.NOT_FOUND, "O11_NOT_AVAILABLE", "O11 quiz is unavailable.");
        }
    }

    public record Progress(long revision, JsonNode progress) {}
    public record Saved(long revision) {}
}
