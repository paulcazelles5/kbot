# kbot

Bot Kahoot piloté par Claude avec interface web. Tu choisis le nom du bot, le PIN, le quiz et la clé API.

> À utiliser sur tes propres quiz ou avec l'accord de tous les joueurs. Les CGU de Kahoot interdisent les bots dans les parties d'autres personnes.

## Fonctionnement
Kahoot n'envoie pas le texte des questions aux joueurs. Le bot récupère donc les questions du quiz (public) via son ID, puis demande à Claude la bonne réponse à chaque question.

## Installation
```bash
npm install
cp .env.example .env   # puis modifie APP_PASSWORD
APP_PASSWORD=ton-mot-de-passe npm start
```
Ouvre http://localhost:3000.

## Déploiement VPS
```bash
git clone https://github.com/paulcazelles5/kbot && cd kbot
npm install
npm i -g pm2
APP_PASSWORD=ton-mot-de-passe pm2 start server.js --name kbot
```
Puis mets nginx (ou Caddy) devant avec HTTPS, car la clé API transite par l'interface.

## FreeLLMAPI
Dans l'interface, renseigne l'URL de ton FreeLLMAPI (tunnel Cloudflare) et ta clé FreeLLMAPI. Le bot parle alors à FreeLLMAPI au format Anthropic, avec la clé envoyée en en-tête `x-api-key`. Tu peux aussi fixer l'URL par défaut avec la variable `ANTHROPIC_BASE_URL`.

## Tunnel Cloudflare pour exposer kbot
```bash
# Installation (Debian/Ubuntu)
curl -L https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64.deb -o cloudflared.deb
sudo dpkg -i cloudflared.deb

# Test rapide : URL temporaire en https
cloudflared tunnel --url http://localhost:3000
```
Pour une URL permanente : `cloudflared tunnel login`, `cloudflared tunnel create kbot`, `cloudflared tunnel route dns kbot kbot.tondomaine.com`, puis `cloudflared tunnel run --url http://localhost:3000 kbot`.
