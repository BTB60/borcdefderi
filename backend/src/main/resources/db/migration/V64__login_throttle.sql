-- Per-account login lockout: wrong passwords are counted per e-mail (also for e-mails that do not exist, so the
-- answer does not reveal which accounts exist). Kept in the database so every server sharing it sees the same count.
CREATE TABLE login_throttle (
    email         VARCHAR(320) PRIMARY KEY,
    failures      INT          NOT NULL DEFAULT 0,
    first_failure TIMESTAMPTZ  NOT NULL DEFAULT now(),
    locked_until  TIMESTAMPTZ
);
