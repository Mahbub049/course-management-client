/// <reference types="vite/client" />
import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { motion, LayoutGroup, animate, useMotionValue, useMotionValueEvent, useReducedMotion } from "motion/react";
import { spring, gentleSpring, fade } from "../../design/course-motion";
import "../../design/course-theme.css";

export function cn(...values: ClassValue[]) { return twMerge(clsx(values)); }

// Local shadcn-style primitive: native controls and Radix Slot composition.
export const buttonVariants = cva("mp-button", {
  variants: { variant: { default: "mp-button-primary", secondary: "mp-button-secondary", outline: "mp-button-secondary", destructive: "mp-button-danger", ghost: "mp-button-ghost" }, size: { default: "", sm: "mp-button-sm", icon: "mp-button-icon" } },
  defaultVariants: { variant: "default", size: "default" },
});
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> { asChild?: boolean }
export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, asChild, type = "button", ...props }, ref) => {
  const Comp = asChild ? Slot : "button";
  return <Comp ref={ref} type={asChild ? undefined : type} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
});
Button.displayName = "Button";

export function Card({ className, ...props }: React.HTMLAttributes<HTMLElement>) {
  return <section className={cn("mp-card", className)} {...props} />;
}
export function SectionHeading({ title, subtitle, actions }: { title: React.ReactNode; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  return <header className="mp-section-heading"><div className="min-w-0"><h3>{title}</h3>{subtitle && <p>{subtitle}</p>}</div>{actions && <div className="mp-section-actions">{actions}</div>}</header>;
}

type NavigationItem = { id: string; label: string; icon?: React.ReactNode };
export function WorkflowNav({ items, active, onChange, label, compact = false }: { items: NavigationItem[]; active: string; onChange: (id: string) => void; label: string; compact?: boolean }) {
  const groupId = React.useId();
  const reduced = useReducedMotion();
  const navRef = React.useRef<HTMLElement>(null);
  React.useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const reveal = () => {
      const selected = nav.querySelector<HTMLElement>('[aria-current="page"]');
      if (!selected) return;
      const bounds = nav.getBoundingClientRect();
      const item = selected.getBoundingClientRect();
      if (item.left < bounds.left + 4) nav.scrollLeft += item.left - bounds.left - 5;
      else if (item.right > bounds.right - 4) nav.scrollLeft += item.right - bounds.right + 5;
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [active]);
  return <LayoutGroup id={groupId}><motion.nav layoutScroll ref={navRef} aria-label={label} className={cn("mp-workflow-nav", compact && "mp-workflow-nav-compact")}>
    {items.map(item => <motion.button type="button" key={item.id} aria-current={active === item.id ? "page" : undefined} onClick={() => onChange(item.id)} className="mp-nav-item" whileTap={reduced ? undefined : { scale: 0.98 }}>
      {active === item.id && <motion.span aria-hidden="true" className="mp-nav-active" layoutId="active" transition={reduced ? { duration: 0 } : spring} />}
      {item.icon && <span className="mp-nav-icon" aria-hidden="true">{item.icon}</span>}
      <span className="mp-nav-label">{item.label}</span>
    </motion.button>)}
  </motion.nav></LayoutGroup>;
}

export function PageReveal({ children, className, pageKey }: { children: React.ReactNode; className?: string; pageKey: string }) {
  const reduced = useReducedMotion();
  // Opacity-only: sticky headers and scrollable marks tables remain unaffected.
  return <motion.div key={pageKey} className={className} initial={reduced ? false : { opacity: 0.85 }} animate={{ opacity: 1 }} transition={reduced ? { duration: 0 } : fade}>{children}</motion.div>;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("mp-skeleton", className)} aria-hidden="true" />;
}
export function LoadingPanel({ label = "Loading data", rows = 3 }: { label?: string; rows?: number }) {
  return <div aria-busy="true" role="status" className="mp-loading"><span className="mp-loading-label">{label}</span>{Array.from({length: rows}, (_, i) => <div key={i} className="mp-skeleton-row"><Skeleton className="h-4 w-20" /><Skeleton className="h-4 flex-1" /><Skeleton className="h-4 w-12" /></div>)}</div>;
}
export function AnimatedNumber({ value, decimals = 0, suffix = "" }: { value: number; decimals?: number; suffix?: string }) {
  const reduced = useReducedMotion();
  const safe = Number.isFinite(value) ? value : 0;
  const mv = useMotionValue(reduced ? safe : 0);
  const [shown, setShown] = React.useState(reduced ? safe : 0);
  useMotionValueEvent(mv, "change", setShown);
  React.useEffect(() => {
    if (reduced) { mv.set(safe); return; }
    const controls = animate(mv, safe, gentleSpring);
    return () => controls.stop();
  }, [safe, mv, reduced]);
  const format = (n: number) => n.toLocaleString("en-US", {maximumFractionDigits: decimals});
  return <span className="tabular-nums" aria-label={format(safe) + suffix}><span aria-hidden="true">{format(shown) + suffix}</span></span>;
}
export function AnimatedBar({ percent, label }: { percent: number; label: string }) {
  const reduced = useReducedMotion();
  const width = Math.min(100, Math.max(0, Number.isFinite(percent) ? percent : 0));
  return <div className="mp-bar-track" role="img" aria-label={label}><motion.div className="mp-bar-fill" initial={reduced ? false : { scaleX: 0 }} animate={{ scaleX: width / 100 }} transition={reduced ? { duration: 0 } : gentleSpring} style={{ transformOrigin: "left center" }} /></div>;
}
