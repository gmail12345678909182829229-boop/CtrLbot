import { useState } from 'react'
import { EXTENSIONS, type ExtId } from '../extensions'
import { t } from '../i18n'
import { useStore } from '../store'
import { Close, Plus } from './icons'
import { SnippetOptions } from './Library'

const fold = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

function Replacements() {
  const list = useStore((s) => s.settings.replacements)
  const save = (replacements: [string, string][]): void => useStore.getState().apply({ replacements })
  const edit = (i: number, side: 0 | 1, value: string): void => save(list.map((x, j) => (j === i ? (side ? [x[0], value] : [value, x[1]]) : x)))
  return (
    <div className="ext-options">
      {list.map(([from, to], i) => (
        <div key={i} className="field-row">
          <input className="input small" value={from} maxLength={100} onChange={(e) => edit(i, 0, e.target.value)} placeholder={t('When I write')} aria-label={t('When I write')} />
          <input className="input small" value={to} maxLength={500} onChange={(e) => edit(i, 1, e.target.value)} placeholder={t('Send instead')} aria-label={t('Send instead')} />
          <button className="icon-btn" onClick={() => save(list.filter((_, j) => j !== i))} aria-label={t('Remove')}><Close size={16} /></button>
        </div>
      ))}
      <button className="btn small" onClick={() => save([...list, ['', '']])}><Plus size={15} /> {t('Add')}</button>
    </div>
  )
}

function Css() {
  const css = useStore((s) => s.settings.css)
  const [text, setText] = useState(css)
  return (
    <div className="ext-options">
      <textarea className="input mono" rows={7} value={text} spellCheck={false} onChange={(e) => setText(e.target.value)} onBlur={() => useStore.getState().apply({ css: text })} placeholder={'.message { border-radius: 14px; }'} aria-label={t('Your own CSS')} />
      <button className="btn small" disabled={text === css} onClick={() => useStore.getState().apply({ css: text })}>{t('Apply')}</button>
      <small className="muted">{t('Only paste a style you understand. Links to other sites are removed, and it does not apply in the settings, so you can always turn it off here.')}</small>
    </div>
  )
}

const OPTIONS: Partial<Record<ExtId, () => React.ReactNode>> = { replace: Replacements, css: Css, snippets: SnippetOptions }

const SHOWN = [['all', 'All plugins'], ['on', 'Turned on'], ['off', 'Turned off']] as const

export default function Extensions() {
  const on = useStore((s) => s.settings.extensions)
  const [query, setQuery] = useState('')
  const [shown, setShown] = useState<(typeof SHOWN)[number][0]>('all')
  const q = fold(query.trim())
  const all = EXTENSIONS.flatMap((g) => g.list)
  const count = { all: all.length, on: all.filter((x) => on[x.id]).length, off: all.filter((x) => !on[x.id]).length }
  const groups = EXTENSIONS.map((g) => ({ ...g, list: g.list.filter((x) => (shown === 'all' || !!on[x.id] === (shown === 'on')) && fold(t(x.name) + ' ' + t(x.about)).includes(q)) })).filter((g) => g.list.length)
  const toggle = (id: ExtId, value: boolean): void => useStore.getState().apply({ extensions: { ...useStore.getState().settings.extensions, [id]: value } })
  return (
    <>
      <h2>{t('Plugins')}</h2>
      <p className="muted">{t('Extras you turn on when you want them. They work right away, on this device only.')}</p>
      <div className="field-row ext-find">
        <input className="input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Search a plugin')} aria-label={t('Search a plugin')} />
        {SHOWN.map(([id, name]) => <button key={id} className={'chip-btn' + (shown === id ? ' on' : '')} aria-pressed={shown === id} onClick={() => setShown(id)}>{t(name)} {count[id]}</button>)}
      </div>
      {groups.map((g) => (
        <section key={g.title}>
          <h3>{t(g.title)}</h3>
          <div className="plugins">
            {g.list.map((x) => {
              const Options = OPTIONS[x.id]
              return (
                <div key={x.id} className={'plugin' + (on[x.id] && Options ? ' wide' : '')}>
                  <label className="toggle-row">
                    <b>{t(x.name)}</b>
                    <input type="checkbox" role="switch" checked={!!on[x.id]} onChange={(e) => toggle(x.id, e.target.checked)} />
                    <small>{t(x.about)}</small>
                  </label>
                  {on[x.id] && Options && <Options />}
                </div>
              )
            })}
          </div>
        </section>
      ))}
      {!groups.length && <p className="empty-note center">{t('Nothing found.')}</p>}
    </>
  )
}
