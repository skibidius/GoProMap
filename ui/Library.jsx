import React, { useEffect, useState } from 'react'
import { Film, FolderOpen, LoaderCircle, Orbit, Satellite, Check, ChevronRight, Search } from 'lucide-react'
import { Modal } from './common'
import { formatTime } from '../lib/style.mjs'
import { formatSize } from '../lib/files.mjs'
import { libraryWorker } from '../lib/workers.mjs'

export function useLibrary() {
  const [files, setFiles] = useState([]),
    [rows, setRows] = useState([])
  useEffect(() => {
    if (!files.length) return
    let index = 0
    const worker = libraryWorker()
    const next = () => {
      if (index === files.length) {
        worker.terminate()
        return
      }
      worker.postMessage({ file: files[index], index })
    }
    worker.onmessage = ({ data }) => {
      setRows((old) => [...old, data])
      index++
      next()
    }
    worker.onerror = () => {
      worker.terminate()
      setRows((old) => files.map((_, i) => old[i] || { index: i, unknown: true }))
    }
    next()
    return () => worker.terminate()
  }, [files])
  const replace = (next) => {
    setRows([])
    setFiles(next)
  }
  return { files, rows, replace }
}
export function Library({ lib, current, open, choose, close }) {
  const { files, rows } = lib
  const [gpsOnly, setOnly] = useState(false),
    [search, setSearch] = useState('')
  const gps = rows.filter((r) => r.coverage > 0).length
  const filtered = files
    .map((file, i) => ({ file, row: rows[i], i }))
    .filter(
      ({ file, row }) =>
        (!gpsOnly || row?.coverage > 0) && file.name.toLowerCase().includes(search.toLowerCase()),
    )
  return (
    <Modal title="Клипы" width={690} close={close} className="library">
      <div className="libraryHead">
        <div className="search">
          <Search size={16} />
          <input
            aria-label="Поиск по имени файла"
            className="textInput"
            placeholder="Поиск по имени"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <button
          className={'secondary' + (gpsOnly ? ' picked' : '')}
          aria-pressed={gpsOnly}
          onClick={() => setOnly(!gpsOnly)}
        >
          <Satellite size={15} />С GPS · {gps}
        </button>
        <button className="secondary" onClick={choose}>
          <FolderOpen size={15} />
          Папка
        </button>
      </div>
      <div className="scanInfo">
        {rows.length === files.length
          ? 'Проверено ' + files.length + ' файлов'
          : 'Читаю данные · ' + rows.length + ' / ' + files.length}{' '}
        · фильтр «Спорт»
      </div>
      <div className="libraryRows">
        {filtered.map(({ file, row, i }) => (
          <button
            key={i}
            onClick={() => open(file)}
            className={'clipRow' + (file === current ? ' selected' : '')}
          >
            {file === current ? <Check size={18} /> : <Film size={18} />}
            <div>
              <b>{file.name}</b>
              <small>
                {row?.width ? row.width + ' × ' + row.height + ' · ' + formatTime(row.duration) + ' · ' : ''}
                {formatSize(file.size)}
              </small>
            </div>
            {!row ? (
              <LoaderCircle className="spin" size={16} />
            ) : (
              <>
                {row.hasGyro && <Orbit className="gyroOk" size={16} />}
                <span className={row.coverage ? 'fixed' : ''}>
                  {row.coverage
                    ? 'GPS · ' + formatTime(row.coverage, 1)
                    : row.unknown
                      ? 'Нет данных'
                      : 'Без GPS'}
                </span>
              </>
            )}
            <ChevronRight size={16} />
          </button>
        ))}
        {!filtered.length && <p>Нет подходящих роликов</p>}
      </div>
      <p className="hint">
        Время GPS — суммарная длительность пригодных участков. При выборе клипа откроется первый из них. Файлы
        доступны до перезагрузки вкладки.
      </p>
    </Modal>
  )
}
