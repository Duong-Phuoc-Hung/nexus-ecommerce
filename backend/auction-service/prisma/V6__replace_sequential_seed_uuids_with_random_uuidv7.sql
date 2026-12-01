-- =============================================================================
-- Migration V6: Replace sequential seed UUIDs (01932f01-0101..0202) with real
-- RFC 9562 random UUIDv7s across auction_rooms, auction_bids, and product_id links.
-- =============================================================================

ALTER TABLE auction_bids DROP CONSTRAINT IF EXISTS fk_bid_auction;
ALTER TABLE auction_settlements DROP CONSTRAINT IF EXISTS fk_settlement_auction;
ALTER TABLE auction_extensions DROP CONSTRAINT IF EXISTS fk_extension_auction;

-- 1. Update auction_rooms & auction_bids IDs
UPDATE auction_rooms SET id = '01a230fb-496f-7741-93a4-2d7ca933f59d' WHERE id = '01932f01-0101-7000-8000-000000000001';
UPDATE auction_bids SET auction_id = '01a230fb-496f-7741-93a4-2d7ca933f59d' WHERE auction_id = '01932f01-0101-7000-8000-000000000001';
UPDATE auction_settlements SET auction_id = '01a230fb-496f-7741-93a4-2d7ca933f59d' WHERE auction_id = '01932f01-0101-7000-8000-000000000001';
UPDATE auction_extensions SET auction_id = '01a230fb-496f-7741-93a4-2d7ca933f59d' WHERE auction_id = '01932f01-0101-7000-8000-000000000001';

UPDATE auction_rooms SET id = '01a230fb-4d57-7251-846b-6b8ef5ec864f' WHERE id = '01932f01-0102-7000-8000-000000000002';
UPDATE auction_bids SET auction_id = '01a230fb-4d57-7251-846b-6b8ef5ec864f' WHERE auction_id = '01932f01-0102-7000-8000-000000000002';
UPDATE auction_settlements SET auction_id = '01a230fb-4d57-7251-846b-6b8ef5ec864f' WHERE auction_id = '01932f01-0102-7000-8000-000000000002';
UPDATE auction_extensions SET auction_id = '01a230fb-4d57-7251-846b-6b8ef5ec864f' WHERE auction_id = '01932f01-0102-7000-8000-000000000002';

UPDATE auction_bids SET id = '01a230fb-513f-7160-b4a9-28c4f3ce83f1' WHERE id = '01932f01-0201-7000-8000-000000000001';
UPDATE auction_bids SET id = '01a230fb-5527-718e-a2a3-a20427896eb7' WHERE id = '01932f01-0202-7000-8000-000000000002';

-- 2. Sync product_id correlation IDs with catalog_products V11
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
    UPDATE auction_rooms SET product_id = mapping.new_id WHERE product_id = mapping.old_id;
  END LOOP;
END $$;

ALTER TABLE auction_bids
  ADD CONSTRAINT fk_bid_auction FOREIGN KEY (auction_id) REFERENCES auction_rooms(id) ON DELETE CASCADE;
ALTER TABLE auction_settlements
  ADD CONSTRAINT fk_settlement_auction FOREIGN KEY (auction_id) REFERENCES auction_rooms(id) ON DELETE RESTRICT;
ALTER TABLE auction_extensions
  ADD CONSTRAINT fk_extension_auction FOREIGN KEY (auction_id) REFERENCES auction_rooms(id) ON DELETE CASCADE;
