-- "Filialı sil" (Təhlükəli zona): the owner closes a branch. Nothing is erased — the store is SUSPENDED with
-- closed_at / closed_by set and every membership in it deactivated, so it vanishes from the owner's and the
-- employees' screens; its data stays for the records and the platform admin can bring it back. Additive only.
ALTER TABLE stores ADD COLUMN closed_at TIMESTAMPTZ;
ALTER TABLE stores ADD COLUMN closed_by UUID REFERENCES users(id);
