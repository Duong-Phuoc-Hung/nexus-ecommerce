export type OrderSummary = {
  id: string;
  internalId?: string;
  orderCode?: string;
  orderSource?: 'DIRECT' | 'AUCTION' | string;
  auctionId?: string | null;
  auctionWinningBid?: number | null;
  paymentDeadline?: string | null;
  buyer: string;
  email: string;
  seller: string;
  product: string;
  date: string;
  total: number;
  totalAmount: number;
  status: string;
  orderStatus?: string;
  tracking: string;
  itemsCount: number;
  createdAt: string;
  updatedAt: string;
  paymentMethod?: string | null;
  paymentStatus?: string | null;
  amountDue?: number | null;
  buyerReceivedAt?: string | null;
};

export type OrderShippingAddress = {
  fullName?: string;
  phone?: string;
  province?: string;
  district?: string;
  ward?: string;
  addressLine?: string;
  country?: string;
};

export type OrderDetail = OrderSummary & {
  buyerId: string;
  sellerId: string;
  subtotal?: number;
  shippingFee?: number;
  discountAmount?: number;
  promoCode?: string | null;
  shippingCarrier?: string | null;
  shippingServiceName?: string | null;
  estimatedDeliveryAt?: string | null;
  paymentMethod?: string | null;
  shippingAddress?: OrderShippingAddress;
  timeline: { status: string; title: string; timestamp: string; note?: string }[];
  items: {
    productId: string;
    productName: string;
    quantity: number;
    unitPrice: number;
    totalPrice: number;
    imageUrl?: string;
  }[];
  paymentTransactionId?: string;
};

export type PageResult<T> = {
  items: T[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

export { formatOrderStatus, getOrderStatusBadgeClass } from '../utils/order-status';
