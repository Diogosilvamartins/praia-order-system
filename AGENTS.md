
## Mensalidade do sistema (billing)
- The system subscription uses `PLATFORM_STRIPE_SECRET_KEY` (system owner's Stripe); `STRIPE_SECRET_KEY` is only for the restaurant's table/order payments. Why: each restaurant copy receives its own sales, the owner receives the subscription.
- Subscription price is stored in `app_settings.subscription_price_cents`; its validation/default and overdue/block rules live in `supabase/functions/subscription/rules.ts`, dependency-free and tested from `src/test`. Why: new Pix and card checkouts use the same saved price without changing existing contracts.
- Pix goes through InfinitePay Checkout links via `supabase/functions/_shared/infinitepay.ts`; a payment counts only after `payment_check` returns paid for a link recorded in `infinitepay_payments`. Why: InfinitePay webhooks are unsigned and links are one-off.
- The subscription Pix uses the owner's handle (`PLATFORM_INFINITEPAY_HANDLE`, default in `rules.ts`); table/order Pix uses the restaurant's `infinitepay_handle` in `app_settings`. Why: same split as the Stripe keys.
- Role `owner` (system owner) sits above `admin` (restaurant owner); an owner account also keeps `admin`, so existing admin policies apply, and owner-only rules add a `has_role(..., 'owner')` check. Why: the restaurant must not change its own subscription terms or touch the owner account.

## Multi-tenant
- One deployment serves every restaurant: business tables carry `tenant_id` (FK `tenants`), and signed-in access is limited by a RESTRICTIVE "Tenant isolation" policy using `public.get_user_tenant_ids()` (membership in `tenant_members`; role `owner` sees all tenants). Why: the user moved from one copy per customer to a single SaaS.
- `tenant_members.role` (owner/manager/waiter/kitchen/cashier) is the per-establishment function; screen access still comes from `user_roles`, and the `user_roles` trigger maps the app role to it. Why: keeps the published access checks working while establishment roles are introduced.
- `tenant_id` columns currently default to the first tenant so existing code keeps working; new code must set `tenant_id` explicitly, and the default is dropped only after every insert path does. Why: the published app must not break during the migration.
- New tables with business data get `tenant_id NOT NULL`, an index starting with `tenant_id`, and the same restrictive policy. Why: keeps isolation uniform.
- Menu categories live in `categories` (per tenant) and items point to them through `menu_items.category_id`; the enum column `menu_items.category` is deprecated. Kitchen/counter routing reads only `menu_items.preparation_area`, copied from the category on save. Why: each establishment defines its own categories.

