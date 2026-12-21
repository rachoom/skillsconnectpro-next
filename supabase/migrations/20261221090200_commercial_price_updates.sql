-- Only new checkout quotes use these updated prices.
-- Do not update payment_transactions, customer_payment_transactions,
-- account_subscriptions, subscription_entitlements or their agreed terms.
begin;
update public.plans set price_cents=3900,updated_at=now() where code='basic_30';
update public.plans set price_cents=9900,updated_at=now() where code='project_pass_90';
commit;
