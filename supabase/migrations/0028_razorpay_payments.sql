-- 0028: payments made through Razorpay. One row per payment, so the same payment can never
-- switch a plan on twice.

CREATE TABLE IF NOT EXISTS public.razorpay_payments (
  payment_id text PRIMARY KEY,
  order_id text NOT NULL UNIQUE,
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  plan text NOT NULL,
  amount_inr integer NOT NULL CHECK (amount_inr > 0),
  test boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- People may see their own payments. Only the server (service role) writes.
ALTER TABLE public.razorpay_payments ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.razorpay_payments TO authenticated;
GRANT ALL ON public.razorpay_payments TO service_role;
DROP POLICY IF EXISTS "razorpay_payments_select_own_or_admin" ON public.razorpay_payments;
CREATE POLICY "razorpay_payments_select_own_or_admin"
  ON public.razorpay_payments FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id OR public.is_admin(auth.uid()));
