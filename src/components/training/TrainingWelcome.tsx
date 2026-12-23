import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useUserRoles } from "@/hooks/useUserRoles";
import { useTrainingPref } from "@/hooks/use-training-pref";
import { TrainingCenter } from "./TrainingCenter";

const SESSION_KEY = "training-welcome-shown";

/** Boas-vindas: abre o treinamento sozinho, uma vez por visita, para dono e gerente que não desligaram. */
export function TrainingWelcome() {
  const { isAdmin, isLoading: rolesLoading } = useUserRoles();
  const { showOnStart, isLoading } = useTrainingPref();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (rolesLoading || isLoading || !isAdmin) return;
    // Decide uma vez por visita, na chegada: religar a opção depois não abre o modal no meio do uso
    if (sessionStorage.getItem(SESSION_KEY)) return;
    sessionStorage.setItem(SESSION_KEY, "1");
    if (showOnStart && pathname !== "/ajuda") setOpen(true);
  }, [rolesLoading, isLoading, isAdmin, showOnStart, pathname]);

  if (!open) return null;
  return (
    <Dialog open onOpenChange={setOpen}>
      <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display">Bem-vindo! Veja como o sistema funciona</DialogTitle>
          <DialogDescription>
            Quatro apresentações curtas, de menos de um minuto cada. Você encontra tudo de novo em Ajuda e Treinamento, no menu lateral.
          </DialogDescription>
        </DialogHeader>
        <TrainingCenter onNavigate={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
