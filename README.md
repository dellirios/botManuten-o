# 🤖 StockFlow AI - Assistente de Manutenção

[![Node.js](https://img.shields.io/badge/Node.js-18.0+-green.svg)](https://nodejs.org/)
[![WhatsApp](https://img.shields.io/badge/WhatsApp-Web.js-25D366.svg)](https://wwebjs.dev/)
[![MySQL](https://img.shields.io/badge/MySQL-8.0+-blue.svg)](https://mysql.com/)
[![Google Sheets](https://img.shields.io/badge/Google-Sheets_API-34A853.svg)](https://developers.google.com/sheets/api)
[![Gemini AI](https://img.shields.io/badge/Google-Gemini_AI-4285F4.svg)](https://ai.google.dev/)

> **Sistema inteligente de gestão de manutenção via WhatsApp com IA integrada**

O StockFlow AI é uma solução completa para automação de processos de manutenção, integrando WhatsApp, banco de dados MySQL, Google Sheets e inteligência artificial Gemini para otimizar fluxos de trabalho e aumentar a produtividade da equipe.

---

## 📋 Índice

- [🚀 Funcionalidades](#-funcionalidades)
- [🏗️ Arquitetura](#️-arquitetura)
- [⚙️ Pré-requisitos](#️-pré-requisitos)
- [🔧 Instalação](#-instalação)
- [🌐 Configuração](#-configuração)
- [📱 Uso](#-uso)
- [🔄 Fluxos de Trabalho](#-fluxos-de-trabalho)
- [🗄️ Estrutura do Banco](#️-estrutura-do-banco)
- [📊 Integração Google Sheets](#-integração-google-sheets)
- [🤖 Inteligência Artificial](#-inteligência-artificial)
- [🧪 Testes](#-testes)
- [📚 API Reference](#-api-reference)
- [🔒 Segurança](#-segurança)
- [🚀 Deploy](#-deploy)
- [🤝 Contribuição](#-contribuição)
- [📄 Licença](#-licença)

---

## 🚀 Funcionalidades

### 🎯 **Core Features**
- ✅ **Gestão de Ordens de Serviço (OS)** via WhatsApp
- ✅ **Cadastro e gestão de clientes** com validação automática
- ✅ **Controle de usuários** com níveis de permissão
- ✅ **Integração bidirecional** com Google Sheets
- ✅ **IA Gemini** para classificação de urgência e geração de resumos
- ✅ **Cache inteligente** para alta performance
- ✅ **Logs estruturados** com Winston
- ✅ **Validação robusta** de dados com Joi

### 🔄 **Fluxos Automatizados**
1. **Abertura de OS**: Cliente solicita serviço → Sistema cria OS → Notifica equipe
2. **Execução de OS**: Técnico atualiza status → Registra materiais → Cliente recebe feedback
3. **Serviços sem OS**: Registro rápido de serviços avulsos
4. **Menu interativo**: Navegação intuitiva via WhatsApp

### 🧠 **Inteligência Artificial**
- **Classificação automática** de urgência (baixa, média, alta, crítica)
- **Geração de resumos** técnicos das OS
- **Correção de texto** automática
- **Análise de contexto** para melhor atendimento

---

## 🏗️ Arquitetura

```
┌─────────────────┐    ┌─────────────────┐    ┌─────────────────┐
│   WhatsApp      │    │   StockFlow     │    │   Integrações   │
│   Interface     │◄──►│   Core System   │◄──►│   Externas      │
└─────────────────┘    └─────────────────┘    └─────────────────┘
                              │
                              ▼
                    ┌─────────────────┐
                    │   Camada de     │
                    │   Persistência  │
                    └─────────────────┘
```

### 📁 **Estrutura de Diretórios**

```
src/
├── config/          # Configurações de APIs e conexões
│   ├── db.js        # Conexão MySQL com pool
│   ├── gemini.js    # Cliente Gemini AI
│   ├── sheets.js    # Google Sheets API
│   └── whatsapp.js  # WhatsApp Web.js
├── flows/           # Fluxos de conversação
│   ├── abrirOsFlow.js      # Abertura de OS
│   ├── executarOsFlow.js   # Execução de OS
│   ├── menuFlow.js         # Menu principal
│   └── servicoSemOsFlow.js # Serviços avulsos
├── handlers/        # Processadores de eventos
│   └── messageHandler.js  # Handler principal de mensagens
├── services/        # Lógica de negócio
│   ├── clienteService.js   # CRUD de clientes
│   ├── osService.js        # CRUD de OS
│   ├── usuarioService.js   # CRUD de usuários
│   ├── sheetsService.js    # Integração Sheets
│   ├── chatService.js      # Serviços de chat
│   └── cacheService.js     # Gerenciamento de cache
└── utils/           # Utilitários e helpers
    ├── cache.js     # Sistema de cache
    ├── constants.js # Constantes do sistema
    ├── dateTime.js  # Manipulação de datas
    ├── errorHandler.js # Tratamento de erros
    ├── logger.js    # Sistema de logs
    └── validators.js # Validadores de dados
```

---

## ⚙️ Pré-requisitos

### 🖥️ **Sistema**
- **Node.js** 18.0+ 
- **MySQL** 8.0+
- **npm** ou **yarn**

### 🔑 **APIs e Credenciais**
- **Google Cloud Project** com Sheets API habilitada
- **Gemini AI API Key** 
- **WhatsApp Business** (opcional, mas recomendado)

### 📱 **Dispositivo**
- Smartphone com WhatsApp para escaneamento do QR Code

---

## 🔧 Instalação

### 1️⃣ **Clone o Repositório**
```bash
git clone https://github.com/seu-usuario/stockflow-ai.git
cd stockflow-ai
```

### 2️⃣ **Instale as Dependências**
```bash
npm install
```

### 3️⃣ **Configure o Banco de Dados**
```sql
-- Crie o banco de dados
CREATE DATABASE stockflow_maintenance;

-- Execute os scripts de criação das tabelas
-- (consulte /docs/database-schema.sql)
```

### 4️⃣ **Configure as Variáveis de Ambiente**
```bash
cp .env.example .env
# Edite o arquivo .env com suas configurações
```

---

## 🌐 Configuração

### 📄 **Arquivo .env**

```env
# Banco de Dados MySQL
MYSQL_HOST=localhost
MYSQL_USER=root
MYSQL_PASSWORD=sua_senha
MYSQL_DATABASE=stockflow_maintenance
MYSQL_PORT=3306

# Google Gemini AI
GEMINI_API_KEY=sua_chave_gemini_api

# Google Sheets
GOOGLE_SPREADSHEET_ID=id_da_sua_planilha
GOOGLE_SERVICE_ACCOUNT_EMAIL=email_da_conta_servico
GOOGLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"

# WhatsApp
WHATSAPP_SESSION_NAME=stockflow-session

# Configurações da Aplicação
NODE_ENV=production
LOG_LEVEL=info
CACHE_TTL=3600

# Configurações de Performance
USUARIO_CACHE_TIMEOUT=900000
MAINTENANCE_CACHE_TIMEOUT=1800000
MAX_SEARCH_RESULTS=100
PHONE_COUNTRY_CODE=55
PHONE_AREA_CODE=11
```

### 🔐 **Google Service Account**

1. Acesse o [Google Cloud Console](https://console.cloud.google.com/)
2. Crie um novo projeto ou selecione um existente
3. Habilite a **Google Sheets API**
4. Crie uma **Service Account**
5. Baixe o arquivo JSON de credenciais
6. Extraia as informações para o `.env`

### 📊 **Google Sheets Setup**

1. Crie uma planilha no Google Sheets
2. Compartilhe com o email da Service Account
3. Copie o ID da planilha da URL
4. Configure no `.env`

---

## 📱 Uso

### 🚀 **Inicialização**

```bash
# Desenvolvimento
npm run dev

# Produção
npm start

# Com logs detalhados
LOG_LEVEL=debug npm start
```

### 📱 **Primeiro Acesso**

1. Execute o sistema
2. Escaneie o QR Code com WhatsApp
3. Aguarde a mensagem "✅ WhatsApp conectado e pronto"
4. Envie "Olá" para o bot para iniciar

### 👥 **Tipos de Usuário**

| Tipo | Permissão | Funcionalidades |
|------|-----------|----------------|
| **Cliente** | Básica | Abrir OS, consultar status |
| **Técnico** | Manutenção | Executar OS, registrar materiais |
| **Operador** | Intermediária | Gerenciar clientes, visualizar relatórios |
| **Admin** | Total | Todas as funcionalidades |

---

## 🔄 Fluxos de Trabalho

### 🎫 **1. Abertura de OS**

```mermaid
graph TD
    A[Cliente envia "Olá"] --> B[Menu Principal]
    B --> C[Seleciona "Abrir O.S."]
    C --> D[Informa problema]
    D --> E[IA classifica urgência]
    E --> F[OS criada no sistema]
    F --> G[Notificação para equipe]
    G --> H[Confirmação para cliente]
```

**Comandos:**
- `Olá` - Inicia o atendimento
- `1` - Abrir nova OS
- `cancelar` - Cancela operação atual

### 🔧 **2. Execução de OS**

```mermaid
graph TD
    A[Técnico acessa sistema] --> B[Busca OS por ID]
    B --> C[Atualiza status]
    C --> D[Registra materiais]
    D --> E[Adiciona observações]
    E --> F[Finaliza OS]
    F --> G[Cliente recebe notificação]
```

**Comandos:**
- `2` - Executar OS
- `#123` - Buscar OS por número
- `finalizar` - Finalizar OS

### ⚡ **3. Serviço sem OS**

```mermaid
graph TD
    A[Técnico seleciona opção] --> B[Informa cliente]
    B --> C[Descreve serviço]
    C --> D[Registra materiais]
    D --> E[Salva na planilha]
    E --> F[Confirmação]
```

---

## 🗄️ Estrutura do Banco

### 📋 **Tabelas Principais**

#### **usuarios**
```sql
CREATE TABLE usuarios (
    id INT PRIMARY KEY AUTO_INCREMENT,
    nome VARCHAR(255) NOT NULL,
    email VARCHAR(255) UNIQUE,
    telefone VARCHAR(20),
    celular VARCHAR(20),
    permissoes_id INT DEFAULT 4,
    ativo BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);
```

#### **clientes**
```sql
CREATE TABLE clientes (
    id INT PRIMARY KEY AUTO_INCREMENT,
    nome VARCHAR(255) NOT NULL,
    telefone VARCHAR(20) UNIQUE NOT NULL,
    email VARCHAR(255),
    endereco TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);
```

#### **ordens_servico**
```sql
CREATE TABLE ordens_servico (
    id VARCHAR(36) PRIMARY KEY,
    cliente_id INT NOT NULL,
    usuario_id INT,
    descricao_problema TEXT NOT NULL,
    status ENUM('aberta', 'em_andamento', 'finalizada', 'cancelada') DEFAULT 'aberta',
    prioridade ENUM('baixa', 'media', 'alta', 'critica') DEFAULT 'media',
    data_abertura TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    data_finalizacao TIMESTAMP NULL,
    servico_realizado TEXT,
    material_utilizado TEXT,
    observacoes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (cliente_id) REFERENCES clientes(id),
    FOREIGN KEY (usuario_id) REFERENCES usuarios(id)
);
```

---

## 📊 Integração Google Sheets

### 📈 **Estrutura da Planilha**

#### **Aba: OS_YYYY-MM**
| Coluna | Descrição | Exemplo |
|--------|-----------|---------|
| A | ID da OS | OS-2024-001 |
| B | Data/Hora | 15/01/2024 14:30 |
| C | Cliente | João Silva |
| D | Telefone | (11) 99999-9999 |
| E | Problema | Vazamento na torneira |
| F | Status | Em andamento |
| G | Prioridade | Alta |
| H | Técnico | Maria Santos |
| I | Serviço Realizado | Troca de vedação |
| J | Material | Anel de vedação |

#### **Aba: SERVICOS_YYYY-MM**
| Coluna | Descrição |
|--------|-----------|
| A | Data/Hora |
| B | Técnico |
| C | Cliente |
| D | Serviço |
| E | Material |

### 🔄 **Sincronização**

- **Tempo real**: Atualizações imediatas via API
- **Cache**: 15 minutos para consultas
- **Retry**: 3 tentativas com backoff exponencial
- **Rate limiting**: Respeita limites da API Google

---

## 🤖 Inteligência Artificial

### 🧠 **Gemini AI Integration**

#### **Classificação de Urgência**
```javascript
const urgencia = await classificarUrgencia(descricaoProblema);
// Retorna: 'baixa', 'media', 'alta', 'critica'
```

**Critérios:**
- **Crítica**: Vazamentos, falta de energia, emergências
- **Alta**: Problemas que afetam operação
- **Média**: Manutenção preventiva, reparos simples
- **Baixa**: Melhorias, ajustes menores

#### **Geração de Resumos**
```javascript
const resumo = await gerarResumo(dadosOS);
// Retorna resumo técnico estruturado
```

#### **Correção de Texto**
```javascript
const textoCorrigido = await corrigirTexto(texto, 'formal');
// Tipos: 'formal', 'tecnico', 'simples'
```

### ⚙️ **Configurações de IA**

```javascript
const geminiConfig = {
  model: 'gemini-1.5-flash',
  temperature: 0.3,
  maxTokens: 1000,
  safetySettings: [
    {
      category: 'HARM_CATEGORY_HARASSMENT',
      threshold: 'BLOCK_MEDIUM_AND_ABOVE'
    }
  ]
};
```

---

## 🧪 Testes

### 🔬 **Executar Testes**

```bash
# Todos os testes
npm test

# Com coverage
npm run test:coverage

# Watch mode
npm run test:watch

# Testes específicos
npm test -- --grep "osService"
```

### 📊 **Coverage Report**

```bash
# Gera relatório HTML
npm run test:coverage
open coverage/lcov-report/index.html
```

### 🧪 **Estrutura de Testes**

```
tests/
├── unit/
│   ├── services/
│   ├── utils/
│   └── config/
├── integration/
│   ├── database/
│   ├── apis/
│   └── flows/
└── e2e/
    └── whatsapp/
```

---

## 📚 API Reference

### 🔧 **Serviços Principais**

#### **osService**
```javascript
// Criar OS
const os = await osService.createOs({
  clienteId: 123,
  descricaoProblema: "Vazamento na torneira",
  usuarioId: 456
});

// Buscar OS
const os = await osService.getOsById("uuid-da-os");

// Atualizar OS
await osService.updateOs(osId, {
  status: "em_andamento",
  servicoRealizado: "Troca de vedação"
});

// Estatísticas
const stats = await osService.getOsStats();
```

#### **clienteService**
```javascript
// Criar cliente
const cliente = await clienteService.createCliente({
  nome: "João Silva",
  telefone: "11999999999",
  email: "joao@email.com"
});

// Buscar por telefone
const cliente = await clienteService.getClienteByTelefone("11999999999");

// Estatísticas
const stats = await clienteService.getClienteStats();
```

#### **usuarioService**
```javascript
// Buscar usuários de manutenção
const tecnicos = await usuarioService.getMaintenanceUsers();

// Buscar por telefone e permissão
const usuario = await usuarioService.getUsuarioByPhoneNumberAndPermission(
  "11999999999", 
  USER_PERMISSIONS.MAINTENANCE
);
```

### 🔄 **Cache System**

```javascript
// Configurar cache
const cache = caches.orders;

// Definir valor
await cache.set('key', data, ttl);

// Obter valor
const data = await cache.get('key');

// Invalidar
await cache.delete('key');
```

---

## 🔒 Segurança

### 🛡️ **Medidas Implementadas**

- ✅ **Validação de entrada** com Joi schemas
- ✅ **Sanitização** de dados de texto
- ✅ **Prepared statements** para SQL
- ✅ **Rate limiting** nas APIs
- ✅ **Logs de auditoria** para ações críticas
- ✅ **Controle de permissões** por usuário
- ✅ **Variáveis de ambiente** para credenciais
- ✅ **Hash de senhas** com bcrypt

### 🔐 **Boas Práticas**

```javascript
// ❌ Não faça
const query = `SELECT * FROM users WHERE id = ${userId}`;

// ✅ Faça
const [rows] = await query('SELECT * FROM users WHERE id = ?', [userId]);
```

### 🚨 **Monitoramento**

- **Logs estruturados** com Winston
- **Alertas** para falhas críticas
- **Métricas** de performance
- **Auditoria** de acessos

---

## 🚀 Deploy

### 🐳 **Docker (Recomendado)**

```dockerfile
FROM node:18-alpine

WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production

COPY . .
EXPOSE 3000

CMD ["npm", "start"]
```

```bash
# Build
docker build -t stockflow-ai .

# Run
docker run -d \
  --name stockflow-ai \
  --env-file .env \
  -p 3000:3000 \
  stockflow-ai
```

### ☁️ **Cloud Deploy**

#### **AWS EC2**
```bash
# Instalar Node.js
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs

# Deploy da aplicação
git clone https://github.com/seu-usuario/stockflow-ai.git
cd stockflow-ai
npm install --production
npm start
```

#### **PM2 (Process Manager)**
```bash
# Instalar PM2
npm install -g pm2

# Iniciar aplicação
pm2 start app.js --name "stockflow-ai"

# Configurar auto-start
pm2 startup
pm2 save
```

### 🔄 **CI/CD Pipeline**

```yaml
# .github/workflows/deploy.yml
name: Deploy StockFlow AI

on:
  push:
    branches: [main]

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
        with:
          node-version: '18'
      - run: npm ci
      - run: npm test
      - run: npm run lint
      - name: Deploy to production
        run: |
          # Seus comandos de deploy
```

---

## 🔧 Troubleshooting

### ❓ **Problemas Comuns**

#### **WhatsApp não conecta**
```bash
# Limpar cache de sessão
rm -rf .wwebjs_auth/
rm -rf .wwebjs_cache/

# Reiniciar aplicação
npm start
```

#### **Erro de conexão MySQL**
```bash
# Verificar conexão
mysql -h localhost -u root -p

# Verificar configurações
cat .env | grep MYSQL
```

#### **Google Sheets API Error**
```bash
# Verificar credenciais
node -e "console.log(process.env.GOOGLE_PRIVATE_KEY)"

# Testar conexão
npm run test -- --grep "sheets"
```

### 📋 **Logs de Debug**

```bash
# Logs detalhados
LOG_LEVEL=debug npm start

# Logs específicos
DEBUG=stockflow:* npm start

# Logs em arquivo
npm start > logs/app.log 2>&1
```

---

## 🤝 Contribuição

### 🔄 **Workflow de Contribuição**

1. **Fork** o repositório
2. **Crie** uma branch para sua feature (`git checkout -b feature/nova-funcionalidade`)
3. **Commit** suas mudanças (`git commit -m 'feat: adiciona nova funcionalidade'`)
4. **Push** para a branch (`git push origin feature/nova-funcionalidade`)
5. **Abra** um Pull Request

### 📝 **Padrões de Commit**

```bash
feat: nova funcionalidade
fix: correção de bug
docs: atualização de documentação
style: formatação de código
refactor: refatoração
test: adição de testes
chore: tarefas de manutenção
```

### 🧪 **Antes de Contribuir**

```bash
# Executar testes
npm test

# Verificar lint
npm run lint

# Verificar formatação
npm run format
```

---

## 📞 Suporte

### 🆘 **Canais de Suporte**

- 📧 **Email**: suporte@stockflow.com.br
- 💬 **WhatsApp**: (11) 99999-9999
- 🐛 **Issues**: [GitHub Issues](https://github.com/seu-usuario/stockflow-ai/issues)
- 📖 **Documentação**: [Wiki do Projeto](https://github.com/seu-usuario/stockflow-ai/wiki)

### 📊 **Status do Sistema**

- 🟢 **Operacional**: Todos os serviços funcionando
- 🟡 **Degradado**: Alguns serviços com lentidão
- 🔴 **Indisponível**: Sistema fora do ar

---

## 📄 Licença

Este projeto está licenciado sob a **Licença ISC** - veja o arquivo [LICENSE](LICENSE) para detalhes.

---

## 👨‍💻 Autor

**Danilo Guloni**
- 🌐 Website: [daniloguloni.com.br](https://daniloguloni.com.br)
- 📧 Email: danilo@stockflow.com.br
- 💼 LinkedIn: [linkedin.com/in/daniloguloni](https://linkedin.com/in/daniloguloni)
- 🐙 GitHub: [github.com/daniloguloni](https://github.com/daniloguloni)

---

## 🙏 Agradecimentos

- **WhatsApp Web.js** - Biblioteca para integração WhatsApp
- **Google AI** - Gemini API para inteligência artificial
- **Google Sheets API** - Integração com planilhas
- **MySQL** - Banco de dados robusto e confiável
- **Node.js Community** - Ecossistema incrível de packages

---

<div align="center">

**⭐ Se este projeto foi útil para você, considere dar uma estrela!**

[![GitHub stars](https://img.shields.io/github/stars/seu-usuario/stockflow-ai.svg?style=social&label=Star)](https://github.com/seu-usuario/stockflow-ai)

</div>