-- Telegram: besides the evening report, a monthly report (sales, profit, stock) goes out on the 1st for the month
-- before. The owner can switch it off; telegram_monthly_sent is the first day of the last month that was sent.
ALTER TABLE stores ADD COLUMN telegram_monthly BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE stores ADD COLUMN telegram_monthly_sent DATE;
