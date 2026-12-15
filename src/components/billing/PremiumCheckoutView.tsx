'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Crown,
  Check,
  Copy,
  Sparkles,
  ShieldCheck,
  Clock,
  CheckCircle2,
  XCircle,
  Loader2,
  ArrowLeft,
  Smartphone,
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
const ADMIN_UPI_NAME = 'NOORUDHEEN YOUSUF';

const PLANS = [
  {
    id: 'quarterly_499',
    name: '3 Months Pass',
    priceInr: 499,
    durationLabel: '90 Days (~₹166/mo)',
    badge: 'Recommended',
    features: [
      'Unlock Claude AI for deep classical Arabic & multi-Hashiyah analysis',
      'Full access to Gemini, ChatGPT, and Groq',
      'Exact-page verbatim Arabic citations with Go to Text',
    ],
  },
  {
    id: 'yearly_1499',
    name: 'Yearly Scholar Pass',
    priceInr: 1499,
    durationLabel: '365 Days (~₹125/mo)',
    badge: 'Best Value',
    features: [
      'Full 12 months of Claude AI Research access',
      'Priority scholarly support & early access to new books',
      'Save 25% compared to quarterly renewal',
    ],
  },
] as const;

export function PremiumCheckoutView({
  isPremium,
  expiresAt,
  initialOrders,
}: PremiumCheckoutViewProps) {
  const [selectedPlanId, setSelectedPlanId] = useState<'quarterly_499' | 'yearly_1499'>(
    'quarterly_499'
  );
  const [upiUtr, setUpiUtr] = useState('');
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [orders, setOrders] = useState<PaymentOrderItem[]>(initialOrders);

  const selectedPlan = PLANS.find((p) => p.id === selectedPlanId) || PLANS[0];
  const upiDeepLink = `upi://pay?pa=${encodeURIComponent(ADMIN_UPI_ID)}&pn=${encodeURIComponent(
    ADMIN_UPI_NAME
  )}&am=${selectedPlan.priceInr}&cu=INR&tn=${encodeURIComponent(
    `Funun AI Claude ${selectedPlan.name}`
  )}`;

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
    const cleaned = upiUtr.trim();
    if (cleaned.length < 8) {
      setError('Please enter your 12-digit UPI Transaction ID / UTR.');
      return;
    }

    setSubmitting(true);
    setError(null);
    setSuccessMsg(null);

    try {
      const res = await fetch('/api/v1/billing/upi-submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          planId: selectedPlan.id,
          upiUtr: cleaned,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not submit payment reference.');
      }
      if (data.order) {
        setOrders((prev) => [data.order as PaymentOrderItem, ...prev]);
      }
      setUpiUtr('');
      setSuccessMsg(
        'Payment reference submitted! Once verified, Claude Premium will be unlocked on your account automatically.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-3 border-b border-border pb-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-primary-strong">
            <Crown className="w-4 h-4 text-primary" />
            <span>FUNOON AI Pro</span>
          </div>
          <h1 className="text-2xl font-bold text-foreground">Upgrade to FUNOON AI Pro</h1>
          <p className="text-xs text-muted-foreground">
            Compare what is included in the Free plan vs. FUNOON AI Pro, then choose a subscription pass below.
          </p>
        </div>

        <Link
          href="/profile"
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border bg-surface hover:border-primary/60 text-xs font-semibold text-foreground shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Profile</span>
        </Link>
      </div>

      {/* Free vs FUNOON AI Pro Feature Comparison */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-border bg-surface p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-foreground">Free Plan</h2>
            <span className="text-xs font-bold text-muted-foreground">₹0 / Forever</span>
          </div>
          <ul className="space-y-2 text-xs text-muted-foreground">
            {[
              'Full access to the Classical Islamic Library & Reader',
              'Fast keyword and exact Arabic text search',
              'Personal bookmarks, notes, and study annotations',
              'Standard Gemini AI research assistance',
            ].map((pt) => (
              <li key={pt} className="flex items-start gap-2">
                <Check className="w-3.5 h-3.5 text-muted-foreground shrink-0 mt-0.5" />
                <span>{pt}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl border border-primary/50 bg-primary/5 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-foreground flex items-center gap-1.5">
              <Crown className="w-4 h-4 text-primary" />
              <span>FUNOON AI Pro</span>
            </h2>
            <span className="text-xs font-bold text-primary-strong">From ₹499 / 3 mo</span>
          </div>
          <ul className="space-y-2 text-xs text-foreground">
            {[
              'Deep multi-volume Fiqh & Hashiyah AI research',
              'Priority high-speed scholarly AI responses',
              'Cross-book comparative analysis (up to 10 books)',
              'Exact verbatim Arabic citations with direct page jump',
              'Cross-device cloud sync for notes, bookmarks & history',
              'Early access to newly imported classical texts',
            ].map((pt) => (
              <li key={pt} className="flex items-start gap-2">
                <Check className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
                <span>{pt}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Active Status Banner */}
      {isPremium && (
        <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <div>
              <strong className="font-bold block text-sm">Funun AI Premium is Active!</strong>
              <span>
                {expiresAt
                  ? `Valid until ${new Date(expiresAt).toLocaleDateString()}`
                  : 'Full Premium Access enabled.'}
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

      {/* Plan Selection Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {PLANS.map((plan) => {
          const selected = selectedPlanId === plan.id;
          return (
            <button
              key={plan.id}
              type="button"
              onClick={() => setSelectedPlanId(plan.id)}
              className={`text-left rounded-2xl border p-5 space-y-3 transition-all cursor-pointer ${
                selected
                  ? 'border-primary bg-primary/10 ring-2 ring-primary/25'
                  : 'border-border bg-surface hover:border-primary/50'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-foreground">{plan.name}</span>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-primary/15 text-primary-strong">
                  {plan.badge}
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-extrabold text-foreground">₹{plan.priceInr}</span>
                <span className="text-xs text-muted-foreground">{plan.durationLabel}</span>
              </div>
              <ul className="space-y-1.5 pt-1">
                {plan.features.map((feat) => (
                  <li key={feat} className="text-xs text-muted-foreground flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </button>
          );
        })}
      </div>

      {/* UPI QR Payment Box */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 rounded-2xl border border-border bg-surface p-5 sm:p-6">
        {/* Clean Admin UPI QR Card */}
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="rounded-2xl overflow-hidden border border-border bg-[#141414] p-2 shadow-sm max-w-[260px] w-full">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/admin-upi-qr.jpg"
              alt="Funun AI Official UPI QR Code"
              className="w-full h-auto rounded-xl object-contain"
            />
          </div>

          <div className="space-y-1">
            <p className="text-xs font-bold text-foreground">{ADMIN_UPI_NAME}</p>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-border bg-background text-xs font-mono">
              <span>{ADMIN_UPI_ID}</span>
              <button
                type="button"
                onClick={handleCopyUpi}
                className="text-primary-strong hover:text-primary"
                title="Copy UPI ID"
              >
                {copiedUpi ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          <a
            href={upiDeepLink}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-primary/50 bg-primary/10 hover:bg-primary/20 text-primary-strong text-xs font-bold transition-colors"
          >
            <Smartphone className="w-4 h-4" />
            <span>Pay ₹{selectedPlan.priceInr} in UPI App</span>
          </a>
        </div>

        {/* Step 2: Submit UTR Form */}
        <div className="flex flex-col justify-center space-y-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-foreground flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-primary" />
              <span>Confirm Your Payment</span>
            </h2>
            <p className="text-xs text-muted-foreground leading-relaxed">
              1. Scan the QR code (or tap Pay in UPI App) and pay{' '}
              <strong className="text-foreground">₹{selectedPlan.priceInr}</strong> for{' '}
              <strong className="text-foreground">{selectedPlan.name}</strong>.
              <br />
              2. Enter the 12-digit <strong className="text-foreground">UPI Transaction ID / UTR</strong> below to activate Claude on your account.
            </p>
          </div>

          <form onSubmit={handleSubmitUtr} className="space-y-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground block">
                UPI Transaction ID / UTR Number
              </label>
              <input
                type="text"
                value={upiUtr}
                onChange={(e) => setUpiUtr(e.target.value)}
                placeholder="e.g. 432198765432"
                required
                className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm font-mono text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
              />
            </div>

            {error && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400">
                {error}
              </div>
            )}

            {successMsg && (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
                {successMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || upiUtr.trim().length < 8}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-primary hover:bg-primary-hover disabled:opacity-50 text-primary-foreground text-xs font-bold transition-colors"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Crown className="w-4 h-4" />
              )}
              <span>Submit Payment &amp; Activate Claude</span>
            </button>
          </form>
        </div>
      </div>

      {/* User's Payment Requests History */}
      {orders.length > 0 && (
        <div className="rounded-2xl border border-border bg-surface p-5 space-y-3">
          <h3 className="text-sm font-bold text-foreground">Your Activation Requests</h3>
          <div className="space-y-2">
            {orders.map((ord) => (
              <div
                key={ord.id}
                className="rounded-xl border border-border bg-background p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="space-y-0.5">
                  <p className="font-bold text-foreground">
                    ₹{ord.amount_inr} • {ord.plan_id === 'yearly_1499' ? 'Yearly Pass' : '3 Months Pass'}
                  </p>
                  <p className="text-[11px] text-muted-foreground font-mono">
                    UTR: {ord.upi_utr} • {new Date(ord.created_at).toLocaleDateString()}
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
                  <span className="uppercase">{ord.status}</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
