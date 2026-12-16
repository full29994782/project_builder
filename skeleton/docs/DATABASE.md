# {{PROJECT_NAME}} 데이터베이스

PostgreSQL 대상은 `{{DB_HOST}}:{{DB_PORT}}`의 `{{DATABASE_NAME}}`입니다. 백엔드와 DB를 선택한 경우에만 아래 절차를 사용하세요.

## 접속 설정

`backend/.env.example`에서 DB명과 사용자명을 확인하세요. 로컬 `.env`가 없을 때만 예시를 복사하고 `YOUR_PASSWORD`를 URL 인코딩한 비밀번호로 바꾸세요. 셸의 `DATABASE_URL`이 파일보다 우선합니다. 연결 주소와 로컬 파일을 공유하지 마세요.

## Alembic

`backend`에서 아래 명령으로 이력과 SQL을 확인합니다. 오프라인 SQL 생성에는 DB가 필요하지 않습니다.

```powershell
.\.venv\Scripts\python.exe -m alembic heads
.\.venv\Scripts\python.exe -m alembic history
.\.venv\Scripts\python.exe -m alembic upgrade head --sql
.\.venv\Scripts\python.exe -m alembic downgrade 0001:base --sql
```

대상 DB를 확인하고 온라인 적용이 필요한 경우에만 같은 폴더에서 다음을 실행합니다.

```powershell
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m alembic current
```

초기 리비전 `0001`은 `users`에 기본 키 `id`, 고유한 `email`, 시간대가 포함된 `created_at`을 만듭니다.
