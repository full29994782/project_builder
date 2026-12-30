# {{PROJECT_NAME}} 데이터베이스

PostgreSQL 대상은 `{{DB_HOST}}:{{DB_PORT}}`의 `{{DATABASE_NAME}}`입니다. 로그인, 공지 또는 데이터 저장 기능을 사용할 때 이 절차를 따르세요. DB 자동 생성을 생략했다면 먼저 전용 DB를 준비하세요.

## 접속 설정

`backend/.env.example`에서 DB명과 사용자명을 확인하세요. 로컬 `.env`가 없을 때만 예시를 복사하고 `YOUR_PASSWORD`를 URL 인코딩한 비밀번호로 바꾸세요. 셸의 `DATABASE_URL`이 파일보다 우선합니다. 연결 주소와 로컬 파일을 공유하지 마세요. 인증에 필요한 `SECRET_KEY` 설정과 첫 로그인 절차는 [실행 안내](../README.md)에 있습니다.

## Alembic

`backend`에서 아래 명령으로 이력과 SQL을 확인합니다. 오프라인 SQL 생성에는 DB가 필요하지 않습니다.

```powershell
.\.venv\Scripts\python.exe -m alembic heads
.\.venv\Scripts\python.exe -m alembic history
.\.venv\Scripts\python.exe -m alembic upgrade head --sql | ForEach-Object { $_ -replace '\$2[aby]\$\d\d\$[./A-Za-z0-9]{53}', '[bcrypt]' }
.\.venv\Scripts\python.exe -m alembic downgrade 0002:0001 --sql
.\.venv\Scripts\python.exe -m alembic downgrade 0001:base --sql
```

오프라인 업그레이드도 실행할 때마다 새 salt로 bcrypt 해시를 계산하고 SQL 리터럴로 넣습니다. 위 명령은 화면에서 해시를 가린 검토용입니다. 가린 SQL을 적용하거나 원본 SQL을 로그와 저장소에 남기지 마세요. 오프라인 다운그레이드는 시작과 종료 리비전을 모두 지정합니다.

대상 DB를 확인하고 온라인 적용이 필요한 경우에만 같은 폴더에서 다음을 실행합니다.

```powershell
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m alembic current
```

## users 테이블

초기 리비전 `0001`은 기본 키 `id`, 필수 고유 이메일 `email`, 시간대를 포함한 생성 시각 `created_at`을 만듭니다. 인증 리비전 `0002`는 이메일을 선택 사항으로 바꾸고 아래 인증 필드를 추가합니다.

| 열 | 형식과 제약 | 용도 |
| --- | --- | --- |
| `username` | VARCHAR(50), 필수, 고유 | 로그인 아이디 |
| `password` | VARCHAR(255), 필수 | bcrypt 해시만 저장 |
| `role` | VARCHAR(20), 기본 `user` | 관리자 값은 `admin` |
| `is_active` | BOOLEAN, 기본 true | false이면 로그인과 기존 토큰 사용 거부 |
| `must_change_password` | BOOLEAN, 기본 false | true이면 관리자 기능 차단 |
| `token_version` | INTEGER, 기본 0 | 비밀번호 변경 시 1 증가해 이전 JWT의 `tv` 무효화 |

`0002`는 기존 행을 `user_<id>`라는 아이디로 보존하고 비활성화합니다. 이 계정들은 실제 비밀번호를 설정한 뒤에만 활성화하세요. 새 관리자는 `admin`으로 추가하며 최초 변경이 필요합니다. 같은 아이디가 이미 있으면 시드는 해당 행을 수정하지 않습니다.

**롤백 전에 백업하세요.** `0002`에서 `0001`로 되돌리면 초기 비밀번호 변경이 남은 시드 관리자만 삭제합니다. 비밀번호를 바꾼 관리자를 포함한 나머지 행에는 이메일이 없으면 고유한 `@example.invalid` 주소를 채웁니다. 여섯 인증 열을 제거하므로 기존 로그인 정보는 사라집니다. 다시 적용하면 보존한 행은 비활성 상태이고 초기 관리자가 새로 생깁니다. `0001`에서 `base`로 되돌리면 테이블 자체가 삭제됩니다.

## 공지 기능을 선택한 경우

공지 관리나 사용자 공지 목록을 포함하면 `0003`에서 빈 `notices` 테이블을 만듭니다. `id`는 정수 기본 키이고 `title`과 `body`는 공백 제거 후 필수입니다. `status`는 `draft`, `published`, `unpublished` 중 하나입니다. `created_at`과 `updated_at`은 시간대를 포함합니다. `published_at`은 게시 중에만 저장하며 재게시할 때 갱신합니다.

백엔드 폴더에서 `.\.venv\Scripts\python.exe -m alembic downgrade 0003:0002 --sql`로 롤백 SQL만 확인할 수 있습니다. 실제 롤백은 모든 공지와 테이블을 삭제하므로 먼저 백업하세요. 인증 이력은 `0002`까지 남습니다.

선택한 화면에 따라 관리 API `/api/admin/notices`와 공개 API `/api/notices`가 각각 등록됩니다. 관리 API는 최초 비밀번호 변경과 재로그인을 마친 관리자만 사용합니다. 공개 API는 게시 중인 글만 반환합니다. DB를 사용할 수 없거나 이관이 누락되면 공지 요청은 HTTP 503을 반환합니다. DB 설정과 이관 후 다시 시도하세요.

## 일반 엔티티와 엑셀 가져오기

거래처처럼 저장할 데이터의 정의를 포함하면 단일 head는 `0004`입니다. 공지 포함 시 `0003`, 미포함 시 `0002`에서 이어집니다. 일반 엔티티가 없으면 공지 여부에 따라 각각 `0003` 또는 `0002`가 head입니다. `0004`의 스키마와 권한은 `backend/alembic/versions/0004_entities.json`에 있습니다. 이미 적용한 파일을 편집하면 모델과 실제 DB가 달라지므로 스키마 변경은 후속 리비전으로 진행하세요. 실제 롤백은 해당 테이블과 행을 삭제합니다. 먼저 백업하고 `alembic history`에서 직전 리비전을 확인하세요.

저장 기능이 있는 화면에서 최초 비밀번호 변경과 재로그인을 마친 관리자는 `/api/admin/{name}`에서 허용된 항목을 조회·등록·수정·삭제할 수 있습니다. 공개 읽기 권한과 사용자 화면이 모두 있을 때만 `/api/{name}`에 조회 경로가 열립니다. 일반 사용자는 저장할 수 없습니다.

`POST /api/xlsx/preview`는 DB 없이 원본을 메모리에서 읽고 열과 행을 반환합니다. 첫 행에 중복되지 않는 열 이름을 넣으세요. 수식과 매크로가 없는 단일 시트, 파일 2 MiB, 압축 해제 후 16 MiB, 헤더 외 1,000행, 50열까지 지원합니다. 저장형 업로드는 관리자만 이용합니다. 미리보기 뒤 같은 파일을 다시 전송하면 서버가 각 행을 재검사합니다. 한 행이라도 실패하면 전체를 저장하지 않습니다.
