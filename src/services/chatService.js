// src/services/chatService.js

/**
 * Envia uma resposta para o chat do WhatsApp.
 * @param {Message} msg O objeto da mensagem do WhatsApp.
 * @param {string} text O texto a ser enviado.
 */
async function sendReply(msg, text) {
    console.log(`💬 [CHAT_SERVICE] Enviando resposta para ${msg.from}`);
    console.log(`💬 [CHAT_SERVICE] Texto: "${text.substring(0, 100)}${text.length > 100 ? '...' : ''}"`);
    
    try {
        await msg.reply(text);
        console.log('✅ [CHAT_SERVICE] Resposta enviada com sucesso');
    } catch (error) {
        console.error('❌ [CHAT_SERVICE] ERRO ao enviar resposta:', error);
        throw error;
    }
}

/**
 * Formata e envia um panorama/resumo para o usuário confirmar.
 * @param {Message} msg O objeto da mensagem do WhatsApp.
 * @param {string[]} lines Um array de strings com as linhas do panorama.
 */
async function sendSummary(msg, lines) {
    console.log(`📋 [CHAT_SERVICE] Enviando panorama para ${msg.from}`);
    console.log(`📋 [CHAT_SERVICE] ${lines.length} linhas no panorama`);
    
    const panorama = lines.join('\n');
    
    try {
        await msg.reply(panorama);
        console.log('✅ [CHAT_SERVICE] Panorama enviado com sucesso');
    } catch (error) {
        console.error('❌ [CHAT_SERVICE] ERRO ao enviar panorama:', error);
        throw error;
    }
}

module.exports = {
    sendReply,
    sendSummary
};