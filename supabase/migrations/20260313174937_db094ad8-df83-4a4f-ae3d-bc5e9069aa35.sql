
CREATE TABLE public.app_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text UNIQUE NOT NULL,
  value text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow public read app_settings" ON public.app_settings FOR SELECT TO public USING (true);
CREATE POLICY "Allow public update app_settings" ON public.app_settings FOR UPDATE TO public USING (true) WITH CHECK (true);
CREATE POLICY "Allow public insert app_settings" ON public.app_settings FOR INSERT TO public WITH CHECK (true);

-- Insert default WhatsApp number
INSERT INTO public.app_settings (key, value) VALUES ('whatsapp_number', '5533999799138');

-- Trigger for updated_at
CREATE TRIGGER update_app_settings_updated_at
  BEFORE UPDATE ON public.app_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at();
