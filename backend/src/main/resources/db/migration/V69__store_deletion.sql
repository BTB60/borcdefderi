-- Platform admin "Mağazanı sil": for a suspended store / deleted branch or one whose subscription ran out. The
-- business data is wiped (as "Bütün məlumatları sil"), the store is marked deleted and leaves every admin list,
-- and its memberships are switched off (a user left with no store cannot sign in). The row itself stays, so the
-- audit log and the paid subscriptions keep their store. Additive only.
ALTER TABLE stores ADD COLUMN deleted_at TIMESTAMPTZ;
ALTER TABLE stores ADD COLUMN deleted_by UUID REFERENCES users(id);
