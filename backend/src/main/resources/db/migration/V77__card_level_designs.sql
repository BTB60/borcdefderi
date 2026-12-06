-- Bonus kart dizaynları səviyyəyə görə və mağazanın öz yüklədiyi dizaynlar.
--  * card_artworks: a card front the owner made in CorelDRAW / Illustrator / Canva and uploaded (PNG, JPG, PDF or SVG
--    turned into PNG in the browser). "original" is the file as uploaded (for the print shop); "card" is the front cut
--    to the card (bleed removed), at most 1011 px wide, as the apps and the printed card show it.
--  * stores.card_level_designs: {"<tier name>": {"artworkId": ..., "color1": ..., "color2": ..., "textColor": ...,
--    "title": ..., "plain": true}} — the look a card takes once its holder reaches that bonus level. NULL = every
--    card uses the store's own design. Additive only.
CREATE TABLE card_artworks (
    id              UUID PRIMARY KEY,
    store_id        UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
    name            VARCHAR(80) NOT NULL,
    original        BYTEA NOT NULL,
    original_type   VARCHAR(40) NOT NULL,
    original_name   VARCHAR(200),
    card            BYTEA NOT NULL,
    card_type       VARCHAR(20) NOT NULL,
    width_px        INT NOT NULL,
    height_px       INT NOT NULL,
    bleed           BOOLEAN NOT NULL DEFAULT FALSE,
    created_by      UUID,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX card_artworks_store ON card_artworks (store_id, created_at DESC);

ALTER TABLE stores ADD COLUMN card_level_designs JSONB;
