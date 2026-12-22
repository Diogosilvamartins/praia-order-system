# Roadmap
- [x] Mensalidade do restaurante: R$ 199,90/mês, todos os meios de pagamento, na conta Stripe do desenvolvedor
- [x] Bloqueio automático após a segunda mensalidade atrasada (admin, garçom e cliente)
- [x] Tela "Assinatura" para o administrador do restaurante
- [x] Informar a chave do Stripe do desenvolvedor (PLATFORM_STRIPE_SECRET_KEY)
- [x] Pix pelo InfinitePay na mensalidade (cada Pix vale um mês) e na conta da mesa/pedidos
- [x] Ativar o Checkout Integrado na conta InfinitePay e fazer um Pix real de teste (confirmado pelo usuário)
- [ ] Voltar a mensalidade para R$ 199,90 depois do teste — aguarda o usuário terminar o teste; agora pode alterar em Configurações.

- [x] Campo de valor da mensalidade em Configurações, aplicado a novos pagamentos Pix e cartão.

- [x] Perfil "Desenvolvedor" nesta cópia: só ele altera o valor da mensalidade; administrador não cria nem remove o desenvolvedor.
- [ ] Painel central do desenvolvedor (projeto separado): lista de clientes, pagamentos, bloquear/liberar. Aguarda o novo projeto.
