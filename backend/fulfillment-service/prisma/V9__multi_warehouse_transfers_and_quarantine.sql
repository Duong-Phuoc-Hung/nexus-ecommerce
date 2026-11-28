-- =============================================================================
-- Project Nexus - Multi-Warehouse, Inter-Warehouse Transfers & Quarantine (SRS 3.6.1)
-- Database: PostgreSQL (nexus_fulfillment_db - Port 5436)
-- =============================================================================

-- 1. Thêm kho mẫu WH_003 (Kho Miền Trung - Đà Nẵng)
INSERT INTO fulfillment_warehouses (code, name, address, city, is_active)
VALUES ('WH_003', 'Kho Miền Trung - Đà Nẵng', 'Khu Công Nghiệp Hòa Khánh, Quận Liên Chiểu', 'Đà Nẵng', TRUE)
ON CONFLICT (code) DO NOTHING;

-- 2. Thêm cột phân loại hàng cách ly (quarantine) và hư hại (damaged) vào bảng tồn kho
ALTER TABLE fulfillment_sku_inventories
  ADD COLUMN IF NOT EXISTS quarantine_quantity INT DEFAULT 0,
  ADD COLUMN IF NOT EXISTS damaged_quantity INT DEFAULT 0;

-- 3. Tạo bảng phiếu điều chuyển kho (fulfillment_warehouse_transfers)
CREATE TABLE IF NOT EXISTS fulfillment_warehouse_transfers (
  id VARCHAR(50) PRIMARY KEY,
  transfer_code VARCHAR(50) UNIQUE NOT NULL,
  from_warehouse_id BIGINT NOT NULL REFERENCES fulfillment_warehouses(id) ON DELETE RESTRICT,
  to_warehouse_id BIGINT NOT NULL REFERENCES fulfillment_warehouses(id) ON DELETE RESTRICT,
  status VARCHAR(30) DEFAULT 'PENDING' NOT NULL,
  reason VARCHAR(255),
  notes TEXT,
  created_by_id VARCHAR(50),
  dispatched_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_transfer_from_warehouse ON fulfillment_warehouse_transfers(from_warehouse_id);
CREATE INDEX IF NOT EXISTS idx_transfer_to_warehouse ON fulfillment_warehouse_transfers(to_warehouse_id);
CREATE INDEX IF NOT EXISTS idx_transfer_status ON fulfillment_warehouse_transfers(status);

-- 4. Tạo bảng chi tiết mặt hàng trong phiếu điều chuyển (fulfillment_warehouse_transfer_items)
CREATE TABLE IF NOT EXISTS fulfillment_warehouse_transfer_items (
  id BIGSERIAL PRIMARY KEY,
  transfer_id VARCHAR(50) NOT NULL REFERENCES fulfillment_warehouse_transfers(id) ON DELETE CASCADE,
  sku_code VARCHAR(100) NOT NULL,
  product_name VARCHAR(255),
  quantity INT NOT NULL,
  notes VARCHAR(255),
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_transfer_item_transfer ON fulfillment_warehouse_transfer_items(transfer_id);
CREATE INDEX IF NOT EXISTS idx_transfer_item_sku ON fulfillment_warehouse_transfer_items(sku_code);
