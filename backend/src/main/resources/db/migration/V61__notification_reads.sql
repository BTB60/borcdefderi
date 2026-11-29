-- "Oxundu": which notifications each user of a store has marked as read. Notifications are mostly computed on the fly
-- (debts due, subscription, expiry), so a read is keyed by the notification's stable key (a hash of its content, or
-- the stored notification's id). Reads older than 90 days are pruned when new ones are saved. Additive only.
CREATE TABLE notification_reads (
    user_id   UUID        NOT NULL REFERENCES users(id),
    store_id  UUID        NOT NULL REFERENCES stores(id),
    note_key  VARCHAR(64) NOT NULL,
    read_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, store_id, note_key)
);
