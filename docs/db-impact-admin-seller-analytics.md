# Báo cáo tác động Database: Admin & Seller Analytics Dashboard

> **Kết luận nhanh cho team DB:**  
> Phần cập nhật Backend lần này **KHÔNG sửa đổi cấu trúc bảng (DDL), KHÔNG sửa `schema.prisma` và KHÔNG thêm file migration `.sql` nào mới.** Team DB **không cần chạy migration bổ sung** và không có rủi ro xung đột schema với các nhánh khác.

---

## 1. Mức độ đụng chạm vào Database

| Hạng mục                                                   | Trạng thái      | Ghi chú                                                                             |
| :--------------------------------------------------------- | :-------------- | :---------------------------------------------------------------------------------- |
| Thay đổi bảng / cột (`ALTER TABLE`, `CREATE TABLE`)        | **Không**       | 0 thay đổi                                                                          |
| Thêm / sửa file migration (`prisma/V*.sql`)                | **Không**       | Giữ nguyên 49 file migration hiện tại                                               |
| Thay đổi dữ liệu (`INSERT` / `UPDATE` / `DELETE`)          | **Không**       | Chỉ thực hiện truy vấn đọc qua Prisma ORM                                           |
| Truy vấn mới (Prisma ORM `findMany`/`groupBy`/`aggregate`) | **Có (2 bảng)** | Đọc trên `commerce_orders` (`Order`) và `fulfillment_support_cases` (`SupportCase`) |

---

## 2. Chi tiết các bảng & cột đang được truy vấn

### 2.1. `nexus_commerce_db` (`commerce-service`) — Bảng `commerce_orders` (`model Order`)

- **File xử lý:** [PostgresAdminOrderReader.ts](file:///d:/Nexus/nexus-ecommerce/backend/commerce-service/src/infrastructure/repositories/PostgresAdminOrderReader.ts)
- **Các cột sử dụng:** `seller_id`, `status`, `total_amount`, `timeline`, `created_at`
- **Các truy vấn đọc qua Prisma ORM:**
  1. `getDashboardOrderMetrics(sellerId?)`:
     - Dùng `prisma.order.groupBy({ by: ['status'] })`, `prisma.order.aggregate(...)` và `prisma.order.findMany(...)` để đếm `pendingProcessing`, `refundPending`, `todayCount`, `totalOrders`.
     - Tổng hợp `totalAmount` theo ngày hiện tại (`+07:00`), theo tháng hiện tại và toàn kỳ (`grossRevenue`, `refundedAmount`), có lọc `sellerId` khi gọi từ màn hình Seller.
  2. `querySummaryWindow(from, to, sellerId?)`:
     - Dùng `prisma.order.groupBy({ by: ['status'] })` để tổng hợp số lượng theo nhóm `status` (`DELIVERED`, `COMPLETED`, `CANCELLED`, `REFUNDED`) và `SUM(totalAmount)` trong khoảng `[from, to]` (chạy cho kỳ hiện tại và kỳ liền trước để tính `%` tăng trưởng và `statusBreakdown`).
  3. `getReports(...)` — Chuỗi thời gian biểu đồ:
     - Dùng `prisma.order.findMany({ select: { status, totalAmount, createdAt } })` trong khoảng `[from, to]`, gom nhóm theo `day` (`YYYY-MM-DD`), `week` (`IYYY-"W"IW`) hoặc `month` (`YYYY-MM`) theo múi giờ `Asia/Ho_Chi_Minh` (`+07:00`).
- **Index hiện có trên bảng `commerce_orders`:**
  - `idx_order_seller (seller_id)`
  - `idx_order_status (status)`
  - `idx_order_created_status (created_at, status)` (đã có từ `V10__admin_promotions_and_reports.sql`)

---

### 2.2. `nexus_fulfillment_db` (`fulfillment-service`) — Bảng `fulfillment_support_cases` (`model SupportCase`)

- **File xử lý:** [PostgresSupportCaseRepository.ts](file:///d:/Nexus/nexus-ecommerce/backend/fulfillment-service/src/infrastructure/repositories/PostgresSupportCaseRepository.ts)
- **Các cột sử dụng:** `status`, `sla_deadline`, `created_at`, `updated_at`
- **Truy vấn đọc qua Prisma ORM:**
  - `getSlaAnalytics({ from, to, granularity })`:
    - Dùng `prisma.supportCase.findMany({ where: { createdAt: { gte: from, lte: to } }, select: { status, slaDeadline, createdAt, updatedAt } })` rồi tổng hợp qua helper dùng chung `aggregateSlaAnalytics` theo `day | week | month` (múi giờ `+07:00`).
    - Tính `totalCases`, `openCases`, `resolvedCases`, `onTimeResolvedCases` (`updatedAt <= slaDeadline`), `overdueCases`, `nearOverdueCases`, và thời gian xử lý trung bình theo phút (`avgHandlingMinutes`).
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
