-- Push bildirişlər (Firebase Cloud Messaging): every phone where someone is signed in registers its FCM token.
-- A store notification wakes those phones at once; the app then shows it like before (sound, "Oxundu").
-- A token that Firebase reports as gone is deleted. Additive only.
CREATE TABLE device_tokens (
    id           UUID         PRIMARY KEY,
    user_id      UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token        VARCHAR(512) NOT NULL UNIQUE,
    platform     VARCHAR(20)  NOT NULL DEFAULT 'android',
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
    last_seen_at TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX device_tokens_user ON device_tokens (user_id);
