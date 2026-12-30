import React, { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, X, ChevronRight, Plus, Minus } from 'lucide-react'
import { clamp } from '../lib/track.mjs'

export function IconButton({ icon: Icon, label, active, size = 18, className = '', children, ...props }) {
  return (
    <button
      type="button"
      className={'iconButton ' + className + (active ? ' active' : '')}
      title={label}
      aria-label={label}
      {...props}
    >
      {Icon && <Icon size={size} strokeWidth={1.85} />}
      {children}
    </button>
  )
}
export function Segments({ value, options, change, icons = false, label }) {
  return (
    <div className={'segments' + (icons ? ' icons' : '')} role="group" aria-label={label}>
      {options.map(([id, text, Icon, disabled]) => (
        <button
          type="button"
          key={id}
          title={text}
          aria-label={label === 'Проекция карты' ? 'Проекция ' + text : text}
          disabled={disabled}
          aria-pressed={id === value}
          className={id === value ? 'selected' : ''}
          onClick={() => change(id)}
        >
          {Icon && <Icon size={icons ? 18 : 15} strokeWidth={1.8} />}
          {!icons && text}
        </button>
      ))}
    </div>
  )
}
export function Switch({ value, label, hint, change, disabled }) {
  return (
    <button
      type="button"
      className="switchRow row"
      role="switch"
      aria-checked={!!value}
      disabled={disabled}
      onClick={() => change(!value)}
    >
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <span className={'switch ' + (value ? 'on' : '')}>
        <i />
      </span>
    </button>
  )
}
export function Range({
  value,
  min = 0,
  max = 100,
  step = 1,
  change,
  label,
  unit = '',
  digits = 0,
  compact = false,
}) {
  const [draft, setDraft] = useState(null)
  const commit = () => {
    if (draft != null && draft.trim() !== '' && Number.isFinite(+draft)) change(clamp(+draft, min, max))
    setDraft(null)
  }
  return (
    <div className={'row slider' + (compact ? ' compact' : '')}>
      <label>{label}</label>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ '--progress': clamp((100 * (value - min)) / (max - min), 0, 100) + '%' }}
        aria-label={label}
        onChange={(e) => change(+e.target.value)}
      />
      <div className="valueBox">
        <input
          type="text"
          inputMode="decimal"
          aria-label={label + ' числом'}
          value={draft ?? value.toFixed(digits)}
          onFocus={(e) => e.target.select()}
          onBlur={commit}
          onChange={(e) => setDraft(e.target.value.replace(',', '.'))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.target.blur()
            if (e.key === 'Escape') setDraft(null)
          }}
        />
        {unit && <span>{unit}</span>}
      </div>
    </div>
  )
}
export function Select({ value, change, label, options, wide = false }) {
  return (
    <label className={'row selectRow' + (wide ? ' wide' : '')}>
      {label}
      <span className="selectBox">
        <select aria-label={label} value={value} onChange={(e) => change(e.target.value)}>
          {options.map(([k, t, d]) => (
            <option value={k} key={k} disabled={d}>
              {t}
            </option>
          ))}
        </select>
        <ChevronDown size={14} />
      </span>
    </label>
  )
}
export function Color({ label, value, change }) {
  return (
    <label className="row color">
      {label}
      <span className="colorBox">
        <i style={{ background: value }} />
        {value.toUpperCase()}
        <input type="color" aria-label={label} value={value} onChange={(e) => change(e.target.value)} />
      </span>
    </label>
  )
}
export function Section({ title, right, children, fold = false, open = false, inner = false }) {
  const [expanded, setExpanded] = useState(open)
  return (
    <section className={'group' + (inner ? ' inner' : '') + (fold && !expanded ? ' collapsed' : '')}>
      {title && (
        <div className="groupHead">
          {fold ? (
            <button className="disclosure" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>
              <h3>{title}</h3>
              {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
            </button>
          ) : (
            <h3>{title}</h3>
          )}
          {right}
        </div>
      )}
      {(!fold || expanded) && children}
    </section>
  )
}

export function Modal({ title, children, close, width = 460, className = '' }) {
  const ref = useRef()
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={'modal ' + className}
      style={{ '--modal': width + 'px' }}
      onCancel={(e) => {
        e.preventDefault()
        close?.()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close?.()
      }}
    >
      <div className="dialogBody">
        <div className="modalHead">
          <h2>{title}</h2>
          {close && <IconButton icon={X} label="Закрыть" onClick={close} />}
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function Swatches({ value, change }) {
  return (
    <div className="swatches">
      {['#087cff', '#36b888', '#ffca54', '#e45826', '#d52a58', '#8259da', '#ffffff'].map((v) => (
        <button
          key={v}
          title={v}
          aria-label={v}
          aria-pressed={v === value}
          onClick={() => change(v)}
          style={{ background: v }}
        >
          {v === value && (
            <Check
              size={14}
              strokeWidth={3}
              color={v === '#ffffff' || v === '#ffca54' ? '#161921' : '#fff'}
            />
          )}
        </button>
      ))}
      <label className="spectrum" title="Свой цвет">
        <Plus size={14} />
        <input aria-label="Свой цвет" type="color" value={value} onChange={(e) => change(e.target.value)} />
      </label>
    </div>
  )
}

export function Stepper({ label, value, change, min, max, step = 1, unit = '' }) {
  return (
    <div className="row">
      <span>{label}</span>
      <div className="stepper">
        <IconButton
          label="Уменьшить"
          size={14}
          icon={Minus}
          onClick={() => change(clamp(value - step, min, max))}
        />
        <span>
          {value}
          {unit}
        </span>
        <IconButton
          label="Увеличить"
          size={14}
          icon={Plus}
          onClick={() => change(clamp(value + step, min, max))}
        />
      </div>
    </div>
  )
}
