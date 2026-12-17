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
