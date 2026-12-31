import { useEffect, useState } from 'react'

type Api = {
  version: () => Promise<string>
  check: () => void
  install: () => void
  onStatus: (listener: (status: { state: string; percent?: number }) => void) => void
}

const api = (window as unknown as { updates?: Api }).updates
const text: Record<string, string> = {
  checking: 'بيدور...', none: 'البرنامج محدث', error: 'مقدرش يدور، جرب تاني', downloading: 'بينزل التحديث',
}

export default function Updates() {
  const [version, setVersion] = useState('')
  const [state, setState] = useState<{ state: string; percent?: number }>({ state: '' })
  useEffect(() => {
    api?.version().then(setVersion)
    api?.onStatus(setState)
  }, [])
  if (!api) return null

  return (
    <div className="updates">
      {state.state === 'ready'
        ? <button className="ready" onClick={api.install}><span>⬆️</span>ثبّت التحديث</button>
        : <button onClick={api.check}><span>🔄</span>تحديث</button>}
      <small>{text[state.state]} {state.percent ? `${Math.round(state.percent)}%` : ''}</small>
      <small>{version}</small>
    </div>
  )
}
