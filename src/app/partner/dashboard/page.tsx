"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import {
  LayoutDashboard, Building2, CalendarDays, BookOpen,
  TrendingUp, AlertCircle, LogOut, Settings, ChevronRight,
  Users, Star, ArrowUpRight, BanknoteIcon
} from "lucide-react";
import { Spinner } from "@/components/ui/Spinner";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/utils/cn";

type DashData = {
  overview: {
    totalProperties: number; confirmedBookings: number; pendingBookings: number;
    grossBookingMinor: number; platformCommissionMinor: number; pendingPayoutMinor: number;
  };
  recentReservations: Array<{
    id: string; bookingReference: string; guestFullName: string; propertyName: string;
    checkIn: string; checkOut: string; status: string; totalPayableMinor: number;
  }>;
  pendingReviews: Array<{ id: string; propertyName: string; title: string; overallRating: number }>;
};

export default function PartnerDashboardPage() {
  const [data, setData] = useState<DashData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState("overview");

  useEffect(() => {
    fetch("/api/partner/dashboard")
      .then((r) => r.ok ? r.json() : Promise.reject(r.status))
      .then(setData)
      .catch((e) => { if (e === 401 || e === 403) setError("Access denied. Please sign in as a partner."); else setError("Could not load dashboard."); })
      .finally(() => setLoading(false));
  }, []);

  const fmt = (minor: number) =>
    new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(minor / 100);

  const NAV = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "properties", label: "Properties", icon: Building2 },
    { id: "bookings", label: "Bookings", icon: BookOpen },
    { id: "calendar", label: "Rate Calendar", icon: CalendarDays },
    { id: "settlements", label: "Settlements", icon: BanknoteIcon },
    { id: "reviews", label: "Reviews", icon: Star },
  ];

  return (
    <div className="min-h-screen bg-ivory flex">
      {/* Sidebar */}
      <aside className="w-56 bg-navy text-white shrink-0 flex flex-col hidden md:flex">
        <div className="p-5 border-b border-white/10">
          <Link href="/" className="flex items-center gap-2">
            <div className="w-6 h-6 bg-white/15 rounded flex items-center justify-center">
              <div className="w-2.5 h-2.5 bg-white rounded-sm" />
            </div>
            <span className="font-serif text-sm text-white">MeridianStays</span>
          </Link>
          <p className="text-xs text-white/40 mt-1 ml-8">Partner Portal</p>
        </div>
        <nav className="flex-1 p-3 space-y-0.5">
          {NAV.map(({ id, label, icon: Icon }) => (
            <button key={id} onClick={() => setActiveTab(id)}
              className={cn("w-full flex items-center gap-2.5 px-3 py-2.5 rounded text-sm transition-colors",
                activeTab === id ? "bg-white/15 text-white font-semibold" : "text-white/60 hover:text-white hover:bg-white/8")}>
              <Icon size={15} className="shrink-0" /> {label}
            </button>
          ))}
        </nav>
        <div className="p-3 border-t border-white/10">
          <Link href="/" className="flex items-center gap-2 px-3 py-2 text-sm text-white/50 hover:text-white transition-colors">
            <LogOut size={14} /> Back to Site
          </Link>
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 overflow-auto">
        {/* Top bar */}
        <div className="bg-white border-b border-border px-6 py-4 flex items-center justify-between sticky top-0 z-10">
          <div>
            <h1 className="font-semibold text-charcoal capitalize">{NAV.find((n) => n.id === activeTab)?.label || "Dashboard"}</h1>
            <p className="text-xs text-muted">Partner Management Portal</p>
          </div>
          <div className="flex gap-2">
            <Link href="/partner/properties/new" className="btn-forest text-xs py-2 px-4">
              + Add Property
            </Link>
          </div>
        </div>

        <div className="p-6">
          {loading && <div className="flex justify-center py-16"><Spinner size="lg" /></div>}

          {error && (
            <div className="card p-8 text-center max-w-md mx-auto">
              <AlertCircle size={36} className="text-muted mx-auto mb-3" />
              <p className="text-sm text-muted mb-4">{error}</p>
              <Link href="/auth/login" className="btn-primary inline-flex">Sign In</Link>
            </div>
          )}

          {data && activeTab === "overview" && (
            <div className="space-y-6">
              {/* KPI cards */}
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
                {[
                  { label: "Properties", value: data.overview.totalProperties, icon: Building2, color: "text-navy" },
                  { label: "Confirmed", value: data.overview.confirmedBookings, icon: BookOpen, color: "text-forest" },
                  { label: "Pending", value: data.overview.pendingBookings, icon: AlertCircle, color: "text-amber-accent" },
                  { label: "Gross Revenue", value: fmt(data.overview.grossBookingMinor), icon: TrendingUp, color: "text-navy" },
                  { label: "Commission", value: fmt(data.overview.platformCommissionMinor), icon: Settings, color: "text-muted" },
                  { label: "Pending Payout", value: fmt(data.overview.pendingPayoutMinor), icon: BanknoteIcon, color: "text-forest" },
                ].map(({ label, value, icon: Icon, color }) => (
                  <div key={label} className="card p-4">
                    <div className="flex items-center justify-between mb-2">
                      <span className="label">{label}</span>
                      <Icon size={14} className={cn("shrink-0", color)} />
                    </div>
                    <p className={cn("font-bold text-lg", color)}>{value}</p>
                  </div>
                ))}
              </div>

              {/* Recent bookings */}
              <div className="card">
                <div className="p-4 border-b border-border flex items-center justify-between">
                  <h2 className="font-semibold text-charcoal">Recent Reservations</h2>
                  <button onClick={() => setActiveTab("bookings")} className="text-xs text-forest hover:underline flex items-center gap-1">
                    View all <ChevronRight size={12} />
                  </button>
                </div>
                {data.recentReservations.length === 0 ? (
                  <p className="text-sm text-muted text-center py-8">No reservations yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-border text-left">
                          {["Reference", "Guest", "Property", "Check-in", "Status", "Amount"].map((h) => (
                            <th key={h} className="px-4 py-3 text-xs text-muted font-semibold uppercase tracking-wide">{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {data.recentReservations.slice(0, 8).map((r) => (
                          <tr key={r.id} className="hover:bg-ivory transition-colors">
                            <td className="px-4 py-3 font-mono text-xs text-muted">{r.bookingReference}</td>
                            <td className="px-4 py-3 font-medium text-charcoal">{r.guestFullName}</td>
                            <td className="px-4 py-3 text-muted">{r.propertyName}</td>
                            <td className="px-4 py-3 text-muted">{r.checkIn}</td>
                            <td className="px-4 py-3">
                              <Badge variant={r.status === "CONFIRMED" ? "success" : r.status === "CANCELLED" ? "danger" : "warning"}>
                                {r.status}
                              </Badge>
                            </td>
                            <td className="px-4 py-3 font-semibold text-navy">{fmt(r.totalPayableMinor)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Pending reviews */}
              {data.pendingReviews.length > 0 && (
                <div className="card p-4">
                  <h2 className="font-semibold text-charcoal mb-3 flex items-center gap-2"><Star size={15} className="text-amber-accent" /> Reviews Awaiting Response</h2>
                  <div className="space-y-2">
                    {data.pendingReviews.map((rv) => (
                      <div key={rv.id} className="flex items-center justify-between p-3 bg-ivory rounded border border-border">
                        <div>
                          <p className="text-sm font-medium text-charcoal">{rv.title}</p>
                          <p className="text-xs text-muted">{rv.propertyName} · Rating: {rv.overallRating}/5</p>
                        </div>
                        <button onClick={() => setActiveTab("reviews")} className="text-xs text-forest hover:underline">Respond</button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {data && activeTab !== "overview" && (
            <div className="card p-8 text-center">
              <p className="text-muted text-sm">{NAV.find((n) => n.id === activeTab)?.label} management coming soon.</p>
              <p className="text-xs text-muted mt-2">Use the API endpoints directly for now: <code className="text-navy">/api/partner/{activeTab}</code></p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
