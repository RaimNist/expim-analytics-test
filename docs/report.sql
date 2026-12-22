-- Report by product and marketplace for an inclusive date interval.
-- Bind :period_start and :period_end as dates (ISO YYYY-MM-DD).
-- Refunds and returned COGS appear on the date of the return.
-- Positive expense is a charge; negative expense is a refund/correction.
-- Each fact stream is pre-aggregated before UNION ALL to avoid fan-out.
WITH sale_costs AS (
    SELECT sale_id, SUM(quantity * unit_cost) AS cogs
    FROM fifo_allocations
    GROUP BY sale_id
),
return_costs AS (
    SELECT return_id, SUM(restock_quantity * unit_cost) AS cogs_reversed
    FROM return_allocations
    GROUP BY return_id
),
facts AS (
    SELECT s.listing_id,
           CAST(s.quantity AS BIGINT) * s.unit_price AS revenue,
           COALESCE(c.cogs, 0) AS cogs, 0 AS expenses
    FROM sales s
    LEFT JOIN sale_costs c ON c.sale_id = s.id
    WHERE s.sold_on BETWEEN :period_start AND :period_end

    UNION ALL

    SELECT s.listing_id, -r.refund_amount,
           -COALESCE(rc.cogs_reversed, 0), 0
    FROM sale_returns r
    JOIN sales s ON s.id = r.sale_id
    LEFT JOIN return_costs rc ON rc.return_id = r.id
    WHERE r.returned_on BETWEEN :period_start AND :period_end

    UNION ALL

    SELECT f.listing_id, 0, 0, f.amount
    FROM financial_operations f
    WHERE f.operation_on BETWEEN :period_start AND :period_end
),
totals AS (
    SELECT l.product_id, a.marketplace,
           SUM(f.revenue) AS revenue,
           SUM(f.cogs) AS cogs,
           SUM(f.expenses) AS expenses
    FROM facts f
    JOIN marketplace_listings l ON l.id = f.listing_id
    JOIN marketplace_accounts a ON a.id = l.account_id
    GROUP BY l.product_id, a.marketplace
)
SELECT p.sku, p.name, t.marketplace,
       t.revenue, t.cogs, t.expenses,
       t.revenue - t.cogs - t.expenses AS profit,
       CASE WHEN t.revenue > 0
            THEN ROUND(100.0 * (t.revenue - t.cogs - t.expenses) / t.revenue, 2)
            ELSE NULL END AS margin_pct
FROM totals t
JOIN products p ON p.id = t.product_id
ORDER BY p.sku, t.marketplace;
