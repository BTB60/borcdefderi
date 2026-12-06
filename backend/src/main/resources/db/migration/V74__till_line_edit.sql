-- Kassa: a cashier may change a scanned line's quantity / price with the arrow keys only when the owner allows it.
-- Additive only. Rollback: db/rollback/V74__undo.sql.

ALTER TABLE member_permissions DROP CONSTRAINT IF EXISTS member_permissions_permission_check;
ALTER TABLE member_permissions ADD CONSTRAINT member_permissions_permission_check
    CHECK (permission IN ('CUSTOMER_DEBTS', 'COMPANY_RECEIVABLES', 'COMPANY_PAYABLES', 'REPORTS', 'CASH', 'EXPENSES',
                          'INVENTORY', 'SALES', 'TILL_SETTINGS', 'RETURN_APPROVE', 'TILL_LINE_EDIT'));
