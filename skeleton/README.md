# {{PROJECT_NAME}}

{{PROJECT_DESCRIPTION}}

프로젝트 폴더는 `{{FOLDER_NAME}}`입니다. 생성할 때 선택한 구성만 설치하고 실행하세요. 로컬 DB 이름은 `{{DATABASE_NAME}}`입니다.

## 백엔드

Python 3.12와 PowerShell을 사용합니다. `backend`에서 가상환경과 의존성이 준비되지 않았다면 먼저 다음 명령을 실행하세요.

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

같은 폴더에서 서버를 시작합니다.

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port {{BACKEND_PORT}} --reload
```

상태 확인 경로는 `/health`와 `/api/health`입니다. PostgreSQL 없이도 두 경로가 동작합니다. 데이터베이스를 사용하려면 [DB 설정](docs/DATABASE.md)을 확인하세요.

## 프론트엔드

Node.js 22.13 이상 22.x 또는 24 이상과 pnpm 11.5.0을 사용합니다. `frontend`에서 설치가 끝났다면 첫 줄은 생략하세요.

```powershell
pnpm.cmd install
pnpm.cmd dev
```

브라우저에서 `http://127.0.0.1:{{FRONTEND_PORT}}`를 엽니다. 사용자와 관리자 화면은 [화면 안내](DESIGN.md)에 설명되어 있습니다.

## 개발

[작업 지침](AGENTS.md), [구현 계획](PLAN.md), [백엔드 검증 양식](docs/BACKEND_VERIFICATION.md)을 참고하세요.
