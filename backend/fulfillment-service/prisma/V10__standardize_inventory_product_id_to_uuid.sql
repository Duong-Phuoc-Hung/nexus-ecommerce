-- =============================================================================
-- Project Nexus - Fulfillment Service Migration V10
-- Standardize fulfillment_sku_inventories.product_id from BIGINT to VARCHAR(36)
-- to match catalog_products.id (UUIDv7)
-- =============================================================================

ALTER TABLE fulfillment_sku_inventories
  ALTER COLUMN product_id TYPE VARCHAR(36) USING product_id::text;

UPDATE fulfillment_sku_inventories SET product_id = '01a230fb-0ed5-77eb-94f1-b4dbfcea3546' WHERE product_id = '1001';
UPDATE fulfillment_sku_inventories SET product_id = '01a230fb-1a8f-70ac-a273-8586674f79a3' WHERE product_id = '1002';
UPDATE fulfillment_sku_inventories SET product_id = '01a230fb-16a7-766b-a4e1-cb5c8d378688' WHERE product_id = '1003';
UPDATE fulfillment_sku_inventories SET product_id = '01a230fb-1e77-79ad-804a-698761531110' WHERE product_id = '1004';
UPDATE fulfillment_sku_inventories SET product_id = '01a230fb-12bf-72ef-930f-724bef15326c' WHERE product_id = '1005';
UPDATE fulfillment_sku_inventories SET product_id = '01a230fb-0ed5-77eb-94f1-b4dbfcea3546' WHERE product_id = '1006';
