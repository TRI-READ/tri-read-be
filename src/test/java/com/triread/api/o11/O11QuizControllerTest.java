package com.triread.api.o11;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.triread.api.auth.AuthPrincipal;
import com.triread.api.common.ApiException;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class O11QuizControllerTest {
    @TempDir Path directory;

    @Test
    void additionalLoginCanOpenPageWithoutGrantingAccessToOtherAccounts() throws Exception {
        Path html = Files.writeString(directory.resolve("quiz.html"), "<title>O11</title>");
        var controller = new O11QuizController(null, null, "owner", " reader , another ", html.toString());

        assertThat(controller.page(new AuthPrincipal(1, "owner", "Owner", "ADMIN")).getBody())
                .contains("<title>O11</title>");
        assertThat(controller.page(new AuthPrincipal(2, "reader", "Reader", "USER")).getBody())
                .contains("<title>O11</title>");
        assertThatThrownBy(() -> controller.page(new AuthPrincipal(3, "read", "Other", "ADMIN")))
                .isInstanceOfSatisfying(ApiException.class,
                        error -> assertThat(error.getCode()).isEqualTo("O11_NOT_AVAILABLE"));
    }
}
