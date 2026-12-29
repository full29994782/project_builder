import { useEffectEvent, useLayoutEffect, useRef } from 'react'

const controlsSelector = 'button:enabled, input:enabled, select:enabled, textarea:enabled'

export function useDrawerFocus(active: string | null, close: () => void) {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const ref = useRef<HTMLElement>(null)
  const previousDrawer = useRef<HTMLElement>(null)

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    const drawer = ref.current
    if (!drawer || event.defaultPrevented || event.isComposing) return
    // 제목 등 초점을 받지 않는 영역을 클릭하면 키 이벤트가 body에서 시작한다.
    const fromBody = event.target === document.body
    if (!fromBody && !(event.target instanceof Node && drawer.contains(event.target))) return
    if (event.key === 'Escape') {
      close()
      return
    }
    if (event.key !== 'Tab') return
    const controls = Array.from(drawer.querySelectorAll<HTMLElement>(controlsSelector)).filter(control => control.getClientRects().length)
    const first = controls[0]
    const last = controls[controls.length - 1]
    if (fromBody || event.target === (event.shiftKey ? first : last)) {
      event.preventDefault()
      const next = event.shiftKey ? last : first
      next.focus()
    }
  })

  useLayoutEffect(() => {
    if (active) {
      previousDrawer.current = ref.current
      ref.current?.querySelector<HTMLButtonElement>('.mobile-control, .home-brand button')?.focus()
      document.addEventListener('keydown', onKeyDown)
      return () => document.removeEventListener('keydown', onKeyDown)
    } else {
      const trigger = triggerRef.current
      if (trigger && !trigger.getClientRects().length) {
        // 넓은 화면에서 열기 버튼이 사라지면 같은 패널의 첫 컨트롤로 이동한다.
        const controls = previousDrawer.current?.querySelectorAll<HTMLElement>(controlsSelector)
        Array.from(controls ?? []).find((control) => control.getClientRects().length)?.focus()
      } else {
        trigger?.focus()
      }
      triggerRef.current = null
      previousDrawer.current = null
    }
  }, [active])

  return { triggerRef, drawerProps: { ref } }
}

export type DrawerProps = ReturnType<typeof useDrawerFocus>['drawerProps']
