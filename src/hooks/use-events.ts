import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type EstablishmentEvent = {
  id: string;
  title: string;
  description: string;
  event_date: string | null;
  image_url: string | null;
  is_active: boolean;
};

export type EventInput = Omit<EstablishmentEvent, "id"> & { id?: string };

export type PublicEvent = Omit<EstablishmentEvent, "is_active">;

export const formatEventDate = (value: string) =>
  new Date(value).toLocaleString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Eventos e promoções do estabelecimento ativo (painel). */
export function useEvents(tenantId: string | null) {
  const queryClient = useQueryClient();
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["events", tenantId] }),
      queryClient.invalidateQueries({ queryKey: ["public-events", tenantId] }),
    ]);

  const { data: events = [], isLoading } = useQuery({
    queryKey: ["events", tenantId],
    enabled: !!tenantId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("establishment_events")
        .select("id, title, description, event_date, image_url, is_active")
        .eq("tenant_id", tenantId!)
        .order("event_date", { ascending: true, nullsFirst: false })
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data as EstablishmentEvent[];
    },
  });

  const saveEvent = useMutation({
    mutationFn: async ({ id, ...input }: EventInput) => {
      const { error } = id
        ? await supabase.from("establishment_events").update(input).eq("id", id).eq("tenant_id", tenantId!)
        : await supabase.from("establishment_events").insert({ ...input, tenant_id: tenantId! });
      if (error) throw error;
    },
    onSuccess: refresh,
  });

  const deleteEvent = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("establishment_events").delete().eq("id", id).eq("tenant_id", tenantId!);
      if (error) throw error;
    },
    onSuccess: refresh,
  });

  return { events, isLoading, saveEvent, deleteEvent };
}

/** Eventos ativos e ainda não vencidos, para o cardápio do cliente. */
export function usePublicEvents(tenantId?: string | null) {
  const { data = [] } = useQuery({
    queryKey: ["public-events", tenantId ?? null],
    enabled: !!tenantId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_public_events", { _tenant_id: tenantId! });
      if (error) throw error;
      return (data ?? []) as PublicEvent[];
    },
  });
  return data;
}
