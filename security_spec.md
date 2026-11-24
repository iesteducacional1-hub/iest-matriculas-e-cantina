# Security Specification — IEST Platform (Matrículas & Cantina Digital)

## 1. Data Invariants & Access Model (Supabase PostgreSQL RLS + LGPD)
1. **Default Deny (RLS)**: Todas as tabelas no Supabase PostgreSQL devem operar com Row Level Security (RLS) ativado e negação padrão.
2. **Authentication & Identity Integrity**: Escritas autenticadas exigem sessão válida do Supabase Auth (`auth.uid()`), com e-mail verificado para ações sensíveis e formalização contratual.
3. **PII Isolation (LGPD)**:
   - `users`: Apenas o próprio usuário (`auth.uid() = uid`) ou Direção/Admin autenticado podem ler ou atualizar dados pessoais (`cpf`, `phone`, `email`). Auto-cadastro força `role = 'responsavel'`.
   - `students`: Apenas o responsável vinculado (`guardianUid = auth.uid()`) ou equipe autorizada podem consultar registros dos alunos.
   - `enrollments`: Apenas o responsável titular (`guardianUid = auth.uid()`) ou Secretaria/Direção podem ler/listar solicitações de matrícula, termos contratuais 2027 e evidências de formalização. Cozinheiras não possuem acesso a dados de matrículas.
4. **Canteen Inventory & Orders Integrity**:
   - `products`: Leitura pública para exibição do cardápio diário; criação e ajuste de estoque restritos a Cozinheira ou Direção. Contadores (`reservedQty`, `soldQty`, `availableQty`) respeitam invariante `availableQty >= 0` com trava atômica no servidor (`/api/payments/create`).
   - `orders`: Criados pelo responsável autenticado (`guardianUid = auth.uid()`), visíveis ao titular e à Cozinha/Direção. Estados terminais (`entregue`, `cancelado`) bloqueiam mutações de preparo.
5. **Preservação do Contrato Oficial 2027**:
   - O documento oficial `/public/assets/aistudio/CONTRATOS_-_2027__1__e40d838d.pdf` (15 páginas) é imutável, verificado pelo hash SHA-256 `e40d838dc225366d3fda70a40bd962a0c8a629ff9d34d82d1702d2eba6246e1a`.
   - Escolhas contratuais, ciência de leitura, evidências de formalização e status da matrícula são armazenados em campos estruturados vinculados à tabela `enrollments` sem alterar o PDF original.
