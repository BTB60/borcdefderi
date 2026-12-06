-- Manual rollback of V76 (with deleting the V76 row from flyway_schema_history).
DELETE FROM member_permissions WHERE permission IN ('TILL_VOID', 'TILL_DRAWER', 'SALES_CREDIT', 'COST_VIEW', 'SHIFT_CLOSE', 'TILL_REPRINT');
ALTER TABLE member_permissions DROP CONSTRAINT IF EXISTS member_permissions_permission_check;
ALTER TABLE member_permissions ADD CONSTRAINT member_permissions_permission_check
    CHECK (permission IN ('CUSTOMER_DEBTS', 'COMPANY_RECEIVABLES', 'COMPANY_PAYABLES', 'REPORTS', 'CASH', 'EXPENSES',
                          'INVENTORY', 'SALES', 'TILL_SETTINGS', 'RETURN_APPROVE', 'TILL_LINE_EDIT', 'TILL_DISCOUNT'));
