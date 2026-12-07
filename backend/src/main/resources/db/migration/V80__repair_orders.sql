-- Təmir qəbzi: a device the store takes in for repair (phones above all), with a printed numbered receipt.
-- Status: RECEIVED -> IN_PROGRESS -> READY -> DELIVERED, or CANCELLED (returned unrepaired).
CREATE SEQUENCE repair_number_seq START 1;

CREATE TABLE repair_orders (
    id              UUID PRIMARY KEY,
    store_id        UUID          NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
    number          VARCHAR(20)   NOT NULL,
    status          VARCHAR(12)   NOT NULL DEFAULT 'RECEIVED'
                    CHECK (status IN ('RECEIVED', 'IN_PROGRESS', 'READY', 'DELIVERED', 'CANCELLED')),
    customer_id     UUID          REFERENCES customers(id) ON DELETE SET NULL,
    customer_name   VARCHAR(150)  NOT NULL,
    customer_phone  VARCHAR(30)   NOT NULL,
    device          VARCHAR(150)  NOT NULL,
    imei            VARCHAR(40),
    problem         VARCHAR(1000) NOT NULL,
    -- how the device looked when it came in (cızıq, sınıq ekran…) and what came with it (adapter, qab…)
    condition_note  VARCHAR(500),
    accessories     VARCHAR(300),
    passcode        VARCHAR(50),
    estimated_price NUMERIC(14,2),
    final_price     NUMERIC(14,2),
    prepaid         NUMERIC(14,2) NOT NULL DEFAULT 0,
    paid            NUMERIC(14,2) NOT NULL DEFAULT 0,
    due_date        DATE,
    work_note       VARCHAR(1000),
    warranty_days   INT,
    cancel_reason   VARCHAR(300),
    ready_sms_sent  BOOLEAN       NOT NULL DEFAULT FALSE,
    created_by      UUID          NOT NULL REFERENCES users(id),
    created_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
    started_at      TIMESTAMPTZ,
    ready_at        TIMESTAMPTZ,
    delivered_at    TIMESTAMPTZ,
    cancelled_at    TIMESTAMPTZ,
    UNIQUE (store_id, number)
);
CREATE INDEX ix_repair_orders_store ON repair_orders(store_id, status, created_at DESC);

ALTER TABLE cash_transactions DROP CONSTRAINT cash_transactions_kind_check;
ALTER TABLE cash_transactions ADD CONSTRAINT cash_transactions_kind_check CHECK (kind IN (
    'OPENING', 'DEPOSIT', 'WITHDRAWAL', 'TRANSFER_IN', 'TRANSFER_OUT',
    'DEBT_COLLECTION', 'SUPPLIER_PAYMENT', 'EXPENSE', 'EXPENSE_REVERSAL',
    'SALE', 'SALE_REFUND', 'COUNT_ADJUSTMENT', 'PAYMENT_REVERSAL', 'PURCHASE', 'COURIER_HANDOVER',
    'REPAIR_PAYMENT', 'REPAIR_REFUND'));
