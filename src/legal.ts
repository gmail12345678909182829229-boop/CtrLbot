import { PC_OUT } from './changelog'
import { locale } from './i18n'

type Section = [title: string, text: string]

const TERMS_FR: Section[] = [
  ['1. Le service', 'CtrLbot permet d’utiliser ton propre bot Discord depuis un navigateur. Il est gratuit et non officiel : il n’est ni affilié à Discord, ni approuvé par Discord. En l’utilisant, tu acceptes ces conditions.'],
  ['2. Ton bot, ta responsabilité', 'Connecte uniquement un bot qui t’appartient ou que tu as le droit d’utiliser. Tout ce que tu fais ici est fait par ton bot : messages, salons, sanctions, commandes, tickets, giveaways, vocal. Tu en es responsable, ainsi que des personnes à qui tu donnes accès aux commandes.'],
  ['3. Ton token', 'Ton token donne le contrôle total du bot. Ne le partage avec personne. Notre équipe ne te le demandera jamais. En cas de doute, régénère-le tout de suite dans le portail développeur de Discord.'],
  ['4. Les règles à respecter', 'Tu respectes les conditions d’utilisation de Discord, ses règles pour les développeurs et la loi. Interdit : spam, publicité en masse, harcèlement, arnaque, vol de token, faux giveaways, collecte de données sur les membres, contournement des limites de Discord.'],
  ['5. Âge', 'Tu dois avoir l’âge minimum demandé par Discord dans ton pays (13 ans ou plus).'],
  ['6. Disponibilité', 'Le service est fourni tel quel, sans garantie. Il peut changer, être coupé ou perdre des réglages. Les commandes / et les modules (tickets, bienvenue, giveaways…) répondent seulement quand CtrLbot est ouvert.'],
  ['7. Responsabilité', 'Dans les limites de la loi, CtrLbot ne peut pas être tenu responsable d’une perte de données, d’une sanction de Discord ou d’une mauvaise utilisation de ton token.'],
  ['8. Licence', 'CtrLbot est un logiciel libre, sous licence GNU GPL version 3 : tu peux lire son code, le modifier et le partager sous la même licence. Son nom et son logo ne sont pas compris : une copie modifiée doit porter un autre nom.'],
  ['9. Arrêter', 'Tu peux arrêter quand tu veux : déconnecte-toi, efface les données locales et, si tu veux couper tout accès, régénère le token.'],
  ['10. Changements', 'Ces conditions peuvent évoluer avec les versions. La version en ligne est celle qui s’applique. Une question ? Demande sur le serveur Discord de CtrLbot.']
]
const TERMS_EN: Section[] = [
  ['1. The service', 'CtrLbot lets you use your own Discord bot from a browser. It is free and unofficial: neither affiliated with nor endorsed by Discord. By using it, you accept these terms.'],
  ['2. Your bot, your responsibility', 'Only connect a bot you own or are allowed to use. Whatever you do here is done by your bot: messages, channels, sanctions, commands, tickets, giveaways, voice. You are responsible for it, and for the people you let use its commands.'],
  ['3. Your token', 'Your token gives full control of the bot. Never share it. Our team will never ask for it. If in doubt, reset it right away in Discord’s Developer Portal.'],
  ['4. Rules', 'You follow Discord’s terms of service, its developer policies and the law. Forbidden: spam, mass advertising, harassment, scams, token theft, fake giveaways, collecting data about members, getting around Discord’s limits.'],
  ['5. Age', 'You must have the minimum age Discord asks for in your country (13 or more).'],
  ['6. Availability', 'The service is provided as is, without warranty. It may change, stop, or lose settings. Slash commands and modules (tickets, welcome, giveaways…) only answer while CtrLbot is open.'],
  ['7. Liability', 'Within the limits of the law, CtrLbot cannot be held liable for lost data, a sanction by Discord or misuse of your token.'],
  ['8. Licence', 'CtrLbot is free software, under the GNU GPL version 3: you may read its code, change it and share it under the same licence. Its name and logo are not included: a changed copy must use another name.'],
  ['9. Leaving', 'You can stop whenever you want: log out, erase the local data and, to cut all access, reset the token.'],
  ['10. Changes', 'These terms may change with new versions. The version online is the one that applies. A question? Ask on the CtrLbot Discord server.']
]
const PRIVACY_FR: Section[] = [
  ['1. Ton token', 'Il n’est jamais enregistré sur nos serveurs. Il passe par un relais qui le transmet à Discord, sans le noter ni le garder. Si tu coches « Rester connecté », il est chiffré et gardé dans ton navigateur, sur ton appareil.'],
  ['2. Ce que nous collectons', 'Rien : pas de compte, pas de publicité, pas de mesure d’audience, pas de cookie de suivi. Nous ne vendons et ne partageons aucune donnée.'],
  ['3. Ce qui reste sur ton appareil', 'Tes réglages, le statut du bot, tes bots enregistrés, la liste de tes conversations privées, les messages déjà lus, tes brouillons, tes notes privées, tes messages enregistrés ou programmés, tes rappels, et la configuration des modules et des extensions. Le détail est dans « Données ».'],
  ['4. Les autres services', 'Le site est chez un hébergeur, qui peut garder des journaux techniques, comme l’adresse IP. Les messages, images et profils viennent de Discord, qui voit donc ta connexion.'],
  ['5. Les membres de tes serveurs', 'CtrLbot affiche ce que Discord donne à ton bot. Ne copie pas ces informations ailleurs sans l’accord des personnes. Si ton bot est public, c’est à toi d’informer ses utilisateurs.'],
  ['6. Les tickets et le vocal', 'Un ticket est un salon privé de ton serveur : ses messages restent chez Discord. En vocal, le son va directement de ton appareil à Discord, chiffré, sans passer par notre site. Un message vocal est enregistré seulement quand tu appuies sur le micro, puis envoyé à Discord. Sur iPhone, un message vocal que tu écoutes passe par notre relais pour être lisible. CtrLbot ne garde aucune copie.'],
  ['7. Tes droits', 'Comme nous ne gardons aucune donnée sur toi, il n’y a rien à demander ni à supprimer chez nous. Pour les données de Discord ou de l’hébergeur, adresse-toi à eux.']
]
const PRIVACY_EN: Section[] = [
  ['1. Your token', 'It is never stored on our servers. It goes through a relay that passes it on to Discord without writing it down or keeping it. If you tick “Stay logged in”, it is encrypted and kept in your browser, on your device.'],
  ['2. What we collect', 'Nothing: no account, no advertising, no analytics, no tracking cookie. We neither sell nor share any data.'],
  ['3. What stays on your device', 'Your settings, the bot’s status, saved bots, list of direct messages, messages already read, drafts, private notes, saved or planned messages, reminders, and the options of modules and extensions. The details are under “Data”.'],
  ['4. Other services', 'The site is kept by a hosting company, which may keep technical logs such as the IP address. Messages, pictures and profiles come from Discord, which therefore sees your connection.'],
  ['5. Members of your servers', 'CtrLbot shows what Discord gives your bot. Do not copy this information elsewhere without people’s consent. If your bot is public, it is up to you to inform its users.'],
  ['6. Tickets and voice', 'A ticket is a private channel of your server: its messages stay with Discord. In voice, the sound goes straight from your device to Discord, encrypted, without going through our site. A voice message is recorded only when you press the microphone, then sent to Discord. On iPhone, a voice message you listen to goes through our relay so that it can play. CtrLbot keeps no copy.'],
  ['7. Your rights', 'As we keep no data about you, there is nothing to request or delete on our side. For data held by Discord or the hosting company, please ask them.']
]
const DATA_FR: Section[] = [
  ['1. Aucun cookie', 'CtrLbot ne dépose aucun cookie, ni publicitaire, ni de mesure d’audience. C’est pour ça qu’aucune bannière ne s’affiche.'],
  ['2. Ce que ton navigateur garde', 'Pour marcher, CtrLbot écrit dans le stockage local de ton navigateur : tes réglages et ton thème, le statut du bot, les bots enregistrés (token chiffré), les conversations privées ouvertes, les messages déjà lus, tes brouillons, les catégories fermées, la configuration des modules et des tickets, tes notes privées sur des personnes, tes mots à surveiller et tes extensions, avec ce que tu y ranges : messages enregistrés, messages programmés, rappels, réponses prêtes, liens de GIF et onglets. Le journal du serveur reste en mémoire et disparaît à la fermeture. Avec l’extension « Messages supprimés », ces messages restent en mémoire jusqu’à la fermeture de l’app, jamais sur le disque.'],
  ['3. Le token chiffré', 'La clé qui chiffre les tokens est créée par ton navigateur et ne peut pas en sortir. Si tu ne coches pas « Rester connecté », le token disparaît quand tu fermes l’onglet.'],
  ['4. Combien de temps', 'Jusqu’à ce que tu les effaces. Une mise à jour ne supprime rien. Un navigateur peut faire le ménage tout seul si le site n’est pas utilisé longtemps : installe l’application pour limiter ce risque.'],
  ['5. Tout effacer', 'Paramètres, Avancé, « Effacer les données locales ». Tout part de cet appareil, rien ne change sur Discord. Pour oublier un seul bot, utilise « Se déconnecter ».'],
  ['6. Changer d’appareil', 'Rien n’est synchronisé, puisque rien n’est envoyé chez nous. Sur un autre appareil, tu te reconnectes et tu refais tes réglages.'],
  ['7. Le micro et le vocal', 'Ton micro ne sert que quand le bot est dans un salon vocal, et seulement si tu l’autorises dans ton navigateur. Il s’arrête dès que tu quittes. Le son va directement à Discord, chiffré de bout en bout, jamais chez nous, et n’est jamais enregistré. Ton navigateur garde seulement tes réglages : micro et casque choisis, volumes, touche pour parler.'],
  ['8. Token volé ou perdu', 'Régénère-le dans le portail développeur de Discord, onglet Bot. L’ancien ne marche plus, partout, tout de suite.'],
  ...(PC_OUT ? [['9. L’application Windows', 'Elle contient CtrLbot en entier : rien ne passe par un site, elle parle directement à Discord. Elle garde les mêmes choses, dans son dossier à elle sur ton PC : AppData\\Local\\CtrLbot. Elle y ajoute la taille de sa fenêtre et ses deux options. Pour les notifications, l’image de la personne qui écrit est copiée dans le dossier temporaire de Windows. En la désinstallant, tu peux tout effacer. Elle ne nous envoie rien.'] as Section] : [])
]
const DATA_EN: Section[] = [
  ['1. No cookies', 'CtrLbot sets no cookie, neither for advertising nor for analytics. That is why no banner shows up.'],
  ['2. What your browser keeps', 'To work, CtrLbot writes in your browser’s local storage: your settings and theme, the bot’s status, saved bots (encrypted token), open direct messages, messages already read, drafts, closed categories, the options of modules and tickets, your private notes about people, your words to watch and your extensions, with what you put in them: saved messages, planned messages, reminders, ready replies, GIF links and tabs. The server log stays in memory and is gone when you close the app. With the “Deleted messages” extension, those messages stay in memory until the app is closed, never on the disk.'],
  ['3. The encrypted token', 'The key that encrypts tokens is made by your browser and cannot leave it. If you do not tick “Stay logged in”, the token is gone when you close the tab.'],
  ['4. For how long', 'Until you erase it. An update deletes nothing. A browser may clean up by itself when a site is not used for long: install the app to reduce that risk.'],
  ['5. Erase everything', 'Settings, Advanced, “Erase local data”. Everything leaves this device, nothing changes on Discord. To forget a single bot, use “Log out”.'],
  ['6. Another device', 'Nothing is synchronised, since nothing is sent to us. On another device, you log in again and redo your settings.'],
  ['7. Microphone and voice', 'Your microphone is only used while the bot is in a voice channel, and only if you allow it in your browser. It stops as soon as you leave. The sound goes straight to Discord, encrypted end to end, never to us, and is never recorded. Your browser only keeps your settings: chosen microphone and headphones, volumes, talk key.'],
  ['8. Stolen or lost token', 'Reset it in Discord’s Developer Portal, Bot tab. The old one stops working everywhere, right away.'],
  ...(PC_OUT ? [['9. The Windows app', 'It holds all of CtrLbot: nothing goes through a site, it talks to Discord directly. It keeps the same things, in its own folder on your PC: AppData\\Local\\CtrLbot. It adds the size of its window and its two options. For notifications, the picture of whoever writes is copied to the temporary folder of Windows. When you uninstall it, you can erase everything. It sends us nothing.'] as Section] : [])
]

const fr = (): boolean => locale().startsWith('fr')
export const terms = (): Section[] => (fr() ? TERMS_FR : TERMS_EN)
export const privacy = (): Section[] => (fr() ? PRIVACY_FR : PRIVACY_EN)
export const data = (): Section[] => (fr() ? DATA_FR : DATA_EN)
/** For the page the Microsoft Store and visitors read outside the app. */
export const PRIVACY_PAGE = { fr: [...PRIVACY_FR, ...DATA_FR], en: [...PRIVACY_EN, ...DATA_EN] }
