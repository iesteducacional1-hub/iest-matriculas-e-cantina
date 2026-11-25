# IEST — Portal de Matrículas & Cantina Digital

Plataforma web Full Stack do **Instituto Educacional Santa Teresinha (IEST)** para gestão de matrículas online (incluindo integração do Contrato Oficial de Prestação de Serviços Educacionais — Ano Letivo de 2027), Cantina Digital com reserva atômica de estoque, pagamentos via Mercado Pago (Pix e Checkout Pro) e painéis operacionais por perfil.

## Tecnologias

- **Frontend:** React 19, Vite, TypeScript, Tailwind CSS v4, Lucide Icons, Motion
- **Backend:** Node.js, Express (`server.ts`)
- **Banco de Dados e Autenticação:** Supabase (`@supabase/supabase-js` — PostgreSQL + Auth)
- **Pagamentos:** Mercado Pago API (`/api/payments/*` e `/api/webhooks/mercadopago`)

## Configuração de Variáveis de Ambiente

Copie o arquivo `.env.example` para `.env` (nunca versione o arquivo `.env`):

```bash
cp .env.example .env
```

Preencha as variáveis no `.env`:

- `VITE_SUPABASE_URL`: URL do projeto Supabase
- `VITE_SUPABASE_ANON_KEY`: Chave pública `anon` do Supabase
- `MERCADOPAGO_ACCESS_TOKEN`: Token privado do Mercado Pago (usado somente no servidor)
- `MERCADOPAGO_PUBLIC_KEY`: Chave pública opcional do Mercado Pago
- `MERCADOPAGO_WEBHOOK_SECRET`: Segredo HMAC para validação de webhooks
- `APP_URL`: URL pública da aplicação (usada para `notification_url` HTTPS)
- `GEMINI_API_KEY`: Chave de API (se recursos server-side estiverem habilitados)

## Tabelas Utilizadas no Supabase

- `users`
- `grades`
- `products`
- `students`
- `enrollments`
- `orders`
- `stock_logs`
- `notifications`
- `operational_config`

## Scripts Disponíveis

```bash
# Instalar dependências
npm install

# Executar em desenvolvimento (Express + Vite middleware na porta 3000)
npm run dev

# Verificar tipagem TypeScript
npm run lint

# Executar testes unitários das regras de negócio
npx tsx --test src/utils/iestRules.test.ts

# Gerar build de produção
npm run build

# Iniciar servidor em produção
NODE_ENV=production npm start
```

## Preservação do Contrato Oficial 2027

O arquivo `public/assets/aistudio/CONTRATOS_-_2027__1__e40d838d.pdf` (15 páginas) é mantido integralmente sem modificações e exibido via visualizador no fluxo de matrícula, com conferência de integridade por hash SHA-256 (`e40d838dc225366d3fda70a40bd962a0c8a629ff9d34d82d1702d2eba6246e1a`).
