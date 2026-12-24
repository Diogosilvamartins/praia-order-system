# Roadmap

## Cozinha, bar e retirada pelo garçom
- [x] Perfis Cozinha e Bar com acesso restrito à própria operação.
- [x] Destino por produto: Cozinha, Bar ou Retirada pelo garçom, preservando a escolha individual ao editar a categoria.
- [x] Baixa automática de estoque pela ficha técnica (com histórico e estorno no cancelamento), entrada de compra, alerta de estoque mínimo e relatório "Lucratividade e CMV".
- [x] Ficha técnica e precificação (CMV, preço sugerido, lucro) no cadastro de produtos, com cadastro de insumos e custos.
- [x] Aba "Instagram e Divulgação": eventos e promoções, link de dados para o Meta Muse e publicação direta no Instagram.
- [ ] Publicação direta no Instagram com conta real — aguarda o ID e o token de uma conta Instagram Business para testar.
- [ ] Botão "Conectar com Instagram" (login pela Meta) — aguarda um aplicativo Meta do dono do sistema (App ID e chave secreta).
- [x] Gerador de descrição de produtos com IA para dono/gerente, com até 200 caracteres e edição antes de salvar.
- [x] Mensalidade do restaurante: R$ 199,90/mês, todos os meios de pagamento, na conta Stripe do desenvolvedor
- [x] Bloqueio automático após a segunda mensalidade atrasada (admin, garçom e cliente)
- [x] Tela "Assinatura" para o administrador do restaurante
- [x] Informar a chave do Stripe do desenvolvedor (PLATFORM_STRIPE_SECRET_KEY)
- [x] Pix pelo InfinitePay na mensalidade (cada Pix vale um mês) e na conta da mesa/pedidos
- [x] Ativar o Checkout Integrado na conta InfinitePay e fazer um Pix real de teste (confirmado pelo usuário)
- [ ] Voltar a mensalidade para R$ 199,90 depois do teste — aguarda o usuário terminar o teste; agora pode alterar em Configurações.

- [x] Campo de valor da mensalidade em Configurações, aplicado a novos pagamentos Pix e cartão.

- [x] Perfil "Desenvolvedor" nesta cópia: só ele altera o valor da mensalidade; administrador não cria nem remove o desenvolvedor.
- [ ] Painel do desenvolvedor dentro deste sistema: lista de estabelecimentos, pagamentos, bloquear/liberar.

## Sistema único (multi-tenant)
- [x] Banco: estabelecimentos, membros, `tenant_id` nos dados do negócio, isolamento para quem está logado, tabelas de pagamentos e avisos do Asaas.
- [ ] Telas e funções gravarem o estabelecimento explicitamente (hoje tudo cai no primeiro estabelecimento).
- [ ] Acesso do cliente (QR code, cardápio público) separado por estabelecimento.
- [ ] Configurações, perfis e papéis por estabelecimento (`app_settings`, `user_roles`).
- [ ] Cadastro de novo estabelecimento e do seu administrador.
- [ ] Assinatura por estabelecimento (hoje é uma só, em `platform_subscription`).
- [ ] Integração Asaas — aguarda a resposta sobre quais pagamentos ela substitui e a conexão da conta.
- [x] Mensalidade por estabelecimento, com 30 dias grátis para estabelecimento novo.
- [x] Cardápio público por estabelecimento (`/menu/endereco`).
- [ ] Cartão das vendas por estabelecimento: hoje todas caem na mesma conta Stripe (aguarda decisão do usuário sobre o Asaas).
- [x] Mercado Pago como único meio de Pix e cartão (mensalidade, cliente, garçom e caixa); InfinitePay e Stripe escondidos.
- [ ] Trocar a chave de teste do Mercado Pago pela de produção — aguarda o usuário reconectar a conta.

## Divisão da conta
- [x] Divisão persistente por consumo, transferência, produto compartilhado e igualmente, com valores exatos em centavos.
- [x] Pagamento individual pelo Mercado Pago sem quitar a parte dos outros; conferência por nome para o garçom.
- [x] Testes das divisões e da tela do cliente, sem cobranças reais.

- [x] Reunir os registros atuais da Micheline na Mesa 1 mantendo os acessos existentes.

## Relatório de garçons
- [x] Relatório de garçons no painel: ranking por pedidos atendidos, produtos, consumo, taxa prevista e recebida por garçom; identificação nos novos pedidos e divisão exata das cobranças, com testes e consulta autenticada.

## Cancelamento solicitado pelo cliente
- [x] Cliente solicita cancelamento antes da entrega; garçom confere motivo, itens e valor e autoriza ou recusa. Pedidos pagos/em pagamento são protegidos; telas e regras testadas sem cancelar pedidos reais.

## Lista de espera
- [x] Cadastro de nome, telefone e pessoas pelo cliente e pela equipe, acompanhamento em Mesas e QR/link público por estabelecimento; fluxo conferido no navegador.

## Ponto da carne
- [x] Escolha no carrinho do cliente, envio nas observações da cozinha e testes.

- [x] Marcação de produtos pela equipe para exibir o ponto somente nos itens escolhidos.
- [x] Aviso automático na página privada da espera ao liberar mesa com lugares suficientes, chamando o primeiro grupo compatível; testes de privacidade e capacidade.
- [x] Dinheiro na conta do cliente: solicitação ao garçom, valor recebido, troco e confirmação segura por ocupante, com testes.
- [x] Corrigir aviso da espera para mesas já livres no cadastro e após encerrar/cancelar um chamado; verificar o cadastro existente e testar.

## Conta por pessoa
- [x] Cliente vê só o próprio consumo; rateio de produtos e valores somente pelo garçom; sem nomes repetidos na mesa.
- [x] Garçom escolhe uma pessoa para pagar a conta inteira, com confirmação e proteção após iniciar pagamento.
