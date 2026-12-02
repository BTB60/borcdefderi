-- Dəvət proqramı: a store shares its link (/register?ref=CODE); when the invited store pays for its first
-- package, both get bonus days (platform setting referral_days, default 30; 0 switches it off). A referrer with
-- no active package keeps the days in referral_bonus_days until its next paid approval. Additive only.
ALTER TABLE stores ADD COLUMN referral_code VARCHAR(12);
ALTER TABLE stores ADD COLUMN referred_by UUID REFERENCES stores(id);
ALTER TABLE stores ADD COLUMN referral_bonus_days INT NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX stores_referral_code ON stores (referral_code) WHERE referral_code IS NOT NULL;
CREATE INDEX stores_referred_by ON stores (referred_by) WHERE referred_by IS NOT NULL;

CREATE TABLE referral_rewards (
    id               UUID        PRIMARY KEY,
    referrer_store   UUID        NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
    referee_store    UUID        NOT NULL UNIQUE REFERENCES stores(id) ON DELETE CASCADE,
    subscription_id  UUID        NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
    days             INT         NOT NULL CHECK (days > 0),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO platform_settings (key, value) VALUES ('referral_days', '30') ON CONFLICT (key) DO NOTHING;
