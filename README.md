# kbot

Bot Kahoot : rejoint une partie avec un code PIN, avec le nom de ton choix, et répond via l'API FreeLLMAPI.

## Lancer

```bash
npm install
cp .env.example .env   # optionnel, la clé peut aussi être saisie dans l'interface
FREELLMAPI_KEY=sk_live_xxx npm start
```

Ouvre http://localhost:3000, entre le PIN, le nom du bot et ta clé FreeLLMAPI.

## Fonctionnement

Kahoot n'envoie pas le texte des questions aux joueurs, seulement le nombre de choix. Quand une question démarre, colle la question et les réponses dans la zone de texte : l'IA choisit un numéro et le bot répond. Les boutons 1-4 permettent de répondre à la main.

## GitHub Pages

Pages héberge seulement l'interface (`public/index.html`). Le bot lui-même doit tourner sur un serveur Node (Render, Railway, ou en local). Renseigne l'URL de ce serveur dans le premier champ de l'interface. Ajoute `app.use(require('cors')())` côté serveur si tu l'appelles depuis un autre domaine.

## Config

- `FREELLMAPI_BASE_URL` (défaut `https://api.freellmapi.ai/v1`)
- `FREELLMAPI_MODEL` (défaut `glm-5.2`)

Utilise-le uniquement dans des parties où c'est autorisé : Kahoot interdit les bots dans ses conditions d'utilisation.
