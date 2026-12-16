import { useEffect, useState } from 'react'
import {
  ArrowLeft, ChevronRight, CloudOff, Eye, Files, Monitor, Settings2,
  ShieldCheck, Smartphone, UserRound,
} from 'lucide-react'
import { initialSettings, roles, type Role, type Section } from './editor'
import { Pages, Properties, Requirements } from './Panels'
import HomePreview from './HomePreview'
import { useDrawerFocus } from './useDrawerFocus'

const drawerQuery = window.matchMedia('(width < 1024px)')

function App() {
  const [role, setRole] = useState<Role>('user')
  const [settings, setSettings] = useState(initialSettings)
  const [section, setSection] = useState<Section>('page')
  const [preview, setPreview] = useState(false)
  const [phone, setPhone] = useState(false)
  const [narrow, setNarrow] = useState(drawerQuery.matches)
  const [panel, setPanel] = useState<'pages' | 'properties' | null>(null)
  const closePanel = () => setPanel(null)
  const { triggerRef, drawerProps } = useDrawerFocus(panel, closePanel)

  function openPanel(name: 'pages' | 'properties', button: HTMLButtonElement) {
    triggerRef.current = button
    setPanel(name)
  }

  useEffect(() => {
    const resize = () => {
      setNarrow(drawerQuery.matches)
      setPanel(null)
    }
    drawerQuery.addEventListener('change', resize)
    return () => drawerQuery.removeEventListener('change', resize)
  }, [])

  function selectSection(next: Section) {
    setSection(next)
    if (narrow) setPanel('properties')
  }

  const drawer = narrow || (phone && !preview)
  const roleButtons = (
    <div className="segmented roles" role="group" aria-label="미리보기 역할">
      {(['user', 'admin'] as const).map((item) => (
        <button key={item} aria-pressed={role === item} onClick={() => setRole(item)}>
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
        <button className="primary" onClick={() => { setPreview(!preview); setPanel(null) }}>
          {preview ? <><ArrowLeft /> 편집기로</> : <><Eye /> 미리보기</>}
        </button>
      </header>

      <div className="workspace" data-panel={panel}>
        {panel && <button className="panel-shade" tabIndex={-1} aria-label="패널 닫기" onClick={closePanel} />}
        <Pages
          title={settings.title.trim() || '홈'} selected={section}
          drawerProps={panel === 'pages' ? drawerProps : undefined}
          onSelect={selectSection} onClose={closePanel}
        />
        <main inert={!!panel}>
          {!preview && (
            <div className="toolbar">
              <button className="mobile-control" aria-label="페이지 목록" onClick={(event) => openPanel('pages', event.currentTarget)}>
                <Files />
              </button>
              <div className="segmented devices" role="group" aria-label="미리보기 화면 크기">
                <button aria-pressed={!phone} title="화면에 맞춤" onClick={() => setPhone(false)}>
                  <Monitor />
                </button>
                <button aria-pressed={phone} title="모바일" onClick={() => setPhone(true)}>
                  <Smartphone />
                </button>
              </div>
              {roleButtons}
              <button className="mobile-control" aria-label="속성 열기" onClick={(event) => openPanel('properties', event.currentTarget)}>
                <Settings2 />
              </button>
            </div>
          )}
          <div className={phone && !preview ? 'stage phone' : 'stage'}>
            <HomePreview
              key={drawer ? `drawer-${role}-${preview}` : 'desktop'}
              role={role} settings={settings} drawer={drawer}
              onCollapse={() => setSettings({ ...settings, collapsed: !settings.collapsed })}
            />
          </div>
          <Requirements />
        </main>
        <Properties
          role={role} section={section} settings={settings}
          update={(changes) => setSettings({ ...settings, ...changes })}
          drawerProps={panel === 'properties' ? drawerProps : undefined}
          onClose={closePanel}
        />
      </div>
    </div>
  )
}

export default App
