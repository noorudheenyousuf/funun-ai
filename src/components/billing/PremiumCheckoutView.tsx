'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Crown,
  Check,
  Copy,
  Clock,
  CheckCircle2,
  XCircle,
  Loader2,
  ArrowLeft,
  Smartphone,
  X,
  Minus,
} from 'lucide-react';

export interface PaymentOrderItem {
  id: string;
  plan_id: string;
  amount_inr: number;
  duration_days: number;
  upi_utr: string;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
}

interface PremiumCheckoutViewProps {
  isPremium: boolean;
  isAdmin: boolean;
  expiresAt: string | null;
  initialOrders: PaymentOrderItem[];
}

const ADMIN_UPI_ID = 'noorudheenmuzammil09@okhdfcbank';
const ADMIN_UPI_BASE =
  'upi://pay?pa=noorudheenmuzammil09@okhdfcbank&pn=NOORUDHEEN%20YOUSUF&aid=uGICAgICDsLaMJQ';

const PLANS = [
  { id: 'quarterly_499', label: '3 months', priceInr: 499, perMonth: 'about ₹166 a month', badge: null },
  { id: 'yearly_1499', label: '1 year', priceInr: 1499, perMonth: 'about ₹125 a month', badge: 'Save 25%' },
] as const;

type PlanId = (typeof PLANS)[number]['id'];

const FEATURES: { label: string; pro: boolean }[] = [
  { label: 'Library and reader', pro: false },
  { label: 'Arabic text search', pro: false },
  { label: 'Bookmarks and notes', pro: false },
  { label: 'Gemini AI answers', pro: false },
  { label: 'Claude, ChatGPT and Groq', pro: true },
  { label: 'Deep Fiqh and Hashiyah research', pro: true },
  { label: 'Compare up to 10 books', pro: true },
  { label: 'Arabic citations with page jump', pro: true },
  { label: 'Sync across devices', pro: true },
  { label: 'New books early', pro: true },
  { label: 'Faster answers', pro: true },
];

export function PremiumCheckoutView({
  isPremium,
  expiresAt,
  initialOrders,
}: PremiumCheckoutViewProps) {
  const [selectedPlanId, setSelectedPlanId] = useState<PlanId>('yearly_1499');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [upiUtr, setUpiUtr] = useState('');
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [orders, setOrders] = useState<PaymentOrderItem[]>(initialOrders);

  const selectedPlan = PLANS.find((p) => p.id === selectedPlanId) || PLANS[1];
  const upiDeepLink = `${ADMIN_UPI_BASE}&am=${selectedPlan.priceInr}&cu=INR`;

  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSheetOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheetOpen]);

  const handleCopyUpi = async () => {
    try {
      await navigator.clipboard.writeText(ADMIN_UPI_ID);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 1800);
    } catch {
      // Ignore
    }
  };

  const handleSubmitUtr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (upiUtr.length !== 12) return;

    setSubmitting(true);
    setError(null);
    setSuccessMsg(null);

    try {
      const res = await fetch('/api/v1/billing/upi-submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planId: selectedPlan.id, upiUtr }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not submit payment reference.');
      }
      if (data.order) {
        setOrders((prev) => [data.order as PaymentOrderItem, ...prev]);
      }
      setUpiUtr('');
      setSuccessMsg('Received. Pro starts after we check the payment.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-[520px] mx-auto pb-10">
      <div className="flex items-center gap-3 pb-1">
        <Link
          href="/profile"
          aria-label="Back to profile"
          className="w-9 h-9 inline-flex items-center justify-center rounded-full border border-border bg-surface text-foreground hover:border-primary/60 shrink-0"
        >
          <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
        </Link>
        <h1 className="text-lg font-bold text-foreground">Funoon Pro</h1>
      </div>

      {/* Hero */}
      <div className="mt-3 rounded-[22px] bg-[#29292A] p-[18px]">
        <h2 className="text-[22px] font-bold text-[#E6C97C] leading-tight">Research deeper</h2>
        <p className="mt-1 text-sm text-white/70">More AI models, more books, exact citations.</p>
      </div>

      {isPremium && (
        <div className="mt-4 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <div>
              <strong className="font-bold block text-sm">Pro is active</strong>
              <span>
                {expiresAt
                  ? `Valid until ${new Date(expiresAt).toLocaleDateString()}`
                  : 'Full access is on.'}
              </span>
            </div>
          </div>
          <Link
            href="/research"
            className="px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold"
          >
            Open AI Research
          </Link>
        </div>
      )}

      {/* Plans */}
      <div role="radiogroup" aria-label="Plan" className="grid grid-cols-2 gap-2.5 pt-5">
        {PLANS.map((plan) => {
          const selected = selectedPlanId === plan.id;
          return (
            <button
              key={plan.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => setSelectedPlanId(plan.id)}
              className={`relative text-start rounded-[18px] border-2 p-3 transition-colors ${
                selected
                  ? 'border-primary bg-primary/10'
                  : 'border-border bg-surface hover:border-primary/50'
              }`}
            >
              {plan.badge && (
                <span className="absolute -top-2.5 end-2.5 rounded-full bg-primary px-2 py-0.5 text-[11px] font-bold text-primary-foreground">
                  {plan.badge}
                </span>
              )}
              <span className="block text-[13px] text-muted-foreground">{plan.label}</span>
              <span className="block text-[28px] font-bold leading-[1.3] text-foreground">
                ₹{plan.priceInr}
              </span>
              <span className="block text-[13px] text-muted-foreground">{plan.perMonth}</span>
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={() => setSheetOpen(true)}
        className="mt-4 w-full rounded-2xl bg-primary hover:bg-primary-hover py-3.5 text-sm font-extrabold text-primary-foreground transition-colors"
      >
        {isPremium ? 'Extend Pro' : 'Get Pro'} for ₹{selectedPlan.priceInr}
      </button>

      {/* Comparison */}
      <table className="mt-5 w-full border-collapse overflow-hidden rounded-2xl border border-border bg-surface text-sm">
        <thead>
          <tr className="text-[13px] font-bold text-foreground">
            <th scope="col" className="px-2.5 py-2 text-start">
              What you get
            </th>
            <th scope="col" className="w-14 px-2.5 py-2 text-center">
              Free
            </th>
            <th scope="col" className="w-14 px-2.5 py-2 text-center bg-primary/10">
              Pro
            </th>
          </tr>
        </thead>
        <tbody>
          {FEATURES.map((f) => (
            <tr key={f.label} className="border-t border-border">
              <th scope="row" className="px-2.5 py-2 text-start font-normal text-foreground">
                {f.label}
              </th>
              <td className="px-2.5 py-2 text-center">
                {f.pro ? (
                  <Minus className="mx-auto w-3.5 h-3.5 text-muted-foreground/60" aria-label="Not included" />
                ) : (
                  <Check className="mx-auto w-4 h-4 text-primary-strong" aria-label="Included" />
                )}
              </td>
              <td className="px-2.5 py-2 text-center bg-primary/10">
                <Check className="mx-auto w-4 h-4 text-primary-strong" aria-label="Included" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Payment requests */}
      {orders.length > 0 && (
        <div className="mt-5 rounded-2xl border border-border bg-surface p-4 space-y-2">
          <h3 className="text-sm font-bold text-foreground">Your payments</h3>
          {orders.map((ord) => (
            <div
              key={ord.id}
              className="rounded-xl border border-border bg-background p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div className="space-y-0.5">
                <p className="font-bold text-foreground">
                  ₹{ord.amount_inr} · {ord.plan_id === 'yearly_1499' ? '1 year' : '3 months'}
                </p>
                <p className="text-[11px] text-muted-foreground font-mono">
                  UTR {ord.upi_utr} · {new Date(ord.created_at).toLocaleDateString()}
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                  ord.status === 'approved'
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : ord.status === 'rejected'
                      ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                      : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                }`}
              >
                {ord.status === 'approved' ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : ord.status === 'rejected' ? (
                  <XCircle className="w-3.5 h-3.5" />
                ) : (
                  <Clock className="w-3.5 h-3.5" />
                )}
                <span>
                  {ord.status === 'approved' ? 'Approved' : ord.status === 'rejected' ? 'Rejected' : 'Checking'}
                </span>
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Pay sheet */}
      <div
        className={`fixed inset-0 z-[1200] transition-opacity duration-200 ${
          sheetOpen ? 'opacity-100 visible' : 'opacity-0 invisible'
        }`}
        onClick={() => setSheetOpen(false)}
        aria-hidden={!sheetOpen}
      >
        <div className="absolute inset-0 bg-black/45" />
      </div>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pro-pay-title"
        className={`fixed inset-x-0 bottom-0 z-[1210] mx-auto max-w-[520px] max-h-[94vh] overflow-y-auto rounded-t-[26px] bg-background px-[18px] pt-3.5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-center transition-transform duration-[250ms] motion-reduce:transition-none ${
          sheetOpen ? 'translate-y-0 visible' : 'translate-y-[105%] invisible'
        }`}
      >
        <div className="flex items-center justify-between text-lg font-extrabold text-foreground">
          <span id="pro-pay-title">Pay ₹{selectedPlan.priceInr}</span>
          <button
            type="button"
            onClick={() => setSheetOpen(false)}
            aria-label="Close"
            className="w-8 h-8 inline-flex items-center justify-center rounded-full hover:bg-surface"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/admin-upi-qr.jpg"
          alt="UPI payment QR code"
          className="mx-auto my-2 w-[min(220px,62vw)] rounded-2xl border border-border"
        />
        <p className="text-xs text-muted-foreground">
          Scan with any UPI app and enter ₹{selectedPlan.priceInr}
        </p>

        <button
          type="button"
          onClick={handleCopyUpi}
          className="mt-2 inline-flex items-center gap-2 rounded-xl border border-border bg-surface px-3 py-1.5 font-mono text-xs"
        >
          <span>{ADMIN_UPI_ID}</span>
          {copiedUpi ? (
            <Check className="w-3.5 h-3.5 text-emerald-500" />
          ) : (
            <Copy className="w-3.5 h-3.5 text-primary-strong" />
          )}
        </button>

        <a
          href={upiDeepLink}
          className="mt-3 flex items-center justify-center gap-2 rounded-[14px] border border-primary p-2.5 text-sm font-bold text-primary-strong"
        >
          <Smartphone className="w-4 h-4" />
          <span>Open UPI app</span>
        </a>

        <form onSubmit={handleSubmitUtr}>
          <label htmlFor="pro-utr" className="mt-3.5 mb-1.5 block text-start text-[13px] font-bold text-foreground">
            12-digit UTR number, after paying
          </label>
          <input
            id="pro-utr"
            inputMode="numeric"
            maxLength={12}
            autoComplete="off"
            value={upiUtr}
            onChange={(e) => setUpiUtr(e.target.value.replace(/\D/g, ''))}
            className="mb-2.5 w-full rounded-[14px] border border-border bg-surface px-3 py-3 font-mono text-[17px] tracking-wider text-foreground focus:outline-none focus:border-primary"
          />

          {error && (
            <div className="mb-2 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-start text-xs text-red-600 dark:text-red-400">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || upiUtr.length !== 12}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-primary hover:bg-primary-hover py-3.5 text-sm font-extrabold text-primary-foreground transition-colors disabled:opacity-45"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>Submit for verification</span>
          </button>
          <p role="status" className="mt-2 text-xs text-muted-foreground">
            {successMsg || 'Pro starts after we check the payment.'}
          </p>
        </form>
      </div>
    </div>
  );
}
