import { useEffect, useRef, type KeyboardEvent } from 'react'

export function useDrawerFocus(active: string | boolean | null, close: () => void) {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const ref = useRef<HTMLElement>(null)

  useEffect(() => {
    if (active) {
      ref.current?.querySelector('button')?.focus()
    } else {
      triggerRef.current?.focus()
      triggerRef.current = null
    }
  }, [active])

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape') {
      close()
      return
    }
    if (event.key !== 'Tab') return
    const controls = event.currentTarget.querySelectorAll<HTMLElement>('button:enabled, input:enabled')
    const first = controls[0]
    const last = controls[controls.length - 1]
    if (event.target === (event.shiftKey ? first : last)) {
      event.preventDefault()
      const next = event.shiftKey ? last : first
      next.focus()
    }
  }

  return { triggerRef, drawerProps: { ref, onKeyDown } }
}

export type DrawerProps = ReturnType<typeof useDrawerFocus>['drawerProps']
