ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'cozinha';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'bar';

ALTER TABLE public.tenant_members DROP CONSTRAINT tenant_members_role_check;
ALTER TABLE public.tenant_members
  ADD CONSTRAINT tenant_members_role_check
  CHECK (role IN ('owner', 'manager', 'waiter', 'kitchen', 'bar', 'cashier'));

ALTER TABLE public.categories DROP CONSTRAINT categories_preparation_area_check;

UPDATE public.menu_items SET preparation_area = 'bar' WHERE preparation_area = 'balcao';
UPDATE public.categories SET preparation_area = 'bar' WHERE preparation_area = 'balcao';

ALTER TABLE public.categories
  ADD CONSTRAINT categories_preparation_area_check
  CHECK (preparation_area IN ('cozinha', 'bar'));

ALTER TABLE public.menu_items
  ADD CONSTRAINT menu_items_preparation_area_check
  CHECK (preparation_area IN ('cozinha', 'bar', 'garcom'));