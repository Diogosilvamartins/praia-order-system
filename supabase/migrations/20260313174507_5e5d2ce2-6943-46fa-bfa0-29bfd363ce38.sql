
-- Create storage bucket for menu item images
INSERT INTO storage.buckets (id, name, public)
VALUES ('menu-images', 'menu-images', true);

-- Allow anyone to read files (public menu)
CREATE POLICY "Public read menu-images"
ON storage.objects FOR SELECT
TO public
USING (bucket_id = 'menu-images');

-- Allow anyone to upload (no auth yet)
CREATE POLICY "Public insert menu-images"
ON storage.objects FOR INSERT
TO public
WITH CHECK (bucket_id = 'menu-images');

-- Allow anyone to update
CREATE POLICY "Public update menu-images"
ON storage.objects FOR UPDATE
TO public
USING (bucket_id = 'menu-images');

-- Allow anyone to delete
CREATE POLICY "Public delete menu-images"
ON storage.objects FOR DELETE
TO public
USING (bucket_id = 'menu-images');
