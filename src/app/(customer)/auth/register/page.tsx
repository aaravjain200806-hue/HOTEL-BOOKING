"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Eye, EyeOff, Mail, Lock, User, Phone, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

export default function RegisterPage() {
  const router = useRouter();
  const [form, setForm] = useState({ fullName: "", email: "", phone: "", password: "", privacyAccepted: false });
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const set = (k: string, v: string | boolean) => setForm((p) => ({ ...p, [k]: v }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.privacyAccepted) { setError("Please accept the Privacy Policy and Terms."); return; }
    setLoading(true);
    setError("");
    try {
      const r = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-requested-with": "XMLHttpRequest" },
        body: JSON.stringify({ ...form, marketingConsent: false }),
      });
      const data = await r.json();
      if (!r.ok) { setError(data.error || "Registration failed."); return; }
      router.push("/");
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-ivory flex items-center justify-center px-4 py-16">
      <div className="w-full max-w-md">
        <Link href="/" className="flex items-center gap-2 justify-center mb-8">
          <div className="w-7 h-7 bg-navy rounded flex items-center justify-center">
            <div className="w-3 h-3 bg-white rounded-sm" />
          </div>
          <span className="font-serif text-lg text-navy">Meridian<span className="text-forest">Stays</span></span>
        </Link>

        <div className="card p-7">
          <h1 className="font-serif text-2xl text-navy mb-1">Create your account</h1>
          <p className="text-sm text-muted mb-6">Join thousands of travellers booking with confidence.</p>

          {error && (
            <div className="flex items-center gap-2 text-sm text-danger bg-danger-bg border border-danger/20 rounded p-3 mb-4">
              <AlertCircle size={15} className="shrink-0" /> {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <Input label="Full Name" required leftIcon={<User size={14} />} value={form.fullName}
              onChange={(e) => set("fullName", e.target.value)} placeholder="Aarav Sharma" autoComplete="name" />
            <Input label="Email Address" type="email" required leftIcon={<Mail size={14} />} value={form.email}
              onChange={(e) => set("email", e.target.value)} placeholder="you@example.com" autoComplete="email" />
            <Input label="Mobile Number (optional)" type="tel" leftIcon={<Phone size={14} />} value={form.phone}
              onChange={(e) => set("phone", e.target.value)} placeholder="+91 98765 43210" autoComplete="tel" />
            <div className="relative">
              <Input label="Password" type={showPass ? "text" : "password"} required leftIcon={<Lock size={14} />}
                value={form.password} onChange={(e) => set("password", e.target.value)}
                placeholder="Min. 8 characters" autoComplete="new-password" />
              <button type="button" onClick={() => setShowPass(!showPass)}
                className="absolute right-3 top-9 text-muted hover:text-charcoal">
                {showPass ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>

            <label className="flex items-start gap-3 cursor-pointer">
              <input type="checkbox" checked={form.privacyAccepted}
                onChange={(e) => set("privacyAccepted", e.target.checked)}
                className="mt-1 accent-navy" />
              <span className="text-xs text-muted leading-relaxed">
                I agree to the{" "}
                <Link href="/legal/privacy" className="text-navy underline">Privacy Policy</Link>{" "}
                and{" "}
                <Link href="/legal/terms" className="text-navy underline">Terms of Service</Link>.
                By signing up, you consent to data processing under the DPDP Act, 2023.
              </span>
            </label>

            <Button type="submit" variant="primary" className="w-full" loading={loading} size="lg">
              Create Account
            </Button>
          </form>

          <p className="text-center text-sm text-muted mt-5">
            Already have an account?{" "}
            <Link href="/auth/login" className="text-navy font-semibold hover:underline">Sign in</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
