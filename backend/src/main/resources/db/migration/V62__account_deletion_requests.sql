-- "Hesabı sil": a user asks for their account (a store owner: the whole store with its data) to be deleted.
-- The request is kept for the platform admin, who deletes the data with the admin tools and marks it DONE.
-- At most one open (PENDING) request per user. Additive only.
CREATE TABLE account_deletion_requests (
    id           UUID         PRIMARY KEY,
    user_id      UUID         NOT NULL REFERENCES users(id),
    store_id     UUID         REFERENCES stores(id),
    whole_store  BOOLEAN      NOT NULL,
    reason       VARCHAR(500),
    status       VARCHAR(20)  NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'DONE', 'CANCELLED')),
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
    handled_at   TIMESTAMPTZ
);

CREATE UNIQUE INDEX account_deletion_requests_one_open ON account_deletion_requests (user_id) WHERE status = 'PENDING';
