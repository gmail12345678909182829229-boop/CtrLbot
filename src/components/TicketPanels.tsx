import { useState } from 'react'
import { t } from '../i18n'
import { bot, modules, useStore } from '../store'
import { emptyPanel, MAX_KINDS, panelBox } from '../tickets'
import type { GuildModules, TicketKind, TicketPanel } from '../types'
import { Plus, Trash } from './icons'
import { attempt } from './Modules'
import { Component } from './Rich'

/** Makes a ticket panel with a live preview, posts it, and changes it later. */
export default function TicketPanels({ m, set, roles }: { m: GuildModules; set: (c: Partial<GuildModules>) => void; roles: { id: string; name: string }[] }) {
  const d = useStore((s) => s.serverDetail)!
  const [fresh] = useState(emptyPanel)
  const [busy, setBusy] = useState(false)
  const p = m.panel ?? fresh
  const edit = (change: Partial<TicketPanel>): void => set({ panel: { ...p, ...change } })
  const editKind = (i: number, change: Partial<TicketKind>): void => edit({ kinds: p.kinds.map((k, j) => (j === i ? { ...k, ...change } : k)) })
  const texts = d.channels.filter((c) => c.type === 'text' || c.type === 'announcement')
  const nameOf = (id: string): string => d.channels.find((c) => c.id === id)?.name ?? t('deleted channel')
  const ready = !!p.channelId && p.kinds.every((k) => k.name.trim())
  const roleOptions = <><option value="">{t('None')}</option>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</>

  return (
    <>
      {!bot().can(d.id, 'ManageChannels') && <p className="notice warn">{t('The bot is missing the Manage Channels permission.')}</p>}
      <div className="panel-edit">
        <div className="form">
          <h3>{p.messageId ? t('Edit the panel') : t('New panel')}</h3>
          <input className="input" value={p.title} maxLength={200} onChange={(e) => edit({ title: e.target.value })} placeholder={t('Title')} aria-label={t('Title')} />
          <textarea className="input" rows={4} value={p.text} maxLength={2000} onChange={(e) => edit({ text: e.target.value })} placeholder={t('Text')} aria-label={t('Text')} />
          <input className="input" value={p.image} maxLength={500} onChange={(e) => edit({ image: e.target.value })} placeholder={t('Large image (link)')} aria-label={t('Large image (link)')} />
          <div className="field-row fit"><input type="color" value={p.color} onChange={(e) => edit({ color: e.target.value })} aria-label={t('Colour')} /><span className="muted">{t('Colour')}</span></div>

          <h3>{t('Types of tickets')} {p.kinds.length}/{MAX_KINDS}</h3>
          <p className="muted">{t('Without any type, the panel has a single button.')}</p>
          {p.kinds.map((k, i) => (
            <div key={i} className="kind-edit">
              <div className="field-row">
                <input className="input emoji-input" value={k.emoji} onFocus={(e) => e.target.select()} onChange={(e) => editKind(i, { emoji: e.target.value.trim() })} aria-label={t('Emoji')} />
                <input className="input" value={k.name} maxLength={80} onChange={(e) => editKind(i, { name: e.target.value })} placeholder={t('Name')} aria-label={t('Name')} />
                <button className="icon-btn" aria-label={t('Delete')} onClick={() => edit({ kinds: p.kinds.toSpliced(i, 1) })}><Trash size={17} /></button>
              </div>
              {p.menu && <input className="input" value={k.hint} maxLength={100} onChange={(e) => editKind(i, { hint: e.target.value })} placeholder={t('Description (shown in a menu)')} aria-label={t('Description (shown in a menu)')} />}
              <select className="input" value={k.roleId} onChange={(e) => editKind(i, { roleId: e.target.value })} aria-label={t('Team role')}><option value="">{t('Team of the panel')}</option>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
            </div>
          ))}
          <button className="btn small" disabled={p.kinds.length >= MAX_KINDS} onClick={() => edit({ kinds: [...p.kinds, { name: '', emoji: '🎫', hint: '', roleId: '' }] })}><Plus size={15} /> {t('Add a type')}</button>
          {p.kinds.length > 0 && <label className="check"><input type="checkbox" checked={p.menu} onChange={(e) => edit({ menu: e.target.checked })} /><span>{t('Show them in a drop-down menu')}</span></label>}
          {(!p.kinds.length || p.menu) && <input className="input" value={p.button} maxLength={80} onChange={(e) => edit({ button: e.target.value })} placeholder={t('Button text')} aria-label={t('Button text')} />}

          <h3>{t('Tickets')}</h3>
          <label className="setting"><span>{t('Team role')}</span><select className="input" value={p.roleId} onChange={(e) => edit({ roleId: e.target.value })}>{roleOptions}</select></label>
          <label className="setting"><span>{t('Category')}</span><select className="input" value={p.parentId} onChange={(e) => edit({ parentId: e.target.value })}><option value="">{t('None')}</option>{d.channels.filter((c) => c.type === 'category').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <textarea className="input" rows={3} value={p.opening} maxLength={1000} onChange={(e) => edit({ opening: e.target.value })} placeholder={t('First message of the ticket')} aria-label={t('First message of the ticket')} />
        </div>
        <div className="panel-preview">
          <h3>{t('Preview')}</h3>
          <div className="components"><Component c={panelBox(p, true)} /></div>
          <label className="setting"><span>{t('Channel')}</span><select className="input" value={p.channelId} disabled={!!p.messageId} onChange={(e) => edit({ channelId: e.target.value })}><option value="">{t('Choose')}</option>{texts.map((c) => <option key={c.id} value={c.id}>#{c.name}</option>)}</select></label>
          <div className="field-row fit">
            <button className="btn primary" disabled={busy || !ready} onClick={async () => {
              setBusy(true)
              await attempt(() => modules()!.tickets.publish(d.id, p), p.messageId ? t('Panel updated') : t('Panel posted'))
              setBusy(false)
            }}>{busy ? <span className="spinner" /> : p.messageId ? t('Update the panel') : t('Post the panel')}</button>
            <button className="btn" onClick={() => set({ panel: emptyPanel() })}>{p.messageId ? t('Cancel') : t('Start over')}</button>
          </div>
        </div>
      </div>
      {m.panels.length > 0 && (
        <>
          <h3>{t('Posted panels')}</h3>
          <ul className="facts">
            {m.panels.map((x) => (
              <li key={x.messageId}>
                <span className="who"><span><b>{x.title || t('Tickets')}</b><small>#{nameOf(x.channelId)}</small></span></span>
                <button className="btn small" disabled={p.messageId === x.messageId} onClick={() => set({ panel: x })}>{t('Edit')}</button>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  )
}
