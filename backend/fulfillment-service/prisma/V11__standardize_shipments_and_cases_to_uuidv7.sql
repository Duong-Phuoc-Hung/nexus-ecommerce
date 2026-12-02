-- =============================================================================
-- Migration V11: Standardize fulfillment_shipments & fulfillment_support_cases
-- legacy string IDs (shp_*, CS-*, NX-ORD-*, ord_*) to real RFC 9562 UUIDv7s.
-- Idempotent even when V4 re-runs.
-- =============================================================================

-- 1. Update or deduplicate fulfillment_shipments.id
DO $$
DECLARE
  m RECORD;
BEGIN
  FOR m IN
    SELECT * FROM (VALUES
      ('shp_01hqz222trk',     '01a2314b-ab5b-7449-9059-5dc796a55f3e'),
      ('shp_02ghtk5908112',   '01a2314b-af45-7606-bab9-e0385ba8a8bb'),
      ('shp_03vtp22100831',   '01a2314b-b32d-79da-a3e7-70bef9f90469'),
      ('shp_04ghn112233vn',   '01a2314b-b715-78c3-888c-400033edc76a'),
      ('shp_05ghn_failed',    '01a2314b-bafd-7519-820e-378805aff6ea'),
      ('shp_06ghtk_returned', '01a2314b-bee5-78fc-a84f-05d749b1c1fd')
    ) AS t(old_id, new_id)
  LOOP
    IF EXISTS (SELECT 1 FROM fulfillment_shipments WHERE id = m.new_id) THEN
      DELETE FROM fulfillment_shipments WHERE id = m.old_id;
    ELSE
      UPDATE fulfillment_shipments SET id = m.new_id WHERE id = m.old_id;
    END IF;
  END LOOP;
END $$;

-- 2. Sync fulfillment_shipments.order_id with commerce_orders.id UUIDs
UPDATE fulfillment_shipments SET order_id = '01a230fb-590f-7966-b955-3c9c40b41646' WHERE order_id = 'NX-ORD-8021';
UPDATE fulfillment_shipments SET order_id = '01a230fb-5cf7-787c-b9a8-ebe9183fbbaa' WHERE order_id = 'NX-ORD-8017';
UPDATE fulfillment_shipments SET order_id = '01a230fb-60df-7e19-8462-7e3a5cda441e' WHERE order_id = 'NX-ORD-8009';
UPDATE fulfillment_shipments SET order_id = '01a230fb-68af-7158-85f3-3655c8e2709a' WHERE order_id IN ('ord_01hqz555abc', 'NX-ORD-8005');
UPDATE fulfillment_shipments SET order_id = '01a2314b-ce85-7817-8169-fa3f74b287ed' WHERE order_id = 'NX-ORD-8030';
UPDATE fulfillment_shipments SET order_id = '01a2314b-d26e-7be7-b06f-ed20923bfa81' WHERE order_id = 'NX-ORD-8031';

-- 3. Update or deduplicate fulfillment_support_cases.id & order_id
DO $$
DECLARE
  m RECORD;
BEGIN
  FOR m IN
    SELECT * FROM (VALUES
      ('CS-4021', '01a2314b-c2cd-741c-8995-8a44deb2bc2e'),
      ('CS-4018', '01a2314b-c6b5-7935-91ef-a8a028749bb4'),
      ('CS-4012', '01a2314b-ca9d-7b9d-8204-4d2d10bf0948')
    ) AS t(old_id, new_id)
  LOOP
    IF EXISTS (SELECT 1 FROM fulfillment_support_cases WHERE id = m.new_id) THEN
      DELETE FROM fulfillment_support_cases WHERE id = m.old_id;
    ELSE
      UPDATE fulfillment_support_cases SET id = m.new_id WHERE id = m.old_id;
    END IF;
  END LOOP;
END $$;

UPDATE fulfillment_support_cases SET order_id = '01a230fb-68af-7158-85f3-3655c8e2709a' WHERE order_id = 'ord_01hqz555abc';
UPDATE fulfillment_support_cases SET order_id = '01a230fb-5cf7-787c-b9a8-ebe9183fbbaa' WHERE order_id = 'ord_01hqz888def';
UPDATE fulfillment_support_cases SET order_id = '01a230fb-60df-7e19-8462-7e3a5cda441e' WHERE order_id = 'ord_01hqz999ghi';
UPDATE fulfillment_support_cases SET order_id = '01a2314b-d656-7165-86d2-92824dadaf54' WHERE order_id = 'ORD-20261124-000010';
