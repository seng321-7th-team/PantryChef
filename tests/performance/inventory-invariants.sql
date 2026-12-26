-- psql -X -At -v ON_ERROR_STOP=1 -v run_id=... -v phase=baseline|after -f inventory-invariants.sql
-- Read-only snapshot; reconcile persisted logical keys with perf_post_attempt/perf_post_outcome from raw k6 JSON.
\set ON_ERROR_STOP on
BEGIN READ ONLY;
SELECT current_database() = 'pantrychef_s4_performance'
  AND :'run_id' ~ '^[A-Za-z0-9_-]{8,24}$'
  AND :'phase' IN ('baseline', 'after') AS allowed \gset
\if :allowed
\else
  \echo Invalid isolated database, run ID or snapshot phase
  SELECT 1 / 0;
\endif
WITH params AS (
  SELECT 's4perf-' || :'run_id' || '-' AS prefix, :'phase' AS phase
), tomato AS (
  SELECT i.id, i.unit, s.on_hand, s.reserved, s.available
  FROM ingredients i JOIN inventory s ON s.ingredient_id = i.id WHERE i.name = 'Tomato'
), reference_ingredient AS (
  SELECT i.id, s.on_hand, s.reserved, s.available FROM ingredients i
  JOIN inventory s ON s.ingredient_id = i.id WHERE i.name = 'S4 Performance Reference Ingredient'
), workload AS (
  SELECT o.* FROM orders o CROSS JOIN params p WHERE starts_with(o.note, p.prefix)
), reference_orders AS (
  SELECT * FROM orders WHERE starts_with(note, 'S4-PERFORMANCE-REFERENCE-')
), inventory_snapshot AS (
  SELECT i.id, i.name, i.unit, i.active, s.ingredient_id IS NOT NULL AS present,
    s.on_hand, s.reserved, s.available,
    COALESCE((SELECT sum(r.quantity) FROM reservations r WHERE r.status = 'ACTIVE' AND r.ingredient_id = i.id), 0) AS active_reserved
  FROM ingredients i LEFT JOIN inventory s ON s.ingredient_id = i.id
), checks AS (
  SELECT
    (SELECT count(*) FROM workload) AS created,
    (SELECT count(*) FROM reference_orders WHERE status = 'READY') AS ready_references,
    (SELECT count(*) FROM reference_orders) AS reference_count,
    (SELECT count(*) FROM orders) AS total_orders,
    (SELECT count(*) FROM ingredients) AS ingredients,
    (SELECT count(*) FROM menu_items) AS menu_items,
    (SELECT count(*) FROM stock_movements) AS total_movements,
    (SELECT count(*) FROM workload WHERE status <> 'PENDING' OR preparation_started_at IS NOT NULL OR ready_at IS NOT NULL OR cancelled_at IS NOT NULL) AS wrong_status,
    (SELECT count(*) - count(DISTINCT note) FROM workload) AS duplicate_keys,
    (SELECT count(*) FROM workload w WHERE
      (SELECT count(*) FROM order_items oi WHERE oi.order_id = w.id) <> 1 OR
      (SELECT count(*) FROM order_items oi WHERE oi.order_id = w.id AND oi.menu_item_name_snapshot = 'Tomato Soup' AND oi.quantity = 1) <> 1) AS invalid_items,
    (SELECT count(*) FROM workload w WHERE
      (SELECT count(*) FROM reservations r WHERE r.order_id = w.id) <> 1 OR
      (SELECT count(*) FROM reservations r JOIN tomato t ON t.id = r.ingredient_id WHERE r.order_id = w.id AND r.status = 'ACTIVE' AND r.quantity = 300 AND r.unit_snapshot = 'g') <> 1) AS invalid_reservations,
    (SELECT count(*) FROM workload w WHERE
      (SELECT count(*) FROM stock_movements m WHERE m.order_id = w.id) <> 1 OR
      (SELECT count(*) FROM stock_movements m JOIN tomato t ON t.id = m.ingredient_id WHERE m.order_id = w.id AND m.type = 'RESERVE' AND m.quantity = 300 AND m.unit_snapshot = 'g' AND m.on_hand_after = 540000 AND m.reserved_after >= 300 AND mod(m.reserved_after, 300) = 0) <> 1) AS invalid_movements,
    (SELECT count(*) FROM workload w WHERE
      (SELECT count(*) FROM idempotency_records k WHERE k.idempotency_key = w.note AND k.operation_scope = 'POST /orders' AND k.state = 'COMPLETED' AND k.response_status = 201 AND k.response_body ->> 'id' = w.id::text AND k.user_id = w.created_by) <> 1) AS invalid_completed_keys,
    (SELECT count(*) FROM idempotency_records k CROSS JOIN params p WHERE starts_with(k.idempotency_key, p.prefix) AND NOT EXISTS (SELECT 1 FROM workload w WHERE w.note = k.idempotency_key)) AS orphan_keys,
    (SELECT count(*) FROM inventory_snapshot s WHERE NOT present OR s.available IS NULL OR s.on_hand IS NULL OR s.reserved IS NULL OR s.available <> s.on_hand - s.reserved OR s.available < 0 OR s.on_hand < 0 OR s.reserved < 0 OR s.reserved <> s.active_reserved)
      + (SELECT count(*) FROM inventory s WHERE NOT EXISTS (SELECT 1 FROM ingredients i WHERE i.id = s.ingredient_id)) AS invalid_inventory,
    (SELECT count(*) FROM inventory) AS inventory_rows,
    (SELECT count(*) FROM reservations r JOIN reference_orders o ON o.id = r.order_id JOIN reference_ingredient i ON i.id = r.ingredient_id WHERE r.status = 'CONSUMED' AND r.quantity = 100) AS reference_consumed,
    (SELECT count(*) FROM stock_movements m JOIN reference_ingredient i ON i.id = m.ingredient_id) AS reference_movements,
    (SELECT count(*) FROM reservations r JOIN reference_orders o ON o.id = r.order_id JOIN tomato t ON t.id = r.ingredient_id) AS reference_tomato_reservations,
    (SELECT count(*) FROM stock_movements m JOIN reference_orders o ON o.id = m.order_id JOIN tomato t ON t.id = m.ingredient_id) AS reference_tomato_movements
), evaluated AS (
  SELECT c.*, ((SELECT count(DISTINCT m.reserved_after) FROM stock_movements m JOIN workload w ON w.id = m.order_id JOIN tomato t ON t.id = m.ingredient_id WHERE m.type = 'RESERVE' AND m.reserved_after BETWEEN 300 AND 300 * c.created) <> c.created) AS invalid_movement_sequence,
    ((SELECT count(*) FROM tomato WHERE unit = 'g' AND on_hand = 540000 AND reserved = 300 * c.created AND available = 540000 - 300 * c.created) <> 1) AS invalid_tomato,
    ((SELECT count(*) FROM reference_ingredient WHERE on_hand = 50000 AND reserved = 0 AND available = 50000) <> 1) AS invalid_reference_stock,
    (c.reference_count <> 500 OR c.ready_references <> 500 OR c.reference_consumed <> 500 OR c.reference_movements <> 1001 OR c.reference_tomato_reservations <> 0 OR c.reference_tomato_movements <> 0 OR c.total_orders <> 500 + c.created OR c.ingredients <> 55 OR c.inventory_rows <> 55 OR c.menu_items <> 20) AS invalid_fixture,
    ((SELECT phase FROM params) = 'baseline' AND c.created <> 0) AS dirty_baseline
  FROM checks c
)
SELECT jsonb_build_object(
  'database', current_database(), 'phase', :'phase', 'runId', :'run_id',
  'observedAt', clock_timestamp(), 'postgres', current_setting('server_version'),
  'counts', to_jsonb(e), 'tomato', (SELECT to_jsonb(t) FROM tomato t LIMIT 1),
  'referenceIngredient', (SELECT to_jsonb(r) FROM reference_ingredient r LIMIT 1),
  'inventorySnapshot', (SELECT jsonb_agg(to_jsonb(s) ORDER BY s.id) FROM inventory_snapshot s),
  'persistedOrders', COALESCE((SELECT jsonb_agg(jsonb_build_object('key', note, 'orderId', id, 'status', status) ORDER BY note) FROM workload), '[]'::jsonb),
  'violations', e.wrong_status + e.duplicate_keys + e.invalid_items + e.invalid_reservations + e.invalid_movements + e.invalid_movement_sequence::int + e.invalid_completed_keys + e.orphan_keys + e.invalid_inventory + e.invalid_tomato::int + e.invalid_reference_stock::int + e.invalid_fixture::int + e.dirty_baseline::int
) FROM evaluated e;
COMMIT;
