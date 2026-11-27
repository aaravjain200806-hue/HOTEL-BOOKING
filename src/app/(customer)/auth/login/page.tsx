"use client";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Suspense } from "react";
import { Eye, EyeOff, Mail, Lock, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const redirect = params.get("redirect") || "/";
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const r = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-requested-with": "XMLHttpRequest" },
        body: JSON.stringify({ identifier, password }),
      });
      const data = await r.json();
      if (!r.ok) { setError(data.error || "Invalid credentials."); return; }
      router.push(redirect);
      router.refresh();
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
          <h1 className="font-serif text-2xl text-navy mb-1">Welcome back</h1>
          <p className="text-sm text-muted mb-6">Sign in to access your bookings and account.</p>

          {error && (
            <div className="flex items-center gap-2 text-sm text-danger bg-danger-bg border border-danger/20 rounded p-3 mb-4">
              <AlertCircle size={15} className="shrink-0" /> {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <Input label="Email or Mobile" type="text" required leftIcon={<Mail size={14} />}
              value={identifier} onChange={(e) => setIdentifier(e.target.value)}
              placeholder="you@example.com or +91..." autoComplete="username" />
            <div className="relative">
              <Input label="Password" type={showPass ? "text" : "password"} required leftIcon={<Lock size={14} />}
                value={password} onChange={(e) => setPassword(e.target.value)}
                placeholder="Your password" autoComplete="current-password" />
              <button type="button" onClick={() => setShowPass(!showPass)}
                className="absolute right-3 top-9 text-muted hover:text-charcoal">
                {showPass ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>

            <div className="text-right">
              <Link href="/auth/forgot-password" className="text-xs text-muted hover:text-navy transition-colors">
                Forgot password?
              </Link>
            </div>

            <Button type="submit" variant="primary" className="w-full" loading={loading} size="lg">
              Sign In
            </Button>
          </form>

          {/* Demo credentials note */}
          <div className="mt-5 p-3 bg-amber-bg border border-amber-accent/20 rounded text-xs text-charcoal">
            <p className="font-semibold mb-1">Demo credentials</p>
            <p>Customer: <span className="font-mono">aarav.mehta@example.com</span></p>
            <p>Admin: <span className="font-mono">admin@meridianstays.in</span></p>
            <p>Password: <span className="font-mono">MeridianDemo@2026</span></p>
          </div>

          <p className="text-center text-sm text-muted mt-5">
            New to Meridian Stays?{" "}
            <Link href="/auth/register" className="text-navy font-semibold hover:underline">Create account</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
