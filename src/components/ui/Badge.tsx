import { cn } from "@/lib/utils/cn";

interface BadgeProps {
  children: React.ReactNode;
  variant?: "default" | "success" | "warning" | "danger" | "info" | "outline";
  className?: string;
}

export function Badge({ children, variant = "default", className }: BadgeProps) {
  const variants = {
    default: "bg-navy/8 text-navy border border-navy/15",
    success: "bg-forest-100 text-forest border border-forest/20",
    warning: "bg-amber-bg text-amber-accent border border-amber-accent/20",
    danger: "bg-danger-bg text-danger border border-danger/20",
    info: "bg-blue-50 text-blue-700 border border-blue-200",
    outline: "bg-transparent text-muted border border-border",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center px-2 py-0.5 text-xs font-semibold rounded tracking-wide",
        variants[variant],
        className
      )}
    >
      {children}
    </span>
  );
}
