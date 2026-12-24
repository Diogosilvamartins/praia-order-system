import { createContext, useCallback, useContext, useEffect, useMemo, useState, ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "./useAuth";

export type TenantRole = "owner" | "manager" | "waiter" | "kitchen" | "bar" | "cashier";

export type Tenant = {
  id: string;
  name: string;
  slug: string;
  service_fee_percent: number;
  document: string | null;
  /** Plano pago; null = período grátis. */
  plan_tier: string | null;
  role: TenantRole;
};

type TenantContextType = {
  /** Estabelecimentos do usuário logado (o desenvolvedor vê todos). */
  tenants: Tenant[];
  activeTenant: Tenant | null;
  /** Estabelecimento em uso: o da mesa nas telas do cliente, senão o escolhido pelo usuário logado. */
  tenantId: string | null;
  tenantRole: TenantRole | null;
  isLoading: boolean;
  setActiveTenant: (id: string) => void;
  setPublicTenantId: (id: string | null) => void;
  refetch: () => Promise<unknown>;
};

const STORAGE_KEY = "active-tenant-id";

const TenantContext = createContext<TenantContextType>({
  tenants: [],
  activeTenant: null,
  tenantId: null,
  tenantRole: null,
  isLoading: false,
  setActiveTenant: () => {},
  setPublicTenantId: () => {},
  refetch: async () => {},
});

export function TenantProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const [activeId, setActiveId] = useState<string | null>(() => localStorage.getItem(STORAGE_KEY));
  const [publicTenantId, setPublicTenantId] = useState<string | null>(null);

  const { data: tenants = [], isLoading: tenantsLoading, refetch } = useQuery({
    queryKey: ["my-tenants", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const [members, dev] = await Promise.all([
        supabase
          .from("tenant_members")
          .select("role, tenants(id, name, slug, service_fee_percent, document, plan_tier)")
          .eq("user_id", user!.id),
        supabase.from("user_roles").select("role").eq("user_id", user!.id).eq("role", "owner"),
      ]);
      if (members.error) throw members.error;
      if (dev.error) throw dev.error;

      const mine = (members.data as any[])
        .filter((m) => m.tenants)
        .map((m) => ({ ...m.tenants, service_fee_percent: Number(m.tenants.service_fee_percent), role: m.role as TenantRole }));

      if (dev.data.length === 0) return (mine as Tenant[]).sort((a, b) => a.name.localeCompare(b.name));

      // Desenvolvedor: enxerga todos os estabelecimentos.
      const { data: all, error } = await supabase
        .from("tenants")
        .select("id, name, slug, service_fee_percent, document, plan_tier")
        .order("name");
      if (error) throw error;
      return all.map((t) => ({
        ...t,
        service_fee_percent: Number(t.service_fee_percent),
        role: (mine.find((m) => m.id === t.id)?.role ?? "owner") as TenantRole,
      })) as Tenant[];
    },
  });

  const setActiveTenant = useCallback((id: string) => {
    localStorage.setItem(STORAGE_KEY, id);
    setActiveId(id);
  }, []);

  const value = useMemo<TenantContextType>(() => {
    const list = user ? tenants : [];
    const activeTenant = list.find((t) => t.id === activeId) ?? list[0] ?? null;
    return {
      tenants: list,
      activeTenant,
      tenantId: publicTenantId ?? activeTenant?.id ?? null,
      tenantRole: activeTenant?.role ?? null,
      isLoading: authLoading || (!!user && tenantsLoading),
      setActiveTenant,
      setPublicTenantId,
      refetch,
    };
  }, [user, tenants, activeId, publicTenantId, authLoading, tenantsLoading, setActiveTenant, refetch]);

  return <TenantContext.Provider value={value}>{children}</TenantContext.Provider>;
}

export const useTenant = () => useContext(TenantContext);

export type PublicTenant = {
  id: string;
  name: string;
  slug: string;
  logo_url: string | null;
  service_fee_percent: number;
  banner_url: string | null;
  primary_color: string | null;
  description: string | null;
  phone: string | null;
  prep_time_minutes: number | null;
  min_order_amount: number;
  /** Aberto agora: chave manual e horários de funcionamento, conferidos no servidor. */
  open_now: boolean;
};

/**
 * Estabelecimento das telas públicas (cardápio e página inicial), pelo endereço amigável.
 * Sem endereço, vale o estabelecimento mais antigo, para os links antigos continuarem abrindo.
 */
export function usePublicTenant(slug?: string) {
  const { setPublicTenantId } = useTenant();
  const { data, isLoading } = useQuery({
    queryKey: ["public-tenant", slug ?? null],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_tenant_public", slug ? { _slug: slug } : {});
      if (error) throw error;
      return (data ?? null) as PublicTenant | null;
    },
    // Abre e fecha sozinho conforme o horário
    refetchInterval: 60000,
  });
  const id = data?.id ?? null;
  useEffect(() => {
    setPublicTenantId(id);
    return () => setPublicTenantId(null);
  }, [id, setPublicTenantId]);
  return { publicTenant: data ?? null, isLoading };
}
