import { useEffect, useLayoutEffect } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { startAgenda } from './agenda'
import AppDialogs from './components/AppDialogs'
import ChannelSidebar from './components/ChannelSidebar'
import ChatView from './components/ChatView'
import { ChannelMenu, EditBotProfile, EmbedBuilder, MessageMenu, QuickSwitcher } from './components/Dialogs'
import { LibraryDialogs } from './components/Library'
import Login from './components/Login'
import ManageDialogs, { SideMenus } from './components/Manage'
import MemberList from './components/MemberList'
import MessageDialogs from './components/MessageTools'
import { Cards, Inbox } from './components/Notices'
import { ConfirmDialog, Lightbox, Toasts } from './components/Overlays'
import ProfileCard from './components/Profile'
import ServerRail from './components/ServerRail'
import ServerSettings, { ChannelSettingsModal } from './components/ServerSettings'
import Settings from './components/Settings'
import WindowBar from './components/WindowBar'
import { APP_NAME } from './config'
import { safeCss } from './extensions'
import { iconBadge } from './notify'
import { useStore } from './store'
import { paint, themeOf } from './theme'
import { paintWall } from './wall'

/** Ctrl+K, or Cmd+K, finds a channel from anywhere. */
function switcherKey(e: KeyboardEvent): void {
  const { view, overlay, show } = useStore.getState()
  if (view !== 'app' || e.key.toLowerCase() !== 'k' || !(e.metaKey || e.ctrlKey)) return
  e.preventDefault()
  show(overlay === 'switcher' ? null : 'switcher')
}

export default function App() {
  const { ready, init, view, overlay, drawer, settings } = useStore(useShallow(({ ready, init, view, overlay, drawer, settings }) => ({ ready, init, view, overlay, drawer, settings })))
  const inGuild = useStore((s) => !!s.channel?.guildId)
  const showMembers = useStore((s) => s.settings.showMembers)
  const language = settings.language
  const { css: ownCss, reveal } = settings.extensions
  // The settings and the login page keep their own look, so a bad style sheet can always be turned off.
  const css = ownCss && view === 'app' && overlay !== 'settings' && location.hash !== '#safe' ? safeCss(settings.css) : ''
  const waiting = useStore((s) => Object.values(s.settings.countAll ? s.unread : s.pings).reduce((a, b) => a + b, 0))

  // The login page is always dark, like its logo.
  const look = view === 'login' && themeOf(settings).light ? { ...settings, theme: 'dark', colorTheme: '', accent: '' } : settings
  useLayoutEffect(() => paint(themeOf(look)), [look.theme, look.colorTheme, look.accent])
  useLayoutEffect(() => void paintWall(look), [look.theme, look.colorTheme, look.accent, settings.wall, settings.wallAt, settings.wallShow, settings.fog, settings.blur])
  useEffect(() => void init(), [init])
  useEffect(startAgenda, [])
  useEffect(() => { document.documentElement.dataset.reveal = reveal ? 'on' : '' }, [reveal])
  useEffect(() => {
    document.title = (waiting ? `(${waiting}) ` : '') + APP_NAME
    iconBadge(waiting)
  }, [waiting])
  useEffect(() => {
    window.addEventListener('keydown', switcherKey)
    return () => window.removeEventListener('keydown', switcherKey)
  }, [])

  if (!ready) return null
  return (
    <div className="app" key={language}>
      {css && <style>{css}</style>}
      <WindowBar />
      {view === 'login' ? <Login /> : overlay === 'settings' ? <Settings /> : overlay === 'server' ? <ServerSettings /> : (
        <div className={'workspace' + (drawer ? ' drawer-' + drawer : '')}>
          <div className="nav"><ServerRail /><ChannelSidebar /></div>
          <ChatView />
          {inGuild && (showMembers || drawer === 'members') && <MemberList />}
          {drawer && <div className="scrim" onClick={() => useStore.getState().setDrawer(null)} />}
        </div>
      )}
      {view === 'app' && (
        <>
          <ProfileCard />
          <ChannelSettingsModal />
          <MessageMenu />
          <ChannelMenu />
          <SideMenus />
          <ManageDialogs />
          <MessageDialogs />
          <LibraryDialogs />
          {overlay === 'inbox' && <Inbox />}
          {overlay === 'embed' && <EmbedBuilder />}
          {overlay === 'editProfile' && <EditBotProfile />}
          {overlay === 'switcher' && <QuickSwitcher />}
        </>
      )}
      <Cards />
      <AppDialogs />
      <Lightbox />
      <ConfirmDialog />
      <Toasts />
    </div>
  )
}
