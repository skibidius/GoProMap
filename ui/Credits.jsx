import React, { useState } from 'react'
import { Copy, Check, Download } from 'lucide-react'
import { creditText, mapCredits } from '../lib/credits.mjs'
import { save } from '../lib/files.mjs'
import { Switch } from './common'

export function CreditSwitch({
  s,
  meta,
  tiles,
  update,
  exporting = false,
  onlyMap = false,
  readOnly = false,
}) {
  const [copied, setCopied] = useState(false)
  const sources = mapCredits(s, meta, tiles)
  const text = creditText(s, meta, tiles, onlyMap)
  if (!text || (!sources.length && !exporting)) return null
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2400)
    } catch {
      download()
    }
  }
  const download = () =>
    save(new Blob([text + '\n'], { type: 'text/plain;charset=utf-8' }), 'GoProMap-sources.txt')
  return (
    <div className="sourceChoice">
      {!!sources.length && !readOnly && (
        <Switch
          label="Источники в кадре"
          value={s.showCredit}
          change={(showCredit) => update({ showCredit })}
        />
      )}
      {(!s.showCredit || exporting) && (
        <>
          {!s.showCredit && !!sources.length && (
            <p className="hint">
              Подпись скрыта. При публикации укажите источники в титрах или описании. Если карта занимает
              основную часть видео, оставьте подпись в кадре.
            </p>
          )}
          <div className="sourceActions">
            <button className="link" onClick={copy}>
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? 'Скопировано' : 'Скопировать источники'}
            </button>
            <button className="link" onClick={download} title="Скачать источники">
              <Download size={14} />
              TXT
            </button>
          </div>
        </>
      )}
    </div>
  )
}
