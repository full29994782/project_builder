# AI 즉시 구현과 생성 앱 계약 v2.1

2026년 12월 29일. [기존 대화와 공지 계약](AI_CHAT_REPORT.md) 및 [프로젝트 생성 API](PROJECT_GENERATOR_REPORT.md)를 확장한다. 기존 홈 설정 6개, 역할별 화면 8개 키, 정적 페이지 4개 키와 블록 7개 키는 유지한다.

## 대화와 검증

[대화 요청](app/services/ai.py)은 `POST /api/ai/chat`으로 양쪽 `screens` 또는 기존 `screen`, 현재 `role`, `request`, `previous`를 받는다. 역할 포함 옵션과 모델 선택, `pending`과 `active_confirmation_id`는 [기존 확인 절차](AI_CHAT_REPORT.md#확인-질문에-답하기)를 유지한다. 응답은 대상 역할 화면 하나만 담는다.

- 명확한 요청은 `applied`로 처리한다. 입력란은 독립적으로 추가한다. 승인되지 않은 저장 동작을 붙이거나 엑셀 업로드를 안내문으로 대체하는 응답은 거부한다. 독립적으로 처리 가능한 일부 변경은 `partial`, 거절은 `unchanged`다.
- 대상이나 필수 조건이 불분명하거나 선택한 기능이 없으면 `needs_confirmation`으로 원본을 반환한다. [서버 검증](app/services/chat.py)이 페이지·블록·관리 기능 삭제, 엔티티 정의 교체, 폼 필드 삭제 또는 목록·표 축소를 감지하면 변경 대상을 제시한다. 같은 질문과 제안, 기존 서명과 대상이 일치하고 명시적으로 동의한 경우에만 반영한다. 실제 레코드는 대화 중 변경하지 않는다.
- 한 요청에서 검증에 실패한 모델 제안은 정제한 검증 사유 `validation_error`를 원래 입력에 더해 **한 번만 자동 재요청**한다. 총 두 번, 응답 제한은 호출당 180초다. 실패하면 HTTP 502 `invalid`이고 화면은 반환하지 않는다. 네트워크·한도·공급자 오류와 잘림은 자동 재요청하지 않는다. 두 응답 모두 사용량을 확인할 때만 합산한다. 기존 `/api/ai/screen`은 자동 재요청하지 않는다.
- 모델에는 실행 도구, DB, 실제 파일이나 레코드를 제공하지 않는다. 구조화된 JSON만 허용한다. 모델용 스키마의 미사용 선택 속성은 null로 받고 클라이언트 화면에서는 생략한다. 모델이 낸 코드·스크립트·SQL을 실행하거나 임의 URL로 보내지 않는다. 등록된 관리 화면은 서버가 조립하고 역할별 필드·권한·경로를 다시 검사한다. 같은 엔티티의 관리 페이지와 이름이 같은 신규 화면을 중복 생성하지 않는다.

## 화면 정의

정확한 검사 규칙은 [화면 모델](app/config.py)에서 확인한다. 선택 속성은 생략할 수 있다.

~~~ts
type Field = {
  name:string, label:string, required:boolean,
  type:'text'|'textarea'|'number'|'date'|'select'|'checkbox',
  unique?:boolean, maxLength?:number, min?:number, max?:number, options?:string[], placeholder?:string
}
type Access = {read:boolean, write:boolean}
type Entity = {name:string,label:string,path:string,fields:Field[],permissions:{admin:Access,user:Access}}
type Action = {type:'navigate'|'submit'|'openModal'|'create',target:string}
type Style = {
  tone?:'default'|'muted'|'primary'|'danger',gap?:'sm'|'md'|'lg',align?:'start'|'center'|'end',
  width?:number,height?:number,color?:string,background?:string,fontSize?:number,radius?:number
}
type Block = {
  id:string,type:'text'|'list'|'table'|'button'|'input'|'form'|'layout'|'xlsx',
  text:string,items:string[],columns:string[],rows:string[][],targetPageId:string,
  field?:Field | (Omit<Field,'type'> & {type:'file'}),fields?:Field[],style?:Style,action?:Action,
  layout?:'row'|'column'|'card'|'tabs'|'modal',children?:Block[],
  entity?:string,mapping?:{column:string,field:string}[]
}
~~~

- `RoleScreen.entities?: Entity[]`는 최대 32개다. 일반 페이지의 `path?:string`은 사용자 `/slug`, 관리자 `/admin/slug`다. 홈은 생략한다. 슬러그는 `^[a-z][a-z0-9_-]{0,39}$`이며 같은 역할에서 중복 경로와 admin, login, logout, api, auth, health, docs, redoc, home, ping, import는 허용하지 않는다.
- 모든 블록은 기존 7개 키를 갖는다. 쓰지 않는 배열은 빈 배열이고 `targetPageId`는 빈 문자열이다. `input`은 `field` 하나만 갖고 서버에 저장하지 않는다. file은 독립 입력에서만 사용할 수 있다. `form`은 `fields`를 가지며 기본 동작은 로컬 검증이다. `action.type=create`는 대상 엔티티와 필드 전체가 일치하는 관리자 폼에서만 사용한다.
- 버튼은 기존 `targetPageId` 또는 action 하나를 사용한다. navigate는 현재 역할의 페이지 ID, submit은 같은 페이지의 폼 ID, openModal은 같은 페이지의 modal 레이아웃 ID를 참조한다. layout은 빈 배열이 아닌 children을 갖는다. 중첩은 최상위 아래 8단계까지이며 탭 제목은 자식 text를 쓴다. 블록 ID는 중첩 포함 역할 내에서 고유하다.
- 스타일은 위 토큰과 수치만 쓴다. width 1~100%, height 24~1200px, fontSize 10~96px, radius 0~64px는 단위 없이 숫자로 전달한다. color와 background는 #RRGGBB다. 임의 CSS는 거부한다.
- 필드와 엔티티 이름은 `^[a-z][a-z0-9_]{0,39}$`이다. PostgreSQL 예약어, Python 키워드, `pg_` 접두어, 시스템 열·인증·내부 테이블명과 예약 경로 등은 차단한다. 필드는 1~50개, 표시 이름은 1~120자다. text와 textarea 길이는 최대 10,000자이고 고유 제약이 있으면 maxLength를 1~500으로 지정한다. number에는 min과 max, select에는 중복되지 않은 options 1~100개를 쓴다. 관계형 외래 키 편집은 제공하지 않는다.

### 거래처와 관리 페이지

~~~json
{
  "name":"partners","label":"거래처","path":"/partners",
  "fields":[
    {"name":"name","label":"거래처명","type":"text","required":true,"unique":true,"maxLength":120},
    {"name":"contact","label":"연락처","type":"text","required":false,"maxLength":100}
  ],
  "permissions":{"admin":{"read":true,"write":true},"user":{"read":false,"write":false}}
}
~~~

일반 관리 페이지는 기존 `kind:"manage"`, `blocks:[]`, `entity:name`, `source:"sample"`과 역할별 경로를 쓴다. `fields`에는 id(ID, number, 필수 아님), 엔티티 입력 필드별 name·label·type·required 네 키, updated_at(최종 수정일, datetime, 필수 아님)을 차례로 둔다. 상세 제약은 엔티티 정의에서 읽는다. 기본 검색 필드는 모든 입력 필드이고 status는 false, resetPosition은 end다. 기본 columns는 입력 필드 이름과 updated_at이다. 쓰기 권한이 있으면 form은 전체 입력 필드 이름, actions는 create·update·delete다. 읽기 전용이면 둘 다 빈 배열이다. transitions는 빈 배열이다.

공지는 같은 엔티티 구조의 서버 정의 `notices`를 사용한다. 입력 필드는 title과 body, 관리자 읽기·쓰기와 사용자 읽기를 허용한다. 게시 상태와 공개 제한, 관리 API, `0003`은 [공지 계약](AI_CHAT_REPORT.md#생성-앱-공지-api)을 유지한다. 공지 정의 생략도 지원하며 일반 저장 폼과 일괄 가져오기로 게시 규칙을 우회할 수 없다.

## 생성 앱과 데이터베이스

`POST /api/projects/generate`의 기존 `screen`은 6필드다. 선택 항목 `screens`에는 user와 admin 둘 다 채우고 각 화면에 필요한 entities를 넣는다. 같은 이름을 두 역할에 선언하면 두 정의가 일치해야 한다. 선언한 엔티티는 해당 역할에서 관리 페이지·저장형 폼·저장형 업로드 중 하나가 참조해야 한다. 포함한 역할만 [생성기](app/services/template_renderer.py)가 기록한다. 생성된 공지와 일반 엔티티 관리 페이지는 `source:"db"`다. 정의 없이 전달한 구형 거래처 화면은 기존 샘플 동작을 유지한다. 미포함·미설정 백엔드에 쓰기를 시도해도 샘플로 대체하지 않는다.

| 선택 | Alembic 단일 이력 |
| --- | --- |
| 인증만 | 0001 → 0002 |
| 공지 | 0001 → 0002 → 0003 |
| 일반 엔티티 | 0001 → 0002 → 0004 |
| 공지 및 일반 엔티티 | 0001 → 0002 → 0003 → 0004 |

일반 엔티티가 있으면 [리비전 템플릿](../skeleton/backend/alembic/versions/0004_entities.py.in)과 검증된 `0004_entities.json`을 함께 생성한다. [SQLAlchemy 모델](../skeleton/backend/app/entity_tables.py)과 이관이 같은 스냅샷을 참조한다. 컬럼은 Integer 기본 키 id, 선택한 필드의 String·Float·Boolean·Date와 시간대가 있는 updated_at이다. required와 unique는 DB 제약으로도 적용한다. [최종 검증](app/services/database_creator.py)은 생성한 DB의 식별자, 선택 테이블과 단일 head를 확인한다.

[일반 엔티티 API](../skeleton/backend/app/records.py)는 `/api/admin/{name}`에서 기존 `require_admin`을 적용한다. 최초 비밀번호 변경과 재로그인을 마친 관리자에게 read 권한이 있어야 하며 쓰기에는 write도 필요하다. 사용자 화면을 포함하고 user.read가 명시된 엔티티만 `/api/{name}`으로 공개 조회할 수 있다. user.write는 항상 false다.

| 메서드와 상대 경로 | 요청 | 성공 |
| --- | --- | --- |
| GET | 선택 검색어 q | 200 `{items,total}`, 수정일과 id 내림차순 |
| GET /{id} | 양의 정수 | 200 행 |
| POST | 입력 필드 객체 | 201 행 |
| PUT /{id} | 전체 교체할 필드 객체 | 200 행 |
| DELETE /{id} | 본문 없음 | 204 |

응답 행에는 입력 필드, id, updated_at이 있다. 문자열 앞뒤 공백을 제거한다. 선택 값의 누락·null·빈 문자열·공백은 NULL로 저장한다. 수정 때 지우려는 값은 null로 전송한다. 0과 false는 보존한다. 필수 checkbox는 true, number는 유한한 JSON 숫자, date는 YYYY-MM-DD, select는 등록한 문자열 중 하나여야 한다. 임의 필드와 시스템 열 입력은 거부한다.

## 엑셀 처리

Builder와 생성 앱이 [같은 파서](../skeleton/backend/app/xlsx.py)를 사용한다. 원본은 메모리에서만 읽으며 외부 전송·파일 보관을 하지 않는다. openpyxl 읽기 전용 모드와 defusedxml로 단일 시트, 파일 2 MiB, ZIP 해제 후 16 MiB, 최대 256개 ZIP 항목, 첫 행 외 1,000행과 50열을 검사한다. 수식·매크로·외부 연결과 비어 있거나 중복된 헤더를 거부한다.

- entity와 mapping을 모두 생략한 xlsx 블록은 미리보기 전용이다. 양쪽 앱 모두 인증과 DB가 필요 없다.
- 관리자 저장형 xlsx 블록은 `entity:"partners"`와 `mapping:[{column:"거래처명",field:"name"},{column:"연락처",field:"contact"}]`처럼 모든 필드를 일대일로 연결한다. 엔티티별 매핑은 하나만 허용한다. 매핑을 생성 시 고정하며 실제 파일은 헤더 이름으로 연결한다.
- POST의 Content-Type은 `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`, 본문은 파일 원본 바이트다. 관리자 API에만 기존 Bearer 헤더를 붙인다. 서버가 매번 업로드를 다시 검증하므로 확정 시에도 같은 파일을 보낸다.

~~~ts
const response = await fetch('/api/xlsx/preview', {
  method:'POST', headers:{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}, body:file
})
// 200 {"columns":["품목","수량"],"rows":[["연필",10],["종이",null]],"total":2}
// POST /api/admin/partners/import/preview
// 200 {"rows":[{"row":2,"values":{"name":"가온","contact":null},"errors":[]},{"row":3,"values":{"name":null,"contact":"02"},"errors":["name:required"]}],"valid":false,"total":2}
// POST /api/admin/partners/import/confirm
// 200 {"inserted":1} 또는 422 {"detail":"invalid_rows"}
~~~

공개 미리보기는 날짜를 ISO 문자열로, 빈 셀은 null로 반환한다. 관리자 미리보기의 행 번호는 2부터 시작한다. 오류는 `필드명:required`, `필드명:invalid`, `필드명:duplicate`다. 확정은 필수값·형식·길이·고유값을 다시 검사한 뒤 모든 행을 한 트랜잭션으로 저장한다. 한 행이라도 실패하면 아무 행도 추가하지 않는다.

오류 응답은 `{detail:string}`이다. 401 unauthorized, 403 admin_required 또는 password_change_required, 404 record_not_found, 409 duplicate_value, 413 file_too_large, 422 invalid_record·invalid_xlsx·invalid_headers·too_many_rows·too_many_columns·invalid_rows, 503 auth_unavailable 또는 database_unavailable을 사용한다. 미등록 경로는 일반 404다. Builder의 기존 AI 오류는 [기존 오류 계약](AI_CHAT_REPORT.md#응답-계약)을 따른다.

## 모의 명령과 후속 수정

[모의 모델](app/services/mock_ai.py)은 `OPENAI_MOCK=1`에서만 사용한다. 아래 일반 문장은 접두어 없이 원문으로 보낸다. [실제 모델 지시와 서버 검증](app/services/chat.py)은 모의 응답 생성과 분리했다.

| 원문 | 동작 |
| --- | --- |
| 텍스트 area 영역이 있고 그 안에서 내가 텍스트를 입력할 수 있는 영역을 만들어줘 | 두 역할에서 독립 textarea 하나만 추가 |
| 긴 텍스트 입력란 추가해줘 / 파일 입력란 추가해줘 | textarea 또는 독립 file 추가 |
| 높이를 240px로 바꿔줘 | 입력란 ID와 기존 스타일을 유지하고 height 수정 |
| 배경색을 #EAF2FF로 바꿔줘 | 앞의 높이를 유지하고 background 수정 |
| 입력한 내용을 저장할 수 있게 해줘 | 관리자만 기존 ID와 스타일을 유지한 채 form으로 전환, 별도 submit 버튼과 notes 엔티티를 연결 |
| 거래처 관리 화면 만들어줘 / 상품 관리 화면 만들어줘 | partners 또는 products 정의 및 관리 페이지 재사용 |
| 엑셀 업로드 하는 페이지를 만들어줘 | 저장 없는 로컬 미리보기 |
| 거래처 엑셀 업로드 페이지 만들어줘 | 관리자 거래처 매핑, 검증, 확정 저장 |
| 거래처 등록 폼 만들어줘 | 관리자 거래처 작성 폼과 제출 버튼 |
| 카드 레이아웃에 폼 추가해줘 | 로컬 필드 검증을 하는 카드와 확인 버튼 |
| 현재 페이지 삭제해줘 | 홈을 제외한 현재 페이지의 삭제 확인. 네 또는 취소로 답변 |
| 모의:모호 / 모의:안내확인 | 모호한 대상 또는 기존 확인 절차 회귀 검사 |
| 모의:재시도 / 모의:재시도초과 | 검증 실패 뒤 한 번 복구 또는 두 번 실패해 502 invalid |

저장 전 독립 블록은 `field:{name:"content",label:"내용",type:"textarea",required:false}`를 갖는다. 저장 요청은 첫 문장 직후에도 가능하다. 관리자 저장형의 `fields`에는 원래 field 하나가 들어가고 action은 `{type:"create",target:"notes"}`다. 별도 저장 버튼은 `{type:"submit",target:기존ID}`로 연결한다. `POST /api/admin/notes`에 content를 전송한다. 공지와 부분 적용 명령은 [기존 모의 목록](AI_CHAT_REPORT.md#모의-모델-실행)에 있다.

## 검증과 한계

변경 전 모의 서버에서 긴 텍스트 입력란, 거래처 엑셀 업로드, 카드 레이아웃 요청은 모두 `needs_confirmation`이었다. 변경 후 같은 문장을 보내면 모두 `applied`이고 반복해도 중복 없이 같은 화면을 반환한다. 기존 엑셀 원문은 실제 미리보기로 바꾸고 이전 안내 예시의 확인 질문 회귀 검사는 `모의:안내확인`으로 분리했다.

| 실행 위치 | 검사 | 결과 |
| --- | --- | --- |
| Builder backend | `.\.venv\Scripts\python.exe -m pip check`와 `-m unittest discover -s tests -v` | 충돌 없음, 78개 통과. [즉시 구현](tests/test_immediate.py), [생성](tests/test_generator.py), 인증·공지·확인 질문 회귀 포함 |
| Builder backend | `.\.venv\Scripts\python.exe -m tests.verify_generator` | 15단계, 모의 연결 실패 뒤 재시도, 기존 폴더 거절 통과 |
| Builder backend | `python -m alembic`의 heads, history, upgrade head --sql, downgrade 0001:base --sql | 단일 0001과 양방향 users SQL 확인 |
| skeleton/backend | 별도 Python 3.12 환경에서 `python -m pip check`, `python -m unittest discover -s tests -v` | 충돌 없음, 17개 통과. [인증](../skeleton/backend/tests/test_auth.py), [엑셀 제한](../skeleton/backend/tests/test_xlsx.py), [권한과 저장](../skeleton/backend/tests/test_records.py) 포함 |
| 네 임시 생성 앱의 backend | 같은 환경에서 `python -m unittest discover -s tests -v`와 `python -m alembic`의 heads, upgrade head --sql, downgrade 각 head:base --sql, downgrade base, upgrade head | 공지와 일반 엔티티 동시 선택, 일반만, 공지만, 둘 다 미선택 순으로 단일 0004·0004·0003·0002 확인. 각 앱 테스트와 실제 롤백·재적용 통과 |

PostgreSQL 18.7 전용 임시 클러스터의 새 DB 네 개에 생성 서비스로 이관했다. 모든 기능을 포함한 앱에서 미인증 401, 비밀번호 변경 전 403 및 변경 뒤 기존 토큰 401, 재로그인 후 거래처 등록·검색·조회·수정·삭제, 선택값 삭제와 중복 409를 확인했다. 엑셀 행 오류 후 저장 0건, 정상 파일 2건 저장과 재전송 중복 거부, 메모·상품 등록, 공지 게시와 공개 조회도 확인했다. 테스트 전용 클러스터를 종료했다.

별도 브라우저 통합 환경은 생성 앱 API와 전용 PostgreSQL을 루프백에 한정해 제공했다. 통합 확인 절차는 생성 앱 Vite에서 /api를 해당 API로 전달하고 /login에서 최초 비밀번호 변경·재로그인 후 /admin/partners, /admin/partners-upload, /admin/notices, /notices를 확인하는 순서다. 담당자의 종료 지시에 따라 전용 서버 두 개를 정지하고 58175와 58174의 수신 프로세스가 각각 0개임을 확인했다. 브라우저 조작은 메인 개발자가 담당했다.

실제 키, 유료 모델, 실제 환경 파일, 기존 PostgreSQL과 기존 생성 프로젝트는 사용하지 않았다. 원문과 후속 수정은 모의 모델과 목 HTTP 전송 계층에서 검사했다. 실제 모델 해석과 사용량은 확인하지 않았다. 이관은 새 생성 앱 전용이며 기존 앱의 데이터 변환이나 외래 키 편집은 범위에 포함하지 않았다.

## 변경 파일

| 구분 | 저장소 루트 기준 경로 |
| --- | --- |
| 화면·대화 | `backend/app/config.py`, `backend/app/services/ai.py`, `backend/app/services/chat.py`, `backend/app/services/mock_ai.py` |
| Builder API와 생성 | `backend/app/main.py`, `backend/app/api/xlsx.py`, `backend/app/services/project_generator.py`, `backend/app/services/template_renderer.py`, `backend/app/services/database_creator.py` |
| 생성 앱 | `skeleton/backend/app/main.py`, `skeleton/backend/app/models.py`, `skeleton/backend/app/entity_tables.py`, `skeleton/backend/app/records.py`, `skeleton/backend/app/xlsx.py`, `skeleton/backend/alembic/versions/0004_entities.py.in` |
| 의존성 | `backend/requirements.in`, `backend/requirements.txt`, `skeleton/backend/requirements.in`, `skeleton/backend/requirements.txt` |
| 검사 | `backend/tests/test_chat.py`, `backend/tests/test_generator.py`, `backend/tests/test_immediate.py`, `skeleton/backend/tests/test_migration.py`, `skeleton/backend/tests/test_records.py`, `skeleton/backend/tests/test_xlsx.py` |
| 계약·문서 | `backend/IMMEDIATE_EDIT.md`, `backend/AI_CHAT_REPORT.md`, `backend/PROJECT_GENERATOR_REPORT.md`, `skeleton/README.md`, `skeleton/DESIGN.md`, `skeleton/PLAN.md`, `skeleton/docs/DATABASE.md`, `skeleton/docs/BACKEND_VERIFICATION.md` |
