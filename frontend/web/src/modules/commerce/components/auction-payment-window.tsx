'use client';

import { useEffect, useState, type ReactNode } from 'react';

export function AuctionPaymentWindow({
  auction,
  deadline,
  paymentExpired,
  children,
}: {
  auction: boolean;
  deadline?: string | null;
  paymentExpired: boolean;
  children: ReactNode;
}) {
  const end = auction && deadline ? Date.parse(deadline) : NaN;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!Number.isFinite(end)) return;
    const tick = () => setNow(Date.now());
    tick();
    if (Date.now() >= end) return;
    const timer = window.setInterval(() => {
      tick();
      if (Date.now() >= end) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [end]);

  if (!auction) return paymentExpired ? null : children;
  if (!Number.isFinite(end)) {
    return (
      <div className="grid gap-1 text-sm">
        <span>Chưa có thông tin hạn thanh toán.</span>
        {!paymentExpired && children}
      </div>
    );
  }

  const seconds = Math.max(0, Math.ceil((end - now) / 1000));
  const time = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((value) => String(value).padStart(2, '0'))
    .join(':');
  const deadlineText = new Date(end).toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="grid gap-0.5">
        <span
          className={
            seconds <= 600
              ? 'text-sm font-semibold text-red-700'
              : 'text-sm font-semibold text-stone-800'
          }
        >
          {seconds > 0 ? (
            <>
              Còn{' '}
              <span role="timer" className="tabular-nums">
                {time}
              </span>{' '}
              để thanh toán
            </>
          ) : (
            'Đã hết hạn thanh toán'
          )}
        </span>
        <span className="text-xs text-stone-600">
          Hạn thanh toán <time dateTime={deadline ?? undefined}>{deadlineText}</time> (giờ Việt Nam)
        </span>
      </div>
      {seconds > 0 && children}
    </div>
  );
}
