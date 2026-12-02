-- =============================================================================
-- Project Nexus - Auction Service Migration V7
-- Persist penalized/timed-out bidder IDs on auction_settlements so runner-up
-- handover remains safe across auction-service restarts.
-- =============================================================================

ALTER TABLE auction_settlements
  ADD COLUMN IF NOT EXISTS penalized_bidder_ids JSONB NOT NULL DEFAULT '[]'::jsonb;
