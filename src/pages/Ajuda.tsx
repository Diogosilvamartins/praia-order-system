import { AppLayout } from "@/components/AppLayout";
import { TrainingCenter } from "@/components/training/TrainingCenter";

export default function Ajuda() {
  return (
    <AppLayout>
      <div className="space-y-6 max-w-5xl">
        <div>
          <h1 className="text-3xl font-display font-bold text-foreground">Ajuda e Treinamento</h1>
          <p className="text-muted-foreground mt-1">Apresentações curtas e leves, feitas para funcionar mesmo com pouco sinal. Escolha um módulo e assista.</p>
        </div>
        <TrainingCenter />
      </div>
    </AppLayout>
  );
}
