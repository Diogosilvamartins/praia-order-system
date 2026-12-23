import { z } from "zod";
export const waitlistSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome (pelo menos 2 letras).").max(100, "Nome muito longo."),
  phone: z.string().transform(v => v.replace(/\D/g, "")).refine(v => /^\d{10,15}$/.test(v), "Informe o telefone com DDD."),
  party_size: z.coerce.number().int("Informe uma quantidade inteira.").min(1, "Informe pelo menos 1 pessoa.").max(100, "Informe até 100 pessoas."),
});
export const waitlistStatusLabels: Record<string, string> = { waiting: "Aguardando", called: "Chamado", seated: "Atendido", cancelled: "Cancelado" };
export const waitlistTrackingSchema = z.object({
  name: z.string(), party_size: z.number(), status: z.enum(["waiting", "called", "seated", "cancelled"]),
  updated_at: z.string(), table_name: z.string().nullable().optional(), notified_at: z.string().nullable().optional(),
});
export function waitlistNotice(entry: z.infer<typeof waitlistTrackingSchema>) {
  if (entry.status === "called") return entry.table_name
    ? `A mesa ${entry.table_name} ficou disponível para seu grupo de ${entry.party_size} pessoa(s). Procure a equipe para ocupar a mesa.`
    : "A equipe chamou seu grupo. Procure a equipe para atendimento.";
  if (entry.status === "seated") return "Seu grupo foi atendido. Boa experiência!";
  if (entry.status === "cancelled") return "Sua espera foi cancelada. Procure a equipe se precisar de ajuda.";
  return "Você está aguardando. Quando uma mesa com lugares suficientes ficar livre, seu chamado aparecerá aqui.";
}
