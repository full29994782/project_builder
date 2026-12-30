import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'pretendard/dist/web/variable/pretendardvariable.css'
import './styles.css'
import App from './App'
import project from './generated.json'
import { route } from './routes'

document.title = project.project_name
// 토큰을 저장하지 않으므로 새 문서는 항상 로그인부터 시작한다.
if (project.include_admin && (route(location.pathname, true)
  || (!project.include_user && location.pathname === '/'))) {
  history.replaceState({ destination: location.pathname }, '', '/login')
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
