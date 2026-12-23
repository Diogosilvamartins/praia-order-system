import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CreditCard, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { usePlans } from "@/hooks/use-plan";
import { parseMonthlyPrice } from "../../supabase/functions/subscription/rules";

const toText = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");

/** Preço mensal de cada plano; só o desenvolvedor vê e altera. */
export function PlanPricesCard() {
  const { data, isLoading } = usePlans();
  const plans = data ?? [];
  const queryClient = useQueryClient();
  const [prices, setPrices] = useState<Record<string, string>>({});
  useEffect(() => {
    setPrices(Object.fromEntries((data ?? []).map((p) => [p.id, toText(p.price_cents)])));
  }, [data]);

  const save = useMutation({
    mutationFn: async () => {
      const cents = plans.map((p) => ({ id: p.id, value: parseMonthlyPrice(prices[p.id] ?? "") }));
      if (cents.some((c) => c.value === null)) throw new Error("Informe valores maiores que zero, com até duas casas decimais.");
      for (const c of cents) {
        const { data, error } = await supabase.from("plans").update({ price_cents: c.value! }).eq("id", c.id).select("id");
        if (error || !data?.length) throw new Error("Não foi possível salvar os preços dos planos.");
      }
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["plans"] }),
        queryClient.invalidateQueries({ queryKey: ["subscription-status"] }),
      ]);
      toast.success("Preços dos planos salvos!");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="glass rounded-xl p-6 max-w-lg space-y-5">
      <div className="flex items-center gap-3">
        <div className="p-2.5 rounded-lg bg-primary/10"><CreditCard className="h-5 w-5 text-primary" /></div>
        <div>
          <h2 className="font-semibold text-foreground">Preços dos planos</h2>
          <p className="text-sm text-muted-foreground">Só o desenvolvedor vê este cartão</p>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {plans.map((p) => (
          <div key={p.id}>
            <label htmlFor={`plan-price-${p.id}`} className="text-sm font-medium text-foreground">{p.name} (R$)</label>
            <input
              id={`plan-price-${p.id}`}
              type="text"
              inputMode="decimal"
              value={prices[p.id] ?? ""}
              onChange={(e) => setPrices((cur) => ({ ...cur, [p.id]: e.target.value }))}
              disabled={isLoading}
              className="w-full mt-1 px-4 py-2.5 rounded-xl bg-background border border-border text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 transition"
            />
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        Vale para os novos links Pix e as novas assinaturas com cartão. Não altera links já gerados nem assinaturas já contratadas.
      </p>
      <Button onClick={() => save.mutate()} disabled={save.isPending || isLoading} className="gap-2">
        <Save className="h-4 w-4" /> Salvar preços
      </Button>
    </div>
  );
}
