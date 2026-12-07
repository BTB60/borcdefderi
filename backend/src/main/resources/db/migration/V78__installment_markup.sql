-- Taksit əlavəsi (faiz): the extra a store charges for paying in parts. It is added to the customer's debt when the
-- plan is made (one "Borc artır" ledger entry) and kept on the plan so the schedule and the printout can show it.
ALTER TABLE installment_plans
    ADD COLUMN markup         NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (markup >= 0),
    ADD COLUMN markup_percent NUMERIC(5,2)  NOT NULL DEFAULT 0 CHECK (markup_percent >= 0 AND markup_percent <= 100),
    ADD COLUMN every_months   INT           NOT NULL DEFAULT 1 CHECK (every_months BETWEEN 1 AND 12);
