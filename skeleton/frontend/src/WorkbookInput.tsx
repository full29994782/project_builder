import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, FileSpreadsheet } from 'lucide-react'
import { confirmWorkbook, previewWorkbook, type ImportTarget, type Sheet } from './workbook'
import type { Runtime } from './resources'

const pageSize = 20

export default function WorkbookInput({ title, target, runtime }: {
  title: string, target?: ImportTarget, runtime: Runtime
}) {
  const [file, setFile] = useState<File>()
  const [sheet, setSheet] = useState<Sheet>()
  const [error, setError] = useState('')
  const [saved, setSaved] = useState<number>()
  const [busy, setBusy] = useState(false)
  const [start, setStart] = useState(0)
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])

  async function process(selected: File, confirm = false) {
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    setError('')
    try {
      if (confirm && sheet && target) {
        const inserted = await confirmWorkbook(selected, sheet, target, runtime, controller.signal)
        if (!controller.signal.aborted) setSaved(inserted)
      } else {
        setSaved(undefined)
        setSheet(undefined)
        setStart(0)
        setFile(selected)
        const result = await previewWorkbook(selected, target, runtime, controller.signal)
        if (!controller.signal.aborted) setSheet(result)
      }
    } catch (e) {
      if (!controller.signal.aborted) setError((e as Error).message)
    } finally {
      pending.current = null
      setBusy(false)
    }
  }
  const errors = sheet?.rows.filter(row => row.errors.length).length ?? 0
  const count = sheet?.rows.length ?? 0
  return (
    <div className="workbook">
      <strong><FileSpreadsheet />{title || '엑셀 업로드'}</strong>
      {target && <p>첫 행의 열 이름 · {target.mapping.map(m => m.column).join(', ')}</p>}
      <label>
        <input aria-label="엑셀 파일 선택" type="file" accept=".xlsx" disabled={busy} onChange={e => {
          const selected = e.currentTarget.files?.[0]
          if (selected) void process(selected)
        }} />
        <span>.xlsx 파일 한 개 · 2 MiB 이하 · 단일 시트 · 최대 1,000행</span>
      </label>
      <p>선택한 파일은 미리보기를 위해 이 앱의 서버로 전송됩니다.</p>
      {busy && <p role="status">{sheet ? '저장 중…' : '파일 확인 중…'}</p>}
      {error && <p role="alert">{error}</p>}
      {error && file && <button className="page-action" disabled={busy} onClick={() => process(file)}>다시 미리보기</button>}
      {sheet && <>
        <div className="sheet-summary">
          <b>미리보기 · 총 {count}행</b>
          {count > pageSize && <>
            <button aria-label="이전 행" disabled={!start} onClick={() => setStart(start - pageSize)}><ChevronLeft /></button>
            {start + 1}–{Math.min(count, start + pageSize)}
            <button aria-label="다음 행" disabled={start + pageSize >= count}
              onClick={() => setStart(start + pageSize)}><ChevronRight /></button>
          </>}
        </div>
        {!sheet.valid && <p role="alert">오류 {errors}행 · 파일을 수정하고 다시 선택하세요.</p>}
        <div className="table-wrap" role="region" aria-label="엑셀 미리보기" tabIndex={0}>
          <table>
            <thead><tr><th>행</th>{sheet.columns.map(column => <th key={column}>{column}</th>)}{target && <th>검사</th>}</tr></thead>
            <tbody>{sheet.rows.slice(start, start + pageSize).map(row => (
              <tr key={row.row}><td>{row.row}</td>
                {row.cells.map((value, i) => <td key={i}>{value || '—'}</td>)}
                {target && <td data-error={!!row.errors.length}>{row.errors.join(' · ') || '정상'}</td>}
              </tr>
            ))}</tbody>
          </table>
        </div>
        {target && file && (saved === undefined
          ? <button className="page-action" disabled={!sheet.valid || !count || busy}
              onClick={() => process(file, true)}>{runtime.samples ? '샘플에 추가' : '저장 확정'}</button>
          : <p role="status">{runtime.samples ? '샘플에 ' : ''}{saved}건을 저장했습니다.</p>)}
      </>}
    </div>
  )
}
