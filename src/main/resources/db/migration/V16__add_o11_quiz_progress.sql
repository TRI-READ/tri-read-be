CREATE TABLE o11_quiz_progress (
    user_id BIGINT PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
    revision BIGINT NOT NULL CHECK (revision > 0),
    progress JSONB NOT NULL CHECK (jsonb_typeof(progress) = 'object'),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
