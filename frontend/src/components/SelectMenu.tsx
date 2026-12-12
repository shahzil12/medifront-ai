import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown } from 'lucide-react'

interface ParsedOption {
  value: string
  label: string
  disabled?: boolean
}

interface SelectMenuProps {
  value?: string | number
  onChange: (e: { target: { value: string } }) => void
  className?: string
  disabled?: boolean
  required?: boolean
  'aria-label'?: string
  children: React.ReactNode
}

function extractText(node: React.ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node)
  }
  if (Array.isArray(node)) {
    return node.map(extractText).join('')
  }
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractText(node.props.children)
  }
  return ''
}

function parseOptions(children: React.ReactNode): ParsedOption[] {
  const result: ParsedOption[] = []
  React.Children.forEach(children, (child) => {
    if (!child) return
    if (Array.isArray(child)) {
      result.push(...parseOptions(child))
      return
    }
    if (!React.isValidElement<{ value?: string | number; disabled?: boolean; children?: React.ReactNode }>(child)) {
      return
    }
    if (child.type === React.Fragment) {
      result.push(...parseOptions(child.props.children))
      return
    }
    if (child.type === 'option') {
      const label = extractText(child.props.children).trim()
      const val =
        child.props.value !== undefined ? String(child.props.value) : label
      result.push({
        value: val,
        label,
        disabled: Boolean(child.props.disabled),
      })
    } else if (child.props.children) {
      result.push(...parseOptions(child.props.children))
    }
  })
  return result
}

export const SelectMenu: React.FC<SelectMenuProps> = ({
  value,
  onChange,
  className = 'clinical-input',
  disabled = false,
  required = false,
  'aria-label': ariaLabel,
  children,
}) => {
  const [open, setOpen] = useState(false)
  const [highlightIndex, setHighlightIndex] = useState<number>(-1)
  const [coords, setCoords] = useState<{
    top: number
    left: number
    minWidth: number
    openUp: boolean
  }>({ top: 0, left: 0, minWidth: 160, openUp: false })

  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)

  const options = useMemo(() => parseOptions(children), [children])
  const stringValue = value !== undefined && value !== null ? String(value) : ''

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === stringValue) ?? options[0],
    [options, stringValue]
  )

  const isCompact = className.includes('text-xs')
  const isAutoWidth = className.includes('!w-auto') || className.includes('w-auto')
  const colSpanClasses = className
    .split(/\s+/)
    .filter((tok) => /^(?:sm:|md:|lg:|xl:)?col-span-\d+$/.test(tok))
    .join(' ')

  const updatePosition = () => {
    const el = triggerRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const spaceBelow = window.innerHeight - rect.bottom
    const spaceAbove = rect.top
    const estimatedHeight = Math.min(260, options.length * 38 + 14)
    const openUp = spaceBelow < estimatedHeight && spaceAbove > spaceBelow
    const left = Math.min(
      Math.max(8, rect.left),
      Math.max(8, window.innerWidth - Math.max(rect.width, 180) - 8)
    )
    setCoords({
      top: openUp ? rect.top - 6 : rect.bottom + 6,
      left,
      minWidth: rect.width,
      openUp,
    })
  }

  useEffect(() => {
    if (!open) return
    updatePosition()
    const selectedIdx = options.findIndex((opt) => opt.value === stringValue)
    setHighlightIndex(selectedIdx >= 0 ? selectedIdx : 0)

    const handleOutside = (evt: MouseEvent) => {
      const target = evt.target as Node
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return
      }
      setOpen(false)
    }
    const handleScroll = (evt: Event) => {
      if (menuRef.current?.contains(evt.target as Node)) return
      updatePosition()
    }
    const handleResize = () => updatePosition()

    document.addEventListener('mousedown', handleOutside)
    window.addEventListener('scroll', handleScroll, true)
    window.addEventListener('resize', handleResize)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      window.removeEventListener('scroll', handleScroll, true)
      window.removeEventListener('resize', handleResize)
    }
  }, [open, options.length, stringValue])

  const selectOption = (opt: ParsedOption) => {
    if (opt.disabled) return
    onChange({ target: { value: opt.value } })
    setOpen(false)
    triggerRef.current?.focus()
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return
    if (!open) {
      if (
        e.key === 'ArrowDown' ||
        e.key === 'ArrowUp' ||
        e.key === 'Enter' ||
        e.key === ' '
      ) {
        e.preventDefault()
        setOpen(true)
      }
      return
    }
    if (e.key === 'Escape' || e.key === 'Tab') {
      setOpen(false)
      return
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setHighlightIndex((prev) => {
        for (let i = 1; i <= options.length; i++) {
          const next = (prev + i) % options.length
          if (!options[next]?.disabled) return next
        }
        return prev
      })
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setHighlightIndex((prev) => {
        for (let i = 1; i <= options.length; i++) {
          const next = (prev - i + options.length) % options.length
          if (!options[next]?.disabled) return next
        }
        return prev
      })
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      const opt = options[highlightIndex]
      if (opt) selectOption(opt)
    }
  }

  return (
    <div
      className={`relative ${isAutoWidth ? 'inline-block w-auto' : 'w-full'} ${colSpanClasses}`}
    >
      {required && (
        <input
          type="text"
          tabIndex={-1}
          required
          aria-hidden="true"
          value={stringValue}
          onChange={() => {}}
          className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
        />
      )}

      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        onKeyDown={handleKeyDown}
        className={`${className} flex items-center justify-between gap-2.5 text-left ${
          open ? 'border-brand ring-2 ring-accent/40' : ''
        } ${disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
      >
        <span
          className={`truncate ${
            stringValue === '' ? 'text-muted' : 'text-ink'
          }`}
        >
          {selectedOption?.label ?? 'Select...'}
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180 text-brand' : 'text-muted-icon'
          }`}
          strokeWidth={1.5}
        />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            aria-label={ariaLabel}
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              minWidth: Math.max(coords.minWidth, 168),
              transform: coords.openUp ? 'translateY(-100%)' : undefined,
            }}
            className="z-[80] max-h-64 max-w-[min(360px,calc(100vw-16px))] overflow-y-auto rounded-[10px] border border-line bg-surface p-1.5 floating-layer"
          >
            {options.map((opt, idx) => {
              const isSelected = opt.value === stringValue
              const isHighlighted = idx === highlightIndex
              return (
                <button
                  key={`${opt.value}-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  disabled={opt.disabled}
                  onMouseEnter={() => setHighlightIndex(idx)}
                  onClick={() => selectOption(opt)}
                  className={`flex w-full items-center justify-between gap-3 rounded-[6px] px-3 py-2 text-left transition-colors duration-150 ${
                    isCompact ? 'text-xs' : 'text-sm'
                  } ${
                    opt.disabled
                      ? 'cursor-not-allowed text-muted-icon opacity-60'
                      : isSelected
                        ? 'bg-tint font-semibold text-brand'
                        : isHighlighted
                          ? 'bg-tint-soft text-brand'
                          : 'text-ink hover:bg-tint-soft hover:text-brand'
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  {isSelected && (
                    <Check
                      className="h-3.5 w-3.5 shrink-0 text-brand"
                      strokeWidth={2}
                    />
                  )}
                </button>
              )
            })}
          </div>,
          document.body
        )}
    </div>
  )
}
