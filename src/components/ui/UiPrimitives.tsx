import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, CircleAlert, Info, Upload } from 'lucide-react';
import { formatTokenLabel } from '@/src/lib/ngram';

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'secondary' | 'ghost';
  size?: 'default' | 'sm';
}

export function Button({
  variant = 'default',
  size = 'default',
  className,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      className={cn(
        'inline-flex items-center justify-center rounded-md text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 cursor-pointer',
        variant === 'default' &&
          'bg-primary text-primary-foreground shadow hover:bg-primary/90',
        variant === 'secondary' &&
          'bg-secondary text-secondary-foreground shadow-sm hover:bg-secondary/80',
        variant === 'ghost' &&
          'hover:bg-secondary/70 hover:text-foreground',
        size === 'default' && 'h-9 px-4 py-2',
        size === 'sm' && 'h-8 rounded-md px-3 text-xs',
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      'flex min-h-[60px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 md:text-sm',
      className
    )}
    {...props}
  />
));
Textarea.displayName = 'Textarea';

export function FieldLabel({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label
      className={cn(
        'block font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground',
        className
      )}
    >
      {children}
    </label>
  );
}

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export function Select({
  value,
  onValueChange,
  options,
  placeholder = 'Select…',
  className,
}: {
  value: string;
  onValueChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutsideClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onOutsideClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const active = options.find((o) => o.value === value);

  return (
    <div ref={containerRef} className={cn('relative', className)}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="flex h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-transparent px-3 py-2 text-sm text-foreground shadow-sm transition-colors hover:bg-secondary/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring cursor-pointer"
      >
        <span className={cn('truncate', !active && 'text-muted-foreground')}>
          {active ? active.label : placeholder}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
      </button>
      {open ? (
        <div
          role="listbox"
          className="thin-scroll absolute left-0 right-0 z-50 mt-1.5 max-h-60 overflow-auto rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-lg"
        >
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                disabled={opt.disabled}
                onClick={() => {
                  if (opt.disabled) return;
                  onValueChange(opt.value);
                  setOpen(false);
                }}
                className={cn(
                  'flex w-full items-center justify-between gap-2 rounded-sm px-2.5 py-1.5 text-left text-sm transition-colors',
                  opt.disabled
                    ? 'cursor-not-allowed opacity-40'
                    : 'cursor-pointer hover:bg-secondary hover:text-foreground',
                  isSelected && 'bg-secondary/80 text-foreground'
                )}
              >
                <span className="truncate">{opt.label}</span>
                {isSelected ? <Check className="h-3.5 w-3.5 shrink-0 text-primary" /> : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

export function RangeSlider({
  value,
  min = 0,
  max = 1,
  step = 0.05,
  onChange,
  className,
}: {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
  className?: string;
}) {
  const pct = Math.max(0, Math.min(100, ((value - min) / (max - min || 1)) * 100));
  return (
    <div className={cn('relative flex w-full touch-none select-none items-center py-2', className)}>
      <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-primary/20">
        <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
      </div>
      <div
        className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 rounded-full border border-primary/50 bg-background shadow transition-colors"
        style={{ left: `${pct}%` }}
      />
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label="Temperature"
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      />
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  aside,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  aside?: React.ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-col gap-5 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between">
      <div className="max-w-2xl">
        <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-primary">{eyebrow}</p>
        <h1 className="mt-2 font-heading text-2xl tracking-tight text-foreground sm:text-[28px] text-balance">
          {title}
        </h1>
        {description ? (
          <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {aside}
    </div>
  );
}

export function SectionCard({
  eyebrow,
  title,
  action,
  children,
  className,
}: {
  eyebrow?: string;
  title?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        'rounded-xl border border-border bg-card/70 p-5 backdrop-blur-sm sm:p-6',
        className
      )}
    >
      {eyebrow || title || action ? (
        <header className="mb-5 flex items-start justify-between gap-4">
          <div>
            {eyebrow ? (
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                {eyebrow}
              </p>
            ) : null}
            {title ? (
              <h2 className="mt-1 font-heading text-base tracking-tight text-foreground">{title}</h2>
            ) : null}
          </div>
          {action}
        </header>
      ) : null}
      {children}
    </section>
  );
}

export function DropZone({
  accept,
  hint,
  detail,
  onFile,
  className,
}: {
  accept: string;
  hint: string;
  detail?: string;
  onFile: (file: File) => void;
  className?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handleFile = (file?: File | null) => {
    if (file) onFile(file);
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => inputRef.current?.click()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        handleFile(e.dataTransfer.files?.[0]);
      }}
      className={cn(
        'cursor-pointer rounded-lg border border-dashed px-4 py-6 text-center transition-colors duration-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
        dragging ? 'border-primary bg-primary/5' : 'border-border hover:bg-secondary/50',
        className
      )}
    >
      <Upload className="mx-auto h-4 w-4 text-muted-foreground" />
      <p className="mt-2 text-sm text-foreground">{hint}</p>
      {detail ? (
        <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
          {detail}
        </p>
      ) : null}
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          handleFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
    </div>
  );
}

export function StatTile({
  label,
  value,
  hint,
}: {
  label: string;
  value: string | number;
  hint?: string;
}) {
  return (
    <div className="rounded-lg border border-border bg-background/40 px-3.5 py-3">
      <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 font-mono text-base tabular-nums text-foreground">{value}</p>
      {hint ? <p className="mt-0.5 text-[11px] text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function Notice({
  tone = 'error',
  children,
}: {
  tone?: 'error' | 'info';
  children: React.ReactNode;
}) {
  const Icon = tone === 'error' ? CircleAlert : Info;
  return (
    <div
      className={cn(
        'flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-[13px] leading-relaxed',
        tone === 'error'
          ? 'border-destructive/40 bg-destructive/10 text-foreground'
          : 'border-border bg-secondary/50 text-muted-foreground'
      )}
    >
      <Icon
        className={cn(
          'mt-0.5 h-3.5 w-3.5 shrink-0',
          tone === 'error' ? 'text-destructive' : 'text-accent'
        )}
      />
      <span>{children}</span>
    </div>
  );
}

export function ProbabilityBars({
  rows,
  onPick,
  limit = 6,
}: {
  rows: { token: string; probability: number }[];
  onPick?: (token: string) => void;
  limit?: number;
}) {
  const items = rows.slice(0, limit);
  if (!items.length) return null;
  const topProb = items[0].probability || 1;

  return (
    <ul className="space-y-2.5">
      {items.map((row) => (
        <li key={row.token}>
          <button
            type="button"
            disabled={!onPick}
            onClick={() => onPick && onPick(row.token)}
            className="group w-full text-left disabled:cursor-default cursor-pointer"
          >
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-mono text-sm text-foreground transition-colors group-enabled:group-hover:text-primary">
                {formatTokenLabel(row.token)}
              </span>
              <span className="font-mono text-xs tabular-nums text-muted-foreground">
                {(row.probability * 100).toFixed(1)}%
              </span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-secondary">
              <div
                className="h-full rounded-full bg-gradient-to-r from-primary to-accent transition-all duration-500"
                style={{ width: `${Math.max(2, (row.probability / topProb) * 100)}%` }}
              />
            </div>
          </button>
        </li>
      ))}
    </ul>
  );
}
