-- Medio de pago y cuotas de tarjeta en pendientes de Mercado Pago.
alter table public.mercadopago_pending_payments
  add column if not exists payment_type text,
  add column if not exists installments integer not null default 1,
  add column if not exists installment_amount numeric(18, 6),
  add column if not exists total_amount numeric(18, 6);

alter table public.mercadopago_pending_payments
  drop constraint if exists mercadopago_pending_installments_check;

alter table public.mercadopago_pending_payments
  add constraint mercadopago_pending_installments_check
  check (installments >= 1 and installments <= 48);
