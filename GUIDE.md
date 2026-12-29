# Travailler sur CtrLbot

Ce guide explique comment modifier CtrLbot et envoyer une mise à jour à tout le monde.

## 1. Installer (une seule fois)

1. Installe **Node.js** (version LTS) : https://nodejs.org
2. Installe **VS Code** pour modifier les fichiers : https://code.visualstudio.com
3. Ouvre le dossier `CtrLbot-code-source` dans VS Code, puis le terminal (menu Terminal > Nouveau terminal).
4. Tape :

```
npm install
```

## 2. Essayer sans toucher au vrai Discord

Ouvre deux terminaux.

Dans le premier (un faux Discord, sans danger) :

```
npm run mock
```

Dans le deuxième :

```
npm run dev:mock
```

Ouvre l'adresse affichée et connecte-toi avec le token `mock-token`. Chaque fichier enregistré se voit tout de suite.

Pour essayer avec un vrai bot : `npm run build`, puis `npm start`, et ouvre http://localhost:5198

## 3. Où modifier quoi

| Je veux changer | Fichier |
| --- | --- |
| Les couleurs et la mise en page | `src/styles.css`, `src/theme.ts` |
| Les textes français | `src/locales/fr.ts` |
| L'affichage d'un message | `src/components/Message.tsx` |
| La zone où on écrit | `src/components/MessageInput.tsx` |
| Les réglages | `src/components/Settings.tsx` |
| Ce que le bot fait sur Discord | `src/discord/bot.ts` |
| Le vocal | `src/voice/` |
| La liste des nouveautés | `src/changelog.ts` |

Avec Claude Code, ouvre le dossier et demande simplement ce que tu veux changer.

## 4. Fabriquer l'appli Windows

L'appli est écrite en **Rust** (dossier `desktop/src`). Elle contient tout CtrLbot. Elle parle directement à Discord, sans passer par un site.

Une seule fois, installe :

- **Rust** : https://rustup.rs
- les **Build Tools de Visual Studio**, avec « Développement Desktop en C++ » : https://visualstudio.microsoft.com/fr/downloads/

Ensuite :

```
npm run app
```

La première fois prend quelques minutes. Trois fichiers sortent dans `installateur` : `CtrLbot-Setup.exe`, `CtrLbot-Update.exe` et `version.json`.

`CtrLbot-Setup.exe` n'est fabriqué qu'une fois et ne change plus : Windows avertit pour chaque fichier qu'il voit rarement, donc celui que les gens téléchargent doit rester le même. Les nouvelles versions passent par `CtrLbot-Update.exe`. Pour le refaire quand même : `node desktop/build.mjs --new-setup`.

L'appli n'a pas de certificat payant. Windows peut donc afficher un écran bleu, et un antivirus peut la retenir pour l'analyser. C'est normal pour un programme nouveau. Dis-le aux gens avant de leur envoyer, et ne leur demande jamais de couper leur antivirus.

## 5. Envoyer une mise à jour à tout le monde

1. En haut de `src/changelog.ts`, ajoute un bloc avec un numéro **plus grand** :

```
{
  version: '2.0.1',
  date: '2026-12-25',
  notes: [{ fr: 'Ce qui change', en: 'What changes' }]
},
```

2. Lance `npm run app`.
3. Mets en ligne `CtrLbot-Update.exe` et `version.json`. Il s'installe par-dessus l'ancienne version, sans rien effacer.

### Pour que l'appli propose la mise à jour toute seule

Il faut une adresse en HTTPS, par exemple un dossier de ton domaine dans Plesk.

1. Dans `desktop/build.mjs`, écris l'adresse à la ligne `UPDATES`, entre les deux `'`, sans `/` à la fin : `https://ton-domaine.fr/app`
2. Lance `npm run app`, puis donne cette version à tout le monde une dernière fois à la main.
3. Mets les trois fichiers du dossier `installateur` à cette adresse.

Après ça, à chaque nouvelle version, tu remplaces juste `CtrLbot-Update.exe` et `version.json`. L'appli voit le nouveau numéro et affiche « Mettre à jour ».

## Le site ctrl-client.cloud

1. `npm run app` fabrique l'installeur, puis `npm run site` prépare tout le site dans `site` : l'accueil, `/app/` (l'appli dans le navigateur), l'installeur et `version.json`.
2. Dans Plesk, ouvre « Files », puis le dossier **`ctrl-client.cloud`**. Pas `httpdocs` : c'est celui d'un autre domaine.
3. Envoie tout le contenu de `site` (une archive .zip, puis « Extract Files » avec « Replace existing files »), et retire l'archive.

Pour une mise à jour, ajoute la version en haut de `src/changelog.ts` et refais ces 3 étapes : les applis installées la trouvent toutes seules.

## 6. Les règles

- **Préviens l'autre** avant de publier. Si vous modifiez chacun votre copie, la dernière version envoyée efface le travail de l'autre. Passe par le dépôt GitHub du projet pour éviter ce problème.
- **Ne mets jamais de token de bot** ou de mot de passe dans les fichiers.
- **Ne garde rien sur les utilisateurs.** Leur token reste sur leur appareil.
- **Garde une copie** du dernier dossier `installateur` qui marchait : si ça casse, renvoie-le.
- **Teste** avant de publier.
