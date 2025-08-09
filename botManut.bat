@echo off
REM Script para iniciar bots sequencialmente em terminais individuais
REM Desenvolvido por Danilo, focado em Node.js e automacao

echo Iniciando processo de automacao dos bots...

REM --- Bot 1: botManu (npm start) local errado corrigiri quando for instalar ---
set "BOT_MANU_PATH=C:\xampp\htdocs\dist\botManu" 
echo.
echo Iniciando botManu em %BOT_MANU_PATH% em um novo terminal...
REM O "start" sem "/B" abre uma nova janela. O "cmd /k" mantem a janela aberta apos a execucao.
start "Bot Manu" cmd /k "cd /d "%BOT_MANU_PATH%" && npm start"
echo botManu iniciado. Aguardando 1 minuto para o proximo...
timeout /t 60 /nobreak >nul

REM --- Bot 2: botWhatsapp (server.js) ---
set "BOT_WHATSAPP_PATH=C:\xampp\htdocs\boots\botWhatsapp"
echo.
echo Iniciando server.js do botWhatsapp em %BOT_WHATSAPP_PATH% em um novo terminal...
start "Bot WhatsApp Server" cmd /k "cd /d "%BOT_WHATSAPP_PATH%" && node server.js"
echo server.js iniciado. Aguardando 15 segundos para o bot.js...
timeout /t 15 /nobreak >nul

REM --- Bot 3: botWhatsapp (bot.js) ---
echo.
echo Iniciando bot.js do botWhatsapp em %BOT_WHATSAPP_PATH% em um novo terminal...
start "Bot WhatsApp Client" cmd /k "cd /d "%BOT_WHATSAPP_PATH%" && node bot.js"
echo bot.js iniciado.

echo.
echo Todos os bots foram iniciados com sucesso em seus respectivos terminais!
exit