import { useState } from "react";
import { motion } from "framer-motion";
import { AppLayout } from "@/components/AppLayout";
import { useUserRoles, AppRole } from "@/hooks/useUserRoles";
import { useAuth } from "@/hooks/useAuth";
import { useTenant } from "@/hooks/useTenant";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Shield, UserPlus, Trash2, Users, Pencil } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CreateUserDialog } from "@/components/CreateUserDialog";
import { EditUserDialog } from "@/components/EditUserDialog";
import { DeleteUserDialog } from "@/components/DeleteUserDialog";

type UserWithRoles = {
  id: string;
  full_name: string;
  roles: AppRole[];
};

const roleLabels: Record<AppRole, { label: string; emoji: string; color: string }> = {
  owner: { label: "Desenvolvedor", emoji: "🛠️", color: "bg-secondary text-secondary-foreground" },
  admin: { label: "Administrador", emoji: "👑", color: "bg-destructive/10 text-destructive" },
  caixa: { label: "Caixa", emoji: "💰", color: "bg-primary/10 text-primary" },
  garcom: { label: "Garçom", emoji: "🍽️", color: "bg-accent/10 text-accent" },
  cozinha: { label: "Cozinha", emoji: "👨‍🍳", color: "bg-sun/10 text-foreground" },
  bar: { label: "Bar", emoji: "🍹", color: "bg-ocean-light/10 text-ocean-dark" },
};

export default function Usuarios() {
  const { user } = useAuth();
  const { isAdmin, isOwner, isLoading: rolesLoading } = useUserRoles();
  const queryClient = useQueryClient();
  const [addRoleUserId, setAddRoleUserId] = useState<string | null>(null);
  const [selectedRole, setSelectedRole] = useState<AppRole>("garcom");
  const [editUser, setEditUser] = useState<{ id: string; name: string } | null>(null);
  const [deleteUser, setDeleteUser] = useState<{ id: string; name: string } | null>(null);

  const { tenantId } = useTenant();
  const { data: users = [], isLoading } = useQuery({
    queryKey: ["admin-users", tenantId],
    enabled: isAdmin && !!tenantId,
    queryFn: async () => {
      // Só a equipe do estabelecimento em uso
      const { data: members, error: mErr } = await supabase
        .from("tenant_members")
        .select("user_id")
        .eq("tenant_id", tenantId!);
      if (mErr) throw mErr;
      const ids = members.map((m) => m.user_id);
      if (ids.length === 0) return [] as UserWithRoles[];

      const { data: profiles, error: pErr } = await supabase
        .from("profiles")
        .select("id, full_name")
        .in("id", ids)
        .order("full_name");
      if (pErr) throw pErr;

      const { data: allRoles, error: rErr } = await supabase
        .from("user_roles")
        .select("user_id, role")
        .in("user_id", ids);
      if (rErr) throw rErr;

      return profiles.map((p) => ({
        id: p.id,
        full_name: p.full_name || "Sem nome",
        roles: (allRoles || []).filter((r) => r.user_id === p.id).map((r) => r.role as AppRole),
      })) as UserWithRoles[];
    },
  });

  const addRole = useMutation({
    mutationFn: async ({ userId, role }: { userId: string; role: AppRole }) => {
      const { error } = await supabase.from("user_roles").insert({ user_id: userId, role });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      toast.success("Papel adicionado!");
      setAddRoleUserId(null);
    },
    onError: () => toast.error("Erro ao adicionar papel"),
  });

  const removeRole = useMutation({
    mutationFn: async ({ userId, role }: { userId: string; role: AppRole }) => {
      const { error } = await supabase.from("user_roles").delete().eq("user_id", userId).eq("role", role);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-users"] });
      queryClient.invalidateQueries({ queryKey: ["user-roles"] });
      toast.success("Papel removido!");
    },
    onError: () => toast.error("Erro ao remover papel"),
  });

  if (rolesLoading || isLoading) {
    return (
      <AppLayout>
        <p className="text-muted-foreground">Carregando...</p>
      </AppLayout>
    );
  }

  if (!isAdmin) {
    return (
      <AppLayout>
        <div className="flex flex-col items-center justify-center py-20">
          <Shield className="h-12 w-12 text-muted-foreground mb-4" />
          <h2 className="text-xl font-semibold text-foreground">Acesso Restrito</h2>
          <p className="text-muted-foreground mt-1">Apenas administradores podem gerenciar usuários.</p>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <h1 className="text-3xl font-display font-bold text-foreground">Usuários</h1>
            <p className="text-muted-foreground mt-1">Gerencie os acessos da equipe 👥</p>
          </div>
          <CreateUserDialog />
        </div>

        <div className="space-y-3">
          {users.length === 0 ? (
            <p className="text-center text-muted-foreground py-10">Nenhum usuário cadastrado.</p>
          ) : (
            users.map((u) => (
              <div key={u.id} className="glass rounded-xl p-5">
                <div className="flex items-start justify-between flex-wrap gap-3">
                  <div className="flex-1 min-w-0">
                    <h3 className="font-semibold text-foreground flex items-center gap-2">
                      <Users className="h-4 w-4 text-muted-foreground shrink-0" />
                      {u.full_name}
                      {u.id === user?.id && (
                        <span className="text-xs text-muted-foreground">(você)</span>
                      )}
                    </h3>
                    <div className="flex gap-2 mt-2 flex-wrap">
                      {u.roles.length === 0 && (
                        <span className="text-xs text-muted-foreground italic">Sem papel definido</span>
                      )}
                      {u.roles.map((role) => (
                        <span
                          key={role}
                          className={cn(
                            "px-3 py-1 rounded-full text-xs font-medium inline-flex items-center gap-1.5",
                            roleLabels[role].color
                          )}
                        >
                          {roleLabels[role].emoji} {roleLabels[role].label}
                          {role !== "owner" && (isOwner || !u.roles.includes("owner")) && (
                            <button
                              onClick={() => removeRole.mutate({ userId: u.id, role })}
                              className="ml-1 hover:text-destructive transition"
                              aria-label={`Remover papel ${roleLabels[role].label}`}
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {addRoleUserId === u.id ? (
                      <>
                        <Select value={selectedRole} onValueChange={(v) => setSelectedRole(v as AppRole)}>
                          <SelectTrigger className="w-40">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {(["admin", "caixa", "garcom", "cozinha", "bar"] as AppRole[])
                              .filter((r) => !u.roles.includes(r))
                              .map((r) => (
                                <SelectItem key={r} value={r}>
                                  {roleLabels[r].emoji} {roleLabels[r].label}
                                </SelectItem>
                              ))}
                          </SelectContent>
                        </Select>
                        <Button size="sm" onClick={() => addRole.mutate({ userId: u.id, role: selectedRole })} disabled={addRole.isPending}>
                          OK
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setAddRoleUserId(null)}>
                          ✕
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setAddRoleUserId(u.id);
                            const available = (["admin", "caixa", "garcom", "cozinha", "bar"] as AppRole[]).filter(
                              (r) => !u.roles.includes(r)
                            );
                            if (available.length > 0) setSelectedRole(available[0]);
                          }}
                          className="gap-1"
                        >
                          <UserPlus className="h-3.5 w-3.5" /> Papel
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => setEditUser({ id: u.id, name: u.full_name })}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        {u.id !== user?.id && (isOwner || !u.roles.includes("owner")) && (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="text-destructive hover:text-destructive"
                            onClick={() => setDeleteUser({ id: u.id, name: u.full_name })}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </motion.div>

      {editUser && (
        <EditUserDialog
          open={!!editUser}
          onOpenChange={(v) => !v && setEditUser(null)}
          userId={editUser.id}
          currentName={editUser.name}
        />
      )}
      {deleteUser && (
        <DeleteUserDialog
          open={!!deleteUser}
          onOpenChange={(v) => !v && setDeleteUser(null)}
          userId={deleteUser.id}
          userName={deleteUser.name}
        />
      )}
    </AppLayout>
  );
}
