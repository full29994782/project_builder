# {{PROJECT_NAME}}

{{PROJECT_DESCRIPTION}}

프로젝트 폴더는 `{{FOLDER_NAME}}`입니다. 생성할 때 선택한 구성만 설치하고 실행하세요. 로컬 DB 이름은 `{{DATABASE_NAME}}`입니다.

## 백엔드

Python 3.12와 PowerShell을 사용합니다. `backend`에서 가상환경과 의존성이 준비되지 않았다면 먼저 다음 명령을 실행하세요.

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

로그인에는 프로젝트 전용 PostgreSQL DB와 JWT 서명 키가 필요합니다. [DB 설정](docs/DATABASE.md)에 따라 `DATABASE_URL`과 마이그레이션 적용 여부를 확인하세요. `0002`까지 적용해야 초기 관리자 계정이 생깁니다.

공지 관리 또는 사용자 공지 화면을 선택했다면 [공지 이관](docs/DATABASE.md#공지-기능을-선택한-경우) `0003`까지 적용하세요. 공지의 실제 저장과 조회에는 전용 DB와 백엔드가 필요합니다. 처음에는 공지가 없습니다.

저장형 거래처 등 [일반 엔티티와 엑셀 가져오기](docs/DATABASE.md#일반-엔티티와-엑셀-가져오기)를 선택했다면 `0004`까지 적용하세요. 단순 엑셀 미리보기에는 백엔드만 필요합니다. 업로드한 원본은 보관하지 않습니다.

로컬 환경 파일 생성을 선택했다면 생성기가 `backend/.env`에 이 프로젝트만의 `SECRET_KEY`를 설정했습니다. 키가 없다면 아래 명령으로 서버를 실행할 PowerShell 세션에 새 키를 설정할 수 있습니다. 재시작 후에도 같은 키를 유지하려면 프로젝트별로 한 번만 생성해 서버의 비밀 설정이나 로컬 `backend/.env`에 보관하세요. 셸 값이 파일보다 우선하며 키를 바꾸면 기존 토큰은 모두 무효가 됩니다. 키를 프론트엔드나 예시 파일에 넣지 마세요.

```powershell
$env:SECRET_KEY = & .\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_urlsafe(48))"
```

같은 폴더에서 서버를 시작합니다.

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port {{BACKEND_PORT}} --reload
```

상태 확인 경로는 `/health`와 `/api/health`입니다. 두 경로는 DB와 키 없이도 동작합니다. 인증 API는 키가 없거나 DB를 사용할 수 없을 때 HTTP 503을 반환합니다.

## 프론트엔드

Node.js 22.13 이상 22.x 또는 24 이상과 pnpm 11.5.0을 사용합니다. `frontend`에서 설치가 끝났다면 첫 줄은 생략하세요.

```powershell
pnpm.cmd install
pnpm.cmd dev
```

브라우저에서 `http://127.0.0.1:{{FRONTEND_PORT}}`를 엽니다. 사용자와 관리자 화면은 [화면 안내](DESIGN.md)에 설명되어 있습니다.

## 관리자 첫 로그인

**로컬 개발용 초기 계정은 `admin` / `admin123`입니다. 첫 로그인 직후 반드시 비밀번호를 변경하세요.** 변경 전에는 서버를 외부에 공개하지 마세요.

1. 관리자 화면을 포함했다면 두 서버를 시작하고 `http://127.0.0.1:{{FRONTEND_PORT}}/login`에서 로그인하세요. 프론트엔드만 생성했다면 같은 계약을 지원하는 인증 서버가 필요합니다.
2. **첫 로그인 비밀번호 변경** 화면에 현재 비밀번호와 새 비밀번호, 새 비밀번호 확인을 입력하고 **비밀번호 변경**을 누르세요. 새 비밀번호는 현재 값과 달라야 하며 8자 이상, UTF-8 기준 72바이트 이하여야 합니다. 공백만 입력할 수 없습니다.
3. 변경하면 기존 토큰이 모두 무효화됩니다. 새 비밀번호로 다시 로그인해 `/admin`을 여세요.

화면 없이 변경하려면 서버가 실행 중일 때 별도 PowerShell의 `backend`에서 `.\.venv\Scripts\python.exe`를 실행하고 아래 예시를 사용하세요. 비밀번호는 프롬프트에서 입력합니다.

```python
from getpass import getpass
import httpx

current = getpass("현재 비밀번호: ")
new = getpass("새 비밀번호: ")
with httpx.Client(base_url="http://127.0.0.1:{{BACKEND_PORT}}", trust_env=False) as client:
    login = client.post("/api/auth/login", json={"username": "admin", "password": current})
    login.raise_for_status()
    headers = {"Authorization": "Bearer " + login.json()["access_token"]}
    result = client.post("/api/auth/change-password", headers=headers,
                         json={"current_password": current, "new_password": new})
    result.raise_for_status()
    print(result.status_code)

exit()
```

성공하면 본문 없이 `204`가 반환됩니다. 현재 비밀번호나 새 비밀번호 조건이 맞지 않으면 `400`입니다. 로그인 성공 시 받는 Bearer 토큰은 60분간 유효합니다. 메모리에만 보관하고 로그아웃, 비밀번호 변경, `401` 응답 시 지우세요. `GET /api/auth/me`로 현재 사용자를 확인할 수 있습니다. `GET /api/admin/ping`은 일반 계정에는 `403 admin_required`, 초기 비밀번호를 사용 중인 관리자에게는 `403 password_change_required`, 변경 후 다시 로그인한 관리자에게는 `200`을 반환합니다.

## 개발

[작업 지침](AGENTS.md), [구현 계획](PLAN.md), [백엔드 검증 양식](docs/BACKEND_VERIFICATION.md)을 참고하세요.
