
-- Insert delivery fee setting (if not already there)
INSERT INTO public.app_settings (key, value) VALUES ('delivery_fee', '5.00')
ON CONFLICT (key) DO NOTHING;
