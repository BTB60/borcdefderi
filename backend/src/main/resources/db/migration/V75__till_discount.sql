-- Kassa: a cashier may give a discount (line or receipt, beyond the customer's standing one) only with the owner's permission.
-- Additive only. Rollback: db/rollback/V75__undo.sql.

ALTER TABLE member_permissions DROP CONSTRAINT IF EXISTS member_permissions_permission_check;
ALTER TABLE member_permissions ADD CONSTRAINT member_permissions_permission_check
    CHECK (permission IN ('CUSTOMER_DEBTS', 'COMPANY_RECEIVABLES', 'COMPANY_PAYABLES', 'REPORTS', 'CASH', 'EXPENSES',
                          'INVENTORY', 'SALES', 'TILL_SETTINGS', 'RETURN_APPROVE', 'TILL_LINE_EDIT', 'TILL_DISCOUNT'));
