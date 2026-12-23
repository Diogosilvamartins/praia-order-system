import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/hooks/useTenant";
import { useAuth } from "@/hooks/useAuth";

type Setting = { key: string; value: string };

export function useAppSettings() {
  const queryClient = useQueryClient();
  const { tenantId } = useTenant();

  const { user } = useAuth();

  const { data: settings = [], isLoading } = useQuery({
    queryKey: ["app-settings", tenantId, user?.id ?? null],
    enabled: !!tenantId,
    queryFn: async (): Promise<Setting[]> => {
      // Equipe logada lê as configurações do próprio estabelecimento
      if (user) {
        const { data, error } = await supabase
          .from("app_settings")
          .select("key, value")
          .eq("tenant_id", tenantId!)
          .order("created_at");
        if (error) throw error;
        if (data.length > 0) return data;
      }
      // Cliente: só os dados públicos do estabelecimento que está acessando
      const { data, error } = await supabase.rpc("get_public_settings", { _tenant_id: tenantId! });
      if (error) throw error;
      return (data ?? []) as Setting[];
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
