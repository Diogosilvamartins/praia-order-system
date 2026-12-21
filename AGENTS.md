
## Mensalidade do sistema (billing)
- The system subscription uses `PLATFORM_STRIPE_SECRET_KEY` (system owner's Stripe); `STRIPE_SECRET_KEY` is only for the restaurant's table/order payments. Why: each restaurant copy receives its own sales, the owner receives the subscription.
- Subscription rules (price, overdue count, block threshold) live in `supabase/functions/subscription/rules.ts`, dependency-free and tested from `src/test`. Why: one source for the block rule.
