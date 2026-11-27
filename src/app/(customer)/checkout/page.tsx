"use client";
import { useState, useEffect, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  MapPin, Calendar, Users, Tag, AlertCircle,
  CheckCircle2, Loader2, ChevronRight, CreditCard
} from "lucide-react";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { nightsBetween, formatDisplayDate } from "@/lib/utils/dates";
import { cn } from "@/lib/utils/cn";

type HoldData = {
  holdId: string;
  propertyName: string;
  roomName: string;
  checkIn: string;
  checkOut: string;
  roomsCount: number;
  adultsCount: number;
  nightsCount: number;
  quote: {
    roomSubtotalMinor: number;
    gstMinor: number;
    gstBreakdown: { label: string; amountMinor: number }[];
    totalMinor: number;
    gstRatePercent: number;
  };
};

const PAYMENT_METHODS = [
  { value: "UPI", label: "UPI (PhonePe, GPay, Paytm)" },
  { value: "CARD", label: "Debit / Credit Card" },
  { value: "NET_BANKING", label: "Net Banking" },
  { value: "WALLET", label: "Wallet" },
  { value: "PAY_AT_PROPERTY", label: "Pay at Property" },
];

export default function CheckoutPage() {
  return (
    <Suspense>
      <SiteHeader />
      <main className="pt-16 min-h-screen bg-ivory">
        <CheckoutContent />
      </main>
    </Suspense>
  );
}

function CheckoutContent() {
  const params = useSearchParams();
  const router = useRouter();
  const holdId = params.get("holdId");

  const [hold, setHold] = useState<HoldData | null>(null);
  const [loadingHold, setLoadingHold] = useState(true);
  const [error, setError] = useState("");
  const [step, setStep] = useState<"details" | "confirm" | "success">("details");

  const [guestName, setGuestName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [specialRequests, setSpecialRequests] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("UPI");
  const [couponCode, setCouponCode] = useState("");
  const [couponResult, setCouponResult] = useState<{ discountMinor: number; message: string } | null>(null);
  const [couponError, setCouponError] = useState("");
  const [checkingCoupon, setCheckingCoupon] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [bookingRef, setBookingRef] = useState("");

  useEffect(() => {
    if (!holdId) return;
    fetch(`/api/checkout?holdId=${holdId}`)
      .then((r) => r.ok ? r.json() : null)
      .then((data) => { if (data) setHold(data); else setError("Hold not found or expired."); })
      .catch(() => setError("Could not load checkout."))
      .finally(() => setLoadingHold(false));
  }, [holdId]);

  const validateCoupon = async () => {
    if (!couponCode.trim() || !hold) return;
    setCheckingCoupon(true);
    setCouponError("");
    try {
      const r = await fetch("/api/coupons/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-requested-with": "XMLHttpRequest" },
        body: JSON.stringify({ code: couponCode, bookingAmountMinor: hold.quote.totalMinor, propertyId: hold.holdId }),
      });
      const data = await r.json();
      if (r.ok) setCouponResult(data);
      else { setCouponError(data.error || "Invalid coupon code."); setCouponResult(null); }
    } catch { setCouponError("Could not validate coupon."); }
    setCheckingCoupon(false);
  };

  const handleSubmit = async () => {
    if (!holdId || !hold) return;
    setSubmitting(true);
    setError("");
    try {
      const idKey = `checkout-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const r = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-requested-with": "XMLHttpRequest" },
        body: JSON.stringify({
          holdId,
          couponCode: couponCode || null,
          paymentMethod,
          guestFullName: guestName,
          guestEmail,
          guestPhone,
          specialRequests,
          additionalGuests: [],
          idempotencyKey: idKey,
        }),
      });
      const data = await r.json();
      if (!r.ok) { setError(data.error || "Checkout failed."); return; }

      // For sandbox: auto-sign and verify
      if (data.paymentProvider === "sandbox") {
        const signR = await fetch("/api/payments/sandbox-sign", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-requested-with": "XMLHttpRequest" },
          body: JSON.stringify({ orderId: data.orderId, reservationId: data.reservationId }),
        });
        const signData = await signR.json();
        const verR = await fetch("/api/payments/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-requested-with": "XMLHttpRequest" },
          body: JSON.stringify({ ...signData }),
        });
        const verData = await verR.json();
        if (verR.ok && verData.bookingReference) {
          setBookingRef(verData.bookingReference);
          setStep("success");
          return;
        }
      }
      setStep("confirm");
    } catch { setError("Something went wrong. Please try again."); }
    setSubmitting(false);
  };

  if (loadingHold) return (
    <div className="flex items-center justify-center min-h-[60vh]">
      <Loader2 size={32} className="animate-spin text-navy" />
    </div>
  );

  if (error && !hold) return (
    <div className="max-w-md mx-auto px-4 py-20 text-center">
      <AlertCircle size={40} className="text-danger mx-auto mb-4" />
      <h2 className="font-serif text-xl text-navy mb-2">Session Expired</h2>
      <p className="text-sm text-muted mb-5">{error}</p>
      <Link href="/hotels" className="btn-primary inline-flex">Search Hotels</Link>
    </div>
  );

  if (step === "success") return (
    <div className="max-w-lg mx-auto px-4 py-20 text-center">
      <div className="w-16 h-16 bg-forest-100 rounded-full flex items-center justify-center mx-auto mb-5">
        <CheckCircle2 size={32} className="text-forest" />
      </div>
      <h1 className="font-serif text-3xl text-navy mb-2">Booking Confirmed!</h1>
      <p className="text-muted mb-5">Your booking reference is:</p>
      <div className="bg-ivory border border-border rounded-lg p-4 mb-6">
        <p className="font-mono text-2xl font-bold text-navy tracking-widest">{bookingRef}</p>
      </div>
      <p className="text-sm text-muted mb-7">A confirmation has been sent to your email. Present this reference at check-in.</p>
      <div className="flex flex-col sm:flex-row gap-3 justify-center">
        <Link href="/my-bookings" className="btn-primary inline-flex">View My Bookings</Link>
        <Link href="/" className="btn-secondary inline-flex">Back to Home</Link>
      </div>
    </div>
  );

  const finalTotal = hold
    ? hold.quote.totalMinor - (couponResult?.discountMinor || 0)
    : 0;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
      <h1 className="font-serif text-2xl text-navy mb-6">Complete Your Booking</h1>

      {/* Progress */}
      <div className="flex items-center gap-2 mb-8 text-sm">
        {["Select Room", "Guest Details", "Confirm & Pay"].map((s, i) => {
          const current = step === "details" ? 1 : step === "confirm" ? 2 : 3;
          return (
            <div key={s} className="flex items-center gap-2">
              {i > 0 && <ChevronRight size={14} className="text-muted" />}
              <span className={cn("font-semibold", current > i ? "text-navy" : "text-muted")}>
                {s}
              </span>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main form */}
        <div className="lg:col-span-2 space-y-5">
          {error && (
            <div className="flex items-center gap-2 text-sm text-danger bg-danger-bg border border-danger/20 rounded p-3">
              <AlertCircle size={15} className="shrink-0" /> {error}
            </div>
          )}

          {/* Guest info */}
          <div className="card p-5">
            <h2 className="font-semibold text-charcoal mb-4">Guest Information</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <Input label="Full Name" required value={guestName} onChange={(e) => setGuestName(e.target.value)} placeholder="Name as on ID" />
              </div>
              <Input label="Email Address" type="email" required value={guestEmail} onChange={(e) => setGuestEmail(e.target.value)} placeholder="confirmation@email.com" />
              <Input label="Mobile Number" type="tel" required value={guestPhone} onChange={(e) => setGuestPhone(e.target.value)} placeholder="+91 98765 43210" />
              <div className="md:col-span-2">
                <label className="label mb-1 block">Special Requests (optional)</label>
                <textarea className="input-base resize-none h-20" value={specialRequests}
                  onChange={(e) => setSpecialRequests(e.target.value)}
                  placeholder="Early check-in, high floor, vegetarian meals..." />
              </div>
            </div>
          </div>

          {/* Coupon */}
          <div className="card p-5">
            <h2 className="font-semibold text-charcoal mb-3 flex items-center gap-2"><Tag size={15} className="text-muted" /> Coupon Code</h2>
            <div className="flex gap-2">
              <input className="input-base flex-1" placeholder="SAVE20" value={couponCode}
                onChange={(e) => { setCouponCode(e.target.value.toUpperCase()); setCouponResult(null); setCouponError(""); }} />
              <Button variant="secondary" size="sm" onClick={validateCoupon} loading={checkingCoupon} disabled={!couponCode.trim()}>
                Apply
              </Button>
            </div>
            {couponResult && (
              <p className="text-sm text-forest flex items-center gap-1 mt-2">
                <CheckCircle2 size={13} /> {couponResult.message}
                {" — "}Discount: {new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(couponResult.discountMinor / 100)}
              </p>
            )}
            {couponError && <p className="text-sm text-danger mt-2">{couponError}</p>}
          </div>

          {/* Payment method */}
          <div className="card p-5">
            <h2 className="font-semibold text-charcoal mb-3 flex items-center gap-2"><CreditCard size={15} className="text-muted" /> Payment Method</h2>
            <div className="space-y-2">
              {PAYMENT_METHODS.map((m) => (
                <label key={m.value} className="flex items-center gap-3 p-3 rounded border border-border hover:bg-ivory cursor-pointer transition-colors has-[:checked]:border-navy has-[:checked]:bg-navy/5">
                  <input type="radio" name="payment" value={m.value} checked={paymentMethod === m.value}
                    onChange={(e) => setPaymentMethod(e.target.value)} className="accent-navy" />
                  <span className="text-sm font-medium text-charcoal">{m.label}</span>
                </label>
              ))}
            </div>
            {paymentMethod === "PAY_AT_PROPERTY" && (
              <p className="text-xs text-amber-accent bg-amber-bg border border-amber-accent/20 rounded p-2 mt-3">
                Payment at property is subject to hotel approval. Confirm directly with the hotel.
              </p>
            )}
          </div>

          <Button variant="forest" size="lg" className="w-full" onClick={handleSubmit} loading={submitting}
            disabled={!guestName || !guestEmail || !guestPhone}>
            Confirm Booking — Pay {new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(finalTotal / 100)}
          </Button>
        </div>

        {/* Booking summary */}
        {hold && (
          <div className="lg:col-span-1">
            <div className="card p-5 sticky top-24">
              <h3 className="font-semibold text-charcoal mb-4">Booking Summary</h3>
              <div className="space-y-3 text-sm">
                <div>
                  <p className="font-semibold text-charcoal">{hold.propertyName}</p>
                  <p className="text-xs text-muted">{hold.roomName}</p>
                </div>
                <div className="border-t border-border pt-3 space-y-2">
                  <div className="flex justify-between">
                    <span className="text-muted flex items-center gap-1"><Calendar size={12} /> Check-in</span>
                    <span className="font-medium">{formatDisplayDate(hold.checkIn)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted flex items-center gap-1"><Calendar size={12} /> Check-out</span>
                    <span className="font-medium">{formatDisplayDate(hold.checkOut)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted flex items-center gap-1"><Users size={12} /> Guests</span>
                    <span className="font-medium">{hold.adultsCount} adults, {hold.roomsCount} room{hold.roomsCount !== 1 ? "s" : ""}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted">Nights</span>
                    <span className="font-medium">{hold.nightsCount}</span>
                  </div>
                </div>
                <div className="border-t border-border pt-3 space-y-1.5">
                  <div className="flex justify-between text-muted">
                    <span>Room subtotal</span>
                    <span>{new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(hold.quote.roomSubtotalMinor / 100)}</span>
                  </div>
                  <div className="flex justify-between text-muted">
                    <span>GST ({hold.quote.gstRatePercent}%)</span>
                    <span>{new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(hold.quote.gstMinor / 100)}</span>
                  </div>
                  {couponResult && (
                    <div className="flex justify-between text-forest">
                      <span>Coupon discount</span>
                      <span>−{new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(couponResult.discountMinor / 100)}</span>
                    </div>
                  )}
                </div>
                <div className="border-t border-border pt-3 flex justify-between font-bold text-charcoal">
                  <span>Total Payable</span>
                  <span className="text-navy text-base">{new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(finalTotal / 100)}</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
