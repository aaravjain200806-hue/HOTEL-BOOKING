import Link from "next/link";
import { MapPin, Phone, Mail, Shield } from "lucide-react";

export function SiteFooter() {
  const year = new Date().getFullYear();

  return (
    <footer className="bg-navy text-white/80 mt-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14 grid grid-cols-1 md:grid-cols-4 gap-10">
        {/* Brand */}
        <div className="md:col-span-1">
          <div className="flex items-center gap-2 mb-4">
            <div className="w-7 h-7 bg-white/15 rounded flex items-center justify-center">
              <div className="w-3 h-3 bg-white rounded-sm" />
            </div>
            <span className="font-serif text-lg text-white">
              Meridian<span className="text-forest-100">Stays</span>
            </span>
          </div>
          <p className="text-sm leading-relaxed text-white/60 mb-5">
            Discover and book exceptional hotels across India. Transparent pricing, verified stays, and genuine reviews — no surprises.
          </p>
          <div className="space-y-2 text-sm text-white/50">
            <div className="flex items-center gap-2">
              <MapPin size={13} /> Mumbai, Maharashtra, India
            </div>
            <div className="flex items-center gap-2">
              <Mail size={13} /> support@meridianstays.in
            </div>
            <div className="flex items-center gap-2">
              <Phone size={13} /> 1800-XXX-XXXX (Toll Free)
            </div>
          </div>
        </div>

        {/* Explore */}
        <div>
          <h4 className="text-xs font-semibold text-white/40 uppercase tracking-widest mb-4">Explore</h4>
          <ul className="space-y-2.5 text-sm">
            {[
              { href: "/hotels", label: "Browse Hotels" },
              { href: "/destinations", label: "Popular Destinations" },
              { href: "/offers", label: "Best Deals" },
              { href: "/hotels?propertyType=LUXURY", label: "Luxury Stays" },
              { href: "/hotels?propertyType=BOUTIQUE_HOTEL", label: "Boutique Hotels" },
              { href: "/hotels?propertyType=RESORT", label: "Beach Resorts" },
            ].map((link) => (
              <li key={link.href}>
                <Link href={link.href} className="hover:text-white transition-colors">
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        {/* Help */}
        <div>
          <h4 className="text-xs font-semibold text-white/40 uppercase tracking-widest mb-4">Help & Support</h4>
          <ul className="space-y-2.5 text-sm">
            {[
              { href: "/help", label: "Help Centre" },
              { href: "/my-bookings", label: "Manage Booking" },
              { href: "/reservations/lookup", label: "Find Reservation" },
              { href: "/support/ticket", label: "Contact Support" },
              { href: "/help/cancellation", label: "Cancellation Policy" },
              { href: "/help/payment", label: "Payment FAQs" },
            ].map((link) => (
              <li key={link.href}>
                <Link href={link.href} className="hover:text-white transition-colors">
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        {/* Legal & Partners */}
        <div>
          <h4 className="text-xs font-semibold text-white/40 uppercase tracking-widest mb-4">Legal & Partners</h4>
          <ul className="space-y-2.5 text-sm">
            {[
              { href: "/legal/privacy", label: "Privacy Policy" },
              { href: "/legal/terms", label: "Terms of Service" },
              { href: "/legal/cookies", label: "Cookie Policy" },
              { href: "/legal/dpdp", label: "DPDP Act Compliance" },
              { href: "/partner/onboard", label: "List Your Property" },
              { href: "/partner/login", label: "Partner Portal" },
            ].map((link) => (
              <li key={link.href}>
                <Link href={link.href} className="hover:text-white transition-colors">
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Bottom bar */}
      <div className="border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 flex flex-col md:flex-row items-center justify-between gap-3 text-xs text-white/40">
          <p>&copy; {year} Meridian Stays Pvt. Ltd. All rights reserved. CIN: U55101MH2024PTC000001</p>
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1.5">
              <Shield size={12} className="text-forest-100" />
              SSL Secured Payments
            </span>
            <span>GST No: 27AAAAA0000A1Z5</span>
            <span>SAC Code: 996311</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
