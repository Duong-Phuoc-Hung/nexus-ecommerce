# Báo cáo tác động Database: Admin & Seller Analytics Dashboard

> **Kết luận nhanh cho team DB:**  
> Phần cập nhật Backend lần này **KHÔNG sửa đổi cấu trúc bảng (DDL), KHÔNG sửa `schema.prisma` và KHÔNG thêm file migration `.sql` nào mới.** Team DB **không cần chạy migration bổ sung** và không có rủi ro xung đột schema với các nhánh khác.

---

## 1. Mức độ đụng chạm vào Database

| Hạng mục                                            | Trạng thái      | Ghi chú                                                             |
| :-------------------------------------------------- | :-------------- | :------------------------------------------------------------------ |
| Thay đổi bảng / cột (`ALTER TABLE`, `CREATE TABLE`) | **Không**       | 0 thay đổi                                                          |
| Thêm / sửa file migration (`prisma/V*.sql`)         | **Không**       | Giữ nguyên 49 file migration hiện tại                               |
| Thay đổi dữ liệu (`INSERT` / `UPDATE` / `DELETE`)   | **Không**       | Chỉ thực hiện truy vấn đọc (`SELECT`)                               |
| Truy vấn SQL mới (`SELECT` tổng hợp)                | **Có (2 bảng)** | Đọc trực tiếp trên `commerce_orders` và `fulfillment_support_cases` |

---

## 2. Chi tiết các bảng & cột đang được truy vấn

### 2.1. `nexus_commerce_db` (`commerce-service`) — Bảng `commerce_orders`

- **File xử lý:** [PostgresAdminOrderReader.ts](file:///d:/Nexus/nexus-ecommerce/backend/commerce-service/src/infrastructure/repositories/PostgresAdminOrderReader.ts)
- **Các cột sử dụng:** `seller_id`, `status`, `total_amount`, `timeline`, `created_at`
- **Các truy vấn `SELECT` tổng hợp (chỉ đọc):**
  1. `getDashboardOrderMetrics(sellerId?)`:
     - Đếm `pending_processing`, `refund_pending`, `today_count`, `total_orders`.
     - Tính `SUM(total_amount)` theo ngày hiện tại (`AT TIME ZONE 'Asia/Ho_Chi_Minh'`), theo tháng hiện tại và toàn kỳ (`gross_revenue`, `refunded_amount`), có lọc `WHERE seller_id = $1` khi gọi từ màn hình Seller.
  2. `querySummaryWindow(from, to, sellerId?)`:
     - Tổng hợp `COUNT(*)` theo các nhóm `status` (`DELIVERED`, `COMPLETED`, `CANCELLED`, `REFUNDED`) và `SUM(total_amount)` trong khoảng `created_at >= $from AND created_at <= $to` (chạy cho kỳ hiện tại và kỳ liền trước để tính `%` tăng trưởng).
  3. `getReports(...)` — Phân bổ trạng thái & chuỗi thời gian:
     - `GROUP BY UPPER(status)`: đếm `COUNT(*)` và `SUM(total_amount)` cho từng trạng thái đơn (`statusBreakdown`).
     - `GROUP BY period`: gom nhóm theo `day` (`YYYY-MM-DD`), `week` (`IYYY-"W"IW`) hoặc `month` (`YYYY-MM`) theo múi giờ `Asia/Ho_Chi_Minh`.
- **Index hiện có trên bảng `commerce_orders`:**
  - `idx_order_seller (seller_id)`
  - `idx_order_status (status)`
  - `idx_order_created_status (created_at, status)` (đã có từ `V10__admin_promotions_and_reports.sql`)

---

### 2.2. `nexus_fulfillment_db` (`fulfillment-service`) — Bảng `fulfillment_support_cases`

- **File xử lý:** [PostgresSupportCaseRepository.ts](file:///d:/Nexus/nexus-ecommerce/backend/fulfillment-service/src/infrastructure/repositories/PostgresSupportCaseRepository.ts)
- **Các cột sử dụng:** `status`, `sla_deadline`, `created_at`, `updated_at`
- **Truy vấn `SELECT` tổng hợp (chỉ đọc):**
  - `getSlaAnalytics({ from, to, granularity })`:
    - Tổng hợp toàn kỳ và `GROUP BY period` (`day | week | month`, múi giờ `Asia/Ho_Chi_Minh`) trong khoảng `created_at >= $from AND created_at <= $to`.
    - Đếm `total_cases`, `open_cases`, `resolved_cases`, `on_time_resolved_cases` (`updated_at <= sla_deadline`), `overdue_cases`, `near_overdue_cases`.
    - Tính thời gian xử lý trung bình theo phút: `AVG(GREATEST(1, EXTRACT(EPOCH FROM (updated_at - created_at)) / 60.0))` cho các ticket đã đóng (`RESOLVED`, `REJECTED`).
- **Index hiện có trên bảng `fulfillment_support_cases`:**
  - `idx_support_case_status (status)`, `idx_support_case_order (order_id)`, `idx_support_case_user (user_id)`, `idx_support_case_priority (priority)`.

---

### 2.3. `nexus_auction_db` (`auction-service`) — Bảng `auction_rooms`

- **File xử lý:** [AuctionController.ts](file:///d:/Nexus/nexus-ecommerce/backend/auction-service/src/interfaces/http/controllers/AuctionController.ts) (`getSummary`)
- **Tác động:** Không viết thêm SQL mới; tái sử dụng `auctionRepository.findAll()` sẵn có để đếm trạng thái và số phiên hoàn tất theo kỳ.

---

## 3. Khuyến nghị tối ưu Index tùy chọn cho team DB (Không bắt buộc ngay)

Hiện tại ở môi trường dev/staging các query đều chạy nhanh trên các index có sẵn. Nếu sau này dữ liệu production lớn (hàng trăm nghìn đơn hàng / ticket), team DB có thể cân nhắc bổ sung 2 composite index sau (bằng migration mới khi cần):

1. Trên `commerce_orders` (tối ưu riêng cho Seller Analytics lọc `seller_id` + khoảng `created_at`):
   ```sql
   CREATE INDEX IF NOT EXISTS idx_order_seller_created_status
     ON commerce_orders (seller_id, created_at, status);
   ```
2. Trên `fulfillment_support_cases` (tối ưu truy vấn SLA theo khoảng `created_at`):
   ```sql
   CREATE INDEX IF NOT EXISTS idx_support_case_created_status
     ON fulfillment_support_cases (created_at, status);
   ```
