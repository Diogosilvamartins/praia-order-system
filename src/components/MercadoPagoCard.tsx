import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Link2, Loader2, PlugZap, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { invokeMp } from "@/lib/mercadopago";

/** Conta Mercado Pago do estabelecimento (só o dono vê): conexão rápida, credenciais e liga/desliga do pagamento online. */
export function MercadoPagoCard({ tenantId }: { tenantId: string }) {
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [publicKey, setPublicKey] = useState("");
  const [accessToken, setAccessToken] = useState("");

  const { data: account, isLoading } = useQuery({
    queryKey: ["mercadopago-account", tenantId],
    queryFn: async () => {
      // O token de acesso nunca volta do banco
      const { data, error } = await supabase.from("mercadopago_accounts")
        .select("mp_user_id, public_key, is_connected, online_enabled, environment, connected_via")
        .eq("tenant_id", tenantId).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const { data: setup } = useQuery({
    queryKey: ["mercadopago-setup", tenantId],
    queryFn: () => invokeMp<{ oauth_available: boolean; redirect_uri?: string }>("mp-account", { action: "status", tenant_id: tenantId }),
  });

  useEffect(() => setPublicKey(account?.public_key ?? ""), [account?.public_key]);

  // Volta da autorização do Mercado Pago
  const result = params.get("mp");
  useEffect(() => {
    if (!result) return;
    if (result === "ok") toast.success("Conta Mercado Pago conectada!");
    else toast.error("Não foi possível conectar a conta Mercado Pago. Tente de novo.");
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete("mp");
      return next;
    }, { replace: true });
  }, [result, setParams]);

  const refresh = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ["mercadopago-account", tenantId] }),
    queryClient.invalidateQueries({ queryKey: ["mercadopago-online", tenantId] }),
  ]);
  const onError = (e: Error) => toast.error(e.message, { duration: 12000 });

  const connect = useMutation({
    mutationFn: () => invokeMp<{ environment: string }>("mp-account", {
      action: "connect_manual", tenant_id: tenantId, public_key: publicKey.trim(), access_token: accessToken.trim(),
    }),
    onSuccess: async ({ environment }) => {
      setAccessToken("");
      await refresh();
      if (environment === "sandbox") toast.warning("Conexão testada e salva, mas esta é uma conta de teste: ela não recebe dinheiro de verdade.", { duration: 12000 });
      else toast.success("Conexão testada e salva!");
    },
    onError,
  });
  const oauth = useMutation({
    mutationFn: () => invokeMp<{ url: string }>("mp-account", { action: "oauth_start", tenant_id: tenantId }),
    onSuccess: ({ url }) => {
      // A autorização do Mercado Pago não abre dentro de uma janela embutida
      (window.top ?? window).location.href = url;
    },
    onError,
  });
  const setOnline = useMutation({
    mutationFn: (enabled: boolean) => invokeMp("mp-account", { action: "set_online", tenant_id: tenantId, enabled }),
    onSuccess: async (_data, enabled) => {
      await refresh();
      toast.success(enabled ? "Pagamento online pelo Mercado Pago ligado!" : "Pagamento online pelo Mercado Pago desligado.");
    },
    onError,
  });
  const disconnect = useMutation({
    mutationFn: () => invokeMp("mp-account", { action: "disconnect", tenant_id: tenantId }),
    onSuccess: async () => {
      await refresh();
      toast.success("Conta Mercado Pago desconectada.");
    },
    onError,
  });

  const connected = !!account?.is_connected;
  const busy = connect.isPending || oauth.isPending || setOnline.isPending || disconnect.isPending;

  return (
    <section className="glass rounded-xl p-6 space-y-5">
      <div className="flex items-center gap-3">
        <div className="p-2.5 rounded-lg bg-primary/10"><Wallet className="h-5 w-5 text-primary" /></div>
        <div className="flex-1">
          <h2 className="font-semibold text-foreground">Recebimento Online via Mercado Pago</h2>
          <p className="text-sm text-muted-foreground">Pix com QR Code na tela e cartão, direto na sua conta Mercado Pago</p>
        </div>
        <Switch
          aria-label="Aceitar pagamento online pelo Mercado Pago"
          checked={!!account?.online_enabled}
          disabled={!connected || busy || isLoading}
          onCheckedChange={(on) => setOnline.mutate(on)}
        />
      </div>

      {connected && (
        <div className="rounded-xl border border-green-600/30 bg-green-100 text-green-900 dark:bg-green-900/30 dark:text-green-200 p-4 space-y-2">
          <p className="flex items-center gap-2 font-semibold">
            <CheckCircle2 className="h-5 w-5 shrink-0" /> Conta Conectada — Pagamentos caem direto na sua conta Mercado Pago
          </p>
          <p className="text-sm">
            Conta nº {account?.mp_user_id ?? "—"}
            {account?.environment === "sandbox" && " · conta de teste (não recebe dinheiro de verdade)"}
          </p>
          {!account?.online_enabled && <p className="text-sm">Ligue a chave acima para o cliente poder pagar pelo cardápio.</p>}
          <Button variant="outline" size="sm" onClick={() => disconnect.mutate()} disabled={busy}>Desconectar</Button>
        </div>
      )}

      <div className="space-y-2">
        <p className="text-sm font-medium text-foreground">Opção 1 — Conexão rápida (recomendado)</p>
        <Button onClick={() => oauth.mutate()} disabled={busy || !setup?.oauth_available} className="gap-2">
          {oauth.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
          Conectar Conta Mercado Pago
        </Button>
        <p className="text-xs text-muted-foreground">
          {setup && !setup.oauth_available
            ? "A conexão rápida ainda não foi ativada neste sistema. Por enquanto, use as credenciais abaixo."
            : "Você entra no Mercado Pago, autoriza e volta para esta tela já conectado."}
        </p>
        {setup?.redirect_uri && !setup.oauth_available && (
          <p className="text-xs text-muted-foreground break-all">
            Desenvolvedor: na sua aplicação do Mercado Pago, cadastre esta URL de redirecionamento: <span className="font-mono text-foreground select-all">{setup.redirect_uri}</span>
          </p>
        )}
      </div>

      <div className="space-y-3 border-t border-border pt-4">
        <p className="text-sm font-medium text-foreground">Opção 2 — Credenciais de produção</p>
        <div className="space-y-2">
          <Label htmlFor="mp-public-key">Public Key (opcional)</Label>
          <Input id="mp-public-key" value={publicKey} maxLength={300} autoComplete="off" placeholder="APP_USR-..." onChange={(e) => setPublicKey(e.target.value)} className="font-mono" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="mp-access-token">Access Token</Label>
          <Input
            id="mp-access-token" type="password" value={accessToken} maxLength={600} autoComplete="off"
            placeholder={connected ? "•••••••••••• (salvo — cole outro para trocar)" : "APP_USR-..."}
            onChange={(e) => setAccessToken(e.target.value)} className="font-mono"
          />
          <p className="text-xs text-muted-foreground">
            Ficam em Mercado Pago Developers → Suas integrações → Credenciais de produção. O Access Token fica guardado só no servidor.
          </p>
        </div>
        <Button variant="outline" onClick={() => connect.mutate()} disabled={busy || accessToken.trim().length < 10} className="gap-2">
          {connect.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <PlugZap className="h-4 w-4" />}
          Testar Conexão
        </Button>
        <p className="text-xs text-muted-foreground">Se o teste passar, a conta já fica salva e conectada.</p>
      </div>
    </section>
  );
}
