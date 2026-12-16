import { useState, type CSSProperties } from 'react'
import { Box, House, Menu, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react'
import { roles, type Role, type Settings } from './editor'
import { useDrawerFocus } from './useDrawerFocus'
import './preview.css'

type Props = {
  role: Role
  settings: Settings
  drawer: boolean
  onCollapse: () => void
}

export default function HomePreview({ role, settings, drawer, onCollapse }: Props) {
  const [open, setOpen] = useState(false)
  const closeMenu = () => setOpen(false)
  const { triggerRef, drawerProps } = useDrawerFocus(open, closeMenu)
  const { title, collapsed, showProfile, showGreeting, greeting, showEmpty } = settings
  const { color, initial, label } = roles[role]
  const page = title.trim() || '홈'
  const toggle = drawer ? '메뉴 열기' : collapsed ? '사이드바 펼치기' : '사이드바 접기'

  return (
    <section
      className="home-preview" aria-label={label + ' 홈 미리보기'}
      style={{ '--home-bg': color } as CSSProperties}
      data-role={role} data-drawer={drawer} data-collapsed={!drawer && collapsed}
    >
      {open && <button className="drawer-shade" tabIndex={-1} aria-label="메뉴 배경 닫기" onClick={closeMenu} />}
      {(!drawer || open) && (
        <nav className="home-sidebar" aria-label="미리보기 메뉴" {...(open && drawerProps)}>
          <div className="home-brand">
            <Box />
            <strong>Workspace</strong>
            {drawer && <button aria-label="메뉴 닫기" onClick={closeMenu}><X /></button>}
          </div>
          <button className="home-link" aria-current="page" title={page} onClick={closeMenu}>
            <House /><span>{page}</span>
          </button>
        </nav>
      )}
      <div className="home-view" inert={open}>
        <div className="home-topbar">
          <button
            title={toggle} aria-label={toggle} aria-expanded={drawer ? open : !collapsed}
            onClick={drawer ? (event) => {
              triggerRef.current = event.currentTarget
              setOpen(true)
            } : onCollapse}
          >
            {drawer ? <Menu /> : collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
          </button>
          <strong>{page}</strong>
          {showProfile && <span className="profile"><b>{initial}</b>{label}</span>}
        </div>
        <div className="home-body">
          {showGreeting && <h2>{greeting} <span>{label}님!</span></h2>}
          {showEmpty && (
            <div className="empty-home">
              <img src="/empty.svg" alt="" />
              <h3>아직 콘텐츠가 없어요</h3>
              <p>추가한 콘텐츠가 이곳에 표시됩니다.</p>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
