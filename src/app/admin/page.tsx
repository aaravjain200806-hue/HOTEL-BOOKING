"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import {
  LayoutDashboard, Building2, Users, BanknoteIcon, Tag,
  Percent, Ticket, Settings, Star, AlertCircle,
  TrendingUp, ChevronRight, Shield, CheckCircle2, XCircle
} from "lucide-react";
import { Spinner } from "@/components/ui/Spinner";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { cn } from "@/lib/utils/cn";

type AdminDash = {
  kpis: {
    registeredCustomers: number; registeredProperties: number;
    approvedProperties: number; pendingProperties: number;
    totalBookings: number; confirmedBookings: number; cancelledBookings: number;
    grossBookingMinor: number; platformCommissionMinor: number;
    totalRefundsMinor: number; pendingPayoutsMinor: number; paymentFailures: number;
  };
  properties: Array<{ id: string; name: string; city: string; state: string; status: string; isVerified: boolean; partnerId: string }>;
  partners: Array<{ id: string; brandName: string; contactEmail: string; status: string }>;
  tickets: Array<{ id: string; ticketNumber: string; subject: string; status: string; priority: string; category: string }>;
  coupons: Array<{ id: string; code: string; title: string; discountType: string; discountValue: number; isActive: boolean; timesUsed: number }>;
};

const NAV = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "properties", label: "Properties", icon: Building2 },
  { id: "partners", label: "Partners", icon: Users },
  { id: "bookings", label: "Bookings", icon: TrendingUp },
  { id: "settlements", label: "Settlements", icon: BanknoteIcon },
  { id: "coupons", label: "Coupons", icon: Tag },
  { id: "commissions", label: "Commissions", icon: Percent },
  { id: "tickets", label: "Support", icon: Ticket },
  { id: "settings", label: "Settings", icon: Settings },
];

export default function AdminPage() {
  const [data, setData] = useState<AdminDash | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState("overview");
  const [reviewModal, setReviewModal] = useState<{ type: "property" | "partner"; id: string; name: string } | null>(null);
  const [decision, setDecision] = useState<string>("APPROVED");
  const [reason, setReason] = useState("");
  const [reviewing, setReviewing] = useState(false);

  const refetch = () => {
    fetch("/api/admin/dashboard")
      .then((r) => r.ok ? r.json() : Promise.reject(r.status))
      .then(setData)
      .catch((e) => { if (e === 401 || e === 403) setError("Admin access required."); else setError("Could not load dashboard."); })
      .finally(() => setLoading(false));
  };

  useEffect(refetch, []);

  const fmt = (minor: number) =>
    new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(minor / 100);

  const handleReview = async () => {
    if (!reviewModal) return;
    setReviewing(true);
    const url = reviewModal.type === "property"
      ? `/api/admin/properties/${reviewModal.id}/review`
      : `/api/admin/partners/${reviewModal.id}/review`;
    try {
      await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-requested-with": "XMLHttpRequest" },
        body: JSON.stringify({ decision, reason, notes: reason }),
      });
      setReviewModal(null);
      refetch();
    } catch {}
    setReviewing(false);
  };

  return (
    <div className="min-h-screen bg-[#0F1A23] flex">
      {/* Sidebar */}
      <aside className="w-56 bg-navy text-white shrink-0 flex flex-col hidden md:flex border-r border-white/8">
        <div className="p-5 border-b border-white/10">
          <Link href="/" className="flex items-center gap-2">
            <div className="w-6 h-6 bg-white/15 rounded flex items-center justify-center">
              <div className="w-2.5 h-2.5 bg-white rounded-sm" />
            </div>
            <span className="font-serif text-sm text-white">MeridianStays</span>
          </Link>
          <div className="flex items-center gap-1 mt-1 ml-8">
            <Shield size={10} className="text-forest-100" />
            <p className="text-xs text-white/40">Admin Panel</p>
          </div>
        </div>
        <nav className="flex-1 p-3 space-y-0.5">
          {NAV.map(({ id, label, icon: Icon }) => (
            <button key={id} onClick={() => setActiveTab(id)}
              className={cn("w-full flex items-center gap-2.5 px-3 py-2.5 rounded text-sm transition-colors",
                activeTab === id ? "bg-white/15 text-white font-semibold" : "text-white/50 hover:text-white hover:bg-white/8")}>
              <Icon size={14} className="shrink-0" /> {label}
            </button>
          ))}
        </nav>
        <div className="p-3 border-t border-white/10">
          <Link href="/" className="text-xs text-white/40 hover:text-white px-3 py-2 block">← Back to site</Link>
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 overflow-auto bg-ivory">
        <div className="bg-white border-b border-border px-6 py-4 flex items-center justify-between sticky top-0 z-10">
          <div>
            <h1 className="font-semibold text-charcoal">{NAV.find((n) => n.id === activeTab)?.label}</h1>
            <p className="text-xs text-muted">Super Admin · Meridian Stays</p>
          </div>
        </div>

        <div className="p-6">
          {loading && <div className="flex justify-center py-16"><Spinner size="lg" /></div>}

          {error && (
            <div className="card p-8 text-center max-w-md mx-auto">
              <AlertCircle size={36} className="text-muted mx-auto mb-3" />
              <p className="text-sm text-muted mb-4">{error}</p>
              <Link href="/auth/login?redirect=/admin" className="btn-primary inline-flex">Sign In as Admin</Link>
            </div>
          )}

          {data && activeTab === "overview" && (
            <div className="space-y-6">
              {/* KPIs */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[
                  { label: "Customers", value: data.kpis.registeredCustomers },
                  { label: "Properties", value: `${data.kpis.approvedProperties} / ${data.kpis.registeredProperties}` },
                  { label: "Pending Review", value: data.kpis.pendingProperties, highlight: data.kpis.pendingProperties > 0 },
                  { label: "Total Bookings", value: data.kpis.totalBookings },
                  { label: "Gross Revenue", value: fmt(data.kpis.grossBookingMinor) },
                  { label: "Platform Commission", value: fmt(data.kpis.platformCommissionMinor) },
                  { label: "Refunds", value: fmt(data.kpis.totalRefundsMinor) },
                  { label: "Pending Payouts", value: fmt(data.kpis.pendingPayoutsMinor) },
                ].map(({ label, value, highlight }) => (
                  <div key={label} className={cn("card p-4", highlight && "border-amber-accent/40 bg-amber-bg")}>
                    <p className="label mb-1">{label}</p>
                    <p className={cn("font-bold text-xl", highlight ? "text-amber-accent" : "text-navy")}>{value}</p>
                  </div>
                ))}
              </div>

              {/* Pending properties */}
              {data.properties.filter((p) => ["SUBMITTED", "UNDER_REVIEW"].includes(p.status)).length > 0 && (
                <div className="card">
                  <div className="p-4 border-b border-border flex items-center justify-between">
                    <h2 className="font-semibold text-charcoal flex items-center gap-2">
                      <AlertCircle size={15} className="text-amber-accent" /> Properties Pending Review
                    </h2>
                    <button onClick={() => setActiveTab("properties")} className="text-xs text-forest hover:underline">View all</button>
                  </div>
                  <div className="divide-y divide-border">
                    {data.properties.filter((p) => ["SUBMITTED", "UNDER_REVIEW"].includes(p.status)).map((p) => (
                      <div key={p.id} className="flex items-center justify-between p-4">
                        <div>
                          <p className="font-semibold text-sm text-charcoal">{p.name}</p>
                          <p className="text-xs text-muted">{p.city}, {p.state}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant="warning">{p.status}</Badge>
                          <Button size="sm" variant="forest" onClick={() => setReviewModal({ type: "property", id: p.id, name: p.name })}>
                            Review
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {data && activeTab === "properties" && (
            <div className="card overflow-hidden">
              <div className="p-4 border-b border-border"><h2 className="font-semibold text-charcoal">All Properties</h2></div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="border-b border-border">
                    {["Name", "Location", "Status", "Verified", "Actions"].map((h) => (
                      <th key={h} className="px-4 py-3 text-left text-xs text-muted font-semibold uppercase tracking-wide">{h}</th>
                    ))}
                  </tr></thead>
                  <tbody className="divide-y divide-border">
                    {data.properties.map((p) => (
                      <tr key={p.id} className="hover:bg-ivory transition-colors">
                        <td className="px-4 py-3 font-medium text-charcoal">{p.name}</td>
                        <td className="px-4 py-3 text-muted">{p.city}, {p.state}</td>
                        <td className="px-4 py-3">
                          <Badge variant={p.status === "APPROVED" ? "success" : p.status === "REJECTED" ? "danger" : "warning"}>{p.status}</Badge>
                        </td>
                        <td className="px-4 py-3">
                          {p.isVerified ? <CheckCircle2 size={16} className="text-forest" /> : <XCircle size={16} className="text-muted" />}
                        </td>
                        <td className="px-4 py-3">
                          <Button size="sm" variant="secondary" onClick={() => setReviewModal({ type: "property", id: p.id, name: p.name })}>
                            Review
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {data && activeTab === "partners" && (
            <div className="card overflow-hidden">
              <div className="p-4 border-b border-border"><h2 className="font-semibold text-charcoal">Partner Organizations</h2></div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="border-b border-border">
                    {["Brand Name", "Email", "Status", "Actions"].map((h) => (
                      <th key={h} className="px-4 py-3 text-left text-xs text-muted font-semibold uppercase tracking-wide">{h}</th>
                    ))}
                  </tr></thead>
                  <tbody className="divide-y divide-border">
                    {data.partners.map((p) => (
                      <tr key={p.id} className="hover:bg-ivory transition-colors">
                        <td className="px-4 py-3 font-medium text-charcoal">{p.brandName}</td>
                        <td className="px-4 py-3 text-muted">{p.contactEmail}</td>
                        <td className="px-4 py-3">
                          <Badge variant={p.status === "APPROVED" ? "success" : p.status === "REJECTED" ? "danger" : "warning"}>{p.status}</Badge>
                        </td>
                        <td className="px-4 py-3">
                          <Button size="sm" variant="secondary" onClick={() => setReviewModal({ type: "partner", id: p.id, name: p.brandName })}>
                            Review
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {data && activeTab === "tickets" && (
            <div className="card overflow-hidden">
              <div className="p-4 border-b border-border"><h2 className="font-semibold text-charcoal">Support Tickets</h2></div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="border-b border-border">
                    {["Ticket #", "Subject", "Category", "Priority", "Status"].map((h) => (
                      <th key={h} className="px-4 py-3 text-left text-xs text-muted font-semibold uppercase tracking-wide">{h}</th>
                    ))}
                  </tr></thead>
                  <tbody className="divide-y divide-border">
                    {data.tickets.map((t) => (
                      <tr key={t.id} className="hover:bg-ivory transition-colors">
                        <td className="px-4 py-3 font-mono text-xs text-muted">{t.ticketNumber}</td>
                        <td className="px-4 py-3 font-medium text-charcoal">{t.subject}</td>
                        <td className="px-4 py-3 text-muted text-xs">{t.category}</td>
                        <td className="px-4 py-3">
                          <Badge variant={t.priority === "URGENT" ? "danger" : t.priority === "HIGH" ? "warning" : "outline"}>{t.priority}</Badge>
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={t.status === "RESOLVED" || t.status === "CLOSED" ? "success" : t.status === "OPEN" ? "warning" : "default"}>{t.status}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {data && activeTab === "coupons" && (
            <div className="card overflow-hidden">
              <div className="p-4 border-b border-border flex items-center justify-between">
                <h2 className="font-semibold text-charcoal">Coupons</h2>
                <Link href="/admin/coupons/new" className="btn-forest text-xs py-2 px-4">+ New Coupon</Link>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="border-b border-border">
                    {["Code", "Title", "Type", "Value", "Used", "Active"].map((h) => (
                      <th key={h} className="px-4 py-3 text-left text-xs text-muted font-semibold uppercase tracking-wide">{h}</th>
                    ))}
                  </tr></thead>
                  <tbody className="divide-y divide-border">
                    {data.coupons.map((c) => (
                      <tr key={c.id} className="hover:bg-ivory transition-colors">
                        <td className="px-4 py-3 font-mono font-bold text-navy">{c.code}</td>
                        <td className="px-4 py-3 text-charcoal">{c.title}</td>
                        <td className="px-4 py-3 text-muted">{c.discountType}</td>
                        <td className="px-4 py-3 font-semibold text-charcoal">
                          {c.discountType === "PERCENTAGE" ? `${c.discountValue}%` : `₹${c.discountValue / 100}`}
                        </td>
                        <td className="px-4 py-3 text-muted">{c.timesUsed}</td>
                        <td className="px-4 py-3">
                          {c.isActive ? <CheckCircle2 size={16} className="text-forest" /> : <XCircle size={16} className="text-muted" />}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {data && !["overview", "properties", "partners", "tickets", "coupons"].includes(activeTab) && (
            <div className="card p-8 text-center">
              <p className="text-muted text-sm">{NAV.find((n) => n.id === activeTab)?.label} management</p>
              <p className="text-xs text-muted mt-2">API endpoint: <code className="text-navy">/api/admin/{activeTab}</code></p>
            </div>
          )}
        </div>
      </div>

      {/* Review Modal */}
      <Modal open={!!reviewModal} onClose={() => { setReviewModal(null); setReason(""); }} title={`Review: ${reviewModal?.name}`} size="sm">
        {reviewModal && (
          <div className="space-y-4">
            <div>
              <label className="label mb-1 block">Decision</label>
              <select className="input-base" value={decision} onChange={(e) => setDecision(e.target.value)}>
                <option value="APPROVED">Approve</option>
                <option value="UNDER_REVIEW">Keep Under Review</option>
                <option value="REJECTED">Reject</option>
                <option value="SUSPENDED">Suspend</option>
              </select>
            </div>
            <div>
              <label className="label mb-1 block">Notes / Reason</label>
              <textarea className="input-base resize-none h-20" value={reason}
                onChange={(e) => setReason(e.target.value)} placeholder="Optional notes..." />
            </div>
            <div className="flex gap-3">
              <Button variant="secondary" className="flex-1" onClick={() => setReviewModal(null)}>Cancel</Button>
              <Button variant={decision === "APPROVED" ? "forest" : decision === "REJECTED" || decision === "SUSPENDED" ? "danger" : "primary"}
                className="flex-1" loading={reviewing} onClick={handleReview}>
                Submit Decision
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
