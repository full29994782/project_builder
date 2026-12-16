import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'pretendard/dist/web/variable/pretendardvariable.css'
import './styles.css'
import App from './App'
import project from './generated.json'

document.title = project.project_name
if (!project.include_user && project.include_admin && location.pathname === '/') {
  location.replace('/admin')
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
