'use client';

import React, { useState } from 'react';
import { Crown, CheckCircle2, XCircle, Loader2, Clock } from 'lucide-react';

export interface AdminPaymentOrderRow {
  id: string;
  user_id: string;
  user_code: string;
  full_name: string;
  email: string;
  plan_id: string;
  amount_inr: number;
  duration_days: number;
  upi_utr: string;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
}

export function PaymentApprovalsPanel({
  initialOrders,
}: {
  initialOrders: AdminPaymentOrderRow[];
}) {
  const [orders, setOrders] = useState<AdminPaymentOrderRow[]>(initialOrders);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const handleDecision = async (orderId: string, decision: 'approved' | 'rejected') => {
    setBusyId(orderId);
    setMessage(null);
    try {
      const res = await fetch('/api/v1/admin/billing/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId, decision }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update order.');

      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, status: decision } : o))
      );
      setMessage(
        decision === 'approved'
          ? 'Payment approved! Claude Premium is now unlocked for this user.'
          : 'Payment request marked as rejected.'
      );
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusyId(null);
    }
  };

  if (orders.length === 0) return null;

  return (
    <div className="rounded-2xl border border-primary/40 bg-surface p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
          <Crown className="w-4 h-4 text-primary" />
          <span>Claude Premium UPI Payment Requests ({orders.filter((o) => o.status === 'pending').length} pending)</span>
        </h2>
      </div>

      {message && (
        <div className="rounded-xl border border-primary/30 bg-primary/10 px-3 py-2 text-xs text-foreground">
          {message}
        </div>
      )}

      <div className="space-y-2.5">
        {orders.map((ord) => (
          <div
            key={ord.id}
            className="rounded-xl border border-border bg-background p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
          >
            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-mono font-bold text-primary">{ord.user_code}</span>
                <span className="font-bold text-foreground">{ord.full_name}</span>
                <span className="text-muted-foreground">({ord.email})</span>
              </div>
              <p className="text-[11px] text-muted-foreground font-mono">
                ₹{ord.amount_inr} ({ord.duration_days}d) • UTR:{' '}
                <strong className="text-foreground">{ord.upi_utr}</strong> •{' '}
                {new Date(ord.created_at).toLocaleString()}
              </p>
            </div>

            {ord.status === 'pending' ? (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={busyId === ord.id}
                  onClick={() => void handleDecision(ord.id, 'approved')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50"
                >
                  {busyId === ord.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  <span>Approve &amp; Unlock</span>
                </button>
                <button
                  type="button"
                  disabled={busyId === ord.id}
                  onClick={() => void handleDecision(ord.id, 'rejected')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-500/40 text-red-600 dark:text-red-400 hover:bg-red-500/10 text-xs font-semibold disabled:opacity-50"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>Reject</span>
                </button>
              </div>
            ) : (
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase ${
                  ord.status === 'approved'
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : ord.status === 'rejected'
                      ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                      : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                }`}
              >
                {ord.status === 'approved' ? (
                  <CheckCircle2 className="w-3 h-3" />
                ) : ord.status === 'rejected' ? (
                  <XCircle className="w-3 h-3" />
                ) : (
                  <Clock className="w-3 h-3" />
                )}
                <span>{ord.status}</span>
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
