/**
 * @fileoverview Configuração otimizada do WhatsApp Web
 * @description Cliente WhatsApp com reconexão automática, rate limiting e gestão de sessão
 * @author Danilo Guloni
 * @version 2.0.0
 */

const { Client, LocalAuth, MessageMedia } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const path = require('path');
const fs = require('fs').promises;
const { logger, logWhatsAppMessage, logError } = require('../utils/logger');
const { ExternalAPIError, retryWithBackoff } = require('../utils/errorHandler');
const { validateData, phoneSchema } = require('../utils/validators');

/**
 * Configuração do WhatsApp
 */
const whatsappConfig = {
  sessionPath: path.join(__dirname, '../../.wwebjs_auth'),
  maxRetries: parseInt(process.env.WHATSAPP_MAX_RETRIES) || 3,
  reconnectDelay: parseInt(process.env.WHATSAPP_RECONNECT_DELAY) || 5000,
  messageDelay: parseInt(process.env.WHATSAPP_MESSAGE_DELAY) || 2000,
  maxMessagesPerMinute: parseInt(process.env.WHATSAPP_RATE_LIMIT) || 20,
  qrCodeTimeout: parseInt(process.env.WHATSAPP_QR_TIMEOUT) || 60000,
  puppeteerOptions: {
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-accelerated-2d-canvas',
      '--no-first-run',
      '--no-zygote',
      '--single-process',
      '--disable-gpu',
    ],
  },
};

/**
 * Classe para gerenciamento do WhatsApp Web
 */
class WhatsAppManager {
  constructor() {
    this.client = null;
    this.isReady = false;
    this.isConnecting = false;
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = 5;
    this.messageQueue = [];
    this.lastMessageTime = 0;
    this.messagesThisMinute = 0;
    this.minuteStartTime = Date.now();
    this.qrCodeGenerated = false;
    
    // Não inicializa automaticamente - aguarda configuração do handler
    logger.info('WhatsAppManager instance created - waiting for handler configuration');
  }

  /**
   * Inicializa o cliente WhatsApp
   */
  async init() {
    return new Promise(async (resolve, reject) => {
      try {
        if (this.isConnecting) {
          logger.warn('WhatsApp client already connecting');
          resolve();
          return;
        }

        this.isConnecting = true;
        this.qrCodeGenerated = false;

        // Armazena resolve/reject para uso nos event handlers
        this._initResolve = resolve;
        this._initReject = reject;

        // Não limpa sessão automaticamente - preserva autenticação

        this.client = new Client({
          authStrategy: new LocalAuth({
            clientId: 'stockflow-bot',
            dataPath: whatsappConfig.sessionPath,
          }),
          puppeteer: {
            ...whatsappConfig.puppeteerOptions,
            args: [
              ...whatsappConfig.puppeteerOptions.args,
              '--disable-web-security',
              '--disable-features=VizDisplayCompositor',
              '--disable-background-timer-throttling',
              '--disable-backgrounding-occluded-windows',
              '--disable-renderer-backgrounding',
            ],
          },
          qrMaxRetries: 3,
          takeoverOnConflict: true,
          takeoverTimeoutMs: 0,
        });

        this.setupEventHandlers();
        
        // Configura o listener de mensagens imediatamente se já há um handler
        if (this.messageHandler) {
          this.setupMessageListener();
          logger.info('Message handler configured immediately after client creation');
        }
        
        logger.info('Initializing WhatsApp client...');
        this.client.initialize(); // Não aguarda - inicialização é assíncrona

      } catch (error) {
        this.isConnecting = false;
        logError(error, { context: 'WhatsApp initialization' });
        reject(new ExternalAPIError('Falha ao inicializar cliente WhatsApp', 'WhatsApp'));
      }
    });
  }

  /**
   * Configura os event handlers do cliente
   */
  setupEventHandlers() {
    // QR Code
    this.client.on('qr', (qr) => {
      if (!this.qrCodeGenerated) {
        logger.info('QR Code generated for WhatsApp authentication');
        console.log('\n🔗 QR Code para autenticação do WhatsApp:');
        qrcode.generate(qr, { small: true });
        console.log('\n📱 Escaneie o código QR acima com seu WhatsApp\n');
        this.qrCodeGenerated = true;

        // Timeout para QR Code
        setTimeout(() => {
          if (!this.isReady) {
            logger.warn('QR Code timeout - reinitializing...');
            this.reinitialize();
          }
        }, whatsappConfig.qrCodeTimeout);
      }
    });

    // Cliente pronto
    this.client.on('ready', () => {
      this.isReady = true;
      this.isConnecting = false;
      this.reconnectAttempts = 0;
      this.qrCodeGenerated = false;
      
      logger.info('WhatsApp client ready and connected');
      console.log('✅ WhatsApp conectado com sucesso!');
      
      // Debug: verifica estado do handler
      logger.info('Ready event - checking message handler', {
        hasHandler: !!this.messageHandler,
        handlerType: typeof this.messageHandler
      });
      console.log(`🔍 [WHATSAPP] Estado do handler: ${!!this.messageHandler ? 'CONFIGURADO' : 'NÃO CONFIGURADO'}`);
      
      // Configura listener de mensagens se handler já foi definido
      if (this.messageHandler) {
        logger.info('Setting up message listener with existing handler');
        console.log('🔧 [WHATSAPP] Configurando listener com handler existente');
        this.setupMessageListener();
        logger.info('Message listener configured successfully on ready event');
        console.log('🔧 [WHATSAPP] ✅ Listener configurado no evento ready');
      } else {
        logger.warn('WhatsApp ready but no message handler configured yet');
        console.log('⚠️ [WHATSAPP] Cliente pronto mas nenhum handler configurado ainda');
      }
      
      // Processa fila de mensagens pendentes
      this.processMessageQueue();
      
      // Resolve a Promise de inicialização se existir
      if (this._initResolve) {
        logger.info('WhatsApp initialization completed successfully');
        this._initResolve();
        this._initResolve = null;
        this._initReject = null;
      }
    });

    // Autenticação bem-sucedida
    this.client.on('authenticated', () => {
      logger.info('WhatsApp authenticated successfully');
    });

    // Falha na autenticação
    this.client.on('auth_failure', (msg) => {
      this.isConnecting = false;
      this.isReady = false;
      
      const error = new Error(`WhatsApp auth failure: ${msg}`);
      logError(error, { 
        context: 'WhatsApp authentication' 
      });
      
      console.log('❌ Falha na autenticação do WhatsApp');
      
      // Rejeita a Promise de inicialização se existir
      if (this._initReject) {
        logger.error('WhatsApp initialization failed:', error.message);
        this._initReject(error);
        this._initResolve = null;
        this._initReject = null;
      }
      
      // Tenta limpar sessão e reconectar
      setTimeout(() => {
        this.cleanCorruptedSession(true).then(() => {
          this.scheduleReconnect();
        });
      }, 5000);
    });

    // Desconexão
    this.client.on('disconnected', (reason) => {
      this.isReady = false;
      this.isConnecting = false;
      
      logger.warn('WhatsApp disconnected', { reason });
      console.log(`⚠️ WhatsApp desconectado: ${reason}`);
      
      this.scheduleReconnect();
    });

    // Erro de loading
    this.client.on('loading_screen', (percent, message) => {
      logger.debug('WhatsApp loading', { percent, message });
    });

    // Listener de mensagens será configurado quando o handler for definido
  }

  /**
   * Agenda reconexão com backoff exponencial
   */
  scheduleReconnect() {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      logger.error('Max reconnection attempts reached for WhatsApp');
      console.log('❌ Máximo de tentativas de reconexão atingido');
      return;
    }

    const delay = Math.min(
      whatsappConfig.reconnectDelay * Math.pow(2, this.reconnectAttempts),
      60000 // Máximo 1 minuto
    );

    this.reconnectAttempts++;
    
    logger.info(`Scheduling WhatsApp reconnection in ${delay}ms (attempt ${this.reconnectAttempts})`);
    console.log(`🔄 Tentando reconectar em ${delay / 1000}s (tentativa ${this.reconnectAttempts})`);

    setTimeout(() => {
      this.reinitialize();
    }, delay);
  }

  /**
   * Limpa sessão corrompida apenas quando necessário
   */
  async cleanCorruptedSession(force = false) {
    try {
      const sessionExists = await fs.access(whatsappConfig.sessionPath).then(() => true).catch(() => false);
      
      if (sessionExists && force) {
        logger.info('Cleaning corrupted WhatsApp session');
        await fs.rm(whatsappConfig.sessionPath, { recursive: true, force: true });
        logger.info('WhatsApp session cleaned successfully');
      }
    } catch (error) {
      logger.warn('Error cleaning WhatsApp session:', { error: error.message });
    }
  }

  /**
   * Aplica rate limiting para mensagens
   */
  async applyRateLimit() {
    const now = Date.now();
    
    // Reset contador a cada minuto
    if (now - this.minuteStartTime >= 60000) {
      this.messagesThisMinute = 0;
      this.minuteStartTime = now;
    }

    // Verifica limite por minuto
    if (this.messagesThisMinute >= whatsappConfig.maxMessagesPerMinute) {
      const waitTime = 60000 - (now - this.minuteStartTime);
      logger.warn(`WhatsApp rate limit reached, waiting ${waitTime}ms`);
      await new Promise(resolve => setTimeout(resolve, waitTime));
      
      // Reset após espera
      this.messagesThisMinute = 0;
      this.minuteStartTime = Date.now();
    }

    // Delay entre mensagens
    const timeSinceLastMessage = now - this.lastMessageTime;
    if (timeSinceLastMessage < whatsappConfig.messageDelay) {
      const delay = whatsappConfig.messageDelay - timeSinceLastMessage;
      await new Promise(resolve => setTimeout(resolve, delay));
    }

    this.lastMessageTime = Date.now();
    this.messagesThisMinute++;
  }

  /**
   * Envia mensagem de texto
   */
  async sendMessage(phoneNumber, message) {
    if (!this.isReady) {
      // Adiciona à fila se não estiver pronto
      this.messageQueue.push({ type: 'text', phoneNumber, message });
      logger.info('Message queued - WhatsApp not ready', { phoneNumber });
      return { queued: true };
    }

    // Valida número de telefone
    const validation = validateData(phoneNumber, phoneSchema);
    if (!validation.isValid) {
      throw new ExternalAPIError('Número de telefone inválido', 'WhatsApp', 400);
    }

    await this.applyRateLimit();

    return retryWithBackoff(async () => {
      try {
        const chatId = `${phoneNumber}@c.us`;
        const result = await this.client.sendMessage(chatId, message);
        
        logWhatsAppMessage('sent', phoneNumber, {
          messageId: result.id.id,
          message: message.substring(0, 100),
        });

        return {
          success: true,
          messageId: result.id.id,
          timestamp: result.timestamp,
        };
      } catch (error) {
        logError(error, { 
          context: 'WhatsApp send message',
          phoneNumber,
          messagePreview: message.substring(0, 50),
        });

        if (error.message?.includes('Rate limit')) {
          throw new ExternalAPIError('Rate limit do WhatsApp excedido', 'WhatsApp', 429);
        }

        if (error.message?.includes('not found')) {
          throw new ExternalAPIError('Número de WhatsApp não encontrado', 'WhatsApp', 404);
        }

        throw new ExternalAPIError('Erro ao enviar mensagem WhatsApp', 'WhatsApp');
      }
    }, whatsappConfig.maxRetries, 2000);
  }

  /**
   * Envia mensagem com mídia
   */
  async sendMediaMessage(phoneNumber, mediaPath, caption = '') {
    if (!this.isReady) {
      this.messageQueue.push({ type: 'media', phoneNumber, mediaPath, caption });
      return { queued: true };
    }

    // Valida número de telefone
    const validation = validateData(phoneNumber, phoneSchema);
    if (!validation.isValid) {
      throw new ExternalAPIError('Número de telefone inválido', 'WhatsApp', 400);
    }

    await this.applyRateLimit();

    return retryWithBackoff(async () => {
      try {
        const media = MessageMedia.fromFilePath(mediaPath);
        const chatId = `${phoneNumber}@c.us`;
        const result = await this.client.sendMessage(chatId, media, { caption });
        
        logWhatsAppMessage('sent', phoneNumber, {
          messageId: result.id.id,
          type: 'media',
          mediaPath,
          caption: caption.substring(0, 100),
        });

        return {
          success: true,
          messageId: result.id.id,
          timestamp: result.timestamp,
        };
      } catch (error) {
        logError(error, { 
          context: 'WhatsApp send media',
          phoneNumber,
          mediaPath,
        });

        throw new ExternalAPIError('Erro ao enviar mídia WhatsApp', 'WhatsApp');
      }
    }, whatsappConfig.maxRetries, 2000);
  }

  /**
   * Processa fila de mensagens pendentes
   */
  async processMessageQueue() {
    if (this.messageQueue.length === 0) return;

    logger.info(`Processing ${this.messageQueue.length} queued WhatsApp messages`);

    const queue = [...this.messageQueue];
    this.messageQueue = [];

    for (const item of queue) {
      try {
        if (item.type === 'text') {
          await this.sendMessage(item.phoneNumber, item.message);
        } else if (item.type === 'media') {
          await this.sendMediaMessage(item.phoneNumber, item.mediaPath, item.caption);
        }
      } catch (error) {
        logError(error, { context: 'Processing queued message', item });
      }
    }
  }

  /**
   * Verifica se um número existe no WhatsApp
   */
  async checkNumberExists(phoneNumber) {
    if (!this.isReady) {
      throw new ExternalAPIError('WhatsApp não está conectado', 'WhatsApp', 503);
    }

    try {
      const chatId = `${phoneNumber}@c.us`;
      const numberExists = await this.client.isRegisteredUser(chatId);
      return numberExists;
    } catch (error) {
      logError(error, { context: 'Check WhatsApp number', phoneNumber });
      return false;
    }
  }

  /**
   * Obtém informações do contato
   */
  async getContactInfo(phoneNumber) {
    if (!this.isReady) {
      throw new ExternalAPIError('WhatsApp não está conectado', 'WhatsApp', 503);
    }

    try {
      const chatId = `${phoneNumber}@c.us`;
      const contact = await this.client.getContactById(chatId);
      
      return {
        id: contact.id.user,
        name: contact.name || contact.pushname || 'Sem nome',
        isRegistered: contact.isWAContact,
        profilePicUrl: await contact.getProfilePicUrl().catch(() => null),
      };
    } catch (error) {
      logError(error, { context: 'Get WhatsApp contact info', phoneNumber });
      return null;
    }
  }

  /**
   * Obtém estatísticas de uso
   */
  getStats() {
    return {
      isReady: this.isReady,
      isConnecting: this.isConnecting,
      reconnectAttempts: this.reconnectAttempts,
      queuedMessages: this.messageQueue.length,
      messagesThisMinute: this.messagesThisMinute,
      lastMessageTime: this.lastMessageTime,
    };
  }

  /**
   * Reinicializa o cliente
   */
  async reinitialize() {
    try {
      if (this.client) {
        await this.client.destroy().catch(() => {});
      }
      
      this.client = null;
      this.isReady = false;
      this.isConnecting = false;
      
      logger.info('Reinitializing WhatsApp client');
      await this.init();
    } catch (error) {
      logError(error, { context: 'WhatsApp reinitialization' });
    }
  }

  /**
   * Configura handler de mensagens personalizado
   */
  setMessageHandler(handler) {
    logger.info('Setting message handler...', {
      hasHandler: !!handler,
      hasClient: !!this.client,
      isReady: this.isReady,
      isConnecting: this.isConnecting
    });
    
    this.messageHandler = handler;
    logger.info('Message handler configured successfully');
    console.log('🔧 [WHATSAPP] Handler de mensagens definido no gerenciador');
    
    // Se o cliente já existe e está pronto, configura o listener imediatamente
    if (this.client && this.isReady) {
      logger.info('Configuring message listener with new handler (client ready)');
      console.log('🔧 [WHATSAPP] Cliente pronto - configurando listener imediatamente');
      this.client.removeAllListeners('message');
      this.setupMessageListener();
      logger.info('Message listener configured immediately (client already ready)');
      console.log('🔧 [WHATSAPP] ✅ Listener configurado imediatamente');
    } else if (this.client) {
      logger.info('Client exists but not ready yet, handler will be configured on ready event');
      console.log('🔧 [WHATSAPP] Cliente existe mas não está pronto - aguardando evento ready');
    } else {
      logger.info('No client yet, handler will be configured when client is created');
      console.log('🔧 [WHATSAPP] Nenhum cliente ainda - handler será configurado na criação');
    }
  }

  /**
   * Configura apenas o listener de mensagens
   */
  setupMessageListener() {
    this.client.on('message', (message) => {
      // Log da mensagem recebida
      logWhatsAppMessage('received', message.from, {
        messageId: message.id.id,
        type: message.type,
        hasMedia: message.hasMedia,
      });

      logger.debug('Message received, checking handler...', {
        hasHandler: !!this.messageHandler,
        messageFrom: message.from,
        messageBody: message.body?.substring(0, 50)
      });

      // Chama handler personalizado se configurado
      if (this.messageHandler) {
        try {
          logger.debug('Calling message handler...');
          this.messageHandler(message);
        } catch (error) {
          logger.error('Error in message handler:', error.message);
        }
      } else {
        logger.warn('No message handler configured!');
      }
    });
  }

  /**
   * Obtém a instância do cliente WhatsApp
   */
  getClient() {
    return this.client;
  }

  /**
   * Desconecta o cliente
   */
  async disconnect() {
    try {
      if (this.client) {
        await this.client.destroy();
        this.client = null;
        this.isReady = false;
        this.isConnecting = false;
        logger.info('WhatsApp client disconnected');
      }
    } catch (error) {
      logError(error, { context: 'WhatsApp disconnect' });
    }
  }
}

// Instância singleton do gerenciador WhatsApp
const whatsappManager = new WhatsAppManager();

module.exports = whatsappManager;

// Exportações adicionais para compatibilidade
module.exports.sendMessage = (phoneNumber, message) => whatsappManager.sendMessage(phoneNumber, message);
module.exports.sendMediaMessage = (phoneNumber, mediaPath, caption) => whatsappManager.sendMediaMessage(phoneNumber, mediaPath, caption);
module.exports.checkNumberExists = (phoneNumber) => whatsappManager.checkNumberExists(phoneNumber);
module.exports.getContactInfo = (phoneNumber) => whatsappManager.getContactInfo(phoneNumber);
module.exports.getStats = () => whatsappManager.getStats();
module.exports.reinitialize = () => whatsappManager.reinitialize();
module.exports.disconnect = () => whatsappManager.disconnect();

// Compatibilidade com código legado
module.exports.initializeWhatsApp = () => whatsappManager.init();
module.exports.getWhatsAppClient = () => whatsappManager.client;