
## Mensalidade do sistema (billing)
- The system subscription uses `PLATFORM_STRIPE_SECRET_KEY` (system owner's Stripe); `STRIPE_SECRET_KEY` is only for the restaurant's table/order payments. Why: each restaurant copy receives its own sales, the owner receives the subscription.
- Subscription price is stored in `app_settings.subscription_price_cents`; its validation/default and overdue/block rules live in `supabase/functions/subscription/rules.ts`, dependency-free and tested from `src/test`. Why: new Pix and card checkouts use the same saved price without changing existing contracts.
- Pix goes through InfinitePay Checkout links via `supabase/functions/_shared/infinitepay.ts`; a payment counts only after `payment_check` returns paid for a link recorded in `infinitepay_payments`. Why: InfinitePay webhooks are unsigned and links are one-off.
- The subscription Pix uses the owner's handle (`PLATFORM_INFINITEPAY_HANDLE`, default in `rules.ts`); table/order Pix uses the restaurant's `infinitepay_handle` in `app_settings`. Why: same split as the Stripe keys.
- Role `owner` (system owner) sits above `admin` (restaurant owner); an owner account also keeps `admin`, so existing admin policies apply, and owner-only rules add a `has_role(..., 'owner')` check. Why: the restaurant must not change its own subscription terms or touch the owner account.
