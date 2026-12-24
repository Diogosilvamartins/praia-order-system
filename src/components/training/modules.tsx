import { ReactNode } from "react";
import { motion } from "framer-motion";
import {
  AlarmClock, Armchair, Bell, Calculator, CalendarClock, Check, ChefHat, Clock, CreditCard, ImagePlus, Instagram,
  Link2, Loader2, Package, Palette, PiggyBank, Plus, QrCode, Receipt, Send, ShoppingBag, Smartphone, Sparkles, Store,
  TrendingUp, TriangleAlert, Umbrella, UtensilsCrossed, type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

export interface TrainingScene {
  title: string;
  /** Narração da cena, em texto. */
  text: string;
  visual: ReactNode;
}

export interface TrainingModule {
  id: string;
  title: string;
  summary: string;
  icon: LucideIcon;
  /** Tela onde o dono pratica o que viu. */
  to: string;
  toLabel: string;
  scenes: TrainingScene[];
}

// ---------- Peças das cenas (simulações leves das telas, sem imagens nem vídeo) ----------

const appear = (delay = 0) => ({
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0 },
  transition: { delay, duration: 0.4 },
});

function Screen({ title, icon: Icon, children }: { title: string; icon: LucideIcon; children: ReactNode }) {
  return (
    <div className="w-full max-w-md rounded-xl border border-border bg-card shadow-sm overflow-hidden">
      <div className="flex items-center gap-2 px-3 py-2 border-b border-border bg-muted/60 text-xs font-medium text-muted-foreground">
        <Icon className="h-3.5 w-3.5" /> {title}
      </div>
      <div className="p-3 space-y-2">{children}</div>
    </div>
  );
}

function Phone({ children }: { children: ReactNode }) {
  return (
    <div className="w-44 rounded-[1.5rem] border-4 border-foreground/80 bg-card shadow-md overflow-hidden">
      <div className="mx-auto mt-1 h-1 w-10 rounded-full bg-foreground/30" />
      <div className="p-2.5 space-y-2 min-h-[11rem]">{children}</div>
    </div>
  );
}

function Row({ icon: Icon, label, value, delay = 0, highlight }: { icon: LucideIcon; label: string; value?: ReactNode; delay?: number; highlight?: boolean }) {
  return (
    <motion.div
      {...appear(delay)}
      className={cn("flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs", highlight ? "border-primary bg-primary/5" : "border-border bg-background")}
    >
      <Icon className="h-3.5 w-3.5 shrink-0 text-primary" />
      <span className="text-foreground">{label}</span>
      {value !== undefined && <span className="ml-auto font-medium text-foreground">{value}</span>}
    </motion.div>
  );
}

/** Botão sendo tocado: aparece e pulsa. */
function Tap({ children, delay = 0, icon: Icon }: { children: ReactNode; delay?: number; icon?: LucideIcon }) {
  return (
    <motion.div {...appear(delay)} className="relative w-fit">
      <motion.span
        className="absolute inset-0 rounded-lg bg-primary/30"
        animate={{ scale: [1, 1.25, 1], opacity: [0.6, 0, 0.6] }}
        transition={{ delay: delay + 0.5, duration: 1.4, repeat: Infinity }}
      />
      <span className="relative flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground">
        {Icon && <Icon className="h-3.5 w-3.5" />} {children}
      </span>
    </motion.div>
  );
}

/** Texto sendo digitado. */
function Typing({ text, delay = 0, className }: { text: string; delay?: number; className?: string }) {
  return (
    <motion.span
      className={cn("inline-block whitespace-nowrap", className)}
      initial={{ clipPath: "inset(0 100% 0 0)" }}
      animate={{ clipPath: "inset(0 0% 0 0)" }}
      transition={{ delay, duration: 1.6, ease: "linear" }}
    >
      {text}
    </motion.span>
  );
}

function Pill({ children, tone = "muted", delay = 0 }: { children: ReactNode; tone?: "muted" | "primary" | "accent"; delay?: number }) {
  const tones = { muted: "bg-muted text-muted-foreground", primary: "bg-primary text-primary-foreground", accent: "bg-accent text-accent-foreground" };
  return <motion.span {...appear(delay)} className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium", tones[tone])}>{children}</motion.span>;
}

function Arrow({ delay = 0 }: { delay?: number }) {
  return <motion.span {...appear(delay)} className="text-xl text-muted-foreground" aria-hidden>→</motion.span>;
}

const Stage = ({ children }: { children: ReactNode }) => <div className="flex flex-wrap items-center justify-center gap-4">{children}</div>;

// ---------- Módulos ----------

export const TRAINING_MODULES: TrainingModule[] = [
  {
    id: "perfil",
    title: "Primeiros Passos e Perfil da Barraca",
    summary: "Logo, banner, cor da marca, horário e pedido mínimo.",
    icon: Store,
    to: "/configuracoes",
    toLabel: "Configurações",
    scenes: [
      {
        title: "Comece pelo perfil",
        text: "Abra Configurações no menu lateral. No cartão Perfil do Estabelecimento você deixa o sistema com a cara da sua barraca.",
        visual: (
          <Screen title="Configurações → Perfil do Estabelecimento" icon={Store}>
            <div className="flex flex-wrap gap-1.5">
              <Pill tone="primary" delay={0.3}>Identidade</Pill>
              <Pill delay={0.6}>Fiscal e endereço</Pill>
              <Pill delay={0.9}>Operação</Pill>
              <Pill delay={1.2}>Pagamentos</Pill>
            </div>
            <Row icon={Store} label="Nome" value={<Typing text="Barraca do Sol" delay={1.6} />} delay={1.4} />
          </Screen>
        ),
      },
      {
        title: "Logo e banner",
        text: "Na aba Identidade, envie a logo e uma foto de capa. Elas aparecem no topo do cardápio que o cliente abre pelo QR Code.",
        visual: (
          <Screen title="Identidade" icon={ImagePlus}>
            <motion.div {...appear(0.3)} className="h-14 rounded-lg bg-gradient-to-r from-primary/70 to-accent/70 flex items-end p-1.5">
              <motion.div {...appear(1.2)} className="h-8 w-8 rounded-full bg-card border-2 border-card flex items-center justify-center">
                <Umbrella className="h-4 w-4 text-primary" />
              </motion.div>
            </motion.div>
            <div className="flex gap-2">
              <Tap delay={0.6} icon={ImagePlus}>Enviar banner</Tap>
              <Tap delay={1.4} icon={ImagePlus}>Enviar logo</Tap>
            </div>
          </Screen>
        ),
      },
      {
        title: "Cor da marca",
        text: "Escolha a cor principal da sua marca. Os botões do cardápio do cliente passam a usar essa cor.",
        visual: (
          <Screen title="Identidade → Cor principal" icon={Palette}>
            <div className="flex items-center gap-2">
              {["bg-primary", "bg-accent", "bg-foreground", "bg-destructive"].map((c, i) => (
                <motion.span key={c} {...appear(0.3 + i * 0.2)} className={cn("h-7 w-7 rounded-full", c, i === 1 && "ring-2 ring-offset-2 ring-accent ring-offset-card")} />
              ))}
            </div>
            <motion.div {...appear(1.6)} className="w-fit rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-foreground">Adicionar ao pedido</motion.div>
          </Screen>
        ),
      },
      {
        title: "Horário de funcionamento",
        text: "Na aba Operação, marque os dias e horários em que a barraca abre. Fora do horário, o cliente vê o aviso de fechado e não consegue pedir.",
        visual: (
          <Screen title="Operação → Horários" icon={Clock}>
            <Row icon={Clock} label="Sábado" value="09:00 – 18:00" delay={0.3} />
            <Row icon={Clock} label="Domingo" value="09:00 – 18:00" delay={0.7} />
            <Row icon={Clock} label="Segunda" value="Fechado" delay={1.1} />
            <Pill tone="primary" delay={1.8}><Check className="h-3 w-3" /> Aberto agora</Pill>
          </Screen>
        ),
      },
      {
        title: "Pedido mínimo, preparo e taxa",
        text: "Ainda em Operação, informe o pedido mínimo, o tempo médio de preparo e a taxa de serviço cobrada na conta da mesa.",
        visual: (
          <Screen title="Operação → Regras do pedido" icon={Receipt}>
            <Row icon={ShoppingBag} label="Pedido mínimo" value={<Typing text="R$ 30,00" delay={0.6} />} delay={0.3} highlight />
            <Row icon={AlarmClock} label="Tempo de preparo" value="25 min" delay={1.2} />
            <Row icon={Receipt} label="Taxa de serviço" value="10%" delay={1.8} />
          </Screen>
        ),
      },
      {
        title: "Pronto para receber clientes",
        text: "Salve e confira: o cardápio público já mostra sua logo, capa, cor e horário. Agora é só cadastrar os produtos.",
        visual: (
          <Stage>
            <Phone>
              <motion.div {...appear(0.3)} className="h-10 rounded-md bg-gradient-to-r from-primary/70 to-accent/70" />
              <motion.p {...appear(0.7)} className="text-xs font-semibold text-foreground">Barraca do Sol</motion.p>
              <Pill tone="primary" delay={1.1}>Aberto agora</Pill>
              <motion.div {...appear(1.5)} className="rounded-md bg-accent px-2 py-1 text-center text-[11px] font-medium text-accent-foreground">Ver cardápio</motion.div>
            </Phone>
          </Stage>
        ),
      },
    ],
  },
  {
    id: "cardapio-ia",
    title: "Cardápio Turbinado com Inteligência Artificial",
    summary: "Cadastre um prato e deixe a IA escrever a descrição.",
    icon: Sparkles,
    to: "/cardapio",
    toLabel: "Cardápio",
    scenes: [
      {
        title: "Novo item no cardápio",
        text: "Abra Cardápio no menu lateral e toque em Novo Item. As categorias você organiza no botão Categorias.",
        visual: (
          <Screen title="Cardápio" icon={UtensilsCrossed}>
            <Row icon={UtensilsCrossed} label="Caipirinha de Limão" value="R$ 18,00" delay={0.3} />
            <Row icon={UtensilsCrossed} label="Isca de Peixe" value="R$ 42,00" delay={0.6} />
            <Tap delay={1.2} icon={Plus}>Novo Item</Tap>
          </Screen>
        ),
      },
      {
        title: "Nome e categoria",
        text: "Digite o nome do prato e escolha a categoria. Só isso já basta para a IA entender o que você vende.",
        visual: (
          <Screen title="Novo Item" icon={Plus}>
            <Row icon={UtensilsCrossed} label="Nome" value={<Typing text="Moqueca de Camarão" delay={0.6} />} delay={0.3} highlight />
            <Row icon={ChefHat} label="Categoria" value="Pratos Principais" delay={2.4} />
          </Screen>
        ),
      },
      {
        title: "Gerar descrição com IA",
        text: "Toque em Gerar descrição com IA. Em poucos segundos aparece um texto curto e apetitoso, em português.",
        visual: (
          <Screen title="Novo Item → Descrição" icon={Sparkles}>
            <Tap delay={0.3} icon={Sparkles}>Gerar descrição com IA</Tap>
            <motion.div {...appear(1.8)} className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" /> Gerando uma descrição apetitosa...
            </motion.div>
          </Screen>
        ),
      },
      {
        title: "Edite do seu jeito",
        text: "O texto aparece no campo Descrição. Você pode editar ou gerar outra versão. Cada geração conta no limite mensal do seu plano.",
        visual: (
          <Screen title="Novo Item → Descrição" icon={Sparkles}>
            <motion.p {...appear(0.3)} className="rounded-lg border border-primary bg-primary/5 p-2 text-xs text-foreground">
              Camarões frescos cozidos no leite de coco com dendê, pimentões e coentro. Chega borbulhando à mesa.
            </motion.p>
            <Pill delay={1.6}>1 de 30 usos de IA neste mês</Pill>
          </Screen>
        ),
      },
      {
        title: "Preço, foto e salvar",
        text: "Informe o preço, envie uma foto do prato e toque em Criar. O item já aparece no cardápio do cliente.",
        visual: (
          <Screen title="Novo Item" icon={Plus}>
            <Row icon={Receipt} label="Preço de venda" value={<Typing text="R$ 89,00" delay={0.5} />} delay={0.3} />
            <Row icon={ImagePlus} label="Foto do prato" value="enviada" delay={1.6} />
            <Tap delay={2.4} icon={Check}>Criar</Tap>
          </Screen>
        ),
      },
    ],
  },
  {
    id: "atendimento",
    title: "Atendimento na Areia",
    summary: "QR Code, pedidos do cliente e chamado de garçom.",
    icon: QrCode,
    to: "/mesas",
    toLabel: "Mesas",
    scenes: [
      {
        title: "Um QR Code por mesa ou guarda-sol",
        text: "Em Mesas, cadastre cada mesa ou guarda-sol. Cada um tem o próprio QR Code para imprimir e deixar no lugar.",
        visual: (
          <Screen title="Mesas" icon={Armchair}>
            <div className="grid grid-cols-3 gap-2">
              {["Guarda-sol 1", "Guarda-sol 2", "Mesa 3"].map((name, i) => (
                <motion.div key={name} {...appear(0.3 + i * 0.4)} className="rounded-lg border border-border bg-background p-2 text-center">
                  <QrCode className="mx-auto h-7 w-7 text-foreground" />
                  <p className="mt-1 text-[10px] text-muted-foreground">{name}</p>
                </motion.div>
              ))}
            </div>
          </Screen>
        ),
      },
      {
        title: "O cliente escaneia",
        text: "O cliente aponta a câmera do celular para o QR Code. Não precisa baixar aplicativo: o cardápio abre no navegador.",
        visual: (
          <Stage>
            <motion.div {...appear(0.3)} className="rounded-xl border border-border bg-card p-3 text-center">
              <Umbrella className="mx-auto h-6 w-6 text-accent" />
              <QrCode className="mx-auto mt-1 h-10 w-10 text-foreground" />
            </motion.div>
            <Arrow delay={1} />
            <Phone>
              <motion.div {...appear(1.4)} className="flex flex-col items-center gap-1 pt-4">
                <Smartphone className="h-7 w-7 text-primary" />
                <p className="text-[11px] text-center text-muted-foreground">Abrindo o cardápio do Guarda-sol 1...</p>
              </motion.div>
            </Phone>
          </Stage>
        ),
      },
      {
        title: "O cliente escolhe",
        text: "Ele informa o nome, navega pelas categorias e adiciona os itens. Se a barraca estiver fechada, o cardápio avisa.",
        visual: (
          <Stage>
            <Phone>
              <Row icon={UtensilsCrossed} label="Moqueca" value="1x" delay={0.3} />
              <Row icon={UtensilsCrossed} label="Caipirinha" value="2x" delay={0.9} />
              <motion.p {...appear(1.6)} className="text-right text-xs font-semibold text-foreground">Total R$ 125,00</motion.p>
            </Phone>
          </Stage>
        ),
      },
      {
        title: "Pedido enviado",
        text: "Ao tocar em Enviar pedido, ele vai direto para a barraca. O cliente acompanha o andamento na mesma tela.",
        visual: (
          <Stage>
            <Phone>
              <div className="pt-3 flex flex-col items-center gap-2">
                <Tap delay={0.3} icon={Send}>Enviar pedido</Tap>
                <Pill tone="primary" delay={1.8}><Check className="h-3 w-3" /> Pedido recebido</Pill>
              </div>
            </Phone>
          </Stage>
        ),
      },
      {
        title: "Chega na cozinha na hora",
        text: "O pedido aparece nas telas Cozinha e Bar em poucos segundos, conforme o destino de cada produto. Itens de retirada aparecem identificados para o garçom.",
        visual: (
          <Screen title="Cozinha" icon={ChefHat}>
            <motion.div {...appear(0.3)} className="rounded-lg border border-accent bg-accent/10 p-2 text-xs">
              <p className="font-semibold text-foreground">Pedido #128 — Guarda-sol 1</p>
              <p className="text-muted-foreground">1x Moqueca de Camarão</p>
            </motion.div>
            <div className="flex items-center gap-1.5">
              <Pill tone="accent" delay={0.8}>Novo</Pill>
              <Arrow delay={1.4} />
              <Pill tone="primary" delay={1.8}>Preparando</Pill>
              <Arrow delay={2.4} />
              <Pill tone="primary" delay={2.8}>Pronto</Pill>
            </div>
          </Screen>
        ),
      },
      {
        title: "Chamar o garçom",
        text: "Pelo celular, o cliente toca em Chamar garçom. O aviso aparece na tela do garçom com o nome da mesa.",
        visual: (
          <Stage>
            <Phone>
              <div className="pt-4 flex justify-center"><Tap delay={0.3} icon={Bell}>Chamar garçom</Tap></div>
            </Phone>
            <Arrow delay={1.2} />
            <motion.div {...appear(1.6)} className="rounded-xl border border-accent bg-accent/10 p-3 text-xs">
              <p className="flex items-center gap-1.5 font-semibold text-foreground"><Bell className="h-3.5 w-3.5 text-accent" /> Guarda-sol 1 chamando</p>
              <p className="text-muted-foreground">Cliente: Marina</p>
            </motion.div>
          </Stage>
        ),
      },
      {
        title: "Fechar a conta",
        text: "Na hora de pagar, a conta soma os pedidos e a taxa de serviço. O pagamento pode ser em Pix, cartão ou no caixa, pelo PDV.",
        visual: (
          <Screen title="Conta da mesa" icon={Receipt}>
            <Row icon={ShoppingBag} label="Pedidos" value="R$ 125,00" delay={0.3} />
            <Row icon={Receipt} label="Taxa de serviço (10%)" value="R$ 12,50" delay={0.8} />
            <Row icon={CreditCard} label="Total" value="R$ 137,50" delay={1.3} highlight />
            <div className="flex gap-1.5"><Pill delay={1.9}>Pix</Pill><Pill delay={2.1}>Cartão</Pill><Pill delay={2.3}>Dinheiro</Pill></div>
          </Screen>
        ),
      },
    ],
  },
  {
    id: "lucro",
    title: "Lucro Real e Divulgação no Instagram",
    summary: "Insumos, CMV, estoque automático e postagens diárias.",
    icon: TrendingUp,
    to: "/estoque",
    toLabel: "Estoque",
    scenes: [
      {
        title: "Cadastre os insumos",
        text: "Em Estoque, cadastre cada insumo com a unidade, o custo e a quantidade que você tem. É a base de todo o cálculo.",
        visual: (
          <Screen title="Estoque" icon={Package}>
            <Row icon={Package} label="Camarão (kg)" value="R$ 60,00" delay={0.3} />
            <Row icon={Package} label="Leite de coco (L)" value="R$ 12,00" delay={0.8} />
            <Tap delay={1.5} icon={Plus}>Novo insumo</Tap>
          </Screen>
        ),
      },
      {
        title: "Ficha técnica do produto",
        text: "No cadastro do produto, em Custos e Precificação, informe quanto de cada insumo vai no prato. O custo é somado sozinho.",
        visual: (
          <Screen title="Moqueca de Camarão → Ficha técnica" icon={Calculator}>
            <Row icon={Package} label="Camarão — 0,4 kg" value="R$ 24,00" delay={0.3} />
            <Row icon={Package} label="Leite de coco — 0,2 L" value="R$ 2,40" delay={0.9} />
            <Row icon={Calculator} label="Custo do prato" value="R$ 26,40" delay={1.6} highlight />
          </Screen>
        ),
      },
      {
        title: "CMV e preço sugerido",
        text: "O sistema mostra o CMV, o lucro e a margem do prato, e sugere um preço para a meta que você definir. Um toque aplica.",
        visual: (
          <Screen title="Custos e Precificação" icon={PiggyBank}>
            <Row icon={PiggyBank} label="CMV real" value="29,7%" delay={0.3} />
            <Row icon={TrendingUp} label="Lucro por prato" value="R$ 62,60" delay={0.8} highlight />
            <Tap delay={1.5} icon={Check}>Aplicar Preço Sugerido</Tap>
          </Screen>
        ),
      },
      {
        title: "Baixa automática no estoque",
        text: "Quando o pedido entra em preparo, os insumos da ficha saem do estoque sozinhos. Se o pedido for cancelado, voltam.",
        visual: (
          <Screen title="Estoque" icon={Package}>
            <Row icon={ChefHat} label="Pedido #128 em preparo" delay={0.3} />
            <Row icon={Package} label="Camarão" value="10 kg → 9,6 kg" delay={1} highlight />
            <motion.div {...appear(1.9)} className="flex items-center gap-1.5 text-xs text-destructive">
              <TriangleAlert className="h-3.5 w-3.5" /> Leite de coco abaixo do estoque mínimo
            </motion.div>
          </Screen>
        ),
      },
      {
        title: "Relatório de lucratividade",
        text: "No Dashboard, Lucratividade e CMV mostra quanto cada produto vendeu, custou e lucrou no período que você escolher.",
        visual: (
          <Screen title="Dashboard → Lucratividade e CMV" icon={TrendingUp}>
            <Row icon={UtensilsCrossed} label="Moqueca de Camarão" value="lucro R$ 1.252,00" delay={0.3} />
            <Row icon={UtensilsCrossed} label="Caipirinha de Limão" value="lucro R$ 540,00" delay={0.8} />
            <Pill tone="primary" delay={1.5}>Mais lucro</Pill>
          </Screen>
        ),
      },
      {
        title: "Conecte o Instagram",
        text: "Em Configurações, na aba Instagram e Divulgação, conecte sua conta ou copie o link de dados para usar no Meta Muse.",
        visual: (
          <Screen title="Instagram e Divulgação" icon={Instagram}>
            <Row icon={Instagram} label="Conta do Instagram" value="conectada" delay={0.3} highlight />
            <Row icon={Link2} label="Link de dados para o Meta Muse" value="copiar" delay={1} />
            <Row icon={CalendarClock} label="Evento: Luau de sábado" delay={1.7} />
          </Screen>
        ),
      },
      {
        title: "Postagens todos os dias",
        text: "Ligue a postagem automática e escolha o horário. Todo dia o sistema publica um destaque do cardápio ou um evento, com legenda pronta.",
        visual: (
          <Screen title="Postagem automática diária" icon={CalendarClock}>
            <Row icon={Clock} label="Horário preferido" value="11:00" delay={0.3} />
            <Pill tone="primary" delay={0.9}><Check className="h-3 w-3" /> Postagem automática ligada</Pill>
            <motion.div {...appear(1.6)} className="rounded-lg border border-border bg-background p-2 text-xs">
              <p className="flex items-center gap-1.5 font-semibold text-foreground"><Instagram className="h-3.5 w-3.5 text-accent" /> Publicado hoje</p>
              <p className="text-muted-foreground">Moqueca de Camarão saindo quentinha na beira do mar.</p>
            </motion.div>
          </Screen>
        ),
      },
    ],
  },
];
