-- Bonus kart qaydaları (all off by default, so nothing changes for a store until the owner sets them):
--  * bonus_expiry_months: a card's bonus burns after that many months without a purchase (a warning SMS 7 days
--    before); 0 = never
--  * bonus_birthday_amount: bonus given on the customer's birthday (once a year)
--  * bonus_max_pay_percent: at most this share of a check may be paid with bonus
--  * bonus_weekdays: bonus multiplier per weekday, Mon..Sun, e.g. '1111112' = Sunday x2; NULL = x1 every day
--  * bonus_tiers: JSON [{"name":"Gümüş","min":500,"percent":3}, ...] — a card's percent rises with what the
--    customer has bought in total
--  * bonus_referral_amount: bonus for both cards when a customer brought by another one buys for the first time
--  * stamp_product_id / stamp_goal: möhür kartı — every N units of that product, one unit's price comes as bonus
--  * card_signup_enabled / card_signup_code / card_signup_percent: customers register their own card from a QR
-- New entry kinds: GIFT (birthday, referral, stamp card) and EXPIRE (burnt bonus). Additive only.
ALTER TABLE stores ADD COLUMN bonus_expiry_months INT NOT NULL DEFAULT 0 CHECK (bonus_expiry_months BETWEEN 0 AND 36);
ALTER TABLE stores ADD COLUMN bonus_birthday_amount NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (bonus_birthday_amount >= 0);
ALTER TABLE stores ADD COLUMN bonus_max_pay_percent INT NOT NULL DEFAULT 100 CHECK (bonus_max_pay_percent BETWEEN 1 AND 100);
ALTER TABLE stores ADD COLUMN bonus_weekdays VARCHAR(7) CHECK (bonus_weekdays ~ '^[1-5]{7}$');
ALTER TABLE stores ADD COLUMN bonus_tiers TEXT;
ALTER TABLE stores ADD COLUMN bonus_referral_amount NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (bonus_referral_amount >= 0);
ALTER TABLE stores ADD COLUMN stamp_product_id UUID REFERENCES products(id) ON DELETE SET NULL;
ALTER TABLE stores ADD COLUMN stamp_goal INT NOT NULL DEFAULT 0 CHECK (stamp_goal BETWEEN 0 AND 100);
ALTER TABLE stores ADD COLUMN card_signup_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE stores ADD COLUMN card_signup_code VARCHAR(12);
ALTER TABLE stores ADD COLUMN card_signup_percent NUMERIC(5,2) CHECK (card_signup_percent >= 0 AND card_signup_percent <= 50);
CREATE UNIQUE INDEX stores_card_signup_code ON stores (card_signup_code) WHERE card_signup_code IS NOT NULL;

ALTER TABLE loyalty_cards ADD COLUMN stamps INT NOT NULL DEFAULT 0 CHECK (stamps >= 0);
ALTER TABLE loyalty_cards ADD COLUMN referred_by UUID REFERENCES loyalty_cards(id) ON DELETE SET NULL;
ALTER TABLE loyalty_cards ADD COLUMN referral_rewarded BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE loyalty_cards ADD COLUMN birthday_year INT;
ALTER TABLE loyalty_cards ADD COLUMN expiry_warned_on DATE;
ALTER TABLE loyalty_cards ADD COLUMN self_signup BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE customer_bonus_entries DROP CONSTRAINT IF EXISTS customer_bonus_entries_kind_check;
ALTER TABLE customer_bonus_entries ADD CONSTRAINT customer_bonus_entries_kind_check
    CHECK (kind IN ('EARN', 'USE', 'REVERSE', 'ADJUST', 'GIFT', 'EXPIRE'));
