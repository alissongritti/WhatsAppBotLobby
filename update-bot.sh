# Salva isso como update-bot.sh na raiz do projeto
pm2 stop bot-cs2
pkill -f chromium
pkill -f chrome
rm -rf .wwebjs_auth
npm install github:pedroslopez/whatsapp-web.js
pm2 start bot-cs2
pm2 logs bot-cs2

chmod +x update-bot.sh