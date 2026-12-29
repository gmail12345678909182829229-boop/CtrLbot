import { useCallback, useEffect, useState } from 'react'
import { COMMANDS } from '../commands'
import { explain } from '../discord/bot'
import { locale, t } from '../i18n'
import { modules, useStore } from '../store'

/** Which slash commands exist on the server. Discord itself keeps the list. */
export default function CommandList() {
  const id = useStore((s) => s.serverDetail!.id)
  const toast = useStore((s) => s.toast)
  const [saved, setSaved] = useState<{ on: string[]; taken: string[] } | null>(null)
  const [wanted, setWanted] = useState<string[]>([])
  const [problem, setProblem] = useState('')
  const [progress, setProgress] = useState('')
  const load = useCallback(async () => {
    setProblem('')
    try {
      const state = await modules()!.commands.state(id)
      setSaved(state)
      setWanted(state.on)
    } catch (e) {
      setProblem(explain(e))
    }
  }, [id])
  useEffect(() => void load(), [load])

  const save = async (names: string[]): Promise<void> => {
    setProgress('…')
    try {
      await modules()!.commands.set(id, names, (done, total) => setProgress(`${done}/${total}`))
      toast(t('Commands updated. Restart Discord if you do not see them yet.'), 'success')
    } catch (e) {
      toast(explain(e), 'error')
    }
    await load()
    setProgress('')
  }

  if (problem) return <><p className="notice warn">{problem}</p><button className="btn" onClick={load}>{t('Try again')}</button></>
  if (!saved) return <span className="spinner" />
  const free = COMMANDS.filter((c) => !saved.taken.includes(c.name)).map((c) => c.name)
  const changed = wanted.length !== saved.on.length || wanted.some((n) => !saved.on.includes(n))
  const all = free.every((n) => wanted.includes(n))
  const fr = locale().startsWith('fr')
  return (
    <>
      <p className="muted">{t('In CtrLbot, just type / in the message box. Turn them on here to use them in Discord too: each one only shows to people who have the matching permission.')}</p>
      <label className="check all"><input type="checkbox" checked={all} disabled={!!progress} onChange={() => setWanted(all ? [] : free)} /><span><b>{t('Every command')}</b></span></label>
      <div className="command-list">
        {COMMANDS.map((c) => {
          const taken = saved.taken.includes(c.name)
          return (
            <label key={c.name} className="check">
              <input type="checkbox" checked={wanted.includes(c.name)} disabled={taken || !!progress} onChange={(e) => setWanted(e.target.checked ? [...wanted, c.name] : wanted.filter((n) => n !== c.name))} />
              <span>{c.icon} <b>/{c.name}</b><small>{taken ? t('Already used by another program of this bot.') : fr ? c.description_localizations.fr : c.description}</small></span>
            </label>
          )
        })}
      </div>
      <button className="btn primary" disabled={!changed || !!progress} onClick={() => void save(wanted)}>{progress ? <><span className="spinner" /> {progress}</> : t('Save')}</button>
    </>
  )
}
