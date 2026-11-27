"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Menu,
  X,
  User,
  LogOut,
  BookOpen,
  Settings,
  ChevronDown,
  HelpCircle,
  Heart,
} from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { Button } from "@/components/ui/Button";

interface SessionUser {
  fullName: string;
  email: string | null;
  roles: string[];
}

export function SiteHeader() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [user, setUser] = useState<SessionUser | null>(null);
  const pathname = usePathname();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener("scroll", onScroll);
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.ok ? r.json() : null)
      .then((data) => { if (data?.session) setUser(data.session); })
      .catch(() => {});
  }, [pathname]);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setUserMenuOpen(false);
    window.location.href = "/";
  };

  const isAdmin = user?.roles.some((r) => ["SUPER_ADMIN", "SUPPORT_AGENT"].includes(r));
  const isPartner = user?.roles.some((r) => ["PARTNER_OWNER", "PARTNER_MANAGER"].includes(r));

  const navLinks = [
    { href: "/", label: "Home" },
    { href: "/hotels", label: "Explore Hotels" },
    { href: "/destinations", label: "Destinations" },
    { href: "/offers", label: "Offers" },
    { href: "/help", label: "Help Centre" },
  ];

  return (
    <header
      className={cn(
        "fixed top-0 inset-x-0 z-40 transition-all duration-200",
        scrolled || mobileOpen
          ? "bg-white border-b border-border shadow-card"
          : "bg-white/95 backdrop-blur-sm border-b border-border/60"
      )}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="flex items-center justify-between h-16">
          {/* Logo */}
          <Link href="/" className="flex items-center gap-2 shrink-0">
            <div className="w-7 h-7 bg-navy rounded flex items-center justify-center">
              <div className="w-3 h-3 bg-white rounded-sm" />
            </div>
            <span className="font-serif text-lg text-navy leading-none">
              Meridian<span className="text-forest">Stays</span>
            </span>
          </Link>

          {/* Desktop nav */}
          <nav className="hidden md:flex items-center gap-1">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className={cn(
                  "px-3 py-2 text-sm font-medium rounded transition-colors",
                  pathname === link.href
                    ? "text-navy bg-ivory"
                    : "text-muted hover:text-charcoal hover:bg-ivory"
                )}
              >
                {link.label}
              </Link>
            ))}
            {user && (
              <Link
                href="/my-bookings"
                className={cn(
                  "px-3 py-2 text-sm font-medium rounded transition-colors",
                  pathname === "/my-bookings" ? "text-navy bg-ivory" : "text-muted hover:text-charcoal hover:bg-ivory"
                )}
              >
                My Bookings
              </Link>
            )}
          </nav>

          {/* Desktop user area */}
          <div className="hidden md:flex items-center gap-2">
            {user ? (
              <div className="relative">
                <button
                  onClick={() => setUserMenuOpen(!userMenuOpen)}
                  className="flex items-center gap-2 px-3 py-1.5 rounded border border-border bg-white hover:bg-ivory transition-colors text-sm font-medium text-charcoal"
                >
                  <div className="w-6 h-6 rounded-full bg-navy flex items-center justify-center text-white text-xs font-bold">
                    {user.fullName[0]?.toUpperCase()}
                  </div>
                  <span className="max-w-[120px] truncate">{user.fullName.split(" ")[0]}</span>
                  <ChevronDown size={14} className="text-muted" />
                </button>
                {userMenuOpen && (
                  <>
                    <div className="fixed inset-0 z-10" onClick={() => setUserMenuOpen(false)} />
                    <div className="absolute right-0 top-full mt-1.5 w-52 bg-white border border-border rounded-lg shadow-elevated z-20 py-1">
                      <div className="px-3 py-2 border-b border-border">
                        <p className="text-sm font-semibold text-charcoal truncate">{user.fullName}</p>
                        <p className="text-xs text-muted truncate">{user.email}</p>
                      </div>
                      <Link href="/my-bookings" onClick={() => setUserMenuOpen(false)} className="flex items-center gap-2 px-3 py-2 text-sm text-charcoal hover:bg-ivory transition-colors">
                        <BookOpen size={14} className="text-muted" /> My Bookings
                      </Link>
                      <Link href="/wishlist" onClick={() => setUserMenuOpen(false)} className="flex items-center gap-2 px-3 py-2 text-sm text-charcoal hover:bg-ivory transition-colors">
                        <Heart size={14} className="text-muted" /> Wishlist
                      </Link>
                      <Link href="/profile" onClick={() => setUserMenuOpen(false)} className="flex items-center gap-2 px-3 py-2 text-sm text-charcoal hover:bg-ivory transition-colors">
                        <User size={14} className="text-muted" /> Profile
                      </Link>
                      {isPartner && (
                        <Link href="/partner/dashboard" onClick={() => setUserMenuOpen(false)} className="flex items-center gap-2 px-3 py-2 text-sm text-charcoal hover:bg-ivory transition-colors">
                          <Settings size={14} className="text-muted" /> Partner Dashboard
                        </Link>
                      )}
                      {isAdmin && (
                        <Link href="/admin" onClick={() => setUserMenuOpen(false)} className="flex items-center gap-2 px-3 py-2 text-sm text-charcoal hover:bg-ivory transition-colors">
                          <Settings size={14} className="text-muted" /> Admin Panel
                        </Link>
                      )}
                      <div className="border-t border-border mt-1" />
                      <button onClick={handleLogout} className="w-full flex items-center gap-2 px-3 py-2 text-sm text-danger hover:bg-danger-bg transition-colors">
                        <LogOut size={14} /> Sign Out
                      </button>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Link href="/auth/login">
                  <Button variant="ghost" size="sm">Sign In</Button>
                </Link>
                <Link href="/auth/register">
                  <Button variant="primary" size="sm">Sign Up</Button>
                </Link>
              </div>
            )}
          </div>

          {/* Mobile menu toggle */}
          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            className="md:hidden p-2 text-charcoal hover:bg-ivory rounded transition-colors"
          >
            {mobileOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>

        {/* Mobile nav */}
        {mobileOpen && (
          <div className="md:hidden border-t border-border py-3 space-y-0.5">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setMobileOpen(false)}
                className={cn(
                  "block px-3 py-2.5 text-sm font-medium rounded transition-colors",
                  pathname === link.href ? "text-navy bg-ivory" : "text-charcoal hover:bg-ivory"
                )}
              >
                {link.label}
              </Link>
            ))}
            {user && (
              <Link href="/my-bookings" onClick={() => setMobileOpen(false)} className="block px-3 py-2.5 text-sm font-medium text-charcoal hover:bg-ivory rounded transition-colors">
                My Bookings
              </Link>
            )}
            <div className="pt-3 border-t border-border mt-2 flex flex-col gap-2">
              {user ? (
                <>
                  <div className="px-3 py-1">
                    <p className="text-sm font-semibold text-charcoal">{user.fullName}</p>
                    <p className="text-xs text-muted">{user.email}</p>
                  </div>
                  <button onClick={handleLogout} className="btn-secondary w-full text-danger border-danger/30 hover:bg-danger-bg">
                    Sign Out
                  </button>
                </>
              ) : (
                <>
                  <Link href="/auth/login" onClick={() => setMobileOpen(false)}>
                    <Button variant="secondary" className="w-full">Sign In</Button>
                  </Link>
                  <Link href="/auth/register" onClick={() => setMobileOpen(false)}>
                    <Button variant="primary" className="w-full">Sign Up Free</Button>
                  </Link>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
