-- =============================================================================
-- Migration V11: Standardize legacy addr_* IDs in user_addresses to real UUIDv7
-- =============================================================================

UPDATE user_addresses
SET id = '01a2314b-df11-7a34-9c12-8b7e45f12a01'
WHERE id = 'addr_1794811613005_15i5i';
