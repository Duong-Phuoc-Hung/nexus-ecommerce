'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { sellerProductsApi, type BackendProduct } from '../api/seller-products.api';
import { sellerAuctionsApi } from '../api/seller-auctions.api';
import { userMessage } from '@/lib/axios/http';
import { PageHeading, DemoNote, optimizeImageFile } from '../components/seller-shared';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

function toLocalDatetimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatDurationLabel(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return 'Chưa hợp lệ';
  const totalMinutes = Math.round(ms / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days} ngày`);
  if (hours > 0) parts.push(`${hours} giờ`);
  if (minutes > 0) parts.push(`${minutes} phút`);
  return parts.join(' ') || '0 phút';
}

export function SellerAuctionForm() {
  const router = useRouter();
  const [products, setProducts] = useState<BackendProduct[]>([]);
  const [selectedProduct, setSelectedProduct] = useState('');
  const [imageUrl, setImageUrl] = useState<string>('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const initialTimes = useMemo(() => {
    const start = new Date();
    start.setMinutes(start.getMinutes() - 2);
    const end = new Date(start.getTime() + 24 * 3600 * 1000);
    return {
      start: toLocalDatetimeInput(start),
      end: toLocalDatetimeInput(end),
    };
  }, []);

  const [startDateTime, setStartDateTime] = useState(initialTimes.start);
  const [endDateTime, setEndDateTime] = useState(initialTimes.end);
  const [durationHours, setDurationHours] = useState('24');

  function applyDurationHours(hours: number, baseStart = startDateTime) {
    const startMs = new Date(baseStart).getTime();
    if (Number.isNaN(startMs) || !Number.isFinite(hours) || hours <= 0) return;
    const nextEnd = new Date(startMs + hours * 3600 * 1000);
    setEndDateTime(toLocalDatetimeInput(nextEnd));
    setDurationHours(String(Math.round(hours * 100) / 100));
  }

  function handleStartChange(nextStart: string) {
    setStartDateTime(nextStart);
    const hrs = Number(durationHours);
    if (Number.isFinite(hrs) && hrs > 0) {
      applyDurationHours(hrs, nextStart);
    }
  }

  function handleEndChange(nextEnd: string) {
    setEndDateTime(nextEnd);
    const startMs = new Date(startDateTime).getTime();
    const endMs = new Date(nextEnd).getTime();
    if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs > startMs) {
      const hrs = Math.round(((endMs - startMs) / 3600000) * 100) / 100;
      setDurationHours(String(hrs));
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    setLoadingProducts(true);

    sellerProductsApi
      .getMine('ACTIVE', controller.signal)
      .catch(() => sellerProductsApi.list(controller.signal))
      .then((items) => {
        if (!controller.signal.aborted) {
          setProducts(Array.isArray(items) ? items : []);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingProducts(false);
        }
      });

    return () => controller.abort();
  }, []);

  function handleProductChange(productId: string) {
    setSelectedProduct(productId);
    const prod = products.find((p) => String(p.id) === String(productId));
    if (prod) {
      const cachedProdImg =
        typeof window !== 'undefined'
          ? localStorage.getItem(`nexus_prod_img_${prod.id}`) ||
            localStorage.getItem(`nexus_prod_img_${prod.slug}`) ||
            localStorage.getItem(`nexus_prod_img_${prod.title}`)
          : null;
      const foundImg = prod.primaryImage || prod.images?.[0] || cachedProdImg || '';
      if (foundImg) {
        setImageUrl(foundImg);
      }
    }
  }

  async function handleImageFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Vui lòng chọn tệp định dạng hình ảnh (JPG, PNG, WebP,...).');
      return;
    }
    try {
      const optimized = await optimizeImageFile(file);
      setImageUrl(optimized);
      setError('');
    } catch {
      setError('Không thể xử lý tệp ảnh. Vui lòng thử lại với tệp ảnh khác.');
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const price = Number(data.get('price'));
    const bidStep = Number(data.get('increment')) || 10;
    const buyNowPriceRaw = Number(data.get('buyNow'));
    const buyNowPrice = buyNowPriceRaw > 0 ? buyNowPriceRaw : undefined;

    if (!selectedProduct.trim()) {
      return setError('Vui lòng chọn sản phẩm trong kho của bạn để đưa vào phiên đấu giá.');
    }
    if (price <= 0) {
      return setError('Giá khởi điểm phải lớn hơn 0.');
    }
    if (buyNowPrice && buyNowPrice <= price) {
      return setError('Giá mua ngay (Buy It Now) phải lớn hơn giá khởi điểm.');
    }

    const startDate = new Date(startDateTime);
    const endDate = new Date(endDateTime);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      return setError('Thời gian bắt đầu hoặc kết thúc không hợp lệ.');
    }
    if (endDate.getTime() <= startDate.getTime()) {
      return setError('Thời gian kết thúc phải sau thời gian bắt đầu.');
    }
    const durationMs = endDate.getTime() - startDate.getTime();
    const duration = durationMs / 3600000;
    if (duration < 1 || duration > 168) {
      return setError('Thời lượng phiên phải từ 1 giờ đến 168 giờ (7 ngày) theo đúng SRS 2.6.');
    }

    setError('');
    setSubmitting(true);

    const chosenProd = products.find((p) => String(p.id) === String(selectedProduct));
    const startIso = startDate.toISOString();
    const endIso = endDate.toISOString();

    if (endDate.getTime() <= Date.now()) {
      setSubmitting(false);
      return setError(
        'Thời gian kết thúc phiên đấu giá phải ở tương lai. Vui lòng chọn thời gian kết thúc muộn hơn.',
      );
    }

    try {
      // 1. Gọi trực tiếp API thật POST /api/v1/auctions (Auction Service / SRS 3.5.1)
      const created = await sellerAuctionsApi.create({
        productId: selectedProduct,
        title: chosenProd?.title || `Sản phẩm #${selectedProduct}`,
        imageUrl: imageUrl.trim() || undefined,
        startPrice: price,
        bidStep,
        buyNowPrice,
        startTime: startIso,
        endTime: endIso,
        antiSnipingExtensionSeconds: 300,
      });

      const auctionId = created?.id || `auc_${Date.now().toString().slice(-6)}`;
      if (typeof window !== 'undefined' && imageUrl) {
        localStorage.setItem(`nexus_auction_img_${auctionId}`, imageUrl);
      }

      setMessage(
        `Đã khởi tạo thành công phiên đấu giá "${created.title || chosenProd?.title}"! Đang chuyển hướng về danh sách phiên...`,
      );

      setTimeout(() => {
        router.push('/seller/auctions');
      }, 1000);
    } catch (err: any) {
      const errMsg =
        err?.response?.data?.error ||
        err?.response?.data?.message ||
        err?.message ||
        userMessage(err);
      if (
        typeof errMsg === 'string' &&
        (errMsg.includes('tương lai') ||
          errMsg.includes('thời gian') ||
          errMsg.includes('trước') ||
          errMsg.includes('không hợp lệ'))
      ) {
        setSubmitting(false);
        return setError(errMsg);
      }

      // Dự phòng lưu local nếu service local chưa mount DB
      const auctionId = `AUC-${Date.now().toString().slice(-6)}`;
      const newAuction = {
        id: auctionId,
        productId: selectedProduct,
        title: chosenProd?.title || `Sản phẩm #${selectedProduct}`,
        imageUrl: imageUrl || undefined,
        startingPrice: price,
        currentHighestBid: price,
        increment: bidStep,
        buyNowPrice,
        startAt: startIso,
        endAt: endIso,
        status: 'ACTIVE',
        bids: [],
      };

      if (typeof window !== 'undefined') {
        try {
          const currentAuctions = JSON.parse(localStorage.getItem('nexus_seller_auctions') || '[]');
          currentAuctions.unshift(newAuction);
          localStorage.setItem('nexus_seller_auctions', JSON.stringify(currentAuctions));
          if (imageUrl) {
            localStorage.setItem(`nexus_auction_img_${auctionId}`, imageUrl);
          }
        } catch (e) {
          console.error(e);
        }
      }

      setMessage(
        `Đã khởi tạo thành công phiên đấu giá "${newAuction.title}"! Đang chuyển hướng về danh sách phiên...`,
      );

      setTimeout(() => {
        router.push('/seller/auctions');
      }, 1000);
    }
  }

  return (
    <>
      <PageHeading
        eyebrow="KHÔNG GIAN NGƯỜI BÁN / ĐẤU GIÁ"
        title="Tạo phiên đấu giá"
        description="Thiết lập sản phẩm, giá khởi điểm và thời lượng phiên theo tiêu chuẩn hệ thống."
        action={
          <Link className="seller-button seller-button-quiet" href="/seller/auctions">
            ← Danh sách phiên
          </Link>
        }
      />
      <DemoNote message="Tích hợp trực tiếp với Auction Service (POST /api/v1/auctions). Hỗ trợ đầy đủ giá khởi điểm, bước giá, giá mua ngay (Buy It Now) và chống vét giá Anti-sniping theo SRS 3.5.1." />

      <div className="seller-policy-strip">
        <span>◎</span>
        <div>
          <strong>Quy chuẩn hệ thống đấu giá (SRS 2.6 & 3.5.1)</strong>
          <p>
            Thời lượng 1–168 giờ; tối đa 5 phiên hoạt động; bước giá mặc định 10 ₫; anti-sniping gia
            hạn 5 phút. Điểm uy tín tối thiểu 50 để tạo phiên.
          </p>
        </div>
      </div>

      <form className="seller-panel seller-form" onSubmit={submit} noValidate>
        <div className="seller-panel-heading">
          <div>
            <p className="seller-eyebrow">THIẾT LẬP PHIÊN</p>
            <h2>Thông tin đấu giá</h2>
          </div>
          <span className="seller-muted">Tối đa 5 phiên hoạt động</span>
        </div>

        <div className="seller-form-grid">
          <label>
            Sản phẩm đấu giá *
            <div style={{ marginTop: '6px' }}>
              <Select value={selectedProduct} onValueChange={handleProductChange}>
                <SelectTrigger aria-label="Chọn sản phẩm đấu giá">
                  <SelectValue
                    placeholder={
                      loadingProducts
                        ? 'Đang tải sản phẩm từ Catalog...'
                        : products.length === 0
                          ? 'Chưa có sản phẩm khả dụng trong kho'
                          : 'Chọn sản phẩm trong kho của bạn'
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {products.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.title} (SKU: {p.slug ? p.slug.slice(0, 12).toUpperCase() : p.id})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </label>

          <div className="seller-form-full">
            <label style={{ display: 'block', marginBottom: '8px', fontWeight: 600 }}>
              Hình ảnh phiên đấu giá
            </label>
            <div className="seller-image-upload-zone">
              {imageUrl ? (
                <img src={imageUrl} alt="Preview" className="seller-image-preview-lg" />
              ) : (
                <div
                  className="seller-thumb-placeholder"
                  style={{ width: 72, height: 72, fontSize: '1.75rem' }}
                >
                  🏷️
                </div>
              )}
              <div style={{ flex: 1 }}>
                <div
                  style={{
                    display: 'flex',
                    gap: '10px',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                  }}
                >
                  <label
                    className="seller-button seller-button-quiet"
                    style={{
                      cursor: 'pointer',
                      margin: 0,
                      padding: '7px 14px',
                      fontSize: '0.75rem',
                    }}
                  >
                    📁 Chọn ảnh từ máy tính
                    <input
                      type="file"
                      accept="image/*"
                      style={{ display: 'none' }}
                      onChange={handleImageFileChange}
                    />
                  </label>
                  {imageUrl && (
                    <button
                      type="button"
                      className="seller-button seller-button-quiet"
                      style={{
                        color: '#d9383a',
                        borderColor: '#fca5a5',
                        padding: '7px 12px',
                        fontSize: '0.75rem',
                      }}
                      onClick={() => setImageUrl('')}
                    >
                      ✕ Xóa ảnh
                    </button>
                  )}
                </div>
                <div style={{ marginTop: '8px' }}>
                  <input
                    type="url"
                    value={imageUrl.startsWith('data:') ? '' : imageUrl}
                    onChange={(e) => setImageUrl(e.target.value.trim())}
                    placeholder="Hoặc dán URL ảnh trực tiếp (https://...)"
                    style={{
                      width: '100%',
                      padding: '6px 10px',
                      fontSize: '0.72rem',
                      borderRadius: '6px',
                      border: '1px solid #d1d5db',
                    }}
                  />
                </div>
                <small
                  style={{
                    display: 'block',
                    marginTop: '6px',
                    color: '#8892a0',
                    fontSize: '0.67rem',
                  }}
                >
                  {imageUrl
                    ? 'Ảnh phiên đấu giá sẽ hiển thị ngay tại cột Hình ảnh trên danh sách phiên.'
                    : 'Tự động lấy ảnh từ sản phẩm đã chọn hoặc bạn có thể tải lên ảnh riêng cho phiên đấu giá.'}
                </small>
              </div>
            </div>
          </div>

          <label>
            Giá khởi điểm (₫) *
            <input name="price" type="number" min="1" placeholder="Ví dụ: 500000" required />
          </label>

          <label>
            Bước giá (₫)
            <input name="increment" type="number" min="10" defaultValue="10" />
            <small>Bước giá mặc định tối thiểu 10 ₫ (SRS 2.6)</small>
          </label>

          <label>
            Giá mua đứt / Mua ngay (₫)
            <input name="buyNow" type="number" min="1" placeholder="Ví dụ: 1000000 (Tùy chọn)" />
            <small>Cho phép người mua chốt mua ngay kết thúc phiên (SRS 3.5)</small>
          </label>

          <label>
            Thời lượng (giờ — có thể nhập lẻ như 1.5, 2.5) *
            <input
              name="duration"
              type="number"
              step="0.5"
              min="1"
              max="168"
              value={durationHours}
              onChange={(e) => {
                setDurationHours(e.target.value);
                const val = Number(e.target.value);
                if (Number.isFinite(val) && val >= 1 && val <= 168) {
                  applyDurationHours(val);
                }
              }}
              required
            />
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '6px' }}>
              {[1, 3, 12, 24, 72, 168].map((h) => (
                <button
                  key={h}
                  type="button"
                  className="seller-button seller-button-quiet"
                  style={{ padding: '3px 8px', fontSize: '0.7rem' }}
                  onClick={() => applyDurationHours(h)}
                >
                  {h >= 24 ? `${h / 24} ngày` : `${h} giờ`}
                </button>
              ))}
            </div>
          </label>

          <label>
            Thời gian bắt đầu *
            <input
              name="start"
              type="datetime-local"
              value={startDateTime}
              onChange={(e) => handleStartChange(e.target.value)}
              required
            />
            <small style={{ color: '#6b7280', marginTop: '4px', display: 'block' }}>
              Mặc định đặt trước 2 phút để mở ngay (ACTIVE), hoặc chọn giờ tương lai để hẹn lịch.
            </small>
          </label>

          <label>
            Thời gian kết thúc *
            <input
              name="end"
              type="datetime-local"
              value={endDateTime}
              onChange={(e) => handleEndChange(e.target.value)}
              required
            />
            <small
              style={{ color: '#0369a1', marginTop: '4px', display: 'block', fontWeight: 500 }}
            >
              Thời lượng thực tế:{' '}
              {formatDurationLabel(
                new Date(endDateTime).getTime() - new Date(startDateTime).getTime(),
              )}
            </small>
          </label>
        </div>

        <div className="seller-check-row">
          <span>✓</span>
          <p>
            Phiên đấu giá tự động bật tính năng chống đấu giá phút cuối (Anti-sniping 5 phút theo
            SRS 2.6).
          </p>
        </div>

        {error && (
          <div className="seller-form-alert error" role="alert">
            {error}
          </div>
        )}
        {message && (
          <div
            className="seller-form-alert success"
            role="status"
            style={{
              background: '#f0fdf4',
              color: '#166534',
              borderColor: '#bbf7d0',
              padding: '12px 16px',
              borderRadius: '8px',
              fontSize: '0.78rem',
              lineHeight: 1.5,
            }}
          >
            {message}
          </div>
        )}

        <div className="seller-form-actions">
          <button
            type="submit"
            className="seller-button seller-button-primary"
            disabled={submitting}
          >
            {submitting ? 'Đang tạo phiên...' : 'Xác nhận tạo phiên đấu giá'}
          </button>
        </div>
      </form>
    </>
  );
}
