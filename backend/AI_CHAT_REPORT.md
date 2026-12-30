# 대화형 화면 편집과 공지 기능 검증

2026년 12월 29일 · 공통 계약 v2.1

독립 입력과 저장형 폼, 일반 엔티티, 엑셀 미리보기와 확정 저장은 [즉시 구현 계약](IMMEDIATE_EDIT.md)을 따른다. 기존 공지·확인 질문·부분 적용과 홈 6필드 요청은 계속 지원한다. 아래 과거 검증 수치와 당시의 대안 동작은 해당 검증 시점의 기록이다.

기존 `OPENAI_MOCK=1` 서버에 “관리자 화면에서는 공지를 관리할 수 있어야해”를 보내면 HTTP 422 `unsupported`와 고정 오류 문구가 반환됐다. 변경 후 같은 문장을 사용자 탭에서 전송하면 HTTP 200 `applied`로 관리자 공지 관리 화면 하나를 돌려준다. 반복 요청은 같은 페이지를 재사용한다. 실제 유료 모델은 호출하지 않았다.

## 대화 계약

`POST /api/ai/chat`의 권장 JSON은 다음과 같다. 예시의 두 화면은 이전과 같은 정적 홈이다.

```json
{
  "role":"user",
  "request":"관리자 화면에서는 공지를 관리할 수 있어야해",
  "previous":null,
  "include_user":true,
  "include_admin":true,
  "screens":{
    "user":{"title":"홈","greeting":"안녕하세요,","showGreeting":true,"showEmpty":true,"showProfile":true,"collapsed":false,"activePageId":"home","pages":[{"id":"home","title":"홈","menuLabel":"홈","blocks":[]}]},
    "admin":{"title":"홈","greeting":"안녕하세요,","showGreeting":true,"showEmpty":true,"showProfile":true,"collapsed":false,"activePageId":"home","pages":[{"id":"home","title":"홈","menuLabel":"홈","blocks":[]}]}
  }
}
```

- `role`은 전송 시점 탭이다. `model?`과 `previous: null | {request:string,summary:string}`은 기존 규칙을 유지한다. 직전 대화는 현재 탭 한 쌍만 보낸다. 두 포함 플래그는 생성 옵션에 맞춰 보내고 생략 시 true다. 한 번에 한 역할만 편집한다.
- 요청은 양쪽 최신 `screens`를 담고 응답은 **대상 role과 그 역할의 전체 screen 하나만** 담는다. 편집기는 응답 역할에만 적용한다. 모델에는 필요한 화면 정의만 제공하고 실제 글, 토큰, 설정, 다른 역할 대화는 제공하지 않는다. 구형 `screen` 단독 요청도 허용한다. 두 형식을 혼용하지 않는다. 반대쪽 최신 화면이 없으면 확인을 요청한다.
- 명시적 역할 우선, 역할 생략 시 공지 관리·거래처 관리는 admin, 사용자 게시글 조회는 user, 나머지는 현재 역할을 기본으로 한다. 명시적 사용자 관리 기능 부여는 거부한다. 두 역할을 함께 변경하는 요청에서 독립적으로 처리할 수 있는 관리자 화면만 적용하고 사용자 변경은 항목·사유·다음 행동과 함께 보류한다. 이때 상태는 `partial`이며 요약과 적용 목록에는 관리자 변경만 표시한다. 분리할 수 없거나 대상이 모호하면 `needs_confirmation`으로 원본을 반환한다. 관리자 미포함이면 다른 변경을 제안하지 않고 관리자 포함 여부만 묻는다. 확인 후 클라이언트가 포함 옵션을 바꾸고 원 요청을 다시 보낸다.
- 프론트는 양쪽 화면 버전과 탭·선택·포함 상태를 전송 시 캡처한다. 대기 중 편집·이동·취소가 없을 때만 대상 화면의 activePageId로 이동한다. 원본 화면·대화·선택을 한 번에 복원할 수 있게 저장한다. 확인 질문을 받으면 보낸 원문과 질문을 대화에 남기고 답변할 수 있게 입력창을 비운다. 전송 이후 작성한 초안은 보존한다. 실패하거나 지연 응답을 폐기할 때도 초안을 유지한다.

### 확인 질문에 답하기

`needs_confirmation`에서 받은 `pending`은 질문을 보낸 탭에만 둔다. `request`는 최초 원문, `question`은 최신 질문, `proposal`은 동의할 제안이다. `role`과 `pageId`는 대상 역할과 그 화면의 현재 페이지를 가리킨다. 서버가 발급한 `id`와 `screenHash`를 포함해 객체 전체를 변경 없이 보관한다.

```ts
type Pending = {
  id: string
  request: string
  question: string
  proposal: string
  role: Role
  pageId: string
  screenHash: string
}

const answer = {
  role, screens, include_user, include_admin, request: '네', previous: null,
  pending: questionBeingAnswered.pending,
  active_confirmation_id: currentConfirmation.pending.id,
}
```

- 답변은 기존 `POST /api/ai/chat`으로 보낸다. `role`은 최초 전송 탭이며 양쪽 최신 화면과 포함 옵션을 함께 보낸다. 활성 질문과 답하려는 질문의 ID가 일치할 때만 전송한다. 모델에는 답변, 원문·질문·제안과 대상 역할의 화면만 전달한다. 일반 요청에는 두 확인 필드를 생략한다.
- 재질문은 최초 원문을 보존하고 새 `pending`으로 교체한다. 적용·거절·취소·역할 전환·화면 변경·새 요청 시 기존 확인을 폐기한다. 서버에 도달하지 않은 취소는 편집기에서 처리한다. 제외 역할을 포함하는 버튼은 옵션을 바꾸고 원문으로 새 요청을 보낸다.
- 서버는 서명, 현재 활성 ID, 최초 전송 탭, 양쪽 화면 전체와 포함 옵션을 대조한다. 다른 대상, 변조, 만료 또는 이미 처리한 ID는 HTTP 409 `stale_confirmation`으로 거절한다. 편집기는 활성 확인을 폐기하고 화면을 그대로 둔다.
- ID 수명은 발급 후 30분이다. 같은 프로세스의 메모리에 사용한 ID와 만료 시각만 최대 4,096개 보관한다. 만료 전에는 같은 본문을 재전송해도 거부한다. 이후에는 ID 자체가 만료되고, 재시작 시 임시 서명 키가 바뀌어 기존 ID를 쓸 수 없다. 프로세스 간에 키와 기록을 공유하지 않는다.
- [편집 API](app/api/ai.py)는 중복 요청을 잠금으로 막는다. 응답 검증과 JSON 변환을 마친 `applied`, `partial`, `unchanged` 또는 새 ID를 발급한 재질문만 이전 ID를 소비한다. 저장 한도에 도달하면 만료 전 기록을 보존하고 `busy`를 반환한다. `busy`, `limit`, `timeout`, `provider`, `incomplete`, `invalid`와 서버 오류가 나면 동일한 유효 ID로 재시도할 수 있다.

## 공통 화면

기존 RoleScreen 8개 키와 정적 Page 4개 키를 그대로 유지한다. 선택 항목은 RoleScreen의 `entities`와 정적 Page의 `path`다. 정적 페이지에는 `kind`를 추가하지 않는다. text, list, table, button 및 내부 링크 검증도 유지한다. 관리·조회 페이지는 기존의 4개 키와 아래 추가 키를 모두 갖는다. 추가 키는 평면 구조다.

```json
{
  "id":"notice-management","title":"공지 관리","menuLabel":"공지 관리","blocks":[],
  "kind":"manage","entity":"notices","path":"/admin/notices","source":"sample",
  "fields":[
    {"name":"id","label":"ID","type":"number","required":false},
    {"name":"title","label":"제목","type":"text","required":true},
    {"name":"body","label":"본문","type":"textarea","required":true},
    {"name":"status","label":"상태","type":"status","required":false},
    {"name":"created_at","label":"생성일","type":"datetime","required":false},
    {"name":"updated_at","label":"최종 수정일","type":"datetime","required":false},
    {"name":"published_at","label":"게시일","type":"datetime","required":false}
  ],
  "search":{"fields":["title","body"],"status":true,"resetPosition":"end"},
  "columns":["title","status","updated_at"],
  "form":["title","body"],
  "actions":["create","update","delete","publish","unpublish"],
  "transitions":[
    {"from":"draft","action":"publish","to":"published"},
    {"from":"published","action":"unpublish","to":"unpublished"},
    {"from":"unpublished","action":"publish","to":"published"}
  ]
}
```

- 목록과 상세는 공통 기본 동작이다. `required`는 폼 입력 필수 여부다. `source`는 `sample | db`로 한정한다. 편집기와 대화 입출력은 sample만 쓴다. `search.resetPosition`은 기본 `end`와 후속 요청의 `afterStatus`를 지원한다. 상태는 draft 임시저장, published 게시, unpublished 게시 중지다. 사용자 입력은 텍스트로만 다룬다.
- 사용자 공지 페이지는 위와 같은 `kind:"manage", entity:"notices", fields, blocks:[]`에 `id:"notices", title:"공지사항", menuLabel:"공지사항", path:"/notices", search:{fields:["title","body"],status:false,resetPosition:"end"}, columns:["title","published_at"], form:[], actions:[], transitions:[]`이다. 사용자는 게시된 글만 읽는다. 원문은 이 페이지를 추가하지 않는다.
- 거래처는 관리자 `id:"partner-management", title:"거래처 관리", menuLabel:"거래처 관리", kind:"manage", entity:"partners", path:"/admin/partners", blocks:[], source:"sample"`이다. fields는 위와 같은 id·updated_at 사이에 `{name:"name",label:"거래처명",type:"text",required:true}`, `{name:"contact",label:"연락처",type:"text",required:false}`를 둔다. `search:{fields:["name","contact"],status:false,resetPosition:"end"}, columns:["name","contact","updated_at"], form:["name","contact"], actions:["create","update","delete"], transitions:[]`를 쓴다. v2.1에서는 거래처 정의를 함께 추가해 생성 후 DB에 저장한다.
- home은 정적이어야 한다. 관리 페이지의 blocks는 빈 배열이다. 역할별 경로·entity가 중복되면 안 된다. 등록한 필드와 동작만 허용한다. 검색·열·폼·상태 전환의 참조와 역할 권한을 서버가 검증한다. 임의 API 주소, SQL, 실행 코드, 레코드와 별도 키는 허용하지 않는다.
- 서버는 기존 역할·entity에 해당하는 페이지를 찾아 ID·메뉴 순서·수동 수정값을 보존하고 누락된 동작을 보완한다. 새 ID가 이미 쓰이면 고유한 접미사를 붙인다. 같은 이름의 빈 정적 페이지가 한 개이면 그 ID와 메뉴 이름을 유지해 관리 화면으로 바꾼다. 기존 블록은 덮어쓰지 않는다. 같은 이름의 정적 후보가 여러 개이면 대상만 묻고 내용을 덮어쓰지 않는다. 이름만 바꾼 뒤에도 동일 요청은 새 페이지를 만들지 않는다. 후속 요청은 `menuLabel:"공지 관리센터"`와 `search.resetPosition:"afterStatus"`만 바꾼다. 샘플 데이터는 화면 정의 밖에서 entity 기준으로 보존한다.

## 응답 계약

[대화 서비스](app/services/ai.py)는 전체 요청 본문을 8 MiB까지 받으며 공급자 호출 시 `store=false`로 지정한다. 역할별 편집의 모델 응답 제한 시간은 180초이고 중복 전송은 공유 잠금으로 차단한다. 모델 접근 권한은 기존 `GET /api/ai/models?check=true`와 실제 요청 직전 조회로 확인한다. [처리 규칙](app/services/chat.py)은 대상 화면만 모델에 보내고 등록된 관리 기능을 서버 정의로 조립한다. 모델은 관리 대상, 메뉴명과 초기화 위치를 지정할 수 있다. 전체 화면의 권한·필드·동작·참조를 다시 검사한 뒤 반환한다. 실제 레코드는 입력에 포함하지 않는다.

HTTP 200에서 다음 네 상태를 전달한다. TypeScript 표기에서 Role과 Screen은 기존 형식을 확장한 것이다.

```ts
type ChatResult = {
  status: 'applied' | 'partial' | 'needs_confirmation' | 'unchanged'
  role: Role
  screen: Screen
  summary: string
  applied: string[]
  deferred: { item: string, reason: string, next: string }[]
  question: string | null
  pending?: Pending
  model: string
  usage: { input_tokens: number, output_tokens: number, total_tokens: number } | null
  rate_limit?: { limit_tokens: number, remaining_tokens: number, reset_at_ms: number }
}
```

- `applied`는 검증된 최종 화면과 적용 항목을 담는다. 이미 갖춘 기능은 재사용을 안내한다. deferred는 비어 있고 question은 null이다.
- `partial`은 독립적으로 검증한 변경만 담는다. applied와 deferred가 모두 있고 question은 null이다. 예를 들어 `applied:["공지 관리"]`, `deferred:[{item:"문자 발송",reason:"발송 서비스가 연결되지 않았습니다.",next:"발송 서비스를 연결한 뒤 다시 요청하세요."}]`를 반환한다.
- `needs_confirmation`은 applied가 비고 question과 pending이 있는 무변경 결과다. 이 상태에서만 pending을 반환한다. 의존 관계가 있으면 묶어서 보류한다. 예를 들어 승인 기능이 없을 때 승인 조건과 게시 동작을 모두 보류하고 조건을 확인한다. 전부 미지원이면 보류 사유와 가능한 대안을 묻는다. 대상 역할의 원본 screen을 반환한다. 대상 미확정 또는 구형 요청에 대상 화면이 없을 때는 전송 탭 role과 원본 screen을 돌려준다. 프론트는 이 상태를 절대 적용하지 않는다.
- `unchanged`는 명확한 거절을 뜻한다. 모델 호출 없이 변경하지 않았다는 요약, 원본 화면, 빈 applied와 deferred, question=null, usage=null을 반환한다. 편집기는 질문을 종료하고 편집 이력과 되돌리기를 유지한다.
- 비정상 응답은 HTTP 4xx/5xx `{status:"failed",code:string,message:string,model?,usage?,rate_limit?}`으로 반환하며 screen을 싣지 않는다. 기존 403 로컬 출처 차단은 공통 `{ok:false,message}`이다. 고정된 전체 미지원 문구는 제거한다.
- 오류 코드는 409 busy/model_unavailable/stale_confirmation, 413 too_large, 422 invalid_request/sensitive/context_length_exceeded/model_unsupported, 429 limit, 502 auth/models_invalid/provider/refused/incomplete/invalid, 503 no_key/config/model_unsupported, 504 timeout이다. 잘못된 입력은 422 invalid_request, 잘못된 모델 형식·권한 위반·중복 ID·끊긴 참조·부적합한 상태 조합은 502 invalid, 잘림은 502 incomplete다. 하나라도 실패하면 전체 무변경이다. 별도 `/api/ai/screen` 계약은 유지한다. 검증된 사용량을 확인할 수 없으면 추정하지 않는다. 요청 전 확인 질문은 외부 호출 없이 `usage:null`로 반환한다.

## 프로젝트 생성

[생성 API](PROJECT_GENERATOR_REPORT.md)의 6개 필드 screen과 선택적 양쪽 screens를 유지한다. 별도 공지 플래그 없이 포함된 역할의 `kind:"manage",entity:"notices"`가 공지 기능 선택이다. 정적 페이지 제목과 ID로 판단하지 않는다. 제외 역할은 기존대로 기본 화면을 전송하고 저장에서 제외한다.

- 생성 파일의 공지와 일반 엔티티 정의가 있는 관리 페이지는 `source:"db"`로 바꾼다. DB 미설정·백엔드 미포함도 동일하게 처리해 샘플 저장으로 우회하지 않는다. 이전 형식으로 거래처 정의가 생략된 경우에만 sample을 유지한다. generated.json 최상위 키는 변경하지 않는다. 샘플 글·대화·모델·키·프롬프트를 복사하지 않는다.
- 백엔드가 포함되면 공지 선택 때만 notices 모델, 공지 라우터와 Alembic `0002 → 0003`을 포함한다. 관리자 공지 화면만 있으면 관리 API만, 사용자 공지 화면만 있으면 조회 API만, 양쪽이 있으면 둘 다 등록한다. 미선택 시 공지 라우터·모델·테이블·0003이 없다. 일반 엔티티가 있으면 `0004`를 마지막에 붙인다. Builder의 0001은 그대로 둔다.
- 기존 생성 단계와 오류, 재시도 방식을 유지한다. DB 생성 또는 이관을 끄면 실제 적용하지 않는다. DB를 켜기 전에도 생성된 코드는 DB 저장을 요구한다. 기존 프로젝트나 기존 DB를 변경하지 않는다.

선택 여부는 [화면 정의](app/config.py)와 [생성 서비스](app/services/project_generator.py)에서 처리한다. [템플릿 복사](app/services/template_renderer.py) 시 역할을 반영하고 [DB 검증](app/services/database_creator.py)에서 테이블 유무와 단일 head를 확인한다. 이번 실DB 검증은 기존 프로젝트와 분리된 임시 클러스터에서 수행했다.

## 생성 앱 공지 API

[공지 API](../skeleton/backend/app/notices.py)의 관리자 경로는 모두 기존 `Authorization: Bearer …`와 `require_admin`을 사용한다. 기존 로그인·비밀번호 변경·재로그인·로그아웃 처리와 `/api/admin/ping`은 유지한다.

```ts
type Notice = {
  id: number
  title: string
  body: string
  status: 'draft' | 'published' | 'unpublished'
  created_at: string
  updated_at: string
  published_at: string | null
}
type NoticeInput = { title: string, body: string, publish?: boolean }
type NoticeList = { items: Notice[], total: number }
```

- id는 양의 정수다. 시간은 시간대 포함 ISO 8601이다. published_at은 게시·재게시 시 갱신하고 미게시 상태는 null이다. 제목과 본문은 앞뒤 공백을 제거해 필수 검사한다. 임의 id·status·시각 입력은 거부한다.
- 목록은 `q`를 제목 또는 본문에서 대소문자 무시 부분 일치로 검색하고 관리자 `status`와 AND 조합한다. 전체는 쿼리를 생략한다. 최신 수정순, 같은 시각은 id 내림차순이다. 0건은 `{items:[],total:0}`이다. 사용자 목록과 상세는 항상 published로 제한한다.

| 메서드와 경로 | 입력 | 성공 |
| --- | --- | --- |
| GET /api/admin/notices | q?, status? | 200 NoticeList |
| GET /api/admin/notices/{id} | 없음 | 200 Notice |
| POST /api/admin/notices | NoticeInput | 201 Notice, 기본 draft |
| PUT /api/admin/notices/{id} | NoticeInput | 200 Notice, 기본 기존 상태 유지 |
| POST /api/admin/notices/{id}/publish | 본문 없음 | 200 Notice, draft 또는 unpublished에서 published |
| POST /api/admin/notices/{id}/unpublish | 본문 없음 | 200 Notice, published에서 unpublished |
| DELETE /api/admin/notices/{id} | 본문 없음 | 204 빈 본문 |
| GET /api/notices | q? | 200 NoticeList |
| GET /api/notices/{id} | 없음 | 200 Notice |

`publish:true`는 작성·수정과 게시 전환을 한 트랜잭션에서 처리한다. false·생략은 상태를 바꾸지 않는다. 게시 중에는 변경 저장으로 유지하고 게시 중지 API로만 내린다. 삭제 확인은 UI가 맡는다. 서버는 화면 편집 시 레코드를 변경하지 않는다.

공지 경로 오류는 `{detail:string}`이다. 클라이언트는 HTTP 상태와 아래 detail을 사용한다. 오류에 인증 정보나 DB 내부 메시지를 담지 않는다.

| HTTP | detail | 의미 |
| --- | --- | --- |
| 401 | unauthorized | 토큰 누락·만료·무효, 로그인 안내 |
| 403 | admin_required / password_change_required | 일반 사용자 / 최초 비밀번호 미변경 |
| 404 | notice_not_found | 해당 글 없음, 삭제됨 또는 사용자에게 비공개 |
| 409 | invalid_transition | 허용하지 않은 상태 전환 |
| 422 | invalid_notice | 형식·필수값·상태 필터·ID 검증 실패 |
| 503 | database_unavailable | DB 설정·연결·이관 필요, 화면에 “DB 설정과 마이그레이션이 필요합니다” 표시 |
| 503 | auth_unavailable | 서버 서명 키 설정 필요 |

미포함 경로는 일반 404다. 기존 인증 경로의 오류 응답은 유지한다. 생성 앱 서버가 아예 없을 때도 프론트는 인증과 실제 저장을 막고 설정 안내를 표시한다.

## 모의 모델 실행

저장소 루트에서 다음 명령을 실행한다. 서버 프로세스의 `OPENAI_MOCK`가 정확히 `1`일 때만 모의 모델이 켜진다. 실제 키와 환경 파일을 읽지 않는다.

```powershell
Set-Location backend
$env:OPENAI_MOCK = '1'
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

[모의 모델](app/services/mock_ai.py)은 첫 줄의 명령을 처리한다. 모델까지 진행한 성공 응답의 120·40·160 토큰은 표시 확인용이다. 검사 후 Ctrl+C로 종료하고 같은 셸에서 `Remove-Item Env:OPENAI_MOCK`을 실행한다.

| 입력 | 결과 |
| --- | --- |
| 엑셀 업로드 하는 페이지를 만들어줘 | DB 없이 파일을 읽는 엑셀 미리보기 페이지를 즉시 추가 |
| `모의:안내확인` | 과거 안내 예시의 확인 질문을 재현하는 회귀 검사 전용 명령 |
| 위 질문에 “네” 또는 “예” | 안내 목록과 예시 표를 담은 정적 페이지를 추가하고 선택 |
| 위 질문에 “아니요” 또는 “취소” | unchanged로 종료하고 화면 유지 |
| 위 질문에 “네, 예시 표만” 또는 “네, 다르게 해주세요” | 전자는 표만 추가, 후자는 새 ID로 재질문 |
| 관리자 화면에서는 공지를 관리할 수 있어야해 | 관리자 공지 관리 추가 또는 보완, 같은 ID 재사용 |
| 사용자에게도 게시한 공지를 보여줘 | 사용자 읽기 전용 공지 목록과 상세 |
| 공지 관리와 문자 발송을 추가해줘 | 공지 관리만 적용하고 문자 발송 보류 |
| 승인된 글만 게시해줘 | 승인·조건부 게시 함께 보류, 화면 유지 |
| 상태 필터 옆에 초기화 버튼을 두고 메뉴명을 공지 관리센터로 바꿔줘 | 기존 페이지 ID 유지, 메뉴 이름과 초기화 위치 변경 |
| 거래처 관리 화면도 만들어줘 | 관리자 거래처 관리와 저장용 엔티티 정의를 추가. 편집기에서는 샘플, 생성 앱에서는 DB 사용 |
| 관리자에는 공지 관리를 추가하고 사용자에게도 게시한 공지를 보여줘 | 관리자만 적용, 사용자 변경 보류 |
| 바로 위 요청 끝에 “반드시 동시에” 추가 | 분리 여부 질문, 양쪽 무변경 |
| `모의:모호`, `모의:지원불가`, 미정의 명령 | 대상 확인 질문 또는 대안 |
| `모의:공지지연` | 3초 후 관리자 공지 관리 생성 |
| `모의:페이지`, `모의:후속`, `모의:지연` | 정적 페이지·4종 블록 추가, 직전 대화가 있으면 주말 행 추가, 3초 후 정적 페이지 추가 |
| `모의:오류`, `모의:입력초과`, `모의:한도`, `모의:잘림` | 각각 invalid, context_length_exceeded, limit, incomplete |

## 2026년 12월 29일 확인 질문 검증

변경 전에는 모의 공급자가 엑셀 안내 페이지 제안을 반환해도 “네”가 `previous:null`인 일반 요청으로 전달됐다. `previous.question`을 추가하면 422였다. 변경 후 [대화 검사](tests/test_chat.py)에서 원문·답변 연결, 조건부 수정, 재질문 교체, 역할·화면 변경과 ID 재사용 거부, 오류 후 재시도, 동시 전송을 검증했다.

- Builder `backend`에서 `.\.venv\Scripts\python.exe -m pip check`에 충돌이 없었다. `.\.venv\Scripts\python.exe -m unittest discover -s tests -v` 67개와 `.\.venv\Scripts\python.exe -m tests.verify_generator`가 통과했다. 생성 검사는 모의 DB 실패 후 재시도와 중복 폴더 거부까지 확인했다.
- Node.js에서 [프론트 요청 함수](../frontend/src/ai.ts)를 임시 포트의 모의 FastAPI에 연결했다. 사용자·관리자 각 5가지 답변에서 적용·거절·재질문, 모의 오류 후 재시도, 역할 변경 및 재사용 거부를 확인했다.
- 별도 Python 3.12 가상환경에 `skeleton/backend/requirements.txt`를 설치하고 `python -m pip check`를 통과했다. 임시 생성 앱의 각 `backend`에서 `python -m unittest discover -s tests -v`를 실행했다. 양쪽 공지 14개, 미선택 9개가 통과했다. 사용자 공지만 선택하면 11개 통과·관리 3개 생략, 관리자 공지만 선택하면 13개 통과·공개 1개 생략이었다.
- 이 검사는 모의 모델·전송 계층과 SQLite 인메모리 DB를 사용했다. 실제 키·유료 호출·실제 PostgreSQL·기존 생성 프로젝트를 사용하지 않았다. 실제 모델 해석과 브라우저 동작은 이 검사 범위 밖이다.

## 2026년 12월 29일 공지 기능 검증

| 검수 | 백엔드에서 확인한 범위 | 이 검사에서 확인하지 않은 범위 |
| --- | --- | --- |
| 01 | 원문 1회, 사용자 탭에서 관리자만 편집, 중복 없이 재사용, 누락 동작 보완 | 브라우저의 실제 화면 이동 |
| 02 | 공백 거부, 빈 목록, 제목·본문 부분 일치와 상태 조합, 등록·수정·게시·중지·재게시·삭제, 잘못된 전환 거절 | 삭제 취소·대화상자·위치 복원 |
| 03 | 최초 변경 전과 일반 계정 403, 미인증·변경 전 토큰 401, 공개 API의 미게시·삭제 상세 404와 목록 제외 | 직접 URL에서의 화면 전환 |
| 04 | 문자 발송 부분 적용, 의존 동작과 모호한 대상 보류, 두 역할 중 관리자만 반영 | 편집기 되돌리기와 대화 복원 |
| 05 | 후속 요청의 기존 ID·다른 페이지 보존, 형식·권한·링크·잘림 오류 시 화면 미반환 | 샘플 글과 응답 대기 중 화면 이동의 브라우저 처리 |
| 06 | 공지 선택·미선택과 역할별 라우터, DB 미설정·이관 누락 503, 서버 재시작 후 저장, 기존 정적 화면 | 생성 프론트의 빌드·시각 비교 |
| 07 | 로컬 모의 모델과 모의 공급자 전송 계층에서 구조화된 응답을 검사 | 실제 모델의 자연어 해석·실제 사용량 |

- Builder `backend`에서 `.\.venv\Scripts\python.exe -m pip check`에 의존성 충돌이 없었고 `.\.venv\Scripts\python.exe -m unittest discover -s tests -v`의 58개가 통과했다. [관리 화면 검사](tests/test_management.py), [정적 대화 검사](tests/test_chat.py), [생성 검사](tests/test_generator.py)를 포함한다.
- 같은 위치에서 `.\.venv\Scripts\python.exe -m tests.verify_generator`로 HTTP 202, 15단계, 모의 DB 실패 후 재시도와 중복 거부를 확인했다. `python -m alembic`에 `heads`, `history`, `upgrade head --sql`, `downgrade 0001:base --sql`을 각각 지정해 Builder의 단일 0001과 양방향 SQL을 확인했다.
- 임시 Python 3.12 가상환경에서 `python -m pip install -r skeleton/backend/requirements.txt`와 `python -m pip check`를 실행했다. 각 생성물의 `backend`에서 해당 환경의 `python -m unittest discover -s tests -v`로 양쪽 공지 14개, 미선택 9개가 통과했다. 관리자 공지만 선택 시 13개 통과·공개 1개 생략, 사용자 공지만 선택 시 11개 통과·관리 3개 생략이었다. [생성 앱 검사](../skeleton/backend/tests/test_notices.py)는 SQLite 인메모리 DB를 사용한다.
- 별도 PostgreSQL 18.7 임시 클러스터의 네 DB에 실제 생성 서비스로 이관했다. 각 앱에서 `python -m alembic heads`, `upgrade head --sql`, `downgrade 0003:base --sql` 또는 `downgrade 0002:base --sql`과 실제 `downgrade base` → `upgrade head`를 확인했다. 양쪽 공지 앱은 `downgrade 0002` 후 공지 조회 503, 재적용 후 0003을 확인했다. API를 재시작한 뒤에도 저장한 게시글을 읽을 수 있었다. 이 검증은 폐기할 임시 데이터로만 진행했다.
- 생성 소스와 설정에 공급자 표기, 모델 접두어, 편집 API 경로가 0건이었다. 브라우저 확인용 별도 클러스터와 API는 검증 종료 지시 후 종료했고 두 포트의 수신 프로세스가 0개임을 확인했다. 전용 임시 폴더를 삭제했다. 기존 로컬 DB와 기존 프로젝트는 사용하지 않았다.

## 변경 파일

| 목적 | 저장소 루트 기준 경로 |
| --- | --- |
| 요청·결과·화면 검증, 모의 모델 | `backend/app/api/ai.py`, `backend/app/config.py`, `backend/app/services/ai.py`, `backend/app/services/chat.py`, `backend/app/services/mock_ai.py` |
| 조건부 생성과 이관 확인 | `backend/app/services/project_generator.py`, `backend/app/services/template_renderer.py`, `backend/app/services/database_creator.py` |
| Builder 검사 | `backend/tests/test_chat.py`, `backend/tests/test_management.py`, `backend/tests/test_generator.py`, `backend/tests/verify_generator.py` |
| 생성 앱 공지 기능 | `skeleton/backend/app/main.py`, `skeleton/backend/app/models.py`, `skeleton/backend/app/notices.py`, `skeleton/backend/alembic/versions/0003_notices.py` |
| 생성 앱 검사 | `skeleton/backend/tests/test_auth.py`, `skeleton/backend/tests/test_migration.py`, `skeleton/backend/tests/test_notices.py` |
| 보고와 실행 안내 | `backend/AI_CHAT_REPORT.md`, `backend/PROJECT_GENERATOR_REPORT.md`, `skeleton/README.md`, `skeleton/DESIGN.md`, `skeleton/PLAN.md`, `skeleton/docs/DATABASE.md`, `skeleton/docs/BACKEND_VERIFICATION.md` |

## 과거 검증 기록

2026년 12월 17일 정적 화면 대화 도입 당시의 실행 결과다. 공지 기능을 추가한 이번 검증과 구분한다.

| 실행 위치 | 명령 또는 조작 | 결과 |
| --- | --- | --- |
| `backend` | `.\.venv\Scripts\python.exe -m pip check` | 의존성 충돌 없음 |
| `backend` | `.\.venv\Scripts\python.exe -m unittest discover -s tests -v` | 49개 통과. 1,000줄 이상의 요청, 1,200개 목록 항목, 후속 요청, 잘못된 모델 출력과 역할별 생성·재시도 포함 |
| `backend` | `.\.venv\Scripts\python.exe -m tests.verify_generator` | 15단계, 모의 DB 연결 실패 후 재시도 성공, 중복 폴더 거부, 기존 생성 형식 확인 |
| `backend` | 임시 포트 Uvicorn에서 모의 요청 전송 | 두 상태 경로와 모델 목록 200, 동시 요청 409, 후속 표 편집 성공, 오류 응답에 화면 없음 |
| 임시 생성 앱의 `backend` | 별도 가상환경에서 `python -m pip install -r requirements.txt`, `python -m pip check`, `python -m unittest discover -s tests -v` | 의존성 충돌 없음, 인증·상태·오프라인 리비전 9개 통과. 설치 전 생성 파일에서 공급자 이름, 호출 경로와 모델 접두어 0건 |

실제 키와 유료 모델, 실제 PostgreSQL 및 기존 생성 프로젝트를 사용하지 않았다. 모델이 자연어 요청의 의미를 정확히 해석하는지는 모의 검사로 판단할 수 없다. 서버 잠금은 같은 프로세스의 동시 요청을 차단한다. 응답 도착 시점의 편집 대상 확인과 되돌리기는 편집기가 담당한다. 화면과 브라우저 검증은 이 백엔드 검사에 포함하지 않았다.
