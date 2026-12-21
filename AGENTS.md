
## Mensalidade do sistema (billing)
- The system subscription uses `PLATFORM_STRIPE_SECRET_KEY` (system owner's Stripe); `STRIPE_SECRET_KEY` is only for the restaurant's table/order payments. Why: each restaurant copy receives its own sales, the owner receives the subscription.
- Subscription rules (price, overdue count, block threshold) live in `supabase/functions/subscription/rules.ts`, dependency-free and tested from `src/test`. Why: one source for the block rule.
- Pix goes through InfinitePay Checkout links via `supabase/functions/_shared/infinitepay.ts`; a payment counts only after `payment_check` returns paid for a link recorded in `infinitepay_payments`. Why: InfinitePay webhooks are unsigned and links are one-off.
- The subscription Pix uses the owner's handle (`PLATFORM_INFINITEPAY_HANDLE`, default in `rules.ts`); table/order Pix uses the restaurant's `infinitepay_handle` in `app_settings`. Why: same split as the Stripe keys.
