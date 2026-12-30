import type { CSSProperties } from 'react'
import type { Field } from './records'

type Props = {
  field: Field
  value?: string
  disabled?: boolean
  change?: (value: string) => void
  style?: CSSProperties
}

// A standalone control is uncontrolled. Typing never changes the screen definition.
export default function FieldInput({ field, value, disabled, change, style }: Props) {
  const { name, label, type, required, placeholder, options, maxLength, min, max } = field
  const props = { name, disabled, required, style }
  const text = label + (required ? ' (필수)' : '')
  if (type === 'checkbox') {
    return (
      <label className="field-check">
        <input {...props} type="checkbox" checked={value === undefined ? undefined : value === 'true'}
          onChange={e => change?.(String(e.currentTarget.checked))} />
        {text}
      </label>
    )
  }
  return (
    <label>
      {text}
      {type === 'file' ? <input {...props} type="file" />
        : type === 'select' ? (
          <select {...props} value={value} onChange={e => change?.(e.currentTarget.value)}>
            <option value="">{placeholder || '선택하세요'}</option>
            {options?.map(option => <option key={option}>{option}</option>)}
          </select>
        ) : type === 'textarea' ? (
          <textarea {...props} value={value} rows={7} maxLength={maxLength} placeholder={placeholder}
            onChange={e => change?.(e.currentTarget.value)} />
        ) : (
          <input {...props} type={type} value={value} maxLength={maxLength} min={min} max={max}
            step={type === 'number' ? 'any' : undefined} placeholder={placeholder}
            onChange={e => change?.(e.currentTarget.value)} />
        )}
    </label>
  )
}
