export interface Release {
  version: string
  date: string
  notes: { fr: string; en: string }[]
  /** The installer people download. It stays the same from one version to the next: Windows only trusts a file it has seen often. */
  pc?: { version: string; sha256: string; size: number }
  /** What an installed app downloads to become this version. */
  next?: { version: string; sha256: string; size: number }
}

/** True once the Windows app is out: it shows everywhere, and its installer goes online with the site. */
declare const __PC_OUT__: boolean | undefined
export const PC_OUT: boolean = typeof __PC_OUT__ === 'undefined' || __PC_OUT__

const PC_NOTES: Release['notes'] = [
  { fr: 'CtrLbot sur PC : une vraie application Windows, à télécharger dans Réglages > Application', en: 'CtrLbot on PC: a real Windows app, to download in Settings > Application' },
  { fr: 'Sur PC : notifications Windows, nombre rouge dans la barre des tâches, et le bot reste connecté quand tu fermes la fenêtre', en: 'On PC: Windows notifications, a red number on the taskbar, and the bot stays connected when you close the window' }
]

/** Latest first. The first entry is the version of the app. */
export const RELEASES: Release[] = [
  {
    version: '2.6.1',
    date: '2026-12-30',
    notes: [
      { fr: 'iPhone : les messages vocaux de Discord se lisent enfin dans CtrLbot', en: 'iPhone: Discord’s voice messages finally play in CtrLbot' },
      { fr: 'iPhone : les messages vocaux que tu enregistres partent dans le bon format, même sur un iOS plus ancien', en: 'iPhone: the voice messages you record are sent in the right format, even on an older iOS' },
      { fr: 'Appels sur téléphone : le son repart dès que tu touches l’écran, et le micro revient après une interruption', en: 'Calls on phones: the sound comes back as soon as you touch the screen, and the microphone returns after an interruption' },
      { fr: 'Appels sur téléphone : l’écran reste allumé, car un téléphone verrouillé coupe le vocal', en: 'Calls on phones: the screen stays on, because a locked phone cuts the call' },
      { fr: 'Téléphone : les émojis et les GIF ne sortent plus de l’écran, et la zone de message garde sa place avec beaucoup de plugins', en: 'Phone: emoji and GIFs stay on the screen, and the message box keeps its room with many plugins' }
    ]
  },
  {
    version: '2.6.0',
    date: '2026-12-30',
    notes: [
      { fr: 'Dans le navigateur : nouveau fond en métal liquide, logo refait, et plus rien n’est coupé derrière les blocs', en: 'In the browser: a new liquid metal background, a redrawn logo, and nothing is cut behind the blocks any more' },
      { fr: 'Le verre ne recopie plus les images en miroir sur ses bords', en: 'The glass no longer mirrors pictures at its edges' },
      { fr: 'CtrLbot s’installe aussi depuis le navigateur, sans fichier à ouvrir', en: 'CtrLbot can also be installed from the browser, with no file to open' },
      { fr: 'Le code de CtrLbot est public, sous licence libre GPL-3.0', en: 'The code of CtrLbot is public, under the free GPL-3.0 licence' }
    ]
  },
  {
    version: '2.5.0',
    date: '2026-12-29',
    notes: [
      { fr: 'Nouveau verre liquide : le bureau se tord sur les bords des blocs, le texte reste net au milieu', en: 'New liquid glass: the desktop bends at the edges of the blocks, the text stays sharp in the middle' },
      { fr: 'Notre logo en fond par défaut, et toutes les couleurs refaites. Le thème Discord est en verre lui aussi', en: 'Our logo is the default background, and every colour has been redone. The Discord theme is made of glass too' },
      { fr: 'Tes messages s’affichent dès que tu les envoies, et un salon déjà ouvert revient tout de suite', en: 'Your messages show as soon as you send them, and a channel opened before comes back at once' },
      { fr: 'En vocal, le vrai délai jusqu’au serveur vocal est affiché', en: 'In a call, the real delay to the voice server is shown' },
      { fr: 'Les streams sont retirés', en: 'Streams are gone' }
    ]
  },
  {
    version: '2.4.1',
    date: '2026-12-29',
    notes: [
      { fr: 'Partage de tout l’écran : ton propre stream ne devient plus vert (l’aperçu se filmait lui-même)', en: 'Sharing the whole screen: your own stream no longer turns green (the preview was filming itself)' }
    ]
  },
  {
    version: '2.4.0',
    date: '2026-12-29',
    notes: [
      { fr: 'Vrais streams dans les vocaux : plusieurs à la fois, avec aperçu, plein écran, volume et choix de la qualité jusqu’en 1440p à 60 images par seconde', en: 'Real streams in voice channels: several at once, with a preview, full screen, volume and a choice of quality up to 1440p at 60 frames per second' },
      { fr: 'Tes amis qui n’ont que Discord peuvent regarder, et streamer eux aussi, avec un lien qui s’ouvre dans leur navigateur', en: 'Friends who only have Discord can watch, and stream too, with a link that opens in their browser' },
      { fr: 'Image de fond : un voile discret sur le verre de chaque bloc, qui laisse voir ton bureau', en: 'Background picture: a light veil on the glass of each block, which still shows your desktop' },
      { fr: 'Fond « Uni » : des blocs opaques, pour les PC qui fatiguent', en: '“Plain” background: solid blocks, for PCs that struggle' }
    ]
  },
  {
    version: '2.3.0',
    date: '2026-12-29',
    notes: [
      { fr: 'Verre liquide : chaque bloc est détaché, clair, et ses bords déforment ce qu’il y a derrière', en: 'Liquid glass: every block stands on its own, clear, and its edges bend what is behind' },
      { fr: 'Sur PC, plus de fenêtre autour : les blocs flottent sur ton bureau, qu’on voit entre eux et à travers', en: 'On PC, no window around it: the blocks float over your desktop, which shows between and through them' },
      { fr: 'Mets ton image en fond de l’app : Réglages > Apparence > Fond', en: 'Put your own picture behind the app: Settings > Appearance > Background' },
      { fr: 'Page Plugins : messages supprimés, messages modifiés et 27 autres, à activer un par un', en: 'Plugins page: deleted messages, edited messages and 27 more, turned on one by one' },
      { fr: 'L’app sur PC peut se mettre à jour toute seule depuis ctrl-client.cloud', en: 'The PC app can update itself from ctrl-client.cloud' }
    ]
  },
  {
    version: '2.2.0',
    date: '2026-12-27',
    notes: [
      { fr: 'Appli PC et installeur refaits de zéro en Rust : deux fichiers légers, rien d’autre à installer', en: 'PC app and installer rebuilt from scratch in Rust: two light files, nothing else to install' },
      { fr: 'Direct : diffuse ton écran en vocal et regarde celui des autres, dans CtrLbot. L’image va directement d’un CtrLbot à l’autre', en: 'Live: stream your screen in voice and watch the others’, inside CtrLbot. The picture goes straight from one CtrLbot to the other' },
      { fr: 'Messages supprimés et historique des modifs activés d’office, avec la liste complète dans la cloche', en: 'Deleted messages and edit history are now on, with the full list in the bell' },
      { fr: 'Lu sur PC, lu sur mobile : à activer dans Réglages > Notifications', en: 'Read on the PC, read on the phone: turn it on in Settings > Notifications' },
      { fr: 'Bouton + : crée un serveur, ajoute le bot, choisis un modèle, tout se monte seul', en: '+ button: create a server, add the bot, choose a template, everything is set up for you' },
      { fr: '/ctrl marche aussi sur les serveurs où ton bot n’est pas, pour ceux qui l’ont ajouté à leur compte', en: '/ctrl also works on servers your bot is not in, for people who added it to their account' },
      { fr: 'Vocal : partage le son de ton PC, bouton écran dans l’appel', en: 'Voice: share the sound of your PC, screen button in the call' },
      { fr: 'Vocal : envoie une photo de ton écran, ou enregistre-le aussi longtemps que tu veux', en: 'Voice: send a picture of your screen, or record it for as long as you want' },
      { fr: 'Vocal : tu vois qui est en direct ou en caméra', en: 'Voice: see who is live or on camera' }
    ]
  },
  {
    version: '2.0.0',
    date: '2026-12-24',
    notes: [
      { fr: 'Vocal : Discord ignorait les clés de chiffrement du bot, donc personne ne s’entendait. C’est corrigé', en: 'Voice: Discord ignored the encryption keys of the bot, so nobody could hear each other. This is fixed' },
      { fr: 'Messages vocaux : appuie sur le micro à côté du message, parle, envoie', en: 'Voice messages: press the microphone next to the message box, talk, send' },
      { fr: 'Les liens d’invitation s’affichent en carte, avec le salon vocal, qui est dedans et un bouton Ouvrir', en: 'Invite links show as a card, with the voice channel, who is in it and an Open button' },
      { fr: 'Groupes privés : un pote ajoute ton bot à son compte, l’appelle avec /ctrl dans le groupe, et tu réponds depuis CtrLbot', en: 'Private groups: a friend adds your bot to their account, calls it with /ctrl in the group, and you answer from CtrLbot' },
      { fr: 'Le bouton + envoie aussi un dossier entier, en .zip. Tu peux aussi le glisser dans la conversation', en: 'The + button also sends a whole folder, as a .zip. You can also drop it in the conversation' },
      { fr: 'Page de connexion plus simple', en: 'Simpler login page' },
      { fr: 'Application Windows : elle contient CtrLbot en entier et parle directement à Discord, sans passer par le site', en: 'Windows app: it holds all of CtrLbot and talks to Discord directly, without going through the site' }
    ]
  },
  {
    version: '1.9.0',
    date: '2026-12-24',
    notes: [
      { fr: 'Appeler quelqu’un depuis ses messages privés : un salon vocal privé s’ouvre, le lien part tout seul, et tout est supprimé quand tu raccroches', en: 'Call someone from their direct messages: a private voice channel opens, the link is sent, and all of it is deleted when you hang up' }
    ]
  },
  {
    version: '1.8.3',
    date: '2026-12-24',
    notes: [
      { fr: 'Vocal : corrigé un cas où plus personne ne s’entendait quand quelqu’un revenait dans l’appel', en: 'Voice: fixed a case where nobody could hear each other after someone came back to the call' },
      { fr: 'Si le son ne passe pas, l’appel se répare tout seul en quelques secondes', en: 'If the sound does not get through, the call repairs itself within seconds' },
      { fr: 'Le rapport du vocal reste disponible après avoir raccroché', en: 'The voice report stays available after hanging up' }
    ]
  },
  {
    version: '1.8.2',
    date: '2026-12-24',
    notes: [
      { fr: 'Corrigé : l’écran plantait en choisissant dans la liste de suggestions (@, #, / et émojis)', en: 'Fixed: the screen crashed when choosing in the list of suggestions (@, #, / and emoji)' }
    ]
  },
  {
    version: '1.8.1',
    date: '2026-12-24',
    notes: [
      { fr: 'Tape @ en message privé : les personnes à mentionner s’affichent', en: 'Type @ in a direct message: the people to mention show up' },
      { fr: 'Sur un serveur, tape # pour choisir un salon. @everyone et @here sont aussi proposés', en: 'On a server, type # to pick a channel. @everyone and @here are suggested too' }
    ]
  },
  {
    version: '1.8.0',
    date: '2026-12-24',
    notes: [
      { fr: 'Corrigé : les notifications déjà lues ou effacées ne reviennent plus quand tu rouvres l’app', en: 'Fixed: notifications you already read or removed no longer come back when you open the app again' },
      ...(PC_OUT ? PC_NOTES : []),
      { fr: '10 nouvelles extensions à activer dans Réglages > Extensions : envoyer plus tard, rappels, messages enregistrés, réponses prêtes, GIF favoris…', en: '10 new extensions to turn on in Settings > Extensions: send later, reminders, saved messages, ready replies, favourite GIFs…' },
      { fr: '… et aussi : barre de mise en forme, aperçu avant envoi, onglets des salons, journal du serveur, télécharger une conversation', en: '… and also: formatting bar, preview before sending, channel tabs, server log, saving a conversation' },
      { fr: 'Images : zoome, déplace et passe à la suivante', en: 'Images: zoom, move around and go to the next one' },
      { fr: 'Marquer un message comme non lu, depuis son menu', en: 'Mark a message as unread, from its menu' }
    ]
  },
  {
    version: '1.7.0',
    date: '2026-12-23',
    notes: [
      { fr: 'Nouveau thème noir à la place du violet, avec le logo et l’icône assortis', en: 'New black theme instead of the violet one, with a matching logo and icon' }
    ]
  },
  {
    version: '1.6.1',
    date: '2026-12-23',
    notes: [
      { fr: 'Corrigé : en vocal, tu pouvais ne pas entendre les personnes déjà dans le salon', en: 'Fixed: in voice, you could fail to hear people who were already in the channel' },
      { fr: 'Le vocal se répare tout seul si la voix de quelqu’un ne passe plus', en: 'Voice repairs itself when someone’s voice stops getting through' }
    ]
  },
  {
    version: '1.6.0',
    date: '2026-12-23',
    notes: [
      { fr: 'Le vocal est là : ouvre un salon vocal, appuie sur « Rejoindre le vocal », parle et écoute avec ton bot', en: 'Voice is here: open a voice channel, press “Join voice”, then talk and listen with your bot' },
      { fr: 'Couper le micro, couper le son ou quitter depuis n’importe où, et un cercle vert autour de qui parle', en: 'Mute, stop listening or leave from anywhere, and a green ring around whoever is talking' },
      { fr: 'Réglages du vocal : choix du micro et du casque, volume, bruit de fond, écho, appuyer pour parler', en: 'Voice settings: microphone and headphones, volume, background noise, echo, hold to talk' },
      { fr: 'Le volume de chaque personne se règle dans son profil', en: 'Set the volume of each person in their profile' },
      { fr: 'Le son est chiffré de bout en bout, va directement à Discord et n’est jamais enregistré', en: 'The sound is encrypted end to end, goes straight to Discord and is never recorded' },
      { fr: 'Modifie les textes d’un cadre déjà envoyé par le bot', en: 'Edit the texts of a container the bot already sent' },
      { fr: 'Corrigé : les messages d’un salon pouvaient rester en chargement', en: 'Fixed: the messages of a channel could keep loading forever' }
    ]
  },
  {
    version: '1.5.0',
    date: '2026-12-23',
    notes: [
      { fr: 'Notifications dans l’app : une croix pour les fermer, glisse-les du doigt sur téléphone, réponds, marque comme lu ou mets en sourdine sans changer de salon', en: 'Notifications inside the app: a cross to close them, slide them away on a phone, reply, mark as read or mute without leaving your channel' },
      { fr: 'La cloche en bas : la liste de tes notifications, à lire, enlever une par une ou vider d’un coup', en: 'The bell at the bottom: the list of your notifications, to read, remove one by one or clear at once' },
      { fr: 'Choisis pour chaque serveur, salon ou conversation : tout, mentions, rien, ou sourdine de 15 min à 24 h', en: 'Choose for each server, channel or conversation: everything, mentions, nothing, or muted from 15 min to 24 h' },
      { fr: 'Sonnerie, volume, position, durée, texte caché et mots à surveiller', en: 'Ringtone, volume, place, duration, hidden text and words to watch' },
      { fr: 'Page Extensions : 19 fonctions à activer, comme voir les messages supprimés ou modifiés, l’écriture invisible, les salons cachés ou ton propre CSS', en: 'Extensions page: 19 extras to turn on, such as seeing deleted or edited messages, silent typing, hidden channels or your own CSS' },
      { fr: 'Sur les messages : transférer, voir qui a réagi, sélectionner plusieurs messages, publier une annonce, enlever les réactions ou les aperçus', en: 'On messages: forward, see who reacted, select several, publish an announcement, remove reactions or previews' },
      { fr: 'Aussi : autocollants, images en spoiler, @silent, conversations épinglées, notes privées, ignorer quelqu’un, émojis favoris en premier', en: 'Also: stickers, spoiler images, @silent, pinned conversations, private notes, ignoring someone, favourite emoji first' }
    ]
  },
  {
    version: '1.4.0',
    date: '2026-12-23',
    notes: [
      { fr: 'Tape / dans la barre de message : la liste des commandes s’affiche, tu choisis, tu remplis, c’est fait', en: 'Type / in the message box: the list of commands shows up, pick one, fill it in, done' },
      { fr: 'Raccourci : écris par exemple /clear 10 puis Entrée, le nombre est déjà rempli', en: 'Shortcut: write /clear 10 then Enter, for example, and the number is already filled in' },
      { fr: '/panel ticket ouvre directement la page des panneaux de tickets avec l’aperçu', en: '/panel ticket opens the ticket panel page right away, with the preview' }
    ]
  },
  {
    version: '1.3.1',
    date: '2026-12-23',
    notes: [
      { fr: 'Tickets : le bon appareil répond quand CtrLbot est ouvert sur ton PC et ton téléphone en même temps', en: 'Tickets: the right device answers when CtrLbot is open on your computer and phone at once' }
    ]
  },
  {
    version: '1.3.0',
    date: '2026-12-23',
    notes: [
      { fr: 'Commandes / pour ton bot : /panel ticket, /clear, /delete salon, /ban, /timeout, /giveaway et bien d’autres, à activer dans Modules', en: 'Slash commands for your bot: /panel ticket, /clear, /delete channel, /ban, /timeout, /giveaway and many more, turned on in Modules' },
      { fr: 'Panneaux de tickets : textes, couleur, image, plusieurs types de tickets, boutons ou menu, avec aperçu', en: 'Ticket panels: texts, colour, image, several types of tickets, buttons or a menu, with a preview' },
      { fr: 'Les messages du bot passent en containers V2 à la place des embeds', en: 'The bot’s messages now use V2 containers instead of embeds' },
      { fr: 'Touche le nom du serveur pour ouvrir son menu : lien d’invitation, salons, réglages', en: 'Touch the server name to open its menu: invite link, channels, settings' },
      { fr: 'Messages privés : trouve quelqu’un avec son pseudo, plus seulement avec son ID', en: 'Direct messages: find someone by username, not only by ID' },
      { fr: 'Paramètres, Mises à jour : installe plus tard une mise à jour repoussée, sans rien perdre', en: 'Settings, Updates: install a postponed update later, without losing anything' },
      { fr: 'Mobile : nouveau bas de menu, sans ligne coupée ni bande noire', en: 'Mobile: new bottom of the menu, without a cut line or black band' },
      { fr: 'Nouvelle page Gestion des données, conditions et confidentialité complétées', en: 'New Data page, more complete terms and privacy' }
    ]
  },
  {
    version: '1.2.1',
    date: '2026-12-23',
    notes: [
      { fr: 'Code de l’application réécrit, sans changement à l’écran', en: 'App code rewritten, with nothing changed on screen' },
      { fr: 'Nouvelle licence : CtrLbot reste gratuit, mais personne ne peut le copier ou le modifier', en: 'New licence: CtrLbot stays free, but nobody may copy or change it' }
    ]
  },
  {
    version: '1.2.0',
    date: '2026-12-23',
    notes: [
      { fr: 'Nouveau thème « Discord », avec les mêmes couleurs que Discord', en: 'New “Discord” theme, with the same colours as Discord' },
      { fr: 'iPhone : l’application se fond jusqu’en bas de l’écran, sans bande violette coupée', en: 'iPhone: the app blends down to the bottom of the screen, without a cut purple band' },
      { fr: 'Mobile : le nom du serveur ne reste plus affiché par-dessus les salons', en: 'Mobile: the server name no longer stays on top of the channels' }
    ]
  },
  {
    version: '1.1.0',
    date: '2026-12-23',
    notes: [
      { fr: 'Mobile : appui long sur un message, un salon, une catégorie ou une personne pour ouvrir le menu', en: 'Mobile: press and hold a message, a channel, a category or a person to open its menu' },
      { fr: 'Notifications avec son, chiffre rouge sur les salons, serveurs et l’icône de l’application', en: 'Notifications with sound, red number on channels, servers and the app icon' },
      { fr: 'CtrLbot s’installe sur l’écran d’accueil', en: 'CtrLbot can be added to the home screen' },
      { fr: 'Profil complet : badges, tag de serveur, décoration, bannière, activités, appareils, serveurs en commun', en: 'Full profile: badges, server tag, decoration, banner, activities, devices, servers in common' },
      { fr: 'Statut de la personne et coches ✓✓ dans les messages privés', en: 'Status of the person and ✓✓ ticks in direct messages' },
      { fr: 'Modules : giveaways, bienvenue, départ, rôle automatique, rôles par réaction, tickets, réponses automatiques', en: 'Modules: giveaways, welcome, goodbye, automatic role, reaction roles, tickets, automatic replies' },
      { fr: 'Réglages du serveur complets : toutes les permissions, invitations, webhooks, événements, vérification', en: 'Full server settings: every permission, invites, webhooks, events, verification' },
      { fr: 'Style des salons : un emoji devant chaque nom, en un clic', en: 'Channel style: an emoji before each name, in one click' },
      { fr: 'Créer un fil, publier dans un forum, changer l’ordre des salons depuis un téléphone', en: 'Start a thread, post in a forum, reorder channels from a phone' },
      { fr: 'Les mises à jour s’affichent ici et te gardent connecté', en: 'Updates are announced here and keep you logged in' }
    ]
  },
  {
    version: '1.0.0',
    date: '2026-12-23',
    notes: [
      { fr: 'Première version : messages, embeds, sondages, profil du bot, statuts', en: 'First version: messages, embeds, polls, bot profile, statuses' },
      { fr: 'Clic droit pour créer et gérer les salons, rôles, modération, protection, modèles de serveur', en: 'Right-click to create and manage channels, roles, moderation, protection, server templates' }
    ]
  }
]
