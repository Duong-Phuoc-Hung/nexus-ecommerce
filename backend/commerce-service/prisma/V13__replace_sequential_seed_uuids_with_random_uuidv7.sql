-- =============================================================================
-- Migration V13: Replace sequential seed UUIDs for commerce_orders (019310c2-...)
-- and commerce_promotions (01934000-...) with real RFC 9562 random UUIDv7s,
-- and sync product_id references with catalog_products V11.
-- =============================================================================

ALTER TABLE commerce_order_items DROP CONSTRAINT IF EXISTS fk_order_item_order;
ALTER TABLE commerce_payments DROP CONSTRAINT IF EXISTS fk_payment_order;
ALTER TABLE commerce_invoices DROP CONSTRAINT IF EXISTS fk_invoice_order;
ALTER TABLE commerce_checkout_idempotency DROP CONSTRAINT IF EXISTS fk_checkout_idempotency_order;
ALTER TABLE commerce_stock_reservations DROP CONSTRAINT IF EXISTS fk_stock_reservations_order;
ALTER TABLE commerce_promotion_usages DROP CONSTRAINT IF EXISTS commerce_promotion_usages_promotion_id_fkey;
ALTER TABLE commerce_promotion_usages DROP CONSTRAINT IF EXISTS commerce_promotion_usages_order_id_fkey;

-- 1. Replace commerce_orders sequential seed UUIDs
DO $$
DECLARE
  mapping RECORD;
BEGIN
  FOR mapping IN
    SELECT * FROM (VALUES
      ('019310c2-5501-7000-8000-000000008021', '01a230fb-590f-7966-b955-3c9c40b41646'),
      ('019310c2-5501-7000-8000-000000008017', '01a230fb-5cf7-787c-b9a8-ebe9183fbbaa'),
      ('019310c2-5501-7000-8000-000000008009', '01a230fb-60df-7e19-8462-7e3a5cda441e'),
      ('019310c2-5501-7000-8000-000000007998', '01a230fb-64c7-7147-92c8-bb6cab3bf030'),
      ('019310c2-5501-7000-8000-00000000555a', '01a230fb-68af-7158-85f3-3655c8e2709a')
    ) AS t(old_id, new_id)
  LOOP
    IF EXISTS (SELECT 1 FROM commerce_orders WHERE id = mapping.new_id) THEN
      DELETE FROM commerce_order_items WHERE order_id = mapping.old_id;
      DELETE FROM commerce_payments WHERE order_id = mapping.old_id;
      DELETE FROM commerce_invoices WHERE order_id = mapping.old_id;
      DELETE FROM commerce_checkout_idempotency WHERE order_id = mapping.old_id;
      DELETE FROM commerce_stock_reservations WHERE order_id = mapping.old_id;
      DELETE FROM commerce_promotion_usages WHERE order_id = mapping.old_id;
      DELETE FROM commerce_orders WHERE id = mapping.old_id;
    ELSE
      UPDATE commerce_orders SET id = mapping.new_id WHERE id = mapping.old_id;
      UPDATE commerce_order_items SET order_id = mapping.new_id WHERE order_id = mapping.old_id;
      UPDATE commerce_payments SET order_id = mapping.new_id WHERE order_id = mapping.old_id;
      UPDATE commerce_invoices SET order_id = mapping.new_id WHERE order_id = mapping.old_id;
      UPDATE commerce_checkout_idempotency SET order_id = mapping.new_id WHERE order_id = mapping.old_id;
      UPDATE commerce_stock_reservations SET order_id = mapping.new_id WHERE order_id = mapping.old_id;
      UPDATE commerce_promotion_usages SET order_id = mapping.new_id WHERE order_id = mapping.old_id;
    END IF;
  END LOOP;
END $$;

-- 2. Replace commerce_promotions sequential seed UUIDs
DO $$
DECLARE
  mapping RECORD;
BEGIN
  FOR mapping IN
    SELECT * FROM (VALUES
      ('01934000-0001-7000-8000-000000000001', '01a230fb-6c97-7d88-b40f-04cd81fea6d3'),
      ('01934000-0002-7000-8000-000000000002', '01a230fb-707f-7bfb-ab75-f34d252d8ba3'),
      ('01934000-0003-7000-8000-000000000003', '01a230fb-7467-7f79-b08a-62c73003e494')
    ) AS t(old_id, new_id)
  LOOP
    UPDATE commerce_promotions SET id = mapping.new_id WHERE id = mapping.old_id;
    UPDATE commerce_promotion_usages SET promotion_id = mapping.new_id WHERE promotion_id = mapping.old_id;
  END LOOP;
END $$;

-- 3. Sync product_id correlation IDs with catalog_products V11
DO $$
DECLARE
  mapping RECORD;
BEGIN
  FOR mapping IN
    SELECT * FROM (VALUES
      ('01932f01-0001-7000-8000-000000000001', '01a230fb-0ed5-77eb-94f1-b4dbfcea3546'),
      ('01932f01-0002-7000-8000-000000000002', '01a230fb-12bf-72ef-930f-724bef15326c'),
      ('01932f01-0003-7000-8000-000000000003', '01a230fb-16a7-766b-a4e1-cb5c8d378688'),
      ('01932f01-0004-7000-8000-000000000004', '01a230fb-1a8f-70ac-a273-8586674f79a3'),
      ('01932f01-0005-7000-8000-000000000005', '01a230fb-1e77-79ad-804a-698761531110'),
      ('01932f01-0006-7000-8000-000000000006', '01a230fb-225f-7f5a-b06b-b29471b7b5be'),
      ('01932f01-0007-7000-8000-000000000007', '01a230fb-2647-7c51-8123-c74a189c7cac'),
      ('01932f01-0008-7000-8000-000000000008', '01a230fb-2a2f-77c8-9501-ad218a76b51c'),
      ('01932f01-0009-7000-8000-000000000009', '01a230fb-2e17-7279-a8d7-9ebc05accb88'),
      ('01932f01-0010-7000-8000-000000000010', '01a230fb-31ff-7295-99c7-05d7ec4ffa5b'),
      ('01932f01-0011-7000-8000-000000000011', '01a230fb-35e7-748e-8d5c-07d995ffff2b'),
      ('01932f01-0012-7000-8000-000000000012', '01a230fb-39cf-7c55-897e-7f53700dcd20'),
      ('01932f01-0013-7000-8000-000000000013', '01a230fb-3db7-7e63-a3eb-9421dc6b1ca5'),
      ('01932f01-0014-7000-8000-000000000014', '01a230fb-419f-7d67-a858-6060e283de1f'),
      ('01932f01-0015-7000-8000-000000000015', '01a230fb-4587-7718-9df0-16dcae9f0e40')
    ) AS t(old_id, new_id)
  LOOP
    UPDATE commerce_cart_items SET product_id = mapping.new_id WHERE product_id = mapping.old_id;
    UPDATE commerce_order_items SET product_id = mapping.new_id WHERE product_id = mapping.old_id;
    UPDATE commerce_stock_reservations SET product_id = mapping.new_id WHERE product_id = mapping.old_id;
  END LOOP;
END $$;

ALTER TABLE commerce_order_items
  ADD CONSTRAINT fk_order_item_order FOREIGN KEY (order_id) REFERENCES commerce_orders(id) ON DELETE CASCADE;
ALTER TABLE commerce_payments
  ADD CONSTRAINT fk_payment_order FOREIGN KEY (order_id) REFERENCES commerce_orders(id) ON DELETE RESTRICT;
ALTER TABLE commerce_invoices
  ADD CONSTRAINT fk_invoice_order FOREIGN KEY (order_id) REFERENCES commerce_orders(id) ON DELETE RESTRICT;
ALTER TABLE commerce_checkout_idempotency
  ADD CONSTRAINT fk_checkout_idempotency_order FOREIGN KEY (order_id) REFERENCES commerce_orders(id) ON DELETE CASCADE;
ALTER TABLE commerce_stock_reservations
  ADD CONSTRAINT fk_stock_reservations_order FOREIGN KEY (order_id) REFERENCES commerce_orders(id) ON DELETE CASCADE;
ALTER TABLE commerce_promotion_usages
  ADD CONSTRAINT commerce_promotion_usages_promotion_id_fkey FOREIGN KEY (promotion_id) REFERENCES commerce_promotions(id) ON DELETE RESTRICT;
ALTER TABLE commerce_promotion_usages
  ADD CONSTRAINT commerce_promotion_usages_order_id_fkey FOREIGN KEY (order_id) REFERENCES commerce_orders(id) ON DELETE SET NULL;

-- 4. Standardize legacy seed order_code 'ord_01hqz555abc' to NX-ORD-8005
UPDATE commerce_orders
SET order_code = 'NX-ORD-8005'
WHERE order_code = 'ord_01hqz555abc'
  AND NOT EXISTS (SELECT 1 FROM commerce_orders WHERE order_code = 'NX-ORD-8005');

-- 5. Sync legacy seed commerce_order_items.product_id strings to catalog_products UUIDv7s
UPDATE commerce_order_items SET product_id = '01a230fb-1a8f-70ac-a273-8586674f79a3' WHERE product_id = 'prod_nexus_air';
UPDATE commerce_order_items SET product_id = '01a230fb-16a7-766b-a4e1-cb5c8d378688' WHERE product_id = 'prod_retro_35';
UPDATE commerce_order_items SET product_id = '01a230fb-1e77-79ad-804a-698761531110' WHERE product_id = 'prod_sport_s2';
UPDATE commerce_order_items SET product_id = '01a230fb-225f-7f5a-b06b-b29471b7b5be' WHERE product_id = 'prod_lamp_nordic';
UPDATE commerce_order_items SET product_id = '01a230fb-0ed5-77eb-94f1-b4dbfcea3546' WHERE product_id = 'prod_01hqz999xyz';
