import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileKey, Loader2, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";
import { useTenant } from "@/hooks/useTenant";
import { FeatureGate } from "@/components/FeatureGate";
import { certificateDaysLeft, certificateStatus } from "@/lib/certificate";
import { functionErrorBody } from "@/lib/function-error";
import { cn } from "@/lib/utils";

const MAX_BYTES = 100 * 1024;

type Certificate = { configured: boolean; file_name?: string; subject_name?: string | null; valid_until?: string };

const statusLabel = {
  none: { text: "Não configurado", className: "bg-muted text-muted-foreground" },
  active: { text: "Ativo", className: "bg-green-600 text-white" },
  expired: { text: "Vencido", className: "bg-destructive text-destructive-foreground" },
} as const;

function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function CertificateForm() {
  const { tenantId } = useTenant();
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const { data: certificate, isLoading, isError } = useQuery({
    queryKey: ["certificate", tenantId],
    enabled: !!tenantId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_certificate_status", { _tenant_id: tenantId! });
      if (error) throw error;
      return data as Certificate;
    },
  });

  const status = certificateStatus(certificate?.valid_until);
  const daysLeft = certificateDaysLeft(certificate?.valid_until);

  const pickFile = (picked: File | null) => {
    if (picked && !/\.(pfx|p12)$/i.test(picked.name)) return toast.error("Envie um arquivo .pfx ou .p12");
    if (picked && picked.size > MAX_BYTES) return toast.error("O certificado deve ter até 100 KB");
    setFile(picked);
  };

  const save = async () => {
    if (!tenantId || !file) return toast.error("Selecione o arquivo do certificado");
    if (!password) return toast.error("Informe a senha do certificado");
    setBusy(true);
    try {
      const { error } = await supabase.functions.invoke("fiscal-certificate", {
        body: { action: "save", tenant_id: tenantId, file_name: file.name, file_base64: await toBase64(file), password },
      });
      if (error) {
        toast.error((await functionErrorBody(error))?.error ?? "Não foi possível salvar o certificado. Tente novamente.", { duration: 8000 });
        return;
      }
      setFile(null);
      setPassword("");
      if (fileInput.current) fileInput.current.value = "";
      await queryClient.invalidateQueries({ queryKey: ["certificate", tenantId] });
      toast.success("Certificado digital salvo!");
    } catch {
      toast.error("Não foi possível salvar o certificado. Tente novamente.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!tenantId) return;
    setBusy(true);
    try {
      const { error } = await supabase.functions.invoke("fiscal-certificate", { body: { action: "remove", tenant_id: tenantId } });
      if (error) throw error;
      await queryClient.invalidateQueries({ queryKey: ["certificate", tenantId] });
      toast.success("Certificado removido");
    } catch {
      toast.error("Não foi possível remover o certificado");
    } finally {
      setBusy(false);
      setConfirmRemove(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-border p-3 space-y-1">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <span className="text-sm font-medium text-foreground">Situação</span>
          {isLoading ? (
            <span className="text-xs text-muted-foreground">Carregando...</span>
          ) : isError ? (
            <span className="text-xs text-destructive">Não foi possível consultar</span>
          ) : (
            <Badge className={cn("border-transparent", statusLabel[status].className)}>{statusLabel[status].text}</Badge>
          )}
        </div>
        {certificate?.configured && certificate.valid_until && (
          <div className="flex items-end justify-between gap-3 flex-wrap">
            <div className="text-xs text-muted-foreground space-y-0.5 min-w-0">
              {certificate.subject_name && <p className="truncate">Titular: {certificate.subject_name}</p>}
              <p>Arquivo: {certificate.file_name}</p>
              <p className={cn(status === "expired" && "text-destructive font-medium")}>
                Validade: {new Date(certificate.valid_until).toLocaleDateString("pt-BR")}
                {status === "active" && daysLeft <= 30 && ` (vence em ${daysLeft} ${daysLeft === 1 ? "dia" : "dias"})`}
              </p>
            </div>
            <Button variant="ghost" size="sm" className="gap-1 text-destructive" disabled={busy} onClick={() => setConfirmRemove(true)}>
              <Trash2 className="h-4 w-4" /> Remover
            </Button>
          </div>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="certificate-file">{certificate?.configured ? "Trocar certificado (.pfx ou .p12)" : "Arquivo do certificado (.pfx ou .p12)"}</Label>
        <Input id="certificate-file" ref={fileInput} type="file" accept=".pfx,.p12,application/x-pkcs12" onChange={(e) => pickFile(e.target.files?.[0] ?? null)} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="certificate-password">Senha do certificado</Label>
        <Input id="certificate-password" type="password" autoComplete="new-password" value={password} maxLength={200}
          placeholder={certificate?.configured ? "Senha guardada com segurança" : ""} onChange={(e) => setPassword(e.target.value)} className="max-w-xs" />
        <p className="text-xs text-muted-foreground">A senha é conferida com o arquivo e guardada criptografada. Depois de salva, ela não aparece mais na tela.</p>
      </div>
      <Button onClick={save} disabled={busy || !file || !password} className="gap-2">
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
        {certificate?.configured ? "Substituir certificado" : "Salvar certificado"}
      </Button>

      <AlertDialog open={confirmRemove} onOpenChange={setConfirmRemove}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover o certificado digital?</AlertDialogTitle>
            <AlertDialogDescription>O arquivo e a senha guardados serão apagados. Você pode enviar o certificado de novo quando quiser.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); remove(); }} disabled={busy}>Remover</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** Certificado Digital A1 do estabelecimento (planos Profissional e Beach Club). */
export function CertificateSection() {
  return (
    <section className="border-t border-border pt-5 mt-2 space-y-4">
      <div className="flex items-center gap-2">
        <FileKey className="h-5 w-5 text-primary" />
        <h3 className="font-display font-semibold text-foreground">Certificado Digital A1 (NF-e / NFC-e)</h3>
      </div>
      <FeatureGate feature="fiscal"><CertificateForm /></FeatureGate>
    </section>
  );
}
