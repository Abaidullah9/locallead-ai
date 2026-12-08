import { clsx } from 'clsx';
import { AlertTriangle, Check, Inbox, Loader2, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { ButtonHTMLAttributes, KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react';
import type { ActivityLevel, LeadStatus, OutreachState, WebsiteStatus } from '../types';

/* ------------------------------------------------------------------ button */
type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'subtle';
type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
}

const buttonVariants: Record<ButtonVariant, string> = {
  primary:
    'bg-accent text-ink font-semibold hover:bg-[#d6ff74] active:bg-[#b8e044] border border-transparent shadow-[0_8px_24px_-12px_rgba(201,244,90,0.55)]',
  secondary: 'bg-raised text-[#e9ecf1] border border-line hover:border-[#333c4b] hover:bg-[#171b24]',
  ghost: 'bg-transparent text-[#c7ccd6] hover:bg-raised hover:text-white border border-transparent',
  danger: 'bg-[#2a1416] text-[#ff8b8b] border border-[#4a2024] hover:bg-[#361a1d] hover:border-[#643033]',
  subtle: 'bg-transparent text-fog border border-transparent hover:text-white hover:bg-raised',
};

const buttonSizes: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-[12px] gap-1.5 rounded-lg',
  md: 'h-9 px-4 text-[13px] gap-2 rounded-[10px]',
  lg: 'h-11 px-5 text-[14px] gap-2 rounded-xl',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  loading = false,
  icon,
  className,
  children,
  disabled,
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      disabled={disabled || loading}
      className={clsx(
        'inline-flex select-none items-center justify-center whitespace-nowrap transition-all duration-150',
        'disabled:cursor-not-allowed disabled:opacity-45',
        buttonVariants[variant],
        buttonSizes[size],
        className
      )}
    >
      {loading ? <Loader2 size={14} className="animate-spin" /> : icon}
      {children}
    </button>
  );
}

/* ------------------------------------------------------------------- badge */
type BadgeTone = 'neutral' | 'accent' | 'warn' | 'danger' | 'info' | 'success';

const badgeTones: Record<BadgeTone, string> = {
  neutral: 'bg-[#171b23] text-[#a7aebc] border-[#252b36]',
  accent: 'bg-[#1b2410] text-accent border-[#33451a]',
  warn: 'bg-[#2a2010] text-warn border-[#4a3a18]',
  danger: 'bg-[#2a1517] text-danger border-[#4a2326]',
  info: 'bg-[#121e2e] text-info border-[#24364f]',
  success: 'bg-[#10231a] text-[#6fe3a1] border-[#1f4231]',
};

export function Badge({
  children,
  tone = 'neutral',
  className,
  dot = false,
}: {
  children: ReactNode;
  tone?: BadgeTone;
  className?: string;
  dot?: boolean;
}) {
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-[0.08em]',
        badgeTones[tone],
        className
      )}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

/* ------------------------------------------------------------- status maps */
const leadStatusMap: Record<LeadStatus, { label: string; tone: BadgeTone }> = {
  DISCOVERED: { label: 'Discovered', tone: 'neutral' },
  AUDITED: { label: 'Audited', tone: 'info' },
  SCORED: { label: 'Scored', tone: 'neutral' },
  PITCH_READY: { label: 'Pitch ready', tone: 'accent' },
  CONTACTED: { label: 'Contacted', tone: 'success' },
  OPTED_OUT: { label: 'Opted out', tone: 'danger' },
  ARCHIVED: { label: 'Archived', tone: 'neutral' },
};

export function LeadStatusBadge({ status }: { status: LeadStatus }) {
  const entry = leadStatusMap[status] || leadStatusMap.DISCOVERED;
  return <Badge tone={entry.tone}>{entry.label}</Badge>;
}

const outreachMap: Record<OutreachState, { label: string; tone: BadgeTone }> = {
  PENDING: { label: 'Not contacted', tone: 'neutral' },
  OPENED: { label: 'Chat opened', tone: 'info' },
  SENT: { label: 'Sent', tone: 'success' },
  FAILED: { label: 'Failed', tone: 'danger' },
  SKIPPED: { label: 'Skipped', tone: 'warn' },
  OPTED_OUT: { label: 'Opted out', tone: 'danger' },
  NO_CREDENTIALS: { label: 'No credentials', tone: 'warn' },
};

export function OutreachBadge({ status }: { status: OutreachState }) {
  const entry = outreachMap[status] || outreachMap.PENDING;
  return <Badge tone={entry.tone}>{entry.label}</Badge>;
}

const websiteMap: Record<WebsiteStatus, { label: string; tone: BadgeTone }> = {
  NO_WEBSITE: { label: 'No website', tone: 'accent' },
  HAS_WEBSITE: { label: 'Website live', tone: 'success' },
  POTENTIALLY_BROKEN: { label: 'Broken', tone: 'danger' },
  OUTDATED: { label: 'Outdated', tone: 'warn' },
  POOR_MOBILE: { label: 'Poor mobile', tone: 'warn' },
  UNKNOWN: { label: 'Unverified', tone: 'neutral' },
};

export function WebsiteBadge({ status }: { status: WebsiteStatus }) {
  const entry = websiteMap[status] || websiteMap.UNKNOWN;
  return <Badge tone={entry.tone}>{entry.label}</Badge>;
}

/* ------------------------------------------------------------------ inputs */
export const inputClass =
  'h-[38px] w-full rounded-[10px] border border-line bg-[#0a0c11] px-3 text-[13px] text-[#e9ecf1] placeholder-[#5d6472] transition-colors hover:border-[#2b3340] focus:border-[#47513f] focus:outline-none focus:ring-2 focus:ring-accent/20';

export const selectClass =
  'h-[38px] rounded-[10px] border border-line bg-[#0a0c11] px-2.5 text-[13px] text-[#e9ecf1] transition-colors hover:border-[#2b3340] focus:border-[#47513f] focus:outline-none focus:ring-2 focus:ring-accent/20';

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={clsx('block', className)}>
      <span className="label mb-1.5 block">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-[11.5px] leading-relaxed text-[#6c7482]">{hint}</span>}
    </label>
  );
}

/* ------------------------------------------------------------------ toggle */
export function Toggle({
  checked,
  onChange,
  disabled = false,
  label,
  size = 'md',
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  label?: string;
  size?: 'sm' | 'md';
}) {
  const width = size === 'sm' ? 'h-[18px] w-8' : 'h-5 w-9';
  const knob = size === 'sm' ? 'h-3 w-3' : 'h-3.5 w-3.5';
  const travel = size === 'sm' ? 'translate-x-[14px]' : 'translate-x-4';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={clsx(
        'relative inline-flex shrink-0 items-center rounded-full border transition-colors duration-200',
        width,
        checked ? 'border-accent/60 bg-accent/90' : 'border-[#3a4351] bg-[#252b36]',
        disabled && 'cursor-not-allowed opacity-50'
      )}
    >
      <span
        className={clsx(
          'absolute left-0.5 top-1/2 -translate-y-1/2 rounded-full transition-transform duration-200',
          knob,
          checked ? travel + ' bg-ink' : 'translate-x-0 bg-[#aab2c0]'
        )}
      />
    </button>
  );
}

/* --------------------------------------------------------------- score ring */
export function ScoreRing({ score, size = 44 }: { score: number; size?: number }) {
  const stroke = size >= 60 ? 5 : 4;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (Math.min(100, Math.max(0, score)) / 100) * circumference;
  const color = score >= 70 ? '#c9f45a' : score >= 50 ? '#ffb454' : '#6b7382';
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#1c222c" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-all duration-700"
        />
      </svg>
      <span
        className="mono absolute text-[12px] font-semibold"
        style={{ color, fontSize: Math.max(10, size * 0.27) }}
      >
        {score}
      </span>
    </div>
  );
}

/* -------------------------------------------------------------- skeletons */
export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx('skeleton rounded-lg', className)} />;
}

export function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="divide-y divide-line">
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="flex items-center gap-4 px-5 py-4">
          <Skeleton className="h-8 w-8 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3 w-1/3" />
            <Skeleton className="h-2.5 w-1/5" />
          </div>
          <Skeleton className="h-6 w-16" />
          <Skeleton className="h-3 w-10" />
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------- empty state */
export function EmptyState({
  icon,
  title,
  description,
  action,
  compact = false,
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={clsx('flex flex-col items-center justify-center text-center', compact ? 'px-6 py-10' : 'px-6 py-20')}>
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-line bg-raised text-fog">
        {icon || <Inbox size={20} />}
      </div>
      <h3 className="text-[15px] font-semibold text-[#e9ecf1]">{title}</h3>
      <p className="mt-1.5 max-w-sm text-[13px] leading-relaxed text-fog">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ modals */
// Tracks layered dialogs so Escape only closes the top one and body scroll is
// restored once the last dialog is gone.
const dialogStack: symbol[] = [];
let openDialogCount = 0;

function useDialog(open: boolean, onClose: () => void) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const token = Symbol('dialog');
    dialogStack.push(token);
    openDialogCount += 1;
    document.body.style.overflow = 'hidden';

    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (dialogStack[dialogStack.length - 1] !== token) return;
      closeRef.current();
    };
    document.addEventListener('keydown', onKey);

    return () => {
      document.removeEventListener('keydown', onKey);
      const index = dialogStack.indexOf(token);
      if (index !== -1) dialogStack.splice(index, 1);
      openDialogCount = Math.max(0, openDialogCount - 1);
      if (openDialogCount === 0) document.body.style.overflow = '';
    };
  }, [open]);
}

function trapFocus(event: ReactKeyboardEvent<HTMLDivElement>) {
  if (event.key !== 'Tab') return;
  const nodes = event.currentTarget.querySelectorAll<HTMLElement>(
    'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
  );
  if (nodes.length === 0) return;
  const first = nodes[0];
  const last = nodes[nodes.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  width = 'max-w-lg',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  width?: string;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  useDialog(open, onClose);

  useEffect(() => {
    if (open) {
      const timer = window.setTimeout(() => panelRef.current?.focus(), 30);
      return () => window.clearTimeout(timer);
    }
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-3 sm:p-6">
      <div className="fixed inset-0 bg-black/70 backdrop-blur-[2px] animate-fade-in" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onKeyDown={trapFocus}
        className={clsx(
          'relative my-auto flex max-h-[calc(100dvh-1.5rem)] w-full flex-col overflow-hidden rounded-2xl border border-line bg-panel shadow-lift animate-fade-up focus:outline-none sm:max-h-[calc(100dvh-3rem)]',
          width
        )}
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div>
            <h2 className="text-[15px] font-semibold text-[#eef0f4]">{title}</h2>
            {subtitle && <p className="mt-0.5 text-[12px] leading-relaxed text-fog">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            className="-mr-1 -mt-1 rounded-lg p-1.5 text-fog transition-colors hover:bg-raised hover:text-white"
            aria-label="Close dialog"
          >
            <X size={16} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex shrink-0 items-center justify-end gap-2 border-t border-line bg-[#0a0c11] px-5 py-3.5">{footer}</div>}
      </div>
    </div>,
    document.body
  );
}

export function Drawer({
  open,
  onClose,
  children,
  width = 'max-w-[600px]',
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  width?: string;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  useDialog(open, onClose);

  useEffect(() => {
    if (open) {
      const timer = window.setTimeout(() => panelRef.current?.focus(), 30);
      return () => window.clearTimeout(timer);
    }
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-black/65 backdrop-blur-[2px] animate-fade-in" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Lead details"
        tabIndex={-1}
        onKeyDown={trapFocus}
        className={clsx(
          'absolute right-0 top-0 flex h-full w-full flex-col border-l border-line bg-panel shadow-lift animate-slide-in focus:outline-none',
          width
        )}
      >
        {children}
      </div>
    </div>,
    document.body
  );
}

/* -------------------------------------------------------------- misc utils */
export function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-6 py-2.5">
      <span className="shrink-0 text-[12px] text-fog">{label}</span>
      <span className="min-w-0 break-words text-right text-[12.5px] text-[#dfe3ea]">{children}</span>
    </div>
  );
}

export function LevelDot({ level }: { level: ActivityLevel }) {
  const color =
    level === 'SUCCESS'
      ? 'bg-[#6fe3a1]'
      : level === 'WARN'
        ? 'bg-warn'
        : level === 'ERROR'
          ? 'bg-danger'
          : 'bg-[#6b7382]';
  return <span className={clsx('h-1.5 w-1.5 shrink-0 rounded-full', color)} />;
}

export function CheckMark({ value }: { value: boolean }) {
  return value ? (
    <Check size={13} className="text-[#6fe3a1]" />
  ) : (
    <AlertTriangle size={13} className="text-[#5d6472]" />
  );
}
