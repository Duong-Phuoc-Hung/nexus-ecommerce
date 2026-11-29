# Tài liệu bàn giao Frontend: Admin & Seller Analytics Dashboard (Biểu đồ số liệu thật)

> **Phạm vi:** Backend đã hoàn thiện toàn bộ các API tổng hợp thời gian thực qua Prisma ORM trên `commerce_orders` (`Order`), `fulfillment_support_cases` (`SupportCase`) và `auction_rooms`. Tài liệu này cung cấp đầy đủ API contract, schema TypeScript và hướng dẫn nối UI/biểu đồ cho team Frontend (`@nexus/web`) mà không cần đoán cấu trúc dữ liệu.

---

## 1. Tổng quan các API đã sẵn sàng qua API Gateway (`/api/v1`)

| Đối tượng                     | Endpoint                                  | Method | Quyền (`Role`)           | Mục đích & dữ liệu chính                                                                                                                                                                             |
| :---------------------------- | :---------------------------------------- | :----- | :----------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Admin Overview**            | `/api/v1/orders/admin/dashboard-summary`  | `GET`  | `ADMIN`                  | KPI tổng quan tức thời: đơn chờ xử lý, chờ hoàn tiền, doanh thu ngày/tháng, hồ sơ seller chờ duyệt, phiên đấu giá theo trạng thái, tranh chấp đang mở, SLA tóm tắt.                                  |
| **Admin Reports & Charts**    | `/api/v1/orders/admin/reports`            | `GET`  | `ADMIN`                  | Dữ liệu biểu đồ tài chính thời gian thực toàn sàn: `summary`, `growth` (% tăng trưởng kỳ trước), `statusBreakdown` (`COUNT(status)`), và `rows` liên tục đã lấp ngày trống (`day \| week \| month`). |
| **Admin CSV Export**          | `/api/v1/orders/admin/reports/export`     | `GET`  | `ADMIN`                  | Xuất file CSV UTF-8 BOM (`nexus-report-YYYY-MM-DD_YYYY-MM-DD.csv`).                                                                                                                                  |
| **Admin / Support SLA Chart** | `/api/v1/support/analytics/sla`           | `GET`  | `ADMIN`, `SUPPORT_STAFF` | Dữ liệu biểu đồ thời gian phản hồi/xử lý SLA trung bình (phút) và tỷ lệ đạt SLA (%) theo `day \| week \| month`.                                                                                     |
| **Seller Dashboard Summary**  | `/api/v1/orders/seller/dashboard-summary` | `GET`  | `SELLER`, `ADMIN`        | KPI tổng quan của riêng gian hàng Seller (Backend tự khóa `seller_id = user.sub` chống IDOR).                                                                                                        |
| **Seller Analytics & Charts** | `/api/v1/orders/seller/analytics`         | `GET`  | `SELLER`, `ADMIN`        | Dữ liệu biểu đồ doanh thu, tăng trưởng, tỷ lệ hoàn/hủy & phân bổ trạng thái đơn của riêng Seller theo `day \| week \| month`.                                                                        |
| **Auction Summary**           | `/api/v1/auctions/summary`                | `GET`  | Public / Optional Auth   | Đếm số phiên `scheduled`, `active`, `extended`, `ended`, `cancelled`, `completedInRange`, `completedByPeriod`.                                                                                       |

> **Lưu ý chung:** Mọi request private đều đi qua `requestApi(...)` kèm `Authorization: Bearer <accessToken>`. Thời gian gom nhóm trên Backend chuẩn hóa theo múi giờ **`Asia/Ho_Chi_Minh` (`+07:00`)** và đã **lấp đầy giá trị `0`** cho các ngày/tuần/tháng không phát sinh đơn để vẽ biểu đồ đường/cột liên tục.

---

## 2. Chi tiết Contract & TypeScript Interfaces

### 2.1. `GET /api/v1/orders/admin/dashboard-summary` (Admin Overview)

**Header:** `Authorization: Bearer <ADMIN_JWT>`

**Response `200 OK`:**

```ts
export interface AdminDashboardSummaryResponse {
  orders: {
    pendingProcessing: number; // PENDING, PENDING_PAYMENT, PAID, PROCESSING
    refundPending: number; // REFUND_PENDING, DISPUTED, hoặc yêu cầu hoàn
    todayCount: number; // Tổng đơn tạo hôm nay (+07:00)
    todayRevenue: number; // Doanh thu hôm nay (VND)
    monthRevenue: number; // Doanh thu tháng hiện tại (VND)
    totalOrders: number; // Tổng đơn toàn thời gian
    totalNetRevenue: number; // Doanh thu thuần toàn thời gian
    cancelRefundRate: number; // Tỷ lệ hủy/hoàn toàn sàn (%)
  };
  sellerApplicationsPending: number | null;
  auctions: {
    scheduled: number;
    active: number;
    extended: number;
    ended: number;
  };
  openDisputes: number | null;
  slaSummary: {
    averageHandlingTimeMinutes: number;
    nearOverdueCount: number;
  } | null;
  generatedAt: string; // ISO timestamp
}
```

---

### 2.2. `GET /api/v1/orders/admin/reports` & `GET /api/v1/orders/seller/analytics`

Cả hai endpoint dùng **chung một cấu trúc response** (riêng Seller có thêm field `sellerId`):

**Query Parameters:**

- `from` (optional): `YYYY-MM-DD` (mặc định 30 ngày gần nhất)
- `to` (optional): `YYYY-MM-DD` (mặc định hôm nay theo `+07:00`, khoảng tối đa 365 ngày)
- `granularity` (optional): `'day' | 'week' | 'month'` (mặc định `'day'`)
- `sellerId` (optional, **chỉ có hiệu lực nếu caller là `ADMIN`**; nếu caller là `SELLER`, Backend luôn ép `sellerId = user.sub`)

**Response `200 OK`:**

```ts
export interface OrderAnalyticsRow {
  period: string; // '2026-11-28' | '2026-W48' | '2026-11'
  orders: number; // Tổng số đơn trong kỳ
  completedOrders: number; // DELIVERED + COMPLETED
  cancelledOrRefunded: number; // CANCELLED + REFUNDED
  revenue: number; // Doanh thu gộp trong kỳ (VND)
  refundedAmount: number; // Tiền hoàn trong kỳ (VND)
  netRevenue: number; // Doanh thu thuần = max(0, revenue - refundedAmount)
  cancelRefundRate: number; // % hủy/hoàn của riêng kỳ này (0..100)
  completedAuctions: number; // Số phiên đấu giá hoàn tất trong kỳ
}

export interface OrderStatusBreakdownItem {
  status: string; // 'PENDING_PAYMENT' | 'PAID' | 'PROCESSING' | 'SHIPPED' | 'DELIVERED' | 'COMPLETED' | 'CANCELLED' | 'REFUNDED'
  count: number; // COUNT(status)
  totalAmount: number; // SUM(total_amount)
}

export interface OrderAnalyticsResponse {
  from: string;
  to: string;
  granularity: 'day' | 'week' | 'month';
  sellerId?: string;
  summary: {
    netRevenue: number;
    grossRevenue: number;
    refundedAmount: number;
    totalOrders: number;
    completedOrders: number;
    cancelledOrders: number;
    refundedOrders: number;
    cancelRefundRate: number; // % tỷ lệ hủy/hoàn toàn kỳ
    completedAuctions: number;
  };
  growth: {
    previousFrom: string;
    previousTo: string;
    previousNetRevenue: number;
    previousTotalOrders: number;
    previousCancelRefundRate: number;
    revenueGrowthPercent: number; // VD: 27.5 nghĩa là +27.5% so với kỳ liền trước
    ordersGrowthPercent: number; // VD: -5.2 nghĩa là giảm 5.2% so với kỳ liền trước
  };
  statusBreakdown: OrderStatusBreakdownItem[];
  rows: OrderAnalyticsRow[];
}
```

**Lỗi `400 Bad Request`:** Khi `from > to` hoặc khoảng thời gian > 365 ngày.  
**Lỗi `401` / `403`:** Thiếu JWT hoặc sai role (`BUYER` bị chặn `403`).

---

### 2.3. `GET /api/v1/orders/seller/dashboard-summary` (Seller Overview)

**Header:** `Authorization: Bearer <SELLER_JWT>`

**Response `200 OK`:**

```ts
export interface SellerDashboardSummaryResponse {
  sellerId: string;
  orders: {
    pendingProcessing: number;
    refundPending: number;
    todayCount: number;
    todayRevenue: number;
    monthRevenue: number;
    totalOrders: number;
    totalNetRevenue: number;
    cancelRefundRate: number;
  };
  auctions: {
    scheduled: number;
    active: number;
    extended: number;
    ended: number;
  };
  generatedAt: string;
}
```

---

### 2.4. `GET /api/v1/support/analytics/sla` (Biểu đồ thời gian phản hồi SLA)

**Header:** `Authorization: Bearer <ADMIN_OR_SUPPORT_JWT>`

**Query Parameters:** `from`, `to`, `granularity` (`'day' | 'week' | 'month'`, tương tự mục 2.2)

**Response `200 OK`:**

```ts
export interface SlaAnalyticsRow {
  period: string;
  totalCases: number; // Số ticket phát sinh trong kỳ
  resolvedCases: number; // Số ticket đã đóng (RESOLVED / REJECTED)
  onTimeResolvedCases: number; // Đóng đúng hạn sla_deadline
  overdueCases: number; // Quá hạn sla_deadline
  avgHandlingMinutes: number; // Thời gian xử lý trung bình (phút)
  slaComplianceRate: number; // Tỷ lệ đạt SLA (%, 0..100)
}

export interface SlaAnalyticsResponse {
  from: string;
  to: string;
  granularity: 'day' | 'week' | 'month';
  summary: {
    totalCases: number;
    openCases: number;
    resolvedCases: number;
    onTimeResolvedCases: number;
    overdueCases: number;
    nearOverdueCases: number;
    avgHandlingMinutes: number;
    slaComplianceRate: number;
  };
  rows: SlaAnalyticsRow[];
}
```

---

## 3. Hướng dẫn Frontend nối API & vẽ biểu đồ (Checklist cho FE)

1. **Cài thư viện biểu đồ** trong `frontend/web` (nếu chưa có):
   - Khuyến nghị `recharts` (kiểm tra tương thích React 19 hoặc dùng `--legacy-peer-deps` nếu cần; hoặc render SVG responsive component nhẹ).
2. **Cập nhật màn hình Admin Overview (`frontend/web/src/modules/admin/components/admin-overview.tsx`):**
   - Thay thế việc gọi 4 API rời + tự lọc trên 50 đơn (`/orders?page=1&limit=50`) bằng gọi **`GET /orders/admin/dashboard-summary`** để hiển thị chính xác `orders.pendingProcessing`, `orders.todayRevenue`, `orders.monthRevenue`, `sellerApplicationsPending`, `auctions`, `openDisputes` và `slaSummary`.
   - Có thể nhúng biểu đồ mini 7 ngày gần nhất từ `GET /orders/admin/reports` & `GET /support/analytics/sla`.
3. **Cập nhật màn hình Admin Reports (`frontend/web/src/modules/admin/components/admin-reports-screen.tsx`):**
   - Giữ bảng đối soát và bộ lọc `from` / `to` / `granularity` hiện tại, nối thêm **4 biểu đồ từ 2 API thật**:
     1. **Biểu đồ Doanh thu (Revenue & Refund Chart):** Bar/AreaChart dùng `rows[].period` vs `rows[].netRevenue` & `rows[].refundedAmount`.
     2. **Biểu đồ Tăng trưởng (Growth Chart):** Line/ComposedChart dùng `rows[].period` vs `rows[].orders` & `rows[].completedOrders`, kèm badge % từ `growth.revenueGrowthPercent` và `growth.ordersGrowthPercent`.
     3. **Biểu đồ Tỷ lệ hoàn/hủy & Trạng thái đơn:** LineChart `rows[].cancelRefundRate` (%) + Donut/BarChart từ `statusBreakdown[]` (`status`, `count`, `totalAmount`).
     4. **Biểu đồ Thời gian phản hồi SLA:** Gọi song song `GET /support/analytics/sla?from=...&to=...&granularity=...`, vẽ `rows[].avgHandlingMinutes` (phút) và `rows[].slaComplianceRate` (%).
   - Nút **Xuất CSV** nên ưu tiên gọi trực tiếp `/orders/admin/reports/export?from=...&to=...&granularity=...` để đồng nhất số liệu server.
4. **Cập nhật Seller Dashboard (`frontend/web/src/modules/seller/screens/seller-dashboard.tsx`):**
   - Gọi **`GET /orders/seller/dashboard-summary`** cho thẻ KPI doanh thu hôm nay, doanh thu tháng, đơn chờ xử lý, tỷ lệ hoàn/hủy.
   - Gọi **`GET /orders/seller/analytics?from=...&to=...&granularity=...`** để vẽ 3 biểu đồ của gian hàng: Doanh thu thuần theo kỳ, Tăng trưởng đơn hàng, và Tỷ lệ hoàn/hủy + phân bổ trạng thái đơn (`statusBreakdown`).
5. **Xóa/bỏ cảnh báo hoặc fallback giả nếu không cần:** Không dùng dữ liệu mẫu hardcoded; hiển thị trạng thái loading/empty state rõ ràng khi `rows` toàn `0`.
