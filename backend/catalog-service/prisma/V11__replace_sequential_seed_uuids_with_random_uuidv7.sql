-- =============================================================================
-- Migration V11: Replace sequential seed UUIDs (01932f01-0001..0015) with real
-- RFC 9562 random UUIDv7s across catalog_products and all referencing tables.
-- =============================================================================

ALTER TABLE catalog_product_images DROP CONSTRAINT IF EXISTS fk_image_product;
ALTER TABLE catalog_product_attributes DROP CONSTRAINT IF EXISTS fk_attribute_product;
ALTER TABLE catalog_favorites DROP CONSTRAINT IF EXISTS fk_favorite_product;
ALTER TABLE catalog_product_reviews DROP CONSTRAINT IF EXISTS fk_review_product;
ALTER TABLE catalog_moderation_cases DROP CONSTRAINT IF EXISTS catalog_moderation_cases_product_id_fkey;
ALTER TABLE catalog_moderation_actions DROP CONSTRAINT IF EXISTS catalog_moderation_actions_case_id_fkey;
ALTER TABLE catalog_moderation_reports DROP CONSTRAINT IF EXISTS catalog_moderation_reports_case_id_fkey;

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
    UPDATE catalog_products SET id = mapping.new_id WHERE id = mapping.old_id;
    UPDATE catalog_product_images SET product_id = mapping.new_id WHERE product_id = mapping.old_id;
    UPDATE catalog_product_attributes SET product_id = mapping.new_id WHERE product_id = mapping.old_id;
    UPDATE catalog_favorites SET product_id = mapping.new_id WHERE product_id = mapping.old_id;
    UPDATE catalog_product_reviews SET product_id = mapping.new_id WHERE product_id = mapping.old_id;
    UPDATE catalog_moderation_cases SET product_id = mapping.new_id WHERE product_id = mapping.old_id;
    UPDATE catalog_moderation_cases SET id = mapping.new_id WHERE id = mapping.old_id;
    UPDATE catalog_moderation_actions SET case_id = mapping.new_id WHERE case_id = mapping.old_id;
    UPDATE catalog_moderation_reports SET case_id = mapping.new_id WHERE case_id = mapping.old_id;
  END LOOP;
END $$;

ALTER TABLE catalog_product_images
  ADD CONSTRAINT fk_image_product FOREIGN KEY (product_id) REFERENCES catalog_products(id) ON DELETE CASCADE;
ALTER TABLE catalog_product_attributes
  ADD CONSTRAINT fk_attribute_product FOREIGN KEY (product_id) REFERENCES catalog_products(id) ON DELETE CASCADE;
ALTER TABLE catalog_favorites
  ADD CONSTRAINT fk_favorite_product FOREIGN KEY (product_id) REFERENCES catalog_products(id) ON DELETE CASCADE;
ALTER TABLE catalog_product_reviews
  ADD CONSTRAINT fk_review_product FOREIGN KEY (product_id) REFERENCES catalog_products(id) ON DELETE CASCADE;
ALTER TABLE catalog_moderation_cases
  ADD CONSTRAINT catalog_moderation_cases_product_id_fkey FOREIGN KEY (product_id) REFERENCES catalog_products(id) ON DELETE CASCADE;
ALTER TABLE catalog_moderation_actions
  ADD CONSTRAINT catalog_moderation_actions_case_id_fkey FOREIGN KEY (case_id) REFERENCES catalog_moderation_cases(id) ON DELETE CASCADE;
ALTER TABLE catalog_moderation_reports
  ADD CONSTRAINT catalog_moderation_reports_case_id_fkey FOREIGN KEY (case_id) REFERENCES catalog_moderation_cases(id) ON DELETE CASCADE;
