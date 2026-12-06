-- Manual rollback of V74 (with deleting the V74 row from flyway_schema_history).
DELETE FROM member_permissions WHERE permission = 'TILL_LINE_EDIT';
ALTER TABLE member_permissions DROP CONSTRAINT IF EXISTS member_permissions_permission_check;
ALTER TABLE member_permissions ADD CONSTRAINT member_permissions_permission_check
    CHECK (permission IN ('CUSTOMER_DEBTS', 'COMPANY_RECEIVABLES', 'COMPANY_PAYABLES', 'REPORTS', 'CASH', 'EXPENSES',
                          'INVENTORY', 'SALES', 'TILL_SETTINGS', 'RETURN_APPROVE'));
