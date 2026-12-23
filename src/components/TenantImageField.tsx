import { useRef, useState } from "react";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";

/** Envio de imagem para a pasta do estabelecimento. */
export function ImageField({
  label, hint, value, onChange, tenantId, kind,
}: { label: string; hint: string; value: string; onChange: (url: string) => void; tenantId: string; kind: "logo" | "banner" | "evento" }) {
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const upload = async (file: File) => {
    if (!file.type.startsWith("image/")) return toast.error("Escolha um arquivo de imagem");
    if (file.size > 5 * 1024 * 1024) return toast.error("A imagem deve ter no máximo 5 MB");
    setUploading(true);
    try {
      const ext = (file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "");
      const path = `${tenantId}/${kind}-${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from("menu-images").upload(path, file, { contentType: file.type });
      if (error) throw error;
      onChange(supabase.storage.from("menu-images").getPublicUrl(path).data.publicUrl);
    } catch {
      toast.error("Não foi possível enviar a imagem");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <div className="flex items-center gap-3">
        <div className={`${kind === "logo" ? "h-16 w-16" : "h-16 w-32"} shrink-0 rounded-lg border border-border bg-secondary overflow-hidden flex items-center justify-center`}>
          {value ? <img src={value} alt={label} className="h-full w-full object-cover" /> : <ImagePlus className="h-5 w-5 text-muted-foreground" />}
        </div>
        <input
          ref={input}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) upload(file);
            e.target.value = "";
          }}
        />
        <Button type="button" variant="outline" size="sm" disabled={uploading} onClick={() => input.current?.click()} className="gap-2">
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
          {value ? `Trocar ${label.toLowerCase()}` : `Enviar ${label.toLowerCase()}`}
        </Button>
        {value && (
          <Button type="button" variant="ghost" size="icon" aria-label={`Remover ${label.toLowerCase()}`} onClick={() => onChange("")}>
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}
