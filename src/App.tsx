import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider } from "@/hooks/useAuth";
import { TenantProvider } from "@/hooks/useTenant";
import Onboarding from "./pages/Onboarding";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import LandingPage from "./pages/LandingPage";
import Index from "./pages/Index";
import Cardapio from "./pages/Cardapio";
import Pedidos from "./pages/Pedidos";
import Balcao from "./pages/Balcao";
import Cozinha from "./pages/Cozinha";
import Entregas from "./pages/Entregas";
import MenuPublico from "./pages/MenuPublico";
import Configuracoes from "./pages/Configuracoes";
import PagamentosConfig from "./pages/PagamentosConfig";
import Rastreio from "./pages/Rastreio";
import Login from "./pages/Login";
import Usuarios from "./pages/Usuarios";
import PDV from "./pages/PDV";
import Mesas from "./pages/Mesas";
import ListaEspera from "./pages/ListaEspera";
import Garcom from "./pages/Garcom";
import MesaCliente from "./pages/MesaCliente";
import PagamentoSucesso from "./pages/PagamentoSucesso";
import PedidoConfirmado from "./pages/PedidoConfirmado";
import Estoque from "./pages/Estoque";
import Assinatura from "./pages/Assinatura";
import Ajuda from "./pages/Ajuda";
import { SubscriptionGate } from "@/components/SubscriptionGate";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
    <TenantProvider>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <SubscriptionGate>
          <Routes>
            {/* Public routes */}
            <Route path="/loja" element={<LandingPage />} />
            <Route path="/menu" element={<MenuPublico />} />
            <Route path="/menu/:slug" element={<MenuPublico />} />
            <Route path="/loja/:slug" element={<LandingPage />} />
            <Route path="/mesa/:tableId" element={<MesaCliente />} />
            <Route path="/espera/:slug" element={<ListaEspera />} />
            <Route path="/rastreio/:orderId" element={<Rastreio />} />
            <Route path="/pagamento-sucesso" element={<PagamentoSucesso />} />
            <Route path="/pedido-confirmado" element={<PedidoConfirmado />} />
            <Route path="/garcom" element={<ProtectedRoute><Garcom /></ProtectedRoute>} />
            <Route path="/login" element={<Login />} />
            <Route path="/onboarding" element={<Onboarding />} />

            {/* Protected admin routes */}
            <Route path="/" element={<ProtectedRoute><Index /></ProtectedRoute>} />
            <Route path="/cardapio" element={<ProtectedRoute><Cardapio /></ProtectedRoute>} />
            <Route path="/estoque" element={<ProtectedRoute><Estoque /></ProtectedRoute>} />
            <Route path="/pedidos" element={<ProtectedRoute><Pedidos /></ProtectedRoute>} />
            <Route path="/bar" element={<ProtectedRoute><Balcao /></ProtectedRoute>} />
            <Route path="/balcao" element={<ProtectedRoute><Balcao /></ProtectedRoute>} />
            <Route path="/cozinha" element={<ProtectedRoute><Cozinha /></ProtectedRoute>} />
            <Route path="/entregas" element={<ProtectedRoute><Entregas /></ProtectedRoute>} />
            <Route path="/configuracoes" element={<ProtectedRoute><Configuracoes /></ProtectedRoute>} />
            <Route path="/settings/payments" element={<ProtectedRoute><PagamentosConfig /></ProtectedRoute>} />
            <Route path="/usuarios" element={<ProtectedRoute><Usuarios /></ProtectedRoute>} />
            <Route path="/pdv" element={<ProtectedRoute><PDV /></ProtectedRoute>} />
            <Route path="/assinatura" element={<ProtectedRoute><Assinatura /></ProtectedRoute>} />
            <Route path="/mesas" element={<ProtectedRoute><Mesas /></ProtectedRoute>} />
            <Route path="/ajuda" element={<ProtectedRoute><Ajuda /></ProtectedRoute>} />

            <Route path="*" element={<NotFound />} />
          </Routes>
          </SubscriptionGate>
        </BrowserRouter>
      </TooltipProvider>
    </TenantProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;
