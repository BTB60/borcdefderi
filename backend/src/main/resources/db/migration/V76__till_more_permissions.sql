-- Kassa: six more things the owner hands out one by one: taking a product off the receipt / cancelling a sale
-- (TILL_VOID), opening the cash drawer without a sale (TILL_DRAWER), selling on credit (SALES_CREDIT), seeing the
-- purchase price / cost (COST_VIEW), closing the shift (SHIFT_CLOSE) and printing a receipt again (TILL_REPRINT).
-- Members who sell today keep closing their own shift; the owner turns on the rest per employee.
-- Additive only. Rollback: db/rollback/V76__undo.sql.

ALTER TABLE member_permissions DROP CONSTRAINT IF EXISTS member_permissions_permission_check;
ALTER TABLE member_permissions ADD CONSTRAINT member_permissions_permission_check
    CHECK (permission IN ('CUSTOMER_DEBTS', 'COMPANY_RECEIVABLES', 'COMPANY_PAYABLES', 'REPORTS', 'CASH', 'EXPENSES',
                          'INVENTORY', 'SALES', 'TILL_SETTINGS', 'RETURN_APPROVE', 'TILL_LINE_EDIT', 'TILL_DISCOUNT',
                          'TILL_VOID', 'TILL_DRAWER', 'SALES_CREDIT', 'COST_VIEW', 'SHIFT_CLOSE', 'TILL_REPRINT'));

INSERT INTO member_permissions (member_id, permission)
SELECT mp.member_id, 'SHIFT_CLOSE' FROM member_permissions mp
WHERE mp.permission = 'SALES'
ON CONFLICT DO NOTHING;
