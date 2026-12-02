-- =============================================================================
-- Project Nexus - Catalog Service Migration V12
-- Mở rộng danh mục sản phẩm phong phú (tối đa 3 tầng theo SRS 3.3)
-- Idempotent: an toàn khi chạy lại nhiều lần.
-- =============================================================================

-- Level 1: Danh mục gốc bổ sung
INSERT INTO catalog_categories (id, name, slug, description, parent_id, level, is_active, display_order)
VALUES
  (4, 'Thể thao & Dã ngoại', 'the-thao-da-ngoai', 'Dụng cụ thể thao, cắm trại và vận động ngoài trời', NULL, 1, TRUE, 4),
  (5, 'Sức khỏe & Làm đẹp', 'suc-khoe-lam-dep', 'Chăm sóc cá nhân, mỹ phẩm và thiết bị sức khỏe', NULL, 1, TRUE, 5),
  (6, 'Sách & Văn phòng phẩm', 'sach-van-phong-pham', 'Sách, dụng cụ học tập và văn phòng', NULL, 1, TRUE, 6)
ON CONFLICT (id) DO UPDATE
SET name = EXCLUDED.name, description = EXCLUDED.description, is_active = TRUE;

-- Level 2: Nhóm danh mục con bổ sung
INSERT INTO catalog_categories (id, name, slug, description, parent_id, level, is_active, display_order)
VALUES
  (19, 'Thiết bị mạng & Gaming Gear', 'thiet-bi-mang-gaming-gear', 'Router, Switch mạng, bàn phím cơ, chuột gaming', 1, 2, TRUE, 5),
  (20, 'TV & Màn hình', 'tv-man-hinh', 'Smart TV, màn hình máy tính độ phân giải cao', 1, 2, TRUE, 6),
  (21, 'Giày dép & Túi xách', 'giay-dep-tui-xach', 'Giày sneaker, túi đeo chéo, balo thời trang', 2, 2, TRUE, 4),
  (22, 'Nội thất & Trang trí', 'noi-that-trang-tri', 'Bàn ghế làm việc, đèn trang trí, đồ decor', 3, 2, TRUE, 3),
  (23, 'Xe đạp & Phụ kiện', 'xe-dap-phu-kien', 'Xe đạp thể thao, mũ bảo hiểm, phụ kiện dã ngoại', 4, 2, TRUE, 1),
  (24, 'Mỹ phẩm & Chăm sóc da', 'my-pham-cham-soc-da', 'Skincare, nước hoa, chăm sóc tóc', 5, 2, TRUE, 1)
ON CONFLICT (id) DO UPDATE
SET name = EXCLUDED.name, description = EXCLUDED.description, is_active = TRUE;

-- Level 3: Loại sản phẩm chi tiết bổ sung
INSERT INTO catalog_categories (id, name, slug, description, parent_id, level, is_active, display_order)
VALUES
  (104, 'Switch & Router Wi-Fi', 'switch-router-wifi', 'Bộ chia mạng Switch, Router Wi-Fi 6/7', 19, 3, TRUE, 1),
  (105, 'Bàn phím & Chuột Gaming', 'ban-phim-chuot-gaming', 'Bàn phím cơ, chuột không dây chơi game', 19, 3, TRUE, 2),
  (106, 'Tai nghe không dây', 'tai-nghe-khong-day', 'Tai nghe True Wireless, chống ồn chủ động', 14, 3, TRUE, 1),
  (107, 'Loa Bluetooth', 'loa-bluetooth', 'Loa di động, loa để bàn cao cấp', 14, 3, TRUE, 2)
ON CONFLICT (id) DO UPDATE
SET name = EXCLUDED.name, description = EXCLUDED.description, is_active = TRUE;

SELECT setval('catalog_categories_id_seq', (SELECT COALESCE(MAX(id), 1) FROM catalog_categories));
