"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import Link from "next/link";
import { StatusTimeline } from "@/components/order/StatusTimeline";
import { PromptPayQR } from "@/components/order/PromptPayQR";
import { SlipUploader } from "@/components/order/SlipUploader";
import { formatBaht, cn } from "@/lib/utils";
import { getSocket } from "@/lib/socket-client";
import { ORDER_STATUS_LABEL, type OrderStatusValue } from "@/lib/order-status";
import { RiderSimulationMap } from "@/components/order/RiderSimulationMap";

type OrderDetail = {
  id: string;
  orderNumber: string;
  status: OrderStatusValue;
  subtotal: number;
  shippingFee: number;
  discount: number;
  pointsUsed: number;
  pointsEarned: number;
  totalAmount: number;
  distanceKm: number | null;
  note: string | null;
  createdAt: string;
  items: { id: string; productName: string; quantity: number; subtotal: number }[];
  payment: { method: "BANK_TRANSFER" | "PROMPTPAY"; status: "PENDING" | "VERIFIED" | "REJECTED"; slipImageUrl: string | null } | null;
  statusHistory: { status: OrderStatusValue; changedAt: string; note: string | null }[];
  address: { label: string; recipientName: string; phone: string; addressLine: string; subDistrict: string; district: string; province: string; lat: number | null; lng: number | null };
  rider: { id: string; name: string | null; phone: string | null } | null;
};

const PAYMENT_STATUS_LABEL: Record<string, string> = { PENDING: "รอตรวจสอบ", VERIFIED: "ยืนยันแล้ว", REJECTED: "ถูกปฏิเสธ" };

function etaRange(distanceKm: number | null) {
  if (distanceKm == null) return null;
  const prep = 15; // minutes, kitchen prep
  const travelMin = Math.round((distanceKm / 25) * 60); // ~25 km/h average city moped speed
  return { low: prep + travelMin, high: prep + travelMin + 10 };
}

function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" });
}

export default function OrderTrackingPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [pulse, setPulse] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [showCompleteModal, setShowCompleteModal] = useState(false);

  const load = useCallback(() => {
    fetch(`/api/orders/${id}`)
      .then((res) => res.json())
      .then((data) => setOrder(data.order));
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const socket = getSocket();
    socket.emit("join-order", id);
    const onStatusChanged = () => {
      load(); // re-fetch full detail (rider assignment, status history, etc.)
      setPulse(true);
      setTimeout(() => setPulse(false), 2000);
    };
    socket.on("status-changed", onStatusChanged);

    // Polling fallback when socket is disconnected (e.g., on serverless platforms like Vercel)
    const interval = setInterval(() => {
      if (!socket.connected) {
        load();
      }
    }, 5000);

    return () => {
      socket.off("status-changed", onStatusChanged);
      clearInterval(interval);
    };
  }, [id, load]);

  const handleCancel = async () => {
    if (!cancelReason.trim()) {
      alert("กรุณาระบุเหตุผลในการยกเลิก");
      return;
    }
    setCancelling(true);
    const res = await fetch(`/api/orders/${id}/cancel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: cancelReason }),
    });
    setCancelling(false);
    if (!res.ok) {
      const data = await res.json();
      alert(data.error || "ยกเลิกออเดอร์ไม่สำเร็จ");
      return;
    }
    setShowCancelModal(false);
    setCancelReason("");
    load();
  };

  const handleComplete = async () => {
    setCompleting(true);
    const res = await fetch(`/api/orders/${id}/complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
    });
    setCompleting(false);
    if (!res.ok) {
      const data = await res.json();
      alert(data.error || "ยืนยันรับสินค้าไม่สำเร็จ");
      return;
    }
    setShowCompleteModal(false);
    router.push("/shop");
  };

  if (!order) return <p className="py-24 text-center font-light text-ink-500">กำลังโหลด…</p>;

  const eta = order.status === "DELIVERING" || order.status === "PREPARING" || order.status === "CONFIRMED" ? etaRange(order.distanceKm) : null;

  return (
    <div className="mx-auto max-w-3xl space-y-6 pt-4">
      <div className="text-center">
        <p className="font-mono text-[11px] uppercase tracking-[0.4em] text-gold-600">Order Tracking</p>
        <h1 className={cn("mt-1 font-display text-3xl font-normal text-espresso-950 transition-transform", pulse && "scale-105")}>
          #{order.orderNumber}
        </h1>
        <p className="mt-1 text-sm font-light text-ink-500">สั่งเมื่อ {fmtTime(order.createdAt)}</p>
      </div>

      {/* live status */}
      <section className="rounded-2xl border border-gold-500/25 bg-cream-50 p-6">
        <StatusTimeline status={order.status} />
        {eta && (
          <p className="mt-5 text-center font-mono text-sm text-gold-600">
            คาดว่าจะถึงใน {eta.low}–{eta.high} นาที
            {order.distanceKm != null && ` · ระยะทาง ${order.distanceKm.toFixed(1)} กม.`}
          </p>
        )}
        {order.status === "DELIVERING" && (
          <div className="mt-5 flex justify-center border-t border-gold-500/10 pt-4">
            <button
              type="button"
              onClick={() => setShowCompleteModal(true)}
              disabled={completing}
              className="w-full max-w-sm rounded-xl bg-gold-600 py-3 text-center font-display text-sm font-medium text-cream-100 shadow-sm transition-all hover:bg-gold-500 active:scale-[0.98] disabled:opacity-50"
            >
              {completing ? "กำลังยืนยัน…" : "✓ ฉันได้รับสินค้าแล้ว"}
            </button>
          </div>
        )}
      </section>

      {/* rider simulation map */}
      <RiderSimulationMap
        addressLat={order.address.lat}
        addressLng={order.address.lng}
        status={order.status}
        riderName={order.rider?.name}
      />

      <div className="grid gap-6 sm:grid-cols-2">
        {/* delivery address */}
        <section className="rounded-2xl border border-gold-500/25 bg-cream-50 p-5">
          <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-gold-600">จัดส่งไปที่</p>
          <p className="mt-2 font-display font-medium text-espresso-950">{order.address.label}</p>
          <p className="text-sm text-ink-500">
            {order.address.recipientName} · {order.address.phone}
          </p>
          <p className="text-sm text-ink-500">
            {order.address.addressLine} ต.{order.address.subDistrict} อ.{order.address.district} จ.{order.address.province}
          </p>
          {order.note && <p className="mt-2 text-xs font-light italic text-copper-500">หมายเหตุ: “{order.note}”</p>}
        </section>

        {/* rider */}
        <section className="rounded-2xl border border-gold-500/25 bg-cream-50 p-5">
          <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-gold-600">ไรเดอร์</p>
          {order.rider ? (
            <>
              <p className="mt-2 font-display font-medium text-espresso-950">{order.rider.name ?? "ไรเดอร์"}</p>
              {order.rider.phone && (
                <a href={`tel:${order.rider.phone}`} className="text-sm text-gold-600 hover:text-gold-500">
                  📞 {order.rider.phone}
                </a>
              )}
            </>
          ) : (
            <p className="mt-2 text-sm font-light text-ink-500">
              {order.status === "PENDING" || order.status === "CONFIRMED" || order.status === "PREPARING"
                ? "ยังไม่มอบหมายไรเดอร์"
                : "-"}
            </p>
          )}
        </section>
      </div>

      {/* items */}
      <section className="overflow-hidden rounded-2xl border border-gold-500/25 bg-cream-50">
        <div className="border-b border-gold-500/20 px-5 py-3">
          <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-gold-600">รายการอาหาร</p>
        </div>
        <ul className="divide-y divide-gold-500/10">
          {order.items.map((item) => (
            <li key={item.id} className="flex justify-between px-5 py-3 text-sm">
              <span className="text-espresso-950">
                {item.productName} <span className="font-mono text-ink-500">×{item.quantity}</span>
              </span>
              <span className="font-mono text-gold-600">{formatBaht(item.subtotal)}</span>
            </li>
          ))}
        </ul>
        <div className="space-y-1 border-t border-gold-500/20 px-5 py-4 font-mono text-sm">
          <div className="flex justify-between text-ink-500">
            <span>ยอดสินค้า</span>
            <span>{formatBaht(order.subtotal)}</span>
          </div>
          <div className="flex justify-between text-ink-500">
            <span>ค่าส่ง</span>
            <span>{formatBaht(order.shippingFee)}</span>
          </div>
          {order.discount > 0 && (
            <div className="flex justify-between text-copper-500">
              <span>ส่วนลด</span>
              <span>-{formatBaht(order.discount)}</span>
            </div>
          )}
          <div className="flex items-baseline justify-between border-t border-gold-500/15 pt-2 text-base">
            <span className="font-display text-espresso-950">ยอดรวม</span>
            <span className="text-xl font-medium text-gold-600">{formatBaht(order.totalAmount)}</span>
          </div>
        </div>
      </section>

      {/* payment */}
      {order.payment && (
        <section className="rounded-2xl border border-gold-500/25 bg-cream-50 p-5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-gold-600">การชำระเงิน</p>
            <span
              className={cn(
                "rounded-full px-2.5 py-0.5 font-mono text-[10px] uppercase",
                order.payment.status === "VERIFIED" && "bg-lime-400/20 text-lime-600",
                order.payment.status === "PENDING" && "bg-gold-500/15 text-gold-600",
                order.payment.status === "REJECTED" && "bg-copper-500/15 text-copper-500"
              )}
            >
              {PAYMENT_STATUS_LABEL[order.payment.status]}
            </span>
          </div>

          {order.payment.method === "PROMPTPAY" && order.payment.status === "PENDING" && (
            <div className="mt-4">
              <PromptPayQR orderId={order.id} />
            </div>
          )}

          {order.payment.method === "BANK_TRANSFER" && (!order.payment.slipImageUrl || order.payment.status === "REJECTED") && (
            <div className="mt-4">
              <SlipUploader orderId={order.id} onUploaded={load} />
            </div>
          )}

          {order.payment.slipImageUrl && order.payment.status === "PENDING" && (
            <p className="mt-3 text-sm font-light text-ink-500">แนบสลิปแล้ว รอร้านตรวจสอบ</p>
          )}
          {order.payment.status === "REJECTED" && (
            <p className="mt-3 text-sm text-copper-500">สลิปไม่ผ่านการตรวจสอบ กรุณาแนบใหม่ หรือติดต่อร้าน</p>
          )}
        </section>
      )}

      {/* status history */}
      {order.statusHistory.length > 0 && (
        <section className="rounded-2xl border border-gold-500/25 bg-cream-50 p-5">
          <p className="font-mono text-[11px] uppercase tracking-[0.3em] text-gold-600">ประวัติสถานะ</p>
          <ul className="mt-3 space-y-2">
            {order.statusHistory.map((h, i) => (
              <li key={i} className="flex items-center justify-between text-sm">
                <span className="text-espresso-950">{ORDER_STATUS_LABEL[h.status]}</span>
                <span className="font-mono text-xs text-ink-500">{fmtTime(h.changedAt)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex justify-center pb-8">
        <Link
          href="/orders"
          className="rounded-full border border-gold-500/40 px-5 py-2 text-sm font-medium text-espresso-950 transition-colors hover:bg-gold-500/10"
        >
          ← ดูออเดอร์ทั้งหมด
        </Link>
      </div>

      {/* cancel button - show only if status allows cancellation */}
      {(order.status === "PENDING" || order.status === "CONFIRMED") && (
        <div className="flex justify-center pb-8">
          <button
            type="button"
            onClick={() => setShowCancelModal(true)}
            className="text-sm text-copper-600 hover:text-copper-500"
          >
            ✕ ยกเลิกออเดอร์
          </button>
        </div>
      )}

      {/* cancel modal */}
      {showCancelModal &&
        createPortal(
          <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-espresso-950/70 backdrop-blur-sm" onClick={() => !cancelling && setShowCancelModal(false)} />
            <div className="relative w-full max-w-md rounded-3xl border border-gold-500/30 bg-cream-50 p-6 shadow-2xl">
              <h2 className="font-display text-xl font-normal text-espresso-950">ยกเลิกออเดอร์</h2>
              <p className="mt-2 text-sm font-light text-ink-500">กรุณาระบุเหตุผลในการยกเลิก</p>
              <textarea
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="เช่น เปลี่ยนใจแล้ว, สั่งเกินไป, ฯลฯ"
                rows={3}
                disabled={cancelling}
                className="mt-3 w-full rounded-xl border border-gold-500/25 bg-cream-100 px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-gold-500 disabled:opacity-50"
              />
              <div className="mt-4 flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowCancelModal(false)}
                  disabled={cancelling}
                  className="flex-1 rounded-xl border border-gold-500/25 py-2 font-medium text-espresso-950 hover:bg-cream-100 disabled:opacity-50"
                >
                  ไม่ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={handleCancel}
                  disabled={cancelling || !cancelReason.trim()}
                  className="flex-1 rounded-xl bg-copper-500/10 py-2 font-medium text-copper-600 hover:bg-copper-500/20 disabled:opacity-50"
                >
                  {cancelling ? "กำลังยกเลิก…" : "ยกเลิกออเดอร์"}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {showCompleteModal &&
        createPortal(
          <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-espresso-950/70 backdrop-blur-sm" onClick={() => !completing && setShowCompleteModal(false)} />
            <div className="relative w-full max-w-md rounded-3xl border border-gold-500/30 bg-cream-50 p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-200">
              <h2 className="font-display text-xl font-normal text-espresso-950">ยืนยันการรับสินค้า</h2>
              <p className="mt-2 text-sm font-light text-ink-500">
                คุณได้รับอาหารและสินค้าจากไรเดอร์ ครบถ้วนและเรียบร้อยแล้วใช่หรือไม่?
              </p>
              <div className="mt-6 flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowCompleteModal(false)}
                  disabled={completing}
                  className="flex-1 rounded-xl border border-gold-500/25 py-2 text-sm font-medium text-espresso-950 hover:bg-cream-100 disabled:opacity-50 transition-colors"
                >
                  ยังไม่ได้รับ / ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={handleComplete}
                  disabled={completing}
                  className="flex-1 rounded-xl bg-gold-600 py-2 text-sm font-medium text-cream-100 hover:bg-gold-500 shadow-sm transition-all active:scale-[0.98] disabled:opacity-50"
                >
                  {completing ? "กำลังยืนยัน…" : "✓ ได้รับแล้ว"}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
