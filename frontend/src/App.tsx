import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft, ChevronRight, CloudOff, Eye, Files, FolderPlus, Monitor, Settings2,
  ShieldCheck, Smartphone, UserRound,
} from 'lucide-react'
import { initialSettings, roles, type Role, type Section } from './editor'
import { Pages, Properties, Requirements } from './Panels'
import HomePreview from './HomePreview'
import ProjectDialog from './ProjectDialog'
import type { Generation } from './projects'
import { useDrawerFocus } from './useDrawerFocus'

const drawerQuery = window.matchMedia('(width < 1024px)')
type Drawer = 'pages' | 'properties' | 'menu'

function App() {
  const [role, setRole] = useState<Role>('user')
  const [settings, setSettings] = useState(initialSettings)
  const [section, setSection] = useState<Section>('page')
  const [preview, setPreview] = useState(false)
  const [creating, setCreating] = useState(false)
  const [lastGeneration, setLastGeneration] = useState<Generation | null>(null)
  const [phone, setPhone] = useState(false)
  const [narrow, setNarrow] = useState(drawerQuery.matches)
  const pagesButton = useRef<HTMLButtonElement>(null)
  const propertiesButton = useRef<HTMLButtonElement>(null)
  const [activeDrawer, setActiveDrawer] = useState<Drawer | null>(null)
  const panel = activeDrawer === 'menu' ? null : activeDrawer
  const closeDrawer = () => setActiveDrawer(null)
  const { triggerRef, drawerProps } = useDrawerFocus(activeDrawer, closeDrawer)

  function openDrawer(name: Drawer, button: HTMLButtonElement) {
    triggerRef.current = button
    setActiveDrawer(name)
  }

  function dismissDrawer() {
    triggerRef.current = null
    closeDrawer()
  }

  useEffect(() => {
    const resize = () => {
      if (drawerQuery.matches) {
        // 고정 패널이 숨겨지기 전에 그 안에 있던 초점만 옮긴다.
        const focused = document.activeElement
        if (focused?.closest('.pages')) pagesButton.current?.focus()
        if (focused?.closest('.properties')) propertiesButton.current?.focus()
        if (focused?.closest('.home-sidebar')) {
          focused.closest('.home-preview')?.querySelector<HTMLButtonElement>('.home-topbar button')?.focus()
        }
      }
      setNarrow(drawerQuery.matches)
      setActiveDrawer(null)
    }
    drawerQuery.addEventListener('change', resize)
    return () => drawerQuery.removeEventListener('change', resize)
  }, [])

  function selectSection(next: Section) {
    setSection(next)
    if (narrow) setActiveDrawer('properties')
  }

  const drawer = narrow || (phone && !preview)
  const roleButtons = (
    <div className="segmented roles" role="group" aria-label="미리보기 역할">
      {(['user', 'admin'] as const).map((item) => (
        <button key={item} aria-pressed={role === item} onClick={() => { dismissDrawer(); setRole(item) }}>
          {item === 'user' ? <UserRound /> : <ShieldCheck />}
          {roles[item].label}
        </button>
      ))}
    </div>
  )

  return (
    <div className={preview ? 'app expanded' : 'app'}>
      <header className="app-header">
        <h1><img src="/mark.svg" alt="" />Project Builder</h1>
        <ChevronRight className="breadcrumb" />
        <span className="project-title">새 프로젝트</span>
        {preview ? roleButtons : (
          <span className="local-note" title="새로고침하면 편집 내용이 사라집니다">
            <CloudOff /> 임시 편집
          </span>
        )}
        {!preview && (
          <button className="create-project" aria-haspopup="dialog"
            onClick={() => { dismissDrawer(); setCreating(true) }}>
            <FolderPlus />프로젝트 생성
          </button>
        )}
        <button className="primary" aria-label={preview ? '편집기로' : '미리보기'} onClick={() => { dismissDrawer(); setPreview(!preview) }}>
          {preview ? <><ArrowLeft /> 편집기로</> : <><Eye /><span>미리보기</span></>}
        </button>
      </header>
      {creating && (
        <ProjectDialog screen={settings} resume={lastGeneration} onClose={generation => {
          setLastGeneration(generation)
          setCreating(false)
        }} />
      )}

      <div className="workspace" data-panel={panel} data-narrow={narrow}>
        {panel && <button className="panel-shade" tabIndex={-1} aria-label="패널 닫기" onClick={closeDrawer} />}
        <Pages
          title={settings.title.trim() || '홈'} selected={section}
          drawerProps={panel === 'pages' ? drawerProps : undefined}
          onSelect={selectSection} onClose={closeDrawer}
        />
        <main inert={!!panel}>
          {!preview && (
            <div className="toolbar">
              <button ref={pagesButton} className="mobile-control" aria-label="페이지 목록" onClick={(event) => openDrawer('pages', event.currentTarget)}>
                <Files />
              </button>
              <div className="segmented devices" role="group" aria-label="미리보기 화면 크기">
                <button aria-pressed={!phone} title="화면에 맞춤" onClick={() => { dismissDrawer(); setPhone(false) }}>
                  <Monitor />
                </button>
                <button aria-pressed={phone} title="모바일" onClick={() => { dismissDrawer(); setPhone(true) }}>
                  <Smartphone />
                </button>
              </div>
              {roleButtons}
              <button ref={propertiesButton} className="mobile-control" aria-label="속성 열기" onClick={(event) => openDrawer('properties', event.currentTarget)}>
                <Settings2 />
              </button>
            </div>
          )}
          <div className={phone && !preview ? 'stage phone' : 'stage'}>
            <HomePreview
              role={role} settings={settings} drawer={drawer}
              drawerProps={activeDrawer === 'menu' ? drawerProps : undefined}
              onOpenMenu={(button) => openDrawer('menu', button)} onCloseMenu={closeDrawer}
              onCollapse={() => setSettings({ ...settings, collapsed: !settings.collapsed })}
            />
          </div>
          <Requirements />
        </main>
        <Properties
          role={role} section={section} settings={settings}
          update={(changes) => setSettings({ ...settings, ...changes })}
          drawerProps={panel === 'properties' ? drawerProps : undefined}
          onClose={closeDrawer}
        />
      </div>
    </div>
  )
}

export default App
