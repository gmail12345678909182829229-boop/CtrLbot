import { RELEASES } from './changelog'

export const APP_NAME = 'CtrLbot'
export const APP_VERSION = RELEASES[0].version
/** Set only when working against dev/mock-discord.mjs. */
export const MOCK_API: string = import.meta.env.VITE_API_BASE || ''
export const SOURCE = 'https://github.com/gmail12345678909182829229-boop/CtrLbot'
export const RELAY = './api.php'
export const GATEWAY_URL: string = import.meta.env.VITE_GATEWAY_URL || ''
export const CDN = 'https://cdn.discordapp.com'
