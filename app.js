// app.js – StockFlow AI Assistente de Manutenção v3.2
// Ponto de entrada modularizado
// © 2025 StockFlow – Danilo Guloni

// ---------------------------- IMPORTAÇÕES & CONFIG ---------------------------- //
// Carrega variáveis de ambiente primeiro
require('dotenv').config();
const dbManager = require('./src/config/db');
const whatsappManager = require('./src/config/whatsapp');
const { handleMessage } = require('./src/handlers/messageHandler');
const sheetsService = require('./src/config/sheets');
const { getMaintenanceUsers } = require('./src/services/usuarioService');
const { logger } = require('./src/utils/logger');

async function initializeApp() {
    const startTime = Date.now();
    console.log('🚀 [APP] ========== INICIANDO STOCKFLOW AI ==========');
    console.log(`🚀 [APP] Timestamp: ${new Date().toISOString()}`);
    console.log('🚀 [APP] StockFlow AI Assistente de Manutenção v3.2');
    console.log('🚀 [APP] © 2025 StockFlow – Danilo Guloni');
    logger.info('App initialization started');
    
    try {
        // Conecta ao banco de dados primeiro
        if (process.env.SKIP_DATABASE === 'true') {
            console.log('⚠️ [APP] → Pulando conexão com banco (modo desenvolvimento)...');
            logger.warn('Skipping database connection (development mode)');
        } else {
            console.log('🗄️ [APP] → Conectando ao banco de dados...');
            logger.info('Connecting to database...');
            await dbManager.healthCheck();
            console.log('🗄️ [APP] ✅ Banco de dados conectado com sucesso!');
            logger.info('Database connected successfully');
        }

        // O Google Sheets será inicializado automaticamente quando necessário
        console.log('📊 [APP] ✅ Google Sheets configurado para inicialização sob demanda!');
        logger.info('Google Sheets configured for on-demand initialization');

        // Configura handler de mensagens ANTES da inicialização
        console.log('🔧 [APP] → Configurando handler de mensagens...');
        logger.info('Configuring message handler...');
        
        // Define o handler ANTES de qualquer inicialização
        const messageHandler = async (msg) => {
            try {
                const chat = await msg.getChat();
                const chatName = chat.name || chat.id.user;
                const messageText = msg.body.trim();
                
                logger.info(`WhatsApp message received from ${chatName} (${msg.from}): ${messageText.substring(0, 100)}`);
                console.log(`📱 [APP] Mensagem recebida de ${chatName}: "${messageText.substring(0, 50)}${messageText.length > 50 ? '...' : ''}"`);
                
                await handleMessage(msg, whatsappManager.getClient());
            } catch (error) {
                logger.error('Error handling WhatsApp message:', error.message);
                console.error('📱 [APP] ❌ Erro ao processar mensagem:', error.message);
            }
        };
        
        // Configura o handler ANTES da inicialização
        whatsappManager.setMessageHandler(messageHandler);
        console.log('🔧 [APP] ✅ Handler de mensagens configurado!');
        logger.info('Message handler configured successfully');

        // Aguarda um momento para garantir que o handler foi configurado
        await new Promise(resolve => setTimeout(resolve, 100));

        // Inicializa o WhatsApp (aguarda para garantir sequência correta)
        console.log('📱 [APP] → Inicializando cliente WhatsApp...');
        logger.info('Initializing WhatsApp client...');
        await whatsappManager.init(); // Aguarda inicialização para garantir sequência
        console.log('📱 [APP] ✅ WhatsApp inicializado com sucesso!');

        // Carrega usuários de manutenção em cache APÓS WhatsApp
        console.log('👥 [APP] → Carregando usuários de manutenção no cache...');
        try {
            logger.info('Loading maintenance users into cache...');
            const users = await getMaintenanceUsers();
            console.log(`👥 [APP] ✅ ${users.length} usuários de manutenção carregados no cache!`);
            logger.info('Maintenance users loaded successfully');
        } catch (error) {
            console.error('👥 [APP] ❌ Erro ao carregar usuários:', error.message);
            logger.error('Error loading maintenance users:', error.message);
        }

        const initTime = Date.now() - startTime;
        console.log('🎉 [APP] ========== INICIALIZAÇÃO CONCLUÍDA ==========');
        console.log(`⏱️ [APP] Tempo total de inicialização: ${initTime}ms`);
        console.log('🤖 [APP] StockFlow AI está pronto para receber mensagens!');
        logger.info(`App initialization completed successfully in ${initTime}ms`);

    } catch (error) {
        const initTime = Date.now() - startTime;
        console.error('💥 [APP] ========== ERRO FATAL NA INICIALIZAÇÃO ==========');
        console.error(`💥 [APP] Tempo até erro: ${initTime}ms`);
        console.error('💥 [APP] Erro:', error.message);
        console.error('💥 [APP] Stack trace:', error.stack);
        logger.error('FATAL ERROR during app initialization:', error.message);
        process.exit(1);
    }
}

// Graceful shutdown
process.on('SIGINT', async () => {
    console.log('🛑 [APP] ========== SHUTDOWN GRACEFUL (SIGINT) ==========');
    console.log(`🛑 [APP] Timestamp: ${new Date().toISOString()}`);
    console.log('🛑 [APP] Recebido SIGINT, encerrando aplicação...');
    logger.info('Received SIGINT, shutting down gracefully...');
    process.exit(0);
});

process.on('SIGTERM', async () => {
    console.log('🛑 [APP] ========== SHUTDOWN GRACEFUL (SIGTERM) ==========');
    console.log(`🛑 [APP] Timestamp: ${new Date().toISOString()}`);
    console.log('🛑 [APP] Recebido SIGTERM, encerrando aplicação...');
    logger.info('Received SIGTERM, shutting down gracefully...');
    process.exit(0);
});

// Captura erros não tratados
process.on('uncaughtException', (error) => {
    console.error('💥 [APP] ========== ERRO NÃO TRATADO ==========');
    console.error(`💥 [APP] Timestamp: ${new Date().toISOString()}`);
    console.error('💥 [APP] Uncaught Exception:', error.message);
    console.error('💥 [APP] Stack trace:', error.stack);
    logger.error('Uncaught Exception:', error.message);
    process.exit(1);
});

// Handler de unhandledRejection removido - agora tratado no logger.js

// Inicia o aplicativo
console.log('🔥 [APP] Iniciando aplicativo...');
initializeApp();
