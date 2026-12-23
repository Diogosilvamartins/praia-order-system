import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { adminTenants } from "../_shared/tenant.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);

    // Verify caller is admin
    const authHeader = req.headers.get("Authorization")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? req.headers.get("apikey")!;
    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user: caller } } = await callerClient.auth.getUser();
    if (!caller) throw new Error("Não autenticado");

    const { data: callerRoles } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", caller.id)
      .in("role", ["admin", "owner"]);
    const callerIsOwner = (callerRoles ?? []).some((r) => r.role === "owner");
    // O desenvolvedor fica fora do alcance do administrador do restaurante
    const assertNotOwner = async (userId: string) => {
      if (callerIsOwner) return;
      const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId).eq("role", "owner");
      if (data && data.length > 0) throw new Error("Apenas o desenvolvedor pode alterar este usuário");
    };
    if (!callerRoles || callerRoles.length === 0) {
      throw new Error("Apenas administradores podem criar usuários");
    }
    // O administrador só alcança a equipe dos estabelecimentos em que é dono ou gerente
    const { ids: callerTenants } = await adminTenants(supabaseAdmin, caller.id);
    if (!callerIsOwner && callerTenants.length === 0) {
      throw new Error("Apenas o dono ou o gerente do estabelecimento pode gerenciar usuários");
    }
    const assertSameTenant = async (userId: string) => {
      if (callerIsOwner) return;
      const { data } = await supabaseAdmin.from("tenant_members").select("id")
        .eq("user_id", userId).in("tenant_id", callerTenants).limit(1);
      if (!data || data.length === 0) throw new Error("Este usuário não pertence ao seu estabelecimento");
    };

    const { action, ...payload } = await req.json();

    if (action === "create") {
      const { email, password, full_name, role } = payload;
      if (!email || !password || !full_name) throw new Error("Campos obrigatórios faltando");
      if (role && !["admin", "caixa", "garcom"].includes(role)) throw new Error("Perfil inválido");
      const tenantId: string | undefined = payload.tenant_id ?? callerTenants[0];
      if (!tenantId || typeof tenantId !== "string") throw new Error("Estabelecimento não informado");
      if (!callerIsOwner && !callerTenants.includes(tenantId)) throw new Error("Você não administra este estabelecimento");

      const { data: newUser, error: createErr } = await supabaseAdmin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name },
      });
      if (createErr) throw createErr;

      // O vínculo com o estabelecimento vem antes do perfil
      const tenantRole = role === "admin" ? "manager" : role === "caixa" ? "cashier" : "waiter";
      const { error: memberErr } = await supabaseAdmin.from("tenant_members")
        .insert({ tenant_id: tenantId, user_id: newUser.user.id, role: tenantRole });
      if (memberErr) {
        await supabaseAdmin.auth.admin.deleteUser(newUser.user.id);
        throw memberErr;
      }
      if (role) {
        await supabaseAdmin.from("user_roles").insert({ user_id: newUser.user.id, role });
      }

      return new Response(JSON.stringify({ user: newUser.user }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (action === "update") {
      const { user_id, full_name } = payload;
      if (!user_id) throw new Error("user_id obrigatório");
      await assertNotOwner(user_id);
      await assertSameTenant(user_id);

      if (full_name !== undefined) {
        await supabaseAdmin.from("profiles").update({ full_name }).eq("id", user_id);
        await supabaseAdmin.auth.admin.updateUserById(user_id, {
          user_metadata: { full_name },
        });
      }

      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (action === "delete") {
      const { user_id } = payload;
      if (!user_id) throw new Error("user_id obrigatório");
      if (user_id === caller.id) throw new Error("Não é possível excluir a si mesmo");
      await assertNotOwner(user_id);
      await assertSameTenant(user_id);

      if (!callerIsOwner) {
        // Sai dos estabelecimentos de quem pediu; a conta só é apagada se não restar nenhum outro
        await supabaseAdmin.from("tenant_members").delete().eq("user_id", user_id).in("tenant_id", callerTenants);
        const { data: rest } = await supabaseAdmin.from("tenant_members").select("id").eq("user_id", user_id).limit(1);
        if (rest && rest.length > 0) {
          return new Response(JSON.stringify({ success: true }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
      }

      const { error: delErr } = await supabaseAdmin.auth.admin.deleteUser(user_id);
      if (delErr) throw delErr;

      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    throw new Error("Ação inválida");
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
