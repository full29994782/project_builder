import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowDownLeft, ArrowUp, Expand, LoaderCircle, Shrink, Sparkles, Undo2 } from 'lucide-react'
import { chatExamples } from './ai'
import { lastChange, pageName, roles, type ChatAction, type Role, type Session, type Deferred } from './editor'
import './ai.css'

type Props = {
  role: Role
  session: Session
  model: string | null
  busy: boolean
  visible: boolean
  onRole: (role: Role) => void
  onPage: (id: string) => void
  onDraft: (draft: string) => void
  onSend: (action?: ChatAction) => void
  onView: (id: string) => void
  onCancel: () => void
  onUndo: () => void
}

function Reasons({ entries }: { entries: Deferred[] }) {
  return entries.map(({ item, reason, next }, index) => (
    <div className="chat-reason" key={index}><b>{item} 보류</b><p>{reason}</p><p>{next}</p></div>
  ))
}

export default function AiChat({
  role, session, model, busy, visible, onRole, onPage, onDraft, onSend, onCancel, onUndo, onView,
}: Props) {
  const { screen, draft, turns, undo, error, confirmation } = session
  const [expanded, setExpanded] = useState(false)
  const history = useRef<HTMLDivElement>(null)
  const latestReply = useRef<HTMLHeadingElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const composing = useRef(false)
  const hasDraft = !!draft.trim()
  const blocked = busy || model === ''
  const disabled = blocked || !hasDraft
  const last = lastChange(session)

  useLayoutEffect(() => {
    const list = history.current
    if (!list || !visible) return
    const heading = latestReply.current
    const article = heading?.parentElement
    if (busy || confirmation) list.scrollTop = list.scrollHeight
    else if (heading && article && turns.at(-2)?.kind === 'question') {
      // Show the question and answer together when they fit, ahead of the next examples.
      list.scrollTop = Math.min(heading.offsetTop, article.offsetTop + article.offsetHeight + 8 - list.clientHeight)
    } else list.scrollTop = heading?.offsetTop ?? 0
  }, [role, turns, busy, error, visible, expanded, confirmation])

  return (
    <section className="chat" aria-label="AI 대화" data-expanded={expanded}>
      <div className="chat-target">
        <select aria-label="대상 역할" value={role} onChange={e => onRole(e.target.value as Role)}>
          <option value="user">사용자</option>
          <option value="admin">관리자</option>
        </select>
        <select aria-label="대상 페이지" value={screen.activePageId} onChange={e => onPage(e.target.value)}>
          {screen.pages.map(page => <option key={page.id} value={page.id}>{pageName(page)}</option>)}
        </select>
      </div>
      <div className="chat-history" ref={history} role="log" aria-label="대화 기록">
        {turns.map((turn, index) => {
          const latest = index === turns.length - 1
          const active = latest && confirmation
          const text = turn.kind === 'applied' ? turn.answer ?? turn.request : turn.request
          const pageId = turn.kind === 'applied' && turn.pageId
          const title = turn.kind === 'question' ? (active ? '확인 필요' : '확인 질문')
            : turn.kind === 'note' ? '확인 종료' : turn.deferred?.length ? '부분 적용' : '적용 완료'
          return (
            <article key={index}>
              {text && <p className="chat-request">{text}</p>}
              <h3 ref={latest ? latestReply : null}><Sparkles />{title}</h3>
              {turn.kind === 'question' ? <>
                <Reasons entries={turn.deferred} />
                <p>{turn.question}</p>
                {active && !busy && <div className="chat-replies">
                  <button className="primary" disabled={blocked} onClick={() => onSend(active.include ? 'include' : '예')}>
                    {active.include ? `${roles[active.include].label} 포함하고 다시 요청` : '예'}
                  </button>
                  <button disabled={blocked} onClick={() => onSend('아니요')}>아니요</button>
                  <button onClick={() => { onCancel(); input.current?.focus() }}>취소</button>
                </div>}
              </> : <p>{turn.summary}</p>}
              {turn.kind === 'applied' && <>
                {!!turn.deferred?.length && <><p>적용한 항목 · {turn.applied?.join(', ')}</p><Reasons entries={turn.deferred} /></>}
                {undo && turn === last && <div className="chat-results">
                  {pageId && <button className="ai-undo" disabled={busy} onClick={() => onView(pageId)}>화면 보기</button>}
                  <button className="ai-undo" disabled={busy} onClick={onUndo}><Undo2 />이번 변경 되돌리기</button>
                </div>}
              </>}
            </article>
          )
        })}
        {busy && <p className="chat-status" role="status"><LoaderCircle />요청을 처리하고 있습니다…</p>}
        {!busy && !confirmation && (!turns.length || !hasDraft) && (
          <div className="chat-start">
            <h3><Sparkles />{roles[role].label} 화면 요청 예시</h3>
            {!turns.length && <p>{hasDraft
              ? '입력 내용을 지우면 다른 예시를 선택할 수 있어요.'
              : '예시를 선택하면 입력창에서 수정할 수 있어요.'}</p>}
            {!hasDraft && chatExamples(role, screen).map(example => (
              <button key={example} type="button" onClick={() => {
                onDraft(example)
                input.current?.focus()
              }}>{example}<ArrowDownLeft /></button>
            ))}
          </div>
        )}
      </div>
      <form className="composer" onSubmit={event => {
        event.preventDefault()
        if (!disabled && !composing.current) onSend()
      }}>
        {model === '' ? <p role="alert">AI 설정에서 모델을 다시 선택하세요.</p>
          : error && <p role="alert"><b>적용 안 됨</b> · {error}</p>}
        <div className="chat-input">
          <textarea ref={input} aria-label="AI 요청" placeholder={confirmation ? '답변이나 수정할 내용을 입력하세요' : '원하는 변경을 입력하세요'} rows={3}
            value={draft} onChange={e => onDraft(e.target.value)}
            onBlur={() => { composing.current = false }}
            onCompositionStart={() => { composing.current = true }}
            onCompositionEnd={() => { composing.current = false }}
            onKeyDown={event => {
              if (event.key !== 'Enter' || event.shiftKey || composing.current
                || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return
              event.preventDefault()
              if (!event.repeat) event.currentTarget.form?.requestSubmit()
            }} />
          <div className="chat-actions">
            <button type="button" title={expanded ? '입력 축소' : '입력 확장'} aria-pressed={expanded}
              onClick={() => { setExpanded(!expanded); input.current?.focus() }}>
              {expanded ? <Shrink /> : <Expand />}
            </button>
            {!busy && confirmation
              ? <button type="button" disabled={disabled} onClick={() => onSend('new')}>새 요청으로 전송</button>
              : <span title={model || '서버 기본 모델'}>{model || '서버 기본 모델'}</span>}
            {busy && <button type="button" onClick={onCancel}>취소</button>}
            <button type="submit" className="primary" disabled={disabled}>{confirmation ? '답변 전송' : '전송'}<ArrowUp /></button>
          </div>
        </div>
        <p className="key-hint">Enter {confirmation ? '답변 ' : ''}전송 · Shift+Enter 줄바꿈 · 즉시 적용</p>
        <p>두 역할의 화면 정의와 현재 요청, {confirmation ? '답변 시 원문·질문·제안' : `${roles[role].label}의 직전 요청·요약`}을 서버에 보냅니다. OpenAI에 편집 정보가 전달되며 비용이 발생할 수 있습니다. 민감 정보는 제외하세요.</p>
      </form>
    </section>
  )
}
