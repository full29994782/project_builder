# 신규 프로젝트 생성 API 검증 보고

`backend`에서 `.\.venv\Scripts\python.exe -m tests.verify_generator`를 실행했다. 127.0.0.1의 18081 포트에서 Uvicorn을 시작해 HTTP 요청과 임시 폴더의 결과물을 검사했다. PostgreSQL, 온라인 마이그레이션, 폴더 선택 창은 모의 처리했다. 아래 예시에서는 임시 경로를 일반 경로로 바꾸고 각 응답의 steps 배열은 한 항목만 표시했다.

## 공통 요청

`POST /api/projects/validate`, `POST /api/database/test`, `POST /api/database/check`, `POST /api/projects/generate`, `POST /api/projects/{id}/retry`에 같은 JSON 본문을 보낸다.

```json
{
  "project_name": "Sample App", "description": "테스트", "parent_dir": "C:\\projects",
  "folder_name": "sample_app", "db_host": "localhost", "db_port": 5432,
  "db_name": "custom_db", "db_user": "postgres", "db_password": "YOUR_PASSWORD",
  "create_db": true, "run_migrations": true, "create_env": true,
  "install_dependencies": false, "init_git": false,
  "include_frontend": true, "include_backend": true, "include_user": true, "include_admin": true,
  "frontend_port": 5174, "backend_port": 8001,
  "screen": {
    "title": "홈", "greeting": "안녕하세요,", "showGreeting": true,
    "showEmpty": true, "showProfile": true, "collapsed": false
  }
}
```

## HTTP 응답 예시

- `GET /api/health`, `GET /health`는 본문 없이 호출한다. HTTP 200 `{"status":"ok"}`
- `POST /api/projects/pick-folder`는 본문 없이 호출한다. 선택 시 `{"path":"C:\\projects"}`, 취소 시 HTTP 200 `{"path":""}`
- `POST /api/projects/validate`는 HTTP 200 `{"ok":true,"message":"사용할 수 있는 설정입니다.","suggested_folder_name":"Sample_App","suggested_db_name":"sample_app"}`
- `POST /api/database/test`는 HTTP 200 `{"ok":true,"message":"PostgreSQL에 연결했습니다."}`
- `POST /api/database/check`는 HTTP 200 `{"ok":true,"message":"사용 가능한 DB명입니다."}` 또는 `{"ok":false,"message":"이미 존재하는 DB입니다. 다른 DB명을 선택하세요."}`
- `POST /api/projects/generate`는 HTTP 202 `{"id":"b51bcd136812453e9ee4f6179b0248bc","status":"pending","steps":[{"name":"입력 검증","status":"pending","message":""}],"message":"생성 대기 중입니다."}`
- `GET /api/projects/{id}/progress`는 본문 없이 호출한다. HTTP 200 `{"id":"b51bcd136812453e9ee4f6179b0248bc","status":"succeeded","steps":[{"name":"최종 검증","status":"succeeded","message":"최종 검증 완료"}],"message":"프로젝트 생성이 완료되었습니다."}`
- `POST /api/projects/{id}/retry`는 HTTP 202 `{"id":"b51bcd136812453e9ee4f6179b0248bc","status":"pending","steps":[{"name":"입력 검증","status":"succeeded","message":"입력 검증 완료"}],"message":"실패한 단계부터 재시도합니다."}`

## 진행 단계와 오류 처리

입력 검증 → PostgreSQL 연결 확인 → 폴더 생성 → 스켈레톤 복사 → 프론트엔드 복사 → 화면 설정 저장 → 템플릿 치환 → 환경 예시 생성 → 로컬 환경 생성 → 백엔드 설치 → DB 생성 → 마이그레이션 → 프론트엔드 설치 → Git 초기화 → 최종 검증

상태는 `pending`, `running`, `succeeded`, `failed`, `skipped`다. 검증·DB 확인 실패는 HTTP 200과 `ok=false`, 작업 중 실패는 진행 조회의 `status=failed`와 실패한 단계의 `message`로 확인한다. 외부 출처는 403, 없는 작업은 404, 재시도 충돌이나 선택 창 중복은 409, JSON 형식 오류는 422, 선택 창 오류나 작업 한도 초과는 503이다.

작업은 단일 서버 프로세스의 메모리에 최대 100개까지 유지한다. 서버 재시작 후에는 재시도할 수 없다. 실패 시 같은 설정으로 재시도하며 이전 실패 사유는 단계 메시지에 남는다. 기존 폴더나 DB와 충돌하면 다른 이름으로 새 작업을 시작한다.

프론트엔드를 포함하면 `frontend/src/generated.json`에 `project_name`, `include_user`, `include_admin`, `screen`을 저장한다. 홈 제목은 24자, 인사말은 50자까지다. 요청에 선택 필드 [`screens`](AI_CHAT_REPORT.md#프로젝트-생성)을 보내면 두 역할의 전체 화면을 검증하고, 선택한 역할만 `generated.json`의 `screens`에 추가한다. 생략하면 위 예시처럼 네 필드만 저장한다. 재시도 시에도 같은 설정이 필요하다.

프론트엔드를 제외하면 두 역할이 꺼지고 백엔드를 제외하면 DB 생성과 마이그레이션이 꺼진다. DB 생성을 선택하지 않으면 기존 DB에 마이그레이션을 적용하지 않는다.

## 2026년 12월 29일 공지 기능

역할별 화면에 `kind: "manage"`와 `entity: "notices"`를 가진 페이지를 포함하면 해당 역할의 공지 API를 등록한다. 양쪽 중 하나라도 선택하면 백엔드에 `notices` 모델과 `0003`을 포함한다. 미선택 시 `0002`를 유지한다. [일반 엔티티](IMMEDIATE_EDIT.md#생성-앱과-데이터베이스)를 포함하면 이 이력 뒤에 단일 head `0004`를 만든다. 이관 뒤 버전, 선택한 테이블과 초기 관리자 계정을 확인한다. [기존 생성 계약](AI_CHAT_REPORT.md#프로젝트-생성)과 동일하게 생성 단계는 15개다.

## 과거 PostgreSQL 통합 검증

Builder의 형제 폴더인 `../build_test`와 로컬 PostgreSQL의 build_test DB를 생성하고 보존했다. Builder 서버는 127.0.0.1의 18081 포트에서 실행했다. 임시 경로와 모의 DB로 검사한 위 예시와 별개로 실행했다.

1. validate, database/test, database/check가 모두 HTTP 200과 ok=true를 반환한 뒤 generate를 한 번만 호출했다. HTTP 202를 받고 진행 상태를 조회했다.
2. 읽기 전용 SQL로 public.users와 public.alembic_version을 확인했다. version_num은 0001이었다.
3. 같은 요청으로 validate와 database/check를 다시 실행했을 때 모두 ok=false로 중복을 거부했다. 생성 API를 다시 호출하지 않았다.
4. 문서 7개와 두 환경 예시에 build_test가 반영됐다. 백엔드 예시의 비밀번호 자리에는 YOUR_PASSWORD가 있으며 로컬 .env는 생성되지 않았다.
5. frontend/src/generated.json에는 project_name, include_user, include_admin, screen만 있고 두 역할이 모두 켜져 있다. 화면 설정은 편집기 기본값과 일치한다.
6. 생성 소스와 설정 33개에서 미치환 변수, AI 제공자 표기, 실제 비밀번호 일치가 모두 0건이었다. 설치된 의존성과 캐시 16739개는 별도로 검사했다. 이 중 동일한 바이트열이 포함된 파일은 165개, 토큰 형태가 포함된 파일은 0개, AI 제공자 명칭이 포함된 파일은 0개다. 외부 패키지의 단순 문자열 일치와 생성 설정의 자격증명 기록은 구분해야 한다.

| 순서 | 단계 | 상태 | 메시지 |
| --- | --- | --- | --- |
| 1 | 입력 검증 | succeeded | 입력 검증 완료 |
| 2 | PostgreSQL 연결 확인 | succeeded | PostgreSQL 연결 확인 완료 |
| 3 | 폴더 생성 | succeeded | 폴더 생성 완료 |
| 4 | 스켈레톤 복사 | succeeded | 스켈레톤 복사 완료 |
| 5 | 프론트엔드 복사 | succeeded | 프론트엔드 복사 완료 |
| 6 | 화면 설정 저장 | succeeded | 화면 설정 저장 완료 |
| 7 | 템플릿 치환 | succeeded | 템플릿 치환 완료 |
| 8 | 환경 예시 생성 | succeeded | 환경 예시 생성 완료 |
| 9 | 로컬 환경 생성 | skipped | 건너뜀: 선택하지 않은 옵션 |
| 10 | 백엔드 설치 | succeeded | 백엔드 설치 완료 |
| 11 | DB 생성 | succeeded | DB 생성 완료 |
| 12 | 마이그레이션 | succeeded | 마이그레이션 완료 |
| 13 | 프론트엔드 설치 | succeeded | 프론트엔드 설치 완료 |
| 14 | Git 초기화 | skipped | 건너뜀: 선택하지 않은 옵션 |
| 15 | 최종 검증 | succeeded | 최종 검증 완료 |

인증 파일과 전용 임시 폴더에 대한 `Test-Path` 결과는 각각 `False`, `False`였다. 검증 드라이버 종료 전에 보고서와 실행 로그에서 자격증명 일치가 0건임을 확인했다. 검증용 18081 서버는 종료했다.

## 재현과 검사

변경 전에는 기존 상태 확인 테스트 1개가 통과했으며 신규 POST 경로 5개는 404였다. 변경 후 다음 검사를 실행했다.

| 실행 위치 | 명령 | 결과 |
| --- | --- | --- |
| `backend` | `.\.venv\Scripts\python.exe -m pip check` | 의존성 충돌 없음 |
| `backend` | `.\.venv\Scripts\python.exe -m unittest discover -s tests -v` | 18개 통과. 이름, 경로 이탈, 화면 타입, 중복과 경합, 치환, 로그 마스킹, 재시도와 변경 감지 포함 |
| `backend` | `.\.venv\Scripts\python.exe -m tests.verify_generator` | 모의 DB 연결 실패 뒤 같은 작업 재시도 성공. 외부 출처와 잘못된 이름, 경로, 중복 거부 |
| `skeleton/backend` | `..\..\backend\.venv\Scripts\python.exe -m unittest discover -s tests -v` | 상태 확인 테스트 1개 통과 |
| `backend`, `skeleton/backend` | Builder 가상환경에서 `python -m alembic`에 `heads`, `history`, `upgrade head --sql`, `downgrade 0001:base --sql`을 각각 지정 | 단일 0001, users 생성과 삭제 SQL 확인 |
| 별도 임시 생성물 | 백엔드 설치와 테스트, 오프라인 SQL, `pnpm.cmd lint`, `pnpm.cmd build`, `git init`, `GET /api/health` | 모두 통과. 생성물 API가 HTTP 200과 `{"status":"ok"}` 반환 |

실제 폴더 선택 창의 조작과 build_test의 브라우저 검증은 이 검사에 포함하지 않았다. 생성 중 실패하면 기존 자료를 자동으로 지우지 않는다. 원래 작업 정보가 사라지거나 생성한 파일이 변경된 경우에는 단계별 재시도를 할 수 없다.

## 변경 파일

- Builder 백엔드에서 `backend/app/main.py`, `backend/tests/test_health.py`를 수정했다.
- `backend/app/config.py`, `backend/app/api/{__init__,picker,projects}.py`, `backend/app/services/{__init__,database_creator,env_generator,project_generator,template_renderer}.py`를 추가했다.
- `backend/tests/test_generator.py`, `backend/tests/verify_generator.py`, 이 보고서를 추가했다.
- 생성물의 `skeleton/.gitignore`, 루트 문서 5개(`README.md`, `AGENTS.md`, `CLAUDE.md`, `DESIGN.md`, `PLAN.md`), `skeleton/docs/DATABASE.md`, `skeleton/docs/BACKEND_VERIFICATION.md`를 추가했다.
- `skeleton/backend`에 `.env.example`, `requirements.in`, `requirements.txt`, `app/{__init__,main,models}.py`, `tests/test_health.py`, `alembic.ini`, `alembic/env.py`, `alembic/script.py.mako`, `alembic/versions/0001_create_users.py`를 추가했다.
