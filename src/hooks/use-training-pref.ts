import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "./useAuth";

/** Preferência do usuário: abrir o treinamento sozinho ao entrar no painel. */
export function useTrainingPref() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const key = ["training-pref", user?.id];

  const query = useQuery({
    queryKey: key,
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("show_training_on_start").eq("id", user!.id).maybeSingle();
      if (error) throw error;
      return data?.show_training_on_start ?? false;
    },
  });

  const save = useMutation({
    mutationFn: async (show: boolean) => {
      const { data, error } = await supabase.from("profiles").update({ show_training_on_start: show }).eq("id", user!.id).select("id");
      if (error || !data?.length) throw new Error("Não foi possível salvar a preferência.");
    },
    onMutate: (show) => {
      const previous = queryClient.getQueryData<boolean>(key);
      queryClient.setQueryData(key, show);
      return { previous };
    },
    onError: (e: Error, _show, ctx) => {
      queryClient.setQueryData(key, ctx?.previous);
      toast.error(e.message);
    },
  });

  return {
    /** Só vale depois de carregar; enquanto isso, não abre nada. */
    showOnStart: query.data === true,
    isLoading: query.isLoading,
    setShowOnStart: (show: boolean) => save.mutate(show),
  };
}
