SELECT
    p.id AS product_id,
    p.name AS product_name,
    m.id AS marketplace_id,
    m.code AS marketplace_code,
    m.name AS marketplace_name,
    COALESCE(SUM(fe.amount) FILTER (WHERE fe.entry_type IN ('revenue', 'refund')), 0) AS revenue,
    COALESCE(-SUM(fe.amount) FILTER (WHERE fe.entry_type IN ('cogs', 'cogs_reversal')), 0) AS cogs,
    COALESCE(-SUM(fe.amount) FILTER (WHERE fe.entry_type = 'expense'), 0) AS expenses,
    COALESCE(SUM(fe.amount), 0) AS profit
FROM financial_entries fe
LEFT JOIN products p ON p.id = fe.product_id
LEFT JOIN marketplaces m ON m.id = fe.marketplace_id
WHERE fe.occurred_at >= :from
  AND fe.occurred_at <= :to
GROUP BY p.id, p.name, m.id, m.code, m.name
ORDER BY profit DESC
