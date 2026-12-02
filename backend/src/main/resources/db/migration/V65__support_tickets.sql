-- Dəstək müraciətləri: a store writes to the platform team from the app ("Kömək"), the admin answers in the
-- admin panel. A ticket is a thread of messages; status OPEN (waiting for the team), ANSWERED (waiting for the
-- store) or CLOSED. Additive only.
CREATE TABLE support_tickets (
    id          UUID         PRIMARY KEY,
    store_id    UUID         NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
    created_by  UUID         NOT NULL REFERENCES users(id),
    subject     VARCHAR(150) NOT NULL,
    status      VARCHAR(20)  NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'ANSWERED', 'CLOSED')),
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    closed_at   TIMESTAMPTZ
);
CREATE INDEX support_tickets_store ON support_tickets (store_id, updated_at DESC);
CREATE INDEX support_tickets_status ON support_tickets (status, updated_at DESC);

CREATE TABLE support_messages (
    id          UUID          PRIMARY KEY,
    ticket_id   UUID          NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
    author_id   UUID          NOT NULL REFERENCES users(id),
    from_admin  BOOLEAN       NOT NULL,
    body        VARCHAR(4000) NOT NULL,
    created_at  TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE INDEX support_messages_ticket ON support_messages (ticket_id, created_at);
