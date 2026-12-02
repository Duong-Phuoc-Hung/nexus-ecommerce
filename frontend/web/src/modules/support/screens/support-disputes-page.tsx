'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { supportApi, type DisputeItem } from '../api/support.api';
import { ordersApi } from '@/modules/commerce/api/orders.api';
import { chatApi } from '@/modules/chat/api/chat.api';
import { userMessage } from '@/lib/axios/http';
import { Heading, DemoBanner, money, supportStatusClass } from '../components/support-shared';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';

const FALLBACK_DISPUTES: DisputeItem[] = [];
const FALLBACK_EVIDENCE_SVG =
  "data:image/svg+xml;utf8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='80' viewBox='0 0 80 80'%3E%3Crect width='80' height='80' fill='%23f1f5f9'/%3E%3Cpath d='M22 54l12-14 9 10 8-9 11 13H22z' fill='%2394a3b8'/%3E%3Ccircle cx='30' cy='28' r='5' fill='%23cbd5e1'/%3E%3C/svg%3E";

const DEAD_EVIDENCE_HOST_RE =
  /^https?:\/\/(?:assets\.nexus\.vn|cdn\.nexus\.com|cdn\.nexus\.vn|storage\.nexus\.vn|storage\.nexus\.com)\//i;

function resolveEvidenceSrc(src?: string | null): string {
  const clean = (src || '').trim();
  if (!clean || DEAD_EVIDENCE_HOST_RE.test(clean) || clean.startsWith('/uploads/chat/')) {
    return FALLBACK_EVIDENCE_SVG;
  }
  return clean;
}

export function SupportDisputesPage() {
  const [query, setQuery] = useState(() => {
    if (typeof window !== 'undefined') {
      return new URLSearchParams(window.location.search).get('q') || '';
    }
    return '';
  });
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'RESOLVED' | 'OVERDUE'>(
    'ALL',
  );
  const search = useDebouncedValue(query, 400);

  const [disputes, setDisputes] = useState<DisputeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Selected dispute for Arbitration Modal
  const [selectedDispute, setSelectedDispute] = useState<DisputeItem | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  // Form states for Verdict
  const [decision, setDecision] = useState<
    'REFUND_BUYER' | 'REJECT_BUYER' | 'REQUIRE_RETURN_FIRST'
  >('REFUND_BUYER');
  const [refundAmount, setRefundAmount] = useState<number | string>(550000);
  const [liableParty, setLiableParty] = useState<'SELLER' | 'BUYER' | 'CARRIER'>('SELLER');
  const [verdictNote, setVerdictNote] = useState('');
  const [isSubmittingVerdict, setIsSubmittingVerdict] = useState(false);
  const [verdictError, setVerdictError] = useState<string | null>(null);

  // Image preview modal (phóng to ảnh)
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  // Task FE-06: AI Copilot analysis states
  const [isAnalyzingAi, setIsAnalyzingAi] = useState(false);
  const [aiAnalysisResult, setAiAnalysisResult] = useState<{
    buyerSummary: string;
    sellerSummary: string;
    recommendedVerdict: 'REFUND_BUYER' | 'REJECT_CLAIM' | 'COMPENSATE_SELLER';
    recommendedVerdictLabel: string;
    confidenceScore: number;
    legalGrounding: string;
    suggestedNote: string;
  } | null>(null);
  const [aiAppliedNotice, setAiAppliedNotice] = useState<string | null>(null);

  async function handleAnalyzeWithAi() {
    if (!selectedDispute) return;
    setIsAnalyzingAi(true);
    setAiAppliedNotice(null);
    try {
      const res = await chatApi.analyzeDisputeEvidence({
        caseId: selectedDispute.caseId || selectedDispute.id,
        orderId: selectedDispute.orderId || selectedDispute.orderCode || selectedDispute.order,
        orderAmount: Number(refundAmount) > 0 ? Number(refundAmount) : undefined,
        reason: selectedDispute.reason,
        buyerNote: selectedDispute.buyerEvidence?.note,
        sellerNote: selectedDispute.sellerEvidence?.note,
        buyerPhotos: selectedDispute.buyerEvidence?.photos,
        sellerVideos: selectedDispute.sellerEvidence?.videos,
        sellerPhotos: selectedDispute.sellerEvidence?.photos,
      });
      setAiAnalysisResult(res);
    } catch (err) {
      console.error('Failed to analyze with AI', err);
    } finally {
      setIsAnalyzingAi(false);
    }
  }

  function handleApplyAiRecommendation() {
    if (!aiAnalysisResult) return;
    const verdict = (aiAnalysisResult as any).suggestedVerdict;
    if (verdict?.decision) {
      setDecision(verdict.decision);
      setLiableParty(verdict.liableParty || 'CARRIER');
      if (verdict.refundAmount) setRefundAmount(verdict.refundAmount);
      setVerdictNote(verdict.note || aiAnalysisResult.suggestedNote || '');
    } else {
      if (aiAnalysisResult.recommendedVerdict === 'REFUND_BUYER') {
        setDecision('REFUND_BUYER');
        setLiableParty('CARRIER');
      } else if (aiAnalysisResult.recommendedVerdict === 'REJECT_CLAIM') {
        setDecision('REJECT_BUYER');
        setLiableParty('BUYER');
      } else {
        setDecision('REFUND_BUYER');
        setLiableParty('SELLER');
      }
      setVerdictNote(aiAnalysisResult.suggestedNote || '');
    }
    setAiAppliedNotice('✓ Đã áp dụng đề xuất AI Copilot vào biên bản phán quyết thành công!');
    setTimeout(() => setAiAppliedNotice(null), 4000);
  }

  function showToast(msg: string) {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  }

  function syncDisputesWithLocalStorage(baseList: DisputeItem[]): DisputeItem[] {
    let list = [...baseList];
    if (typeof window === 'undefined') return list;

    const localDisputes: DisputeItem[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith('nexus_order_dispute_')) {
        try {
          const val = JSON.parse(localStorage.getItem(key) || '{}');
          if (
            val &&
            val.orderId &&
            !list.some(
              (d: DisputeItem) =>
                d.orderId === val.orderId ||
                d.orderCode === val.orderId ||
                d.orderCode === val.orderCode ||
                d.caseId === val.caseId,
            )
          ) {
            const orderKey = val.orderId;
            const buyerEvRaw =
              localStorage.getItem(`nexus_buyer_evidence_${orderKey}`) ||
              (val.orderCode
                ? localStorage.getItem(`nexus_buyer_evidence_${val.orderCode}`)
                : null);
            const sellerEvRaw =
              localStorage.getItem(`nexus_seller_evidence_${orderKey}`) ||
              (val.orderCode
                ? localStorage.getItem(`nexus_seller_evidence_${val.orderCode}`)
                : null);
            const buyerEv = buyerEvRaw ? JSON.parse(buyerEvRaw) : undefined;
            const sellerEv = sellerEvRaw ? JSON.parse(sellerEvRaw) : undefined;
            const verdictRaw =
              localStorage.getItem(`nexus_dispute_verdict_${orderKey}`) ||
              (val.orderCode
                ? localStorage.getItem(`nexus_dispute_verdict_${val.orderCode}`)
                : null);
            const verdict = verdictRaw ? JSON.parse(verdictRaw) : undefined;

            localDisputes.push({
              id: val.caseId || `CS-${val.orderId}`,
              caseId: val.caseId || `CS-${val.orderId}`,
              orderId: val.orderId,
              order: val.orderCode || val.orderId,
              orderCode: val.orderCode || val.orderId,
              customer: val.customer || 'Tran Che Thien',
              userId: val.userId || 'usr_buyer',
              type: val.type || 'Báo hàng vỡ / Hư hỏng khi nhận',
              reason: val.reason || 'Hàng bị vỡ / móp méo nặng khi mở hộp',
              priority: 'Khẩn cấp',
              status: verdict ? 'RESOLVED' : val.status || 'PENDING',
              slaDeadline: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
              slaRemainingHours: 24,
              isSlaOverdue: false,
              buyerEvidence: buyerEv,
              sellerEvidence: sellerEv,
              verdict,
              createdAt: val.createdAt || new Date().toISOString(),
            });
          }
        } catch {}
      }
    }

    list = [...localDisputes, ...list];

    const merged = list.map((d: DisputeItem) => {
      const orderKey = d.orderId || d.orderCode || d.order;
      const verdictRaw =
        localStorage.getItem(`nexus_dispute_verdict_${orderKey}`) ||
        localStorage.getItem(`nexus_dispute_verdict_${d.caseId}`) ||
        localStorage.getItem(`nexus_dispute_verdict_${d.id}`);
      if (verdictRaw) {
        try {
          const v = JSON.parse(verdictRaw);
          return { ...d, verdict: v, status: 'RESOLVED' as const };
        } catch {}
      }
      return d;
    });

    // Khử trùng lặp theo mã đơn hàng (giữ bản ghi mới nhất cho mỗi đơn) để đồng bộ 100% số đếm với bong bóng hỗ trợ
    const byOrder = new Map<string, DisputeItem>();
    for (const d of merged) {
      const key = String(d.orderCode || d.order || d.orderId || d.caseId || d.id || '')
        .replace(/^#/, '')
        .trim()
        .toUpperCase();
      if (!key) continue;
      if (!byOrder.has(key)) {
        byOrder.set(key, d);
      }
    }
    return Array.from(byOrder.values());
  }

  const autoOpenedRef = useRef(false);

  const fetchDisputes = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await supportApi.listDisputes({
        status: statusFilter === 'ALL' || statusFilter === 'OVERDUE' ? 'ALL' : statusFilter,
        q: search.replace(/^[#]/, '').trim() || undefined,
        limit: 100,
      });
      const items: DisputeItem[] = Array.isArray(res) ? res : (res as any)?.items || [];
      const synced = syncDisputesWithLocalStorage(items);
      setDisputes(synced);

      if (
        !autoOpenedRef.current &&
        typeof window !== 'undefined' &&
        new URLSearchParams(window.location.search).get('open') === '1' &&
        synced.length > 0
      ) {
        autoOpenedRef.current = true;
        handleOpenArbitration(synced[0]);
      }
    } catch {
      const fallbackSynced = syncDisputesWithLocalStorage([]);
      setDisputes(fallbackSynced);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDisputes();
  }, [search, statusFilter]);

  const filteredDisputes = useMemo(() => {
    return disputes.filter((d) => {
      const isResolved = d.status === 'RESOLVED' || Boolean(d.verdict);
      if (statusFilter === 'RESOLVED') {
        return isResolved;
      }
      if (statusFilter === 'PENDING') {
        return !isResolved;
      }
      if (statusFilter === 'OVERDUE') {
        return !isResolved && (d.isSlaOverdue || d.slaRemainingHours <= 0);
      }
      return true;
    });
  }, [disputes, statusFilter]);

  const metrics = useMemo(() => {
    const total = disputes.length;
    const resolved = disputes.filter((d) => d.status === 'RESOLVED' || Boolean(d.verdict)).length;
    const pending = disputes.filter((d) => d.status !== 'RESOLVED' && !d.verdict).length;
    const overdue = disputes.filter(
      (d) => d.status !== 'RESOLVED' && !d.verdict && (d.isSlaOverdue || d.slaRemainingHours <= 0),
    ).length;
    return { total, pending, overdue, resolved };
  }, [disputes]);

  function handleOpenArbitration(item: DisputeItem) {
    let enhanced: DisputeItem = { ...item };
    if (typeof window !== 'undefined') {
      const orderKey = item.orderId || item.orderCode || item.order;
      // 1. Kiểm tra bằng chứng đóng gói của Seller đã nộp từ màn hình Người bán
      const cachedSellerEv =
        localStorage.getItem(`nexus_seller_evidence_${orderKey}`) ||
        localStorage.getItem(`nexus_seller_evidence_${item.id}`) ||
        localStorage.getItem(`nexus_seller_evidence_${item.caseId}`);
      if (cachedSellerEv) {
        try {
          const parsed = JSON.parse(cachedSellerEv);
          enhanced.sellerEvidence = {
            ...enhanced.sellerEvidence,
            photos: parsed.photos?.length ? parsed.photos : enhanced.sellerEvidence?.photos || [],
            videos: parsed.videos?.length ? parsed.videos : enhanced.sellerEvidence?.videos || [],
            note: parsed.note || enhanced.sellerEvidence?.note,
            submittedAt: parsed.submittedAt || enhanced.sellerEvidence?.submittedAt,
          };
        } catch {}
      }

      // 2. Kiểm tra bằng chứng mở hộp của Buyer nếu chưa có
      const cachedBuyerEv =
        localStorage.getItem(`nexus_buyer_evidence_${orderKey}`) ||
        localStorage.getItem(`nexus_buyer_evidence_${item.id}`);
      if (cachedBuyerEv) {
        try {
          const parsed = JSON.parse(cachedBuyerEv);
          enhanced.buyerEvidence = {
            ...enhanced.buyerEvidence,
            photos: parsed.photos?.length ? parsed.photos : enhanced.buyerEvidence?.photos || [],
            note: parsed.note || enhanced.buyerEvidence?.note,
            submittedAt: parsed.submittedAt || enhanced.buyerEvidence?.submittedAt,
          };
        } catch {}
      }
    }

    setSelectedDispute(enhanced);
    setDecision(enhanced.verdict?.decision || 'REFUND_BUYER');
    setRefundAmount(enhanced.verdict?.refundAmount || '');
    setLiableParty(enhanced.verdict?.liableParty || 'CARRIER');
    setVerdictNote(
      enhanced.verdict?.note || 'Xác nhận bằng chứng đối chiếu hợp lệ theo quy chế sàn.',
    );
    setVerdictError(null);
    setAiAnalysisResult(null);
    setAiAppliedNotice(null);
    setModalOpen(true);
  }

  async function handleSubmitVerdict(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedDispute || isSubmittingVerdict) return;

    setIsSubmittingVerdict(true);
    setVerdictError(null);
    try {
      const updated = await supportApi.issueVerdict(selectedDispute.caseId || selectedDispute.id, {
        decision,
        refundAmount: decision === 'REFUND_BUYER' ? Number(refundAmount) || undefined : undefined,
        liableParty,
        note: verdictNote.trim(),
      });

      const orderKey =
        selectedDispute.orderId || selectedDispute.orderCode || selectedDispute.order;
      const verdictPayload = {
        caseId: updated.caseId || updated.id || selectedDispute.caseId || selectedDispute.id,
        orderId: orderKey,
        status:
          decision === 'REFUND_BUYER'
            ? 'RESOLVED'
            : decision === 'REJECT_BUYER'
              ? 'REJECTED'
              : 'RESOLVED',
        decision,
        refundAmount: decision === 'REFUND_BUYER' ? Number(refundAmount) || 0 : 0,
        liableParty,
        resolutionNote: verdictNote.trim(),
        note: verdictNote.trim(),
        resolvedBy: 'Chuyên viên Hỗ trợ Sàn Nexus',
        resolvedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      if (typeof window !== 'undefined') {
        if (orderKey) {
          localStorage.setItem(`nexus_dispute_verdict_${orderKey}`, JSON.stringify(verdictPayload));
        }
        if (selectedDispute.orderId) {
          localStorage.setItem(
            `nexus_dispute_verdict_${selectedDispute.orderId}`,
            JSON.stringify(verdictPayload),
          );
        }
        if (selectedDispute.orderCode) {
          localStorage.setItem(
            `nexus_dispute_verdict_${selectedDispute.orderCode}`,
            JSON.stringify(verdictPayload),
          );
        }
      }

      const resolvedItem: DisputeItem = {
        ...selectedDispute,
        ...updated,
        status: 'RESOLVED',
        verdict: verdictPayload as any,
      };
      setSelectedDispute(resolvedItem);
      setDisputes((prev) =>
        prev.map((d) =>
          d.caseId === resolvedItem.caseId ||
          d.id === resolvedItem.id ||
          d.orderId === resolvedItem.orderId ||
          (resolvedItem.orderCode && d.orderCode === resolvedItem.orderCode)
            ? resolvedItem
            : d,
        ),
      );
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('nexus:disputes-updated'));
      }
      showToast(
        `✓ Đã ban hành phán quyết [${decision}] thành công cho hồ sơ ${updated.caseId || updated.id}.`,
      );
      setModalOpen(false);
    } catch (err: any) {
      const msg = userMessage(err) || 'Không thể ban hành phán quyết trọng tài.';
      setVerdictError(msg);
      showToast(`❌ Lỗi: ${msg}`);
    } finally {
      setIsSubmittingVerdict(false);
    }
  }

  return (
    <>
      <Heading
        label="BỘ PHẬN HỖ TRỢ / TRỌNG TÀI TRANH CHẤP"
        title="Phân xử Tranh chấp & Khiếu nại (Disputes SLA)"
        description="Màn hình phân xử trọng tài đối chiếu bằng chứng Người mua - Người bán, kiểm soát thời hạn SLA và ra quyết định hoàn tiền theo SRS 2.3 & 3.1.2."
      />
      <DemoBanner message="Hàng đợi phân xử được kết nối trực tiếp với API Trọng tài Khiếu nại (/api/v1/support/disputes)." />

      {/* Thẻ chỉ số tổng quan */}
      <section className="support-stats">
        <article>
          <span>Tổng số hồ sơ</span>
          <strong>{metrics.total}</strong>
          <small>Toàn bộ khiếu nại</small>
        </article>
        <article>
          <span>Chờ phân xử</span>
          <strong className="text-amber-600">{metrics.pending}</strong>
          <small>Đang đếm ngược SLA</small>
        </article>
        <article>
          <span>Quá hạn / Khẩn cấp</span>
          <strong className="text-rose-600">{metrics.overdue}</strong>
          <small>Cần xử lý ngay</small>
        </article>
        <article>
          <span>Đã ban hành phán quyết</span>
          <strong className="text-emerald-600">{metrics.resolved}</strong>
          <small>Hoàn tất phân xử</small>
        </article>
      </section>

      {/* Bảng danh sách hồ sơ tranh chấp */}
      <section className="support-panel">
        <div className="support-panel-heading">
          <div>
            <p className="support-eyebrow">HÀNG ĐỢI XỬ LÝ TRỌNG TÀI</p>
            <h2>Danh sách vụ việc cần phán quyết</h2>
          </div>
          <span className="support-muted">
            {loading ? 'Đang tải…' : `${filteredDisputes.length} hồ sơ`}
          </span>
        </div>

        {/* Thanh tìm kiếm và Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
          <div className="flex flex-wrap gap-2">
            {[
              { key: 'ALL', label: 'Tất cả' },
              { key: 'PENDING', label: 'Chờ phân xử' },
              { key: 'OVERDUE', label: 'Cận / Quá hạn SLA' },
              { key: 'RESOLVED', label: 'Đã giải quyết' },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key as any)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  statusFilter === tab.key
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <div className="min-w-[240px]">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm mã đơn, tên khách, lý do..."
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs outline-none focus:border-sky-500"
            />
          </div>
        </div>

        {error ? (
          <div className="p-8 text-center text-sm text-red-600">{error}</div>
        ) : loading ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Đang tải danh sách tranh chấp…
          </div>
        ) : filteredDisputes.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Không có hồ sơ tranh chấp nào cần xử lý trong mục này.
          </div>
        ) : (
          <div className="support-table-wrap">
            <table className="support-table">
              <thead>
                <tr>
                  <th>Mã vụ việc</th>
                  <th>Đơn hàng</th>
                  <th>Người mua</th>
                  <th>Lý do khiếu nại</th>
                  <th>Ưu tiên</th>
                  <th>Bằng chứng đối chiếu</th>
                  <th>Thời hạn SLA</th>
                  <th>Trạng thái</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {filteredDisputes.map((item) => {
                  const isOverdue = item.isSlaOverdue || item.slaRemainingHours <= 0;
                  const hasVerdict = item.status === 'RESOLVED' || Boolean(item.verdict);

                  return (
                    <tr key={item.caseId || item.id}>
                      <td>
                        <strong className="font-mono text-xs">{item.caseId || item.id}</strong>
                      </td>
                      <td>
                        <Link
                          href={`/support/orders/${encodeURIComponent(item.orderId || item.orderCode || item.order)}`}
                          className="font-semibold text-blue-600 hover:underline"
                        >
                          {item.orderCode || item.order || item.orderId}
                        </Link>
                      </td>
                      <td>
                        <Link
                          href={`/support/users?q=${encodeURIComponent(item.customer || item.userId || '')}`}
                          className="font-medium text-slate-800 hover:text-blue-600 hover:underline inline-flex items-center gap-1"
                          title="Xem hồ sơ khách hàng"
                        >
                          <strong>{item.customer}</strong>
                          <span className="text-[10px] text-slate-400">↗</span>
                        </Link>
                      </td>
                      <td>
                        <p className="max-w-xs truncate text-xs text-slate-700" title={item.reason}>
                          {item.reason}
                        </p>
                      </td>
                      <td>
                        {(() => {
                          const p = String(item.priority || 'Cao').trim();
                          const pUpper = p.toUpperCase();
                          const cls =
                            pUpper === 'CAO' || pUpper === 'HIGH' || pUpper === 'KHẨN CẤP'
                              ? 'bg-rose-100 text-rose-700'
                              : pUpper === 'TRUNG BÌNH' || pUpper === 'MEDIUM'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-slate-100 text-slate-600';
                          return (
                            <span
                              className={`inline-block rounded px-2 py-0.5 text-[11px] font-semibold ${cls}`}
                            >
                              {p}
                            </span>
                          );
                        })()}
                      </td>
                      <td>
                        <div className="flex items-center gap-1.5">
                          {item.buyerEvidence?.photos && item.buyerEvidence.photos.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewImage(item.buyerEvidence?.photos?.[0] || null)
                              }
                              className="group relative h-8 w-8 overflow-hidden rounded border border-slate-300 bg-slate-100 hover:border-sky-500"
                              title="Xem ảnh bằng chứng của Người mua"
                            >
                              <img
                                src={resolveEvidenceSrc(item.buyerEvidence.photos[0])}
                                alt="Buyer evidence"
                                onError={(e) => {
                                  if (e.currentTarget.src !== FALLBACK_EVIDENCE_SVG) {
                                    e.currentTarget.src = FALLBACK_EVIDENCE_SVG;
                                  }
                                }}
                                className="h-full w-full object-cover"
                              />
                            </button>
                          )}
                          <span className="text-[10px] text-slate-500">
                            {item.buyerEvidence?.photos?.length || 0} ảnh Buyer ·{' '}
                            {item.sellerEvidence?.photos?.length || 0} ảnh Shop
                          </span>
                        </div>
                      </td>
                      <td>
                        {hasVerdict ? (
                          <span className="inline-block rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                            Đã đóng hồ sơ
                          </span>
                        ) : isOverdue ? (
                          <span className="inline-flex items-center gap-1 rounded bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-700">
                            ⚠️ Quá hạn SLA ({item.slaRemainingHours}h)
                          </span>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold ${
                              item.slaRemainingHours <= 12
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-blue-50 text-blue-700'
                            }`}
                          >
                            ⏳ Còn {item.slaRemainingHours} giờ
                          </span>
                        )}
                      </td>
                      <td>
                        <span className={`support-status ${supportStatusClass(item.status)}`}>
                          {hasVerdict ? 'ĐÃ_PHÁN_QUYẾT' : item.status}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          onClick={() => handleOpenArbitration(item)}
                          className="rounded-lg bg-sky-600 px-3 py-1 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-700"
                        >
                          {hasVerdict ? 'Xem phán quyết' : 'Phân xử →'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Modal Phân xử Trọng tài chi tiết (Dispute Arbitration Modal) */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
          <DialogTitle className="text-xl font-bold text-slate-900">
            Trọng tài Phân xử Tranh chấp: {selectedDispute?.caseId || selectedDispute?.id}
          </DialogTitle>
          <DialogDescription className="mt-1 text-xs text-slate-500">
            Hồ sơ khiếu nại đơn hàng{' '}
            <Link
              href={`/support/orders/${encodeURIComponent(selectedDispute?.orderId || selectedDispute?.orderCode || selectedDispute?.order || '')}`}
              className="font-bold text-blue-600 hover:underline"
              target="_blank"
              title="Mở hồ sơ đơn hàng ở tab mới"
            >
              {selectedDispute?.orderCode || selectedDispute?.order} ↗
            </Link>{' '}
            · Khách hàng:{' '}
            <Link
              href={`/support/users?q=${encodeURIComponent(selectedDispute?.customer || selectedDispute?.userId || '')}`}
              className="font-bold text-slate-800 hover:text-blue-600 hover:underline"
              target="_blank"
              title="Xem hồ sơ khách hàng"
            >
              {selectedDispute?.customer} ↗
            </Link>
          </DialogDescription>

          {/* Banner thời hạn SLA */}
          {selectedDispute && (
            <div
              className={`mt-4 flex items-center justify-between rounded-xl border p-3.5 ${
                selectedDispute.isSlaOverdue || selectedDispute.slaRemainingHours <= 0
                  ? 'border-red-200 bg-red-50 text-red-900'
                  : selectedDispute.slaRemainingHours <= 12
                    ? 'border-amber-200 bg-amber-50 text-amber-900'
                    : 'border-blue-200 bg-blue-50 text-blue-900'
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="text-lg">⏳</span>
                <div>
                  <strong className="text-xs font-bold">Thời hạn cam kết xử lý (SLA):</strong>
                  <p className="mt-0.5 text-[11px]">
                    Hạn chót:{' '}
                    {selectedDispute.slaDeadline
                      ? new Date(selectedDispute.slaDeadline).toLocaleString('vi-VN')
                      : 'Đang đếm ngược'}{' '}
                    ·{' '}
                    {selectedDispute.isSlaOverdue
                      ? 'ĐÃ QUÁ HẠN XỬ LÝ THEO CHUẨN SÀN'
                      : `Còn khoảng ${selectedDispute.slaRemainingHours} giờ để ra phán quyết`}
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-white px-2.5 py-1 text-xs font-bold shadow-sm">
                Ưu tiên: {selectedDispute.priority || 'CAO'}
              </span>
            </div>
          )}

          {verdictError && (
            <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs font-medium text-red-700">
              ⚠️ {verdictError}
            </div>
          )}

          {/* Thanh tiêu đề và Nút AI Phân Tích & Gợi Ý Phán Quyết */}
          <div className="mt-5 flex items-center justify-between border-b border-slate-200 pb-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
              Hồ sơ chứng cứ đối chiếu
            </h3>
            <button
              type="button"
              disabled={isAnalyzingAi}
              onClick={handleAnalyzeWithAi}
              className="flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50"
            >
              <span>✨</span>
              {isAnalyzingAi ? 'Đang phân tích chứng cứ...' : 'AI Phân tích & Gợi ý'}
            </button>
          </div>

          {/* Bảng tóm tắt đối chiếu chứng cứ của AI */}
          {aiAnalysisResult && (
            <div className="mt-4 rounded-xl border border-indigo-200 bg-slate-50/80 p-4">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-sm">✨</span>
                  <h4 className="text-xs font-bold text-slate-900">Trợ lý AI Phân tích Chứng cứ</h4>
                </div>
                <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-800">
                  Độ tin cậy: {(aiAnalysisResult.confidenceScore * 100).toFixed(0)}%
                </span>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <div className="mb-1 text-xs font-semibold text-rose-700">Chứng cứ Người mua</div>
                  <p className="text-xs leading-relaxed text-slate-600">
                    {aiAnalysisResult.buyerSummary}
                  </p>
                </div>

                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <div className="mb-1 text-xs font-semibold text-emerald-700">
                    Chứng cứ Người bán
                  </div>
                  <p className="text-xs leading-relaxed text-slate-600">
                    {aiAnalysisResult.sellerSummary}
                  </p>
                </div>

                <div className="rounded-lg border border-indigo-200 bg-indigo-50/40 p-3">
                  <div className="mb-1 text-xs font-semibold text-indigo-900">Đề xuất xử lý</div>
                  <div className="text-xs font-bold text-indigo-700">
                    {aiAnalysisResult.recommendedVerdictLabel}
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                    {aiAnalysisResult.legalGrounding}
                  </p>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2.5">
                <span className="text-[11px] text-slate-600">
                  {aiAppliedNotice ? (
                    <span className="font-semibold text-emerald-700">{aiAppliedNotice}</span>
                  ) : (
                    'Áp dụng nhanh đề xuất vào biểu mẫu phán quyết bên dưới.'
                  )}
                </span>
                <button
                  type="button"
                  onClick={handleApplyAiRecommendation}
                  className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700 active:scale-95"
                >
                  <span>⚡</span> Áp dụng đề xuất
                </button>
              </div>
            </div>
          )}

          {/* KHUNG ĐỐI CHIẾU BẰNG CHỨNG 2 BÊN (DUAL EVIDENCE SIDE-BY-SIDE) */}
          <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2">
            {/* Cột 1: Người mua */}
            <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-4">
              <div className="flex items-center justify-between border-b border-rose-200 pb-2">
                <strong className="text-xs font-bold text-rose-900">
                  1. Bằng chứng Người mua (Buyer Claim)
                </strong>
                <span className="rounded bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                  Khách: {selectedDispute?.customer}
                </span>
              </div>
              <p className="mt-2.5 text-xs text-slate-800">
                <strong>Lý do khiếu nại:</strong> {selectedDispute?.reason}
              </p>
              {selectedDispute?.buyerEvidence?.note && (
                <p className="mt-1 text-xs text-slate-600">
                  <strong>Mô tả chi tiết:</strong> {selectedDispute.buyerEvidence.note}
                </p>
              )}
              <div className="mt-3">
                <span className="block text-[11px] font-semibold text-slate-700">
                  Ảnh chụp tình trạng hàng hóa nhận được:
                </span>
                <div className="mt-2 flex flex-wrap gap-2">
                  {(selectedDispute?.buyerEvidence?.photos || []).map((img, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setPreviewImage(img)}
                      className="group relative h-20 w-20 overflow-hidden rounded-lg border border-rose-200 shadow-sm transition hover:scale-105"
                    >
                      <img
                        src={resolveEvidenceSrc(img)}
                        alt={`Buyer evidence ${i}`}
                        onError={(e) => {
                          if (e.currentTarget.src !== FALLBACK_EVIDENCE_SVG) {
                            e.currentTarget.src = FALLBACK_EVIDENCE_SVG;
                          }
                        }}
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute inset-0 flex items-center justify-center bg-black/30 opacity-0 transition group-hover:opacity-100 text-white text-[10px] font-bold">
                        Phóng to 🔍
                      </span>
                    </button>
                  ))}
                  {(!selectedDispute?.buyerEvidence?.photos ||
                    selectedDispute.buyerEvidence.photos.length === 0) && (
                    <span className="text-xs text-slate-400">Không có ảnh đính kèm.</span>
                  )}
                </div>
              </div>
            </div>

            {/* Cột 2: Người bán */}
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
              <div className="flex items-center justify-between border-b border-emerald-200 pb-2">
                <strong className="text-xs font-bold text-emerald-900">
                  2. Bằng chứng Người bán (Seller Defense)
                </strong>
                <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                  Đối tác Gian hàng
                </span>
              </div>
              <p className="mt-2.5 text-xs text-slate-800">
                <strong>Phản hồi của Shop:</strong>{' '}
                {selectedDispute?.sellerEvidence?.note ||
                  'Đã đóng gói kiểm tra niêm phong kỹ càng trước khi bàn giao bưu tá.'}
              </p>
              <div className="mt-3">
                <span className="block text-[11px] font-semibold text-slate-700">
                  Ảnh/Video chứng minh lúc xuất kho:
                </span>
                <div className="mt-2 flex flex-wrap gap-2">
                  {(selectedDispute?.sellerEvidence?.photos || []).map((img, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setPreviewImage(img)}
                      className="group relative h-20 w-20 overflow-hidden rounded-lg border border-emerald-200 shadow-sm transition hover:scale-105"
                    >
                      <img
                        src={resolveEvidenceSrc(img)}
                        alt={`Seller evidence ${i}`}
                        onError={(e) => {
                          if (e.currentTarget.src !== FALLBACK_EVIDENCE_SVG) {
                            e.currentTarget.src = FALLBACK_EVIDENCE_SVG;
                          }
                        }}
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute inset-0 flex items-center justify-center bg-black/30 opacity-0 transition group-hover:opacity-100 text-white text-[10px] font-bold">
                        Phóng to 🔍
                      </span>
                    </button>
                  ))}
                  {selectedDispute?.sellerEvidence?.videos &&
                    selectedDispute.sellerEvidence.videos.length > 0 && (
                      <div className="flex h-20 w-28 items-center justify-center rounded-lg border border-emerald-300 bg-emerald-100 p-2 text-center text-[10px] font-semibold text-emerald-800">
                        📹 Video đóng hàng sẵn sàng
                      </div>
                    )}
                </div>
              </div>
            </div>
          </div>

          {/* FORM BAN HÀNH PHÁN QUYẾT TRỌNG TÀI (CHỈ ĐỌC NẾU HỒ SƠ ĐÃ ĐÓNG RESOLVED/REJECTED) */}
          {(() => {
            const isVerdictLocked =
              selectedDispute?.status === 'RESOLVED' ||
              selectedDispute?.status === 'REJECTED' ||
              (Boolean(selectedDispute?.verdict) &&
                selectedDispute?.verdict?.decision !== 'REQUIRE_RETURN_FIRST');

            if (isVerdictLocked && selectedDispute?.verdict) {
              const v = selectedDispute.verdict;
              return (
                <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-900">
                      ✓ Phán quyết Trọng tài đã chốt (Đã đóng hồ sơ)
                    </h4>
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 border border-emerald-200">
                      {v.decision}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-3 text-xs text-slate-800 md:grid-cols-3 bg-white/80 rounded-lg p-3 border border-emerald-100">
                    <div>
                      <span className="block text-[11px] text-slate-500">Quyết định:</span>
                      <strong className="font-semibold text-slate-900">{v.decision}</strong>
                    </div>
                    <div>
                      <span className="block text-[11px] text-slate-500">
                        Bên chịu trách nhiệm:
                      </span>
                      <strong className="font-semibold text-slate-900">
                        {v.liableParty || '—'}
                      </strong>
                    </div>
                    <div>
                      <span className="block text-[11px] text-slate-500">Số tiền hoàn:</span>
                      <strong className="font-semibold text-emerald-700">
                        {typeof v.refundAmount === 'number'
                          ? money(v.refundAmount)
                          : v.decision === 'REFUND_BUYER'
                            ? '100% giá trị đơn'
                            : '0 ₫'}
                      </strong>
                    </div>
                  </div>
                  <div className="rounded-lg bg-white/80 p-3 border border-emerald-100 text-xs text-slate-800">
                    <span className="block text-[11px] text-slate-500 mb-0.5">
                      Căn cứ & Ghi chú phán quyết:
                    </span>
                    <p className="font-medium leading-relaxed">{v.note}</p>
                    {v.issuedAt && (
                      <p className="mt-1.5 text-[11px] text-slate-500">
                        Ban hành lúc: {new Date(v.issuedAt).toLocaleString('vi-VN')}
                        {v.arbitratorId ? ` · Trọng tài: ${v.arbitratorId}` : ''}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    {v.decision === 'REFUND_BUYER' && (
                      <button
                        type="button"
                        disabled={isSubmittingVerdict}
                        onClick={async () => {
                          const targetOrder =
                            selectedDispute?.orderId || selectedDispute?.orderCode || '';
                          if (!targetOrder) return;
                          setIsSubmittingVerdict(true);
                          try {
                            const res = await ordersApi.executeRefund(targetOrder, {
                              refundAmount:
                                typeof v.refundAmount === 'number' && v.refundAmount > 0
                                  ? v.refundAmount
                                  : undefined,
                              reason: v.note || 'Xác nhận hoàn tiền theo phán quyết trọng tài',
                            });
                            if (res.status === 'PENDING') {
                              showToast(
                                `Hoàn tiền đang chờ xác nhận từ cổng thanh toán (Mã GD: ${res.refundTransactionId || 'PENDING'}). Vui lòng kiểm tra lại trạng thái trước khi thử lại.`,
                              );
                            } else {
                              showToast(
                                `Đã hoàn tiền thành công cho đơn #${targetOrder} (Mã GD: ${res.refundTransactionId || 'COD'})`,
                              );
                            }
                            await fetchDisputes();
                          } catch (err: any) {
                            showToast(`Không thể kích hoạt hoàn tiền: ${userMessage(err)}`);
                          } finally {
                            setIsSubmittingVerdict(false);
                          }
                        }}
                        className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
                      >
                        {isSubmittingVerdict
                          ? 'Đang xử lý hoàn tiền...'
                          : '⚡ Xác nhận / Kích hoạt hoàn tiền ngay'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setModalOpen(false)}
                      className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                    >
                      Đóng
                    </button>
                  </div>
                </div>
              );
            }

            return (
              <form
                onSubmit={handleSubmitVerdict}
                className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4"
              >
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Ban hành phán quyết Trọng tài sàn (Arbitration Verdict)
                </h4>

                {selectedDispute?.verdict && (
                  <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    ⏳ <strong>Đang theo dõi bước trước:</strong> [
                    {selectedDispute.verdict.decision}] · Ghi chú: {selectedDispute.verdict.note}
                  </div>
                )}

                <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Quyết định trọng tài:
                    </label>
                    <select
                      value={decision}
                      onChange={(e) => setDecision(e.target.value as any)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 outline-none focus:border-sky-500"
                    >
                      <option value="REFUND_BUYER">REFUND_BUYER — Hoàn tiền cho Người mua</option>
                      <option value="REJECT_BUYER">
                        REJECT_BUYER — Bác bỏ khiếu nại (Shop thắng)
                      </option>
                      <option value="REQUIRE_RETURN_FIRST">
                        REQUIRE_RETURN_FIRST — Buộc trả hàng về kho trước
                      </option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Bên chịu trách nhiệm / chi phí:
                    </label>
                    <select
                      value={liableParty}
                      onChange={(e) => setLiableParty(e.target.value as any)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 outline-none focus:border-sky-500"
                    >
                      <option value="SELLER">SELLER — Gian hàng chịu trách nhiệm</option>
                      <option value="BUYER">BUYER — Người mua chịu phí</option>
                      <option value="CARRIER">CARRIER — Đơn vị vận chuyển làm hư hại</option>
                    </select>
                  </div>

                  {decision === 'REFUND_BUYER' && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Số tiền hoàn (₫):
                      </label>
                      <input
                        type="number"
                        min={1000}
                        value={refundAmount}
                        onChange={(e) => setRefundAmount(e.target.value)}
                        placeholder="Để trống = hoàn 100% giá trị đơn"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-sky-500"
                      />
                    </div>
                  )}
                </div>

                <div className="mt-4">
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                    <label className="block text-xs font-semibold text-slate-700">
                      Căn cứ & Ghi chú phán quyết (lưu vết Audit log):
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        {
                          label: 'Hoàn tiền — Hư hỏng vận chuyển',
                          decision: 'REFUND_BUYER' as const,
                          liable: 'CARRIER' as const,
                          note: 'Chấp thuận hoàn tiền 100% cho Người mua do kiện hàng hư hỏng trong quá trình vận chuyển.',
                        },
                        {
                          label: 'Hoàn hàng — Sai mẫu / Lỗi NSX',
                          decision: 'REQUIRE_RETURN_FIRST' as const,
                          liable: 'SELLER' as const,
                          note: 'Yêu cầu Người mua gửi trả hàng về kho Gian hàng trước khi hoàn tiền theo chính sách đổi trả.',
                        },
                        {
                          label: 'Bác bỏ — Shop đóng gói đúng',
                          decision: 'REJECT_BUYER' as const,
                          liable: 'BUYER' as const,
                          note: 'Bác bỏ khiếu nại do Người bán đã cung cấp đầy đủ video đóng gói và chứng cứ hợp lệ.',
                        },
                      ].map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            setDecision(preset.decision);
                            setLiableParty(preset.liable);
                            setVerdictNote(preset.note);
                          }}
                          className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700"
                        >
                          + {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <textarea
                    value={verdictNote || ''}
                    onChange={(e) => setVerdictNote(e.target.value)}
                    rows={2}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-sky-500 resize-none"
                    placeholder="Nhập căn cứ chứng cứ đối soát để ra phán quyết..."
                    required
                  />
                </div>

                <div className="mt-4 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                  >
                    Đóng
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingVerdict || !(verdictNote || '').trim()}
                    className="rounded-lg bg-indigo-600 px-5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {isSubmittingVerdict ? 'Đang ban hành…' : 'Xác nhận ban hành phán quyết'}
                  </button>
                </div>
              </form>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* Modal Phóng to Ảnh bằng chứng (Lightbox) */}
      <Dialog open={Boolean(previewImage)} onOpenChange={() => setPreviewImage(null)}>
        <DialogContent className="max-w-2xl bg-black/90 p-4 text-white">
          <DialogTitle className="text-sm font-semibold text-white">
            Chi tiết ảnh bằng chứng khiếu nại
          </DialogTitle>
          <div className="mt-3 flex items-center justify-center">
            {previewImage && (
              <img
                src={resolveEvidenceSrc(previewImage)}
                alt="Enlarged evidence"
                onError={(e) => {
                  if (e.currentTarget.src !== FALLBACK_EVIDENCE_SVG) {
                    e.currentTarget.src = FALLBACK_EVIDENCE_SVG;
                  }
                }}
                className="max-h-[75vh] w-auto rounded-lg object-contain"
              />
            )}
          </div>
          <div className="mt-2 text-center text-xs text-slate-400">
            Nhấn ra ngoài hoặc bấm Esc để đóng
          </div>
        </DialogContent>
      </Dialog>

      {/* Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: 'fixed',
            top: '24px',
            right: '24px',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            background: '#047857',
            color: '#ffffff',
            fontSize: '0.82rem',
            fontWeight: 600,
            padding: '12px 20px',
            borderRadius: '10px',
            boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.25)',
          }}
        >
          <span>✓</span>
          <span>{toastMessage}</span>
        </div>
      )}
    </>
  );
}
