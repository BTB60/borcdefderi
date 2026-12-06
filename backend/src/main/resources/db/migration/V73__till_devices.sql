-- HesabPro Kassa (Windows): a computer is bound to a store once (someone signs in with e-mail and password);
-- after that cashiers open the till with their PIN only. The till keeps a random secret; only its SHA-256 is
-- stored here. A revoked till must be bound again. Additive only.
CREATE TABLE till_devices (
    id           UUID         PRIMARY KEY,
    store_id     UUID         NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
    name         VARCHAR(80)  NOT NULL,
    secret_hash  VARCHAR(64)  NOT NULL,
    created_by   UUID         REFERENCES users(id) ON DELETE SET NULL,
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
    last_used_at TIMESTAMPTZ,
    revoked_at   TIMESTAMPTZ
);
CREATE INDEX till_devices_store ON till_devices (store_id);
