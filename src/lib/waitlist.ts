import { z } from "zod";
export const waitlistSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome (pelo menos 2 letras).").max(100, "Nome muito longo."),
  phone: z.string().transform(v => v.replace(/\D/g, "")).refine(v => /^\d{10,15}$/.test(v), "Informe o telefone com DDD."),
  party_size: z.coerce.number().int("Informe uma quantidade inteira.").min(1, "Informe pelo menos 1 pessoa.").max(100, "Informe até 100 pessoas."),
});
export const waitlistStatusLabels: Record<string, string> = { waiting: "Aguardando", called: "Chamado", seated: "Atendido", cancelled: "Cancelado" };
