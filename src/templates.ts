import { locale } from './i18n'
import type { ServerTemplate } from './types'

/** Channel names and texts are created in the language of the app. */
export function templates(): ServerTemplate[] {
  const fr = locale().startsWith('fr')
  const p = (en: string, french: string): string => (fr ? french : en)
  const rules = {
    name: p('rules', 'règles'),
    kind: 'text' as const,
    readOnly: true,
    embed: {
      title: p('Server rules', 'Règles du serveur'),
      description: p(
        '**1.** Be respectful. No insults, no harassment.\n**2.** No spam and no advertising, in channels or in private messages.\n**3.** Post in the right channel.\n**4.** Never share a token, a password or personal information.\n**5.** Listen to the team. A problem? Message them.',
        '**1.** Respecte tout le monde. Pas d’insultes ni de harcèlement.\n**2.** Pas de spam ni de pub, dans les salons comme en privé.\n**3.** Poste dans le bon salon.\n**4.** Ne partage jamais un token, un mot de passe ou des infos personnelles.\n**5.** Écoute l’équipe. Un souci ? Écris-lui.'
      )
    }
  }
  const news = { name: p('announcements', 'annonces'), kind: 'text' as const, readOnly: true, topic: p('Important news.', 'Les infos importantes.') }
  const general = { name: p('general', 'général'), kind: 'text' as const, topic: p('Talk about anything.', 'On parle de tout.') }
  const voice = { name: p('General', 'Général'), kind: 'voice' as const }
  const team = { name: p('Team', 'Équipe'), color: 0xe4e4e7, staff: true }
  const staffArea = { name: p('Team', 'Équipe'), private: true, channels: [{ name: p('team-chat', 'discussion-équipe'), kind: 'text' as const }, { name: p('reports', 'signalements'), kind: 'text' as const }] }
  return [
    {
      id: 'project',
      name: p('Mod or app', 'Mod ou application'),
      about: p('News, help, bugs and ideas for what you build.', 'Nouveautés, aide, bugs et idées pour ce que tu crées.'),
      roles: [team, { name: p('Tester', 'Testeur'), color: 0x3bc9db }],
      categories: [
        { name: p('Welcome', 'Accueil'), channels: [rules, news, { name: p('updates', 'nouveautés'), kind: 'text', readOnly: true, topic: p('What changes in each version.', 'Ce qui change à chaque version.') }] },
        { name: p('Community', 'Communauté'), channels: [general, { name: p('showcase', 'vos-créations'), kind: 'text', topic: p('Show what you made.', 'Montre ce que tu as fait.') }] },
        { name: p('Help', 'Aide'), channels: [{ name: p('help', 'entraide'), kind: 'text', topic: p('Ask your question. Never post your token.', 'Pose ta question. Ne poste jamais ton token.') }, { name: 'bugs', kind: 'text', topic: p('What you did, what happened, and a screenshot.', 'Ce que tu as fait, ce qui s’est passé, et une capture.') }, { name: p('ideas', 'idées'), kind: 'text', topic: p('What should we add?', 'Qu’est-ce qu’on ajoute ?') }] },
        { name: p('Voice', 'Vocal'), channels: [voice] },
        staffArea
      ]
    },
    {
      id: 'gaming',
      name: p('Gaming', 'Gaming'),
      about: p('Find teammates, share clips and talk while you play.', 'Trouver des coéquipiers, partager des clips et parler en jeu.'),
      roles: [team, { name: 'VIP', color: 0xf2b84e }],
      categories: [
        { name: p('Welcome', 'Accueil'), channels: [rules, news] },
        { name: p('Chat', 'Discussion'), channels: [general, { name: 'clips', kind: 'text' }, { name: p('find-a-team', 'cherche-équipe'), kind: 'text' }] },
        { name: p('Voice', 'Vocal'), channels: [voice, { name: 'Duo', kind: 'voice' }, { name: 'Squad', kind: 'voice' }] },
        staffArea
      ]
    },
    {
      id: 'creator',
      name: p('Creator', 'Créateur'),
      about: p('Videos, streams and a place for your community.', 'Vidéos, streams et un endroit pour ta communauté.'),
      roles: [team, { name: p('Supporter', 'Soutien'), color: 0xff6fb5 }],
      categories: [
        { name: p('Welcome', 'Accueil'), channels: [rules, news, { name: p('videos-and-streams', 'vidéos-et-lives'), kind: 'text', readOnly: true }] },
        { name: p('Community', 'Communauté'), channels: [general, { name: p('fan-art', 'fan-art'), kind: 'text' }, { name: p('suggestions', 'suggestions'), kind: 'text' }] },
        { name: p('Voice', 'Vocal'), channels: [voice] },
        staffArea
      ]
    }
  ]
}
