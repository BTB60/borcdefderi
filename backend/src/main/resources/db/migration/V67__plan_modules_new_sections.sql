-- The newer sections became package modules (LOYALTY, INSTALLMENTS, WARRANTY, DELIVERY, ONLINE_ORDERS, CAMPAIGN,
-- ADS, ASSISTANT, BRANCHES, TELEGRAM). A package with a module list keeps what it had: the new sections are added
-- to it, so nothing a store uses today gets locked. NULL (= every section) stays NULL.
UPDATE subscription_plans
SET modules = CASE WHEN modules = '' THEN '' ELSE modules || ',' END
              || 'ADS,ASSISTANT,BRANCHES,CAMPAIGN,DELIVERY,INSTALLMENTS,LOYALTY,ONLINE_ORDERS,TELEGRAM,WARRANTY'
WHERE modules IS NOT NULL;
