import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/hooks/useTenant";

export function useAppSettings() {
  const queryClient = useQueryClient();
  const { tenantId } = useTenant();

  const { data: settings = [], isLoading } = useQuery({
    queryKey: ["app-settings", tenantId],
    queryFn: async () => {
      let query = supabase.from("app_settings").select("*");
      if (tenantId) query = query.eq("tenant_id", tenantId);
      const { data, error } = await query.order("created_at");
      if (error) throw error;
      return data;
    },
  });

  const getSetting = (key: string) =>
    settings.find((s) => s.key === key)?.value ?? null;

  const updateSetting = useMutation({
    mutationFn: async ({ key, value }: { key: string; value: string }) => {
      if (!tenantId) throw new Error("Sem estabelecimento ativo");
      // Cada estabelecimento tem a própria linha por chave
      const { error } = await supabase
        .from("app_settings")
        .upsert({ key, value, tenant_id: tenantId }, { onConflict: "tenant_id,key" });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["app-settings"] }),
  });

  return { settings, isLoading, getSetting, updateSetting };
}
