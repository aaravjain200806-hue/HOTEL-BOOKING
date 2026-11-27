"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import { Calendar, MapPin, FileText, XCircle, Edit2, AlertCircle, ChevronRight } from "lucide-react";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Spinner } from "@/components/ui/Spinner";
import { formatDisplayDate } from "@/lib/utils/dates";

type Booking = {
  id: string; bookingReference: string; status: string; propertyName: string;
  roomName: string; checkIn: string; checkOut: string; nightsCount: number;
  roomsCount: number; adultsCount: number; totalPayableMinor: number; createdAt: string;
  propertySlug?: string;
};

const STATUS_VARIANTS: Record<string, "success" | "warning" | "danger" | "outline" | "default"> = {
  CONFIRMED: "success", MODIFIED: "success", COMPLETED: "outline",
  CANCELLED: "danger", PENDING_PAYMENT: "warning", FAILED: "danger", NO_SHOW: "danger",
};

export default function MyBookingsPage() {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [cancelModal, setCancelModal] = useState<Booking | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [cancelPreview, setCancelPreview] = useState<{ refundMinor: number; message: string } | null>(null);

  useEffect(() => {
    fetch("/api/customer/bookings")
      .then((r) => r.ok ? r.json() : Promise.reject(r.status))
      .then((data) => setBookings(data.bookings || []))
      .catch((e) => { if (e === 401) setError("Please sign in to view your bookings."); else setError("Could not load bookings."); })
      .finally(() => setLoading(false));
  }, []);

  const openCancelModal = async (booking: Booking) => {
    setCancelModal(booking);
    setCancelPreview(null);
    try {
      const r = await fetch(`/api/customer/bookings/${booking.id}/cancel-preview`, {
        headers: { "x-requested-with": "XMLHttpRequest" },
      });
      if (r.ok) { const d = await r.json(); setCancelPreview(d); }
    } catch {}
  };

  const handleCancel = async () => {
    if (!cancelModal || !cancelReason.trim()) return;
    setCancelling(true);
    try {
      const r = await fetch(`/api/customer/bookings/${cancelModal.id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-requested-with": "XMLHttpRequest" },
        body: JSON.stringify({ reason: cancelReason }),
      });
      if (r.ok) {
        setBookings((prev) => prev.map((b) => b.id === cancelModal.id ? { ...b, status: "CANCELLED" } : b));
        setCancelModal(null);
      }
    } catch {}
    setCancelling(false);
  };

  return (
    <>
      <SiteHeader />
      <main className="pt-16 min-h-screen bg-ivory">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10">
          <h1 className="font-serif text-3xl text-navy mb-6">My Bookings</h1>

          {loading && <div className="flex justify-center py-16"><Spinner size="lg" /></div>}

          {error && (
            <div className="card p-8 text-center">
              <AlertCircle size={36} className="text-muted mx-auto mb-3" />
              <p className="text-sm text-muted mb-4">{error}</p>
              {error.includes("sign in") && <Link href="/auth/login" className="btn-primary inline-flex">Sign In</Link>}
            </div>
          )}

          {!loading && !error && bookings.length === 0 && (
            <div className="card p-10 text-center">
              <FileText size={40} className="text-muted mx-auto mb-4" />
              <h2 className="font-serif text-xl text-navy mb-2">No bookings yet</h2>
              <p className="text-sm text-muted mb-5">Your confirmed reservations will appear here.</p>
              <Link href="/hotels" className="btn-forest inline-flex">Search Hotels</Link>
            </div>
          )}

          <div className="space-y-4">
            {bookings.map((b) => (
              <div key={b.id} className="card overflow-hidden">
                <div className="p-5 flex flex-col md:flex-row gap-4 items-start md:items-center">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span className="font-mono text-xs font-bold text-muted">{b.bookingReference}</span>
                      <Badge variant={STATUS_VARIANTS[b.status] || "default"}>{b.status.replace("_", " ")}</Badge>
                    </div>
                    <h3 className="font-semibold text-charcoal leading-snug">{b.propertyName}</h3>
                    <p className="text-xs text-muted">{b.roomName}</p>
                    <div className="flex flex-wrap gap-4 mt-2 text-xs text-muted">
                      <span className="flex items-center gap-1"><Calendar size={11} />
                        {formatDisplayDate(b.checkIn)} — {formatDisplayDate(b.checkOut)}
                      </span>
                      <span>{b.nightsCount} night{b.nightsCount !== 1 ? "s" : ""}</span>
                      <span>{b.adultsCount} adult{b.adultsCount !== 1 ? "s" : ""} · {b.roomsCount} room{b.roomsCount !== 1 ? "s" : ""}</span>
                    </div>
                  </div>
                  <div className="shrink-0 flex flex-col items-end gap-2">
                    <p className="font-bold text-navy text-lg">
                      {new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(b.totalPayableMinor / 100)}
                    </p>
                    <div className="flex gap-2">
                      {b.propertySlug && (
                        <Link href={`/hotels/${b.propertySlug}`} className="btn-secondary text-xs py-1.5 px-3">
                          View Hotel
                        </Link>
                      )}
                      {["CONFIRMED", "MODIFIED"].includes(b.status) && (
                        <button onClick={() => openCancelModal(b)} className="btn-secondary text-xs py-1.5 px-3 text-danger border-danger/30 hover:bg-danger-bg flex items-center gap-1">
                          <XCircle size={12} /> Cancel
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </main>
      <SiteFooter />

      {/* Cancellation modal */}
      <Modal open={!!cancelModal} onClose={() => setCancelModal(null)} title="Cancel Booking" size="sm">
        {cancelModal && (
          <div className="space-y-4">
            <div className="bg-ivory rounded border border-border p-3 text-sm">
              <p className="font-semibold text-charcoal">{cancelModal.propertyName}</p>
              <p className="text-muted">{cancelModal.bookingReference}</p>
            </div>
            {cancelPreview && (
              <div className="bg-amber-bg border border-amber-accent/20 rounded p-3 text-sm">
                <p className="font-semibold text-amber-accent mb-1">Refund Estimate</p>
                <p className="text-charcoal">
                  {new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(cancelPreview.refundMinor / 100)} will be refunded
                </p>
                <p className="text-xs text-muted mt-1">{cancelPreview.message}</p>
              </div>
            )}
            <div>
              <label className="label mb-1 block">Reason for cancellation</label>
              <textarea className="input-base resize-none h-20" value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Please provide a brief reason..." />
            </div>
            <div className="flex gap-3">
              <Button variant="secondary" className="flex-1" onClick={() => setCancelModal(null)}>Keep Booking</Button>
              <Button variant="danger" className="flex-1" loading={cancelling}
                disabled={!cancelReason.trim()} onClick={handleCancel}>
                Cancel Booking
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
