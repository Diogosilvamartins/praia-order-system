// Certificado digital A1 do estabelecimento: confere arquivo e senha, guarda o arquivo em área privada
// e a senha criptografada. O navegador nunca lê de volta nem o arquivo nem a senha.
// deno-lint-ignore-file no-explicit-any
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3.23.8";
import forge from "npm:node-forge@1.3.1";
import { adminTenants } from "../_shared/tenant.ts";
import { encryptSecret } from "./crypto.ts";

const BUCKET = "tenant-certificates";
const MAX_BYTES = 100 * 1024;

const Body = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("save"),
    tenant_id: z.string().uuid(),
    file_name: z.string().trim().min(1).max(120).regex(/\.(pfx|p12)$/i, "Envie um arquivo .pfx ou .p12"),
    file_base64: z.string().min(100).max(Math.ceil(MAX_BYTES * 4 / 3) + 4).regex(/^[A-Za-z0-9+/]+=*$/, "Arquivo inválido"),
    password: z.string().min(1).max(200),
  }),
  z.object({ action: z.literal("remove"), tenant_id: z.string().uuid() }),
]);

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

/** Abre o .pfx com a senha e devolve titular e validade do certificado do estabelecimento. */
function readCertificate(base64: string, password: string) {
  const p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(forge.util.decode64(base64)), password);
  const oids = forge.pki.oids;
  const hasKey = [oids.pkcs8ShroudedKeyBag, oids.keyBag]
    .some((type) => (p12.getBags({ bagType: type })[type] ?? []).length > 0);
  if (!hasKey) throw new Error("no_key");
  const certs = (p12.getBags({ bagType: oids.certBag })[oids.certBag] ?? [])
    .map((bag: any) => bag.cert).filter(Boolean);
  if (!certs.length) throw new Error("no_cert");
  // O arquivo pode trazer a cadeia da autoridade certificadora: vale o certificado que não é de autoridade
  const isCa = (cert: any) => cert.getExtension("basicConstraints")?.cA === true;
  const own = certs.find((cert: any) => !isCa(cert))
    ?? certs.sort((a: any, b: any) => a.validity.notAfter.getTime() - b.validity.notAfter.getTime())[0];
  return {
    subject: String(own.subject.getField("CN")?.value ?? "").slice(0, 200) || null,
    validFrom: own.validity.notBefore as Date,
    validUntil: own.validity.notAfter as Date,
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método não permitido" }, 405);

  try {
    const parsed = Body.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return json({ error: "Confira o arquivo (.pfx ou .p12, até 100 KB) e a senha", fields: parsed.error.flatten().fieldErrors }, 400);
    const body = parsed.data;

    const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "Faça login para continuar" }, 401);
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    if (authError || !authData.user) return json({ error: "Sessão inválida" }, 401);

    const { isDev, ids } = await adminTenants(admin, authData.user.id);
    if (!isDev && !ids.includes(body.tenant_id)) {
      return json({ error: "Só o dono ou o gerente pode alterar o certificado digital" }, 403);
    }
    const path = `${body.tenant_id}/certificado.pfx`;

    if (body.action === "remove") {
      const { error: removeError } = await admin.storage.from(BUCKET).remove([path]);
      if (removeError) throw removeError;
      const { error } = await admin.from("tenant_certificates").delete().eq("tenant_id", body.tenant_id);
      if (error) throw error;
      return json({ configured: false });
    }

    const { data: inPlan } = await admin.rpc("tenant_has_feature", { _tenant_id: body.tenant_id, _feature: "fiscal" });
    if (!inPlan) {
      return json({ code: "plan_required", error: "O certificado digital faz parte dos planos Profissional e Beach Club." }, 403);
    }

    let cert: ReturnType<typeof readCertificate>;
    try {
      cert = readCertificate(body.file_base64, body.password);
    } catch {
      return json({ code: "invalid_certificate", error: "Não foi possível abrir o certificado. Confira se a senha está correta e se o arquivo é um certificado A1 (.pfx ou .p12)." }, 422);
    }

    const bytes = Uint8Array.from(atob(body.file_base64), (c) => c.charCodeAt(0));
    const { error: uploadError } = await admin.storage.from(BUCKET)
      .upload(path, bytes, { contentType: "application/x-pkcs12", upsert: true });
    if (uploadError) throw uploadError;

    const { error } = await admin.from("tenant_certificates").upsert({
      tenant_id: body.tenant_id,
      file_path: path,
      file_name: body.file_name,
      password_encrypted: await encryptSecret(body.password),
      subject_name: cert.subject,
      valid_from: cert.validFrom.toISOString(),
      valid_until: cert.validUntil.toISOString(),
      uploaded_by: authData.user.id,
    });
    if (error) throw error;

    return json({ configured: true, file_name: body.file_name, subject_name: cert.subject, valid_until: cert.validUntil.toISOString() });
  } catch (error) {
    console.error("fiscal-certificate", error instanceof Error ? error.message : "erro");
    return json({ error: "Não foi possível salvar o certificado. Tente novamente." }, 500);
  }
});
