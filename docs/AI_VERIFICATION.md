# Builder AI 화면 편집 검증

## 역할별 AI 대화

2026년 12월 17일 로컬 `main`에서 [오른쪽 AI 대화](../README.md#ai-대화)를 검증했다. 이번에는 실제 모델이나 DB를 호출하지 않았다. 기존 5173·8000 서버를 유지하고 별도 Vite 5291과 `OPENAI_MOCK=1`을 적용한 FastAPI 8291로 진행했다. 기본 포트가 아닌 개발 서버에서 첫 POST가 HTTP 403이어서 검증용 Vite 프록시에만 `changeOrigin: false`를 지정해 로컬 요청의 원래 호스트를 유지했다. 저장소 설정은 그대로다.

변경 전 Chrome에서 Enter를 누르면 500자 제한의 하단 목록에 한 건이 추가됐고, 사용자 제목 수정 후 관리자에게도 같은 제목이 보였다. 변경 후 Chrome과 Playwright로 다음 항목을 확인했다. 모바일은 브라우저 크기 조절, 한글 조합은 합성 이벤트로 검사했다.

| 조작 | 결과 |
| --- | --- |
| 1,043자 18줄의 한글 요청을 버튼으로 전송 | 줄바꿈을 포함한 글자 수다. `POST /api/ai/chat` 한 건이 발생했고 앞뒤 공백, 빈 줄을 포함한 원문이 요청의 `request` 및 대화 표시와 일치했다. 입력 중·공백·조합 중 Enter·Shift+Enter에서는 전송하지 않았다. |
| 첫 줄 `모의:페이지` → `모의:후속` | 공지사항 페이지와 새 소식 메뉴, 문구·목록·표·버튼을 만들고 프로필을 숨겼다. 두 번째 요청에 최신 화면과 직전 요청·요약만 포함했고 주말 행을 추가했다. 최근 160, 누적 320토큰이었다. 후속 변경을 되돌리면 주말 행만 사라졌다. |
| 복합 요청 직후 ‘이번 변경 되돌리기’ 한 번 | 페이지·메뉴 추가와 블록 4개, 프로필 변경을 모두 복원했다. 변경 전후 캔버스의 요소·텍스트·속성과 다음 요청의 화면 정의가 같았고 `previous`가 다시 `null`이었다. 되돌리기로 POST가 늘지 않았다. |
| 3초 지연 중 Enter 반복 후 관리자와 사용자 전환, 별도 지연 중 대상 페이지 변경 | 중복 전송과 늦은 반영을 막았다. 다른 역할이나 페이지를 덮어쓰지 않았고 원래 역할의 초안이 남았다. 별도 요청으로 서버가 바쁠 때 HTTP 409 안내와 초안 보존을 확인했다. |
| `모의:오류`, `모의:한도`, `모의:입력초과`, `모의:잘림`, 미지원 요청 | 각 오류를 표시하고 초안, 표, 직전 대화를 유지했다. API 연결 실패와 키 누락도 모의로 확인했다. 전송 버튼을 더블클릭해도 한 건만 보냈다. 태그 형태의 문구는 글자로 표시했고 이동 대상이 없는 버튼은 비활성화했다. |
| 패널 폭 조절, 입력 확장, 역할·모델 전환, 새로고침 | 드래그와 방향키 조절, 기본 폭 복귀, 모델 선택 유지와 편집 초기화를 확인했다. 1024px와 1023px의 메뉴·패널 전환과 초점 순환·복귀, 390px와 320px의 전체 화면 대화와 오류 표시를 확인했다. |

[복합 요청과 후속 수정](ai-chat.png) · [모바일 대화](ai-chat-mobile.png) · [오류와 초안 유지](ai-chat-error.png) · [독립 앱 관리자 화면](ai-chat-generated-admin.png)

### 독립 앱과 회귀 검사

- 실제 생성 API에서 프론트엔드만 선택하고 DB·로컬 환경 파일·의존성 자동 설치·Git 초기화를 껐다. 두 역할, 사용자만, 관리자만 세 조합 모두 HTTP 202 접수 후 진행 조회에서 완료됐다. 요청 `screens`의 제외 역할에는 기본 화면을 넣었다. `generated.json`에는 기존 6필드 `screen`과 선택한 역할의 `screens`만 화면 데이터로 남았고 대화, 초안, 모델과 AI 호출이 없었다.
- 첫 임시 앱 빌드에서 JSON의 블록 종류가 일반 문자열로 추론됐다. [템플릿](../skeleton/frontend/src/App.tsx)의 타입을 고친 뒤 새로 생성한 세 앱 각각의 `frontend`에서 `pnpm.cmd install --frozen-lockfile`, `pnpm.cmd lint`, `pnpm.cmd build`가 통과했다. Vite로 메뉴·버튼 이동, 모바일 초점 복귀와 역할별 경로를 확인했다. 모의 인증으로 접근 거절, 초기 비밀번호 변경 후 재로그인, 새로고침, 만료, 로그아웃을 확인했다.
- 생성 창의 수동 이름 유지, 폴더 선택 취소, 경로·DB명 중복, 포트 충돌, 구성·역할 미선택, 진행 재조회와 같은 설정으로 재시도를 검사했다. 폴더 선택, 오류와 DB 응답은 모의로 처리했다.
- 루트에서 `pnpm.cmd --dir frontend lint`, `pnpm.cmd --dir frontend build`와 `node --experimental-strip-types --test`로 [생성](../frontend/tests/projects.test.mjs) 7건, [AI](../frontend/tests/ai.test.mjs) 12건, [인증](../frontend/tests/auth.test.mjs) 4건이 통과했다. 누락된 홈, 홈 제목 불일치, 화면 전체의 중복 블록 ID, 잘못된 표와 버튼을 포함한 14종의 잘못된 화면을 거부했다.
- 실제 모델의 문장 해석과 처리 속도, 과금·토큰 한도, 실DB 로그인, 모바일 실기기 및 실제 한글 자판은 이번 검증 범위에 포함하지 않았다. 서버의 대화 응답 대기 180초와 브라우저의 200초는 코드에서 확인했다. 실제로 180초를 기다리는 시험은 하지 않았다.

---

아래는 이전 하단 요구사항과 변경안 검토 방식의 검증 이력이다. 당시 실호출 결과와 캡처는 현재 대화 방식의 검사 결과와 구분한다.

## 2026년 12월 17일 토큰 사용량

이번 검사는 OpenAI에 요청하지 않고 진행했다. [서버 테스트](../backend/tests/test_ai.py)에서는 `httpx.MockTransport`로 응답을 대체했다. 편집기 검사는 기존 Vite 서버의 별도 Orca 브라우저 탭에서 AI 요청을 가로채 모의 응답을 반환했다. 실제 환경 파일 열람, DB 연결, 서버 중지 없이 진행했다. 아래의 모델 설정·화면 편집 기록에는 이전 실호출이 포함되어 있다.

수정 전에는 모의 응답에 사용량과 한도 헤더가 있어도 [변경안 API](../backend/app/api/ai.py)가 상태와 변경 항목만 반환했다. 불완전 응답에도 사용량이 빠져 신규 검사 3개가 실패했다. 수정 후 [서버](../backend/app/services/ai.py)는 입력 1,250, 출력 300, 합계 1,550을 그대로 전달했다. 캐시 500과 추론 100은 다시 더하지 않았다. 모델 목록 조회 1회와 변경안 생성 1회를 확인했다. 임의 헤더, 응답 ID, 원문과 키를 제외하고 서버가 선택한 지원 모델 ID를 사용했다.

| 모의 브라우저 조작 | 관찰 결과 |
| --- | --- |
| 전송 전 닫기 → 첫 응답 검토 후 취소 → 두 번째 응답 적용 | 요청은 2건이었다. 첫 1,502와 두 번째 1,256을 더해 이 탭 누적 2,758을 표시했다. 누적 입력은 2,296, 출력은 462였다. |
| 되돌리기 → 요구사항 추가·접기 → 레이어와 홈 메뉴 접기 → 관리자 전환 → 미리보기 왕복 | 누적과 요청 수가 그대로였다. 전체 폭에서 편집기 패널은 숨겨지고 복귀 시 관리자와 접힘 설정이 유지됐다. |
| 한도 150,000 중 148,000 잔여 → 초기화 시각 경과, 직접 선택 모델 변경, 설정 창에서 서버 기본값 변경 확인 | 각 경우에 기존 한도 수치를 지웠다. 짧은 만료 시간 750ms에서도 추가 조회 없이 지웠다. |
| 429 오류, 사용량 누락, 거절, 전송 중 취소 | 확인되지 않은 사용량은 누적하지 않았다. 유효한 사용량이 있는 거절 응답은 632를 한 번 더했고 취소 후 늦게 온 응답은 무시했다. |
| 새로고침과 별도 탭 | `project-builder.ai.tokens`에 최근·누적의 입력·출력·합계 숫자만 남았다. 같은 탭에서 수치가 복원되고 최근 모델과 호출 한도는 확인 불가로 표시됐다. 새 탭은 빈 상태였다. |
| 320·390·1023·1024·1440px | 1024×768에서 상세를 펼쳐도 왼쪽 패널의 스크롤이 생기지 않았다. 320×568에서는 패널 안을 스크롤할 수 있었다. Enter·Space로 상세를 열고 닫았다. 1023px에서 두 드로어의 Tab·Shift+Tab 순환과 닫은 뒤 초점 복귀를 확인했다. |

[데스크톱 캡처](ai-tokens.png)와 [모바일 캡처](ai-tokens-mobile.png)는 같은 가상 요청 두 건을 보여 준다. 모바일은 브라우저 뷰포트로 확인했다. 실제 계정의 사용량, 한도 헤더 제공 여부, 비용은 확인하지 않았다.

| 시작 위치 | 명령 | 결과 |
| --- | --- | --- |
| 저장소 루트 | `pnpm.cmd --dir frontend lint`와 `pnpm.cmd --dir frontend build` | 경고·오류 0건, TypeScript와 Vite 통과 |
| 저장소 루트 | `node --experimental-strip-types --test frontend/tests/projects.test.mjs frontend/tests/ai.test.mjs frontend/tests/auth.test.mjs` | [AI 검사](../frontend/tests/ai.test.mjs) 8개 포함 총 18개 통과 |
| `backend` | `.\.venv\Scripts\python.exe -m pip check`와 `.\.venv\Scripts\python.exe -m unittest discover -s tests -v` | 의존성 오류 없음, AI 검사 17개 포함 총 38개 통과 |

FastAPI의 `/health`와 `/api/health`, Vite를 거친 `/api/health`에서 HTTP 200과 `{"status":"ok"}`를 확인했다.

## 2026년 12월 17일 모델 설정

변경 전에는 모의 환경변수 ` GPT-6.3-Astra `가 대문자를 유지하고 빈 값은 `gpt-5.4-mini`로 처리됐다. 모델 선택 필드와 목록 조회 API가 없었다. 변경 후 [서버](../backend/app/services/ai.py)는 두 입력 모두 `gpt-6.3-astra`로 해석했다. [편집기](../frontend/src/AiSettingsDialog.tsx)에서 기본값을 따르거나 모델 ID를 직접 선택할 수 있다.

기존 Vite 5173과 자동 재로드 상태의 FastAPI 8000에서 수동 재시작 없이 검증했다. 실제 환경 파일은 열람하거나 편집하지 않았고, 서버의 설정 로더만 사용했다. FastAPI의 두 상태 확인 경로와 Vite의 `/api/health`에서 모두 HTTP 200과 `{"status":"ok"}`를 확인했다.

| 확인 항목 | 결과 |
| --- | --- |
| 서버 기본값 | 로컬 `GET /api/ai/models`에서 `gpt-6.3-astra`를 확인했다. 이 요청에는 외부 조회가 없다. |
| 실제 계정의 모델 목록 | ‘목록 조회’에서 [GPT-6.3 Astra](https://developers.openai.com/api/docs/models/gpt-6.3-astra)를 포함해 Builder 지원 모델 19개가 확인됐다. [계정 목록](https://developers.openai.com/api/reference/resources/models/methods/list)과 서버 허용 목록의 교집합이다. 다른 모델의 생성 권한과 사용 한도는 시험하지 않았다. |
| 실제 변경안 1건 | 별도 Chromium 세션에서 Astra를 직접 선택하고 가상 문장 `페이지 제목만 "별빛 정원"으로 바꿔 줘.`와 현재 제목 `홈`만 입력으로 보냈다. `POST /api/ai/screen`은 계정 재확인을 포함해 약 4.85초 만에 HTTP 200을 반환했다. 결과는 `{"status":"ok","changes":{"title":"별빛 정원"}}`이었다. 적용과 되돌리기를 확인했다. 사용 토큰 수와 비용은 측정하지 않았다. |
| 모의 브라우저 검사 | 직접 선택한 ID만 저장·전송되고, 복원 후에는 ID를 지우고 전송 시 서버 설정을 따랐다. 취소·Esc·초점 복귀, 새로고침, 키 누락, 인증 실패, 빈 목록, 접근 권한 변경, 재조회, 늦은 응답 무시, 저장 실패와 API 중단 시 직접 편집을 확인했다. |
| 반응형과 기존 동작 | Chromium 뷰포트 320~1440px와 650×320px에서 설정창을 확인했다. 1023·1024px에서 두 드로어 초점, 역할·레이어·전체 폭 전환, 부분 적용과 수동 수정 후 되돌리기를 확인했다. 모바일 실기기는 사용하지 않았다. |

실제 [계정 조회와 Astra 선택](ai-models.png), [변경안 검토](ai-astra-review.png), 모의 목록을 사용한 [모바일 설정](ai-models-mobile.png)을 캡처했다.

저장소 루트에서 `pnpm.cmd --dir frontend lint`와 `pnpm.cmd --dir frontend build`가 통과했다. `node --experimental-strip-types --test frontend/tests/projects.test.mjs frontend/tests/ai.test.mjs frontend/tests/auth.test.mjs`는 15개 모두 통과했다. `backend`에서 `.\.venv\Scripts\python.exe -m pip check`는 의존성 오류가 없었고 `.\.venv\Scripts\python.exe -m unittest discover -s tests -v`는 생성물 격리를 포함해 34개가 통과했다. DB 연결과 실제 마이그레이션은 수행하지 않았다.

## 2026년 12월 16일 최초 검증 기록

2026년 12월 16일 로컬 `main`에서 당시의 AI 화면 변경안을 검증했다. 수정 전에는 요구사항 입력 아래에 AI 실행 버튼이 없었고 `POST /api/ai/screen`은 HTTP 404였다. 생성 명령이 모의 OpenAI 환경변수를 상속하는 검사도 실패했다.

### 실제 호출 결과

**기존 Builder 서버에서 수동 재시작 없이 한 번 성공했다.** Chrome의 별도 세션에서 Vite 5173 → FastAPI 8000 → OpenAI Responses API 순서로 실행했다. FastAPI는 자동 재로드 상태였다. 실행 중인 사용자 프로세스를 종료하지 않았다.

| 검증 항목 | 결과 |
| --- | --- |
| 전송 직전 확인 | 가상 문장 `페이지 제목만 "별빛 정원"으로 바꿔 줘.`와 현재 제목 `홈`만 사용자 입력으로 허용했다. 다른 설정과 실제 사용자 정보는 보내지 않았다. |
| 실제 요청 | 로컬 POST 1건, HTTP 200, 브라우저 측 응답 대기 2.796초. 서버는 자동 재시도 없이 한 번 요청했다. |
| 응답 검증 | 로컬 응답은 `{"status":"ok","changes":{"title":"별빛 정원"}}`이었다. 원본은 ‘홈’, 미리보기는 ‘별빛 정원’이었다. |
| 적용과 복원 | 적용하면 페이지 목록·홈 메뉴·상단·속성이 함께 바뀌었다. ‘AI 변경 되돌리기’로 ‘홈’으로 복원했다. |

실제 화면을 [전송 전](ai-consent.png), [변경안 검토](ai-review.png), [적용 후](ai-applied.png) 순서로 캡처했다. 키와 서버 설정은 표시하지 않았다.

![실제 변경안 검토 화면](ai-review.png)

### 구현 범위와 안전장치

- [요구사항](../frontend/src/Panels.tsx)에서 직접 선택한 문장만 [검토 창](../frontend/src/AiDialog.tsx)으로 넘긴다. [전송 코드](../frontend/src/ai.ts)는 선택한 화면 필드만 추린다. [편집기](../frontend/src/App.tsx)는 마지막 AI 변경을 한 번 되돌리며 이후 직접 수정한 항목은 보존한다.
- [전용 라우터](../backend/app/api/ai.py)는 기존 로컬 접근·출처 검사와 프로세스당 한 건 제한을 적용한다. [서버](../backend/app/services/ai.py)만 요청 시 키와 모델 설정을 읽는다. 셸 값 우선, 기본 모델 `gpt-5.4-mini`, `store: false`, 출력 최대 384토큰이다. 실제 설정 파일을 별도로 열거나 편집하지 않았다. 실제 사용 모델명과 비용은 응답으로 공개하지 않아 확인하지 않았다.
- [OpenAI 빠른 시작](https://developers.openai.com/api/docs/quickstart)과 [구조화 출력 가이드](https://developers.openai.com/api/docs/guides/structured-outputs)를 참고했다. 선택 항목에 맞춘 엄격한 JSON 스키마를 사용하고 서버에서 다시 필드, 길이, 타입, 상태를 검사한다. 오류 본문과 임의 코드를 전달하거나 실행하지 않는다.
- [생성 명령](../backend/app/services/project_generator.py)과 [폴더 선택](../backend/app/api/projects.py)은 OpenAI 환경변수를 하위 프로세스에 넘기지 않는다. `skeleton`과 기존 `build_test`는 수정하지 않았다.

### 반복 가능한 검사

환경은 Windows, Node.js 22.22.0, pnpm 11.5.0, Python 3.12.6이다. 아래 테스트는 외부 AI를 모의 처리한다.

| 시작 위치 | 명령 | 실제 결과 |
| --- | --- | --- |
| 저장소 루트 | `pnpm.cmd --dir frontend lint` | 경고·오류 0건 |
| 저장소 루트 | `pnpm.cmd --dir frontend build` | TypeScript와 Vite 통과, `frontend/dist` 생성 |
| 저장소 루트 | `node --experimental-strip-types --test frontend/tests/projects.test.mjs frontend/tests/ai.test.mjs` | 기존 5개와 AI 3개 통과 |
| `backend` | `.\.venv\Scripts\python.exe -m pip check` | 의존성 오류 없음. 설치 목록 26개와 고정 버전 일치 |
| `backend` | `.\.venv\Scripts\python.exe -m unittest discover -s tests -v` | 28개 통과. [모의 AI](../backend/tests/test_ai.py), [생성 격리](../backend/tests/test_generator.py), 상태 확인 포함 |

### 브라우저와 독립 앱

- 로컬 Chrome에서 320·390·1023·1024·1440px로 검증했다. 모의 AI 요청 22건으로 전송 전 취소, 변경 전후 비교, 선택 적용, 수동 편집 후 되돌리기, 부분 지원과 미지원, 잘못된 응답, 중복 클릭, 취소 후 늦은 응답, 키 미설정, 인증·한도·시간 초과·거절·불완전 응답을 확인했다. 첫 검사에서 발견한 되돌리기 버튼 가림과 대화상자 스타일 충돌을 고친 뒤 재검사했다. 두 드로어의 초점 이동과 API 연결 실패 시 직접 편집·요구사항 추가도 통과했다.
- FastAPI의 두 상태 확인 경로와 Vite 프록시가 모두 HTTP 200과 `{"status":"ok"}`를 반환했다. 빈 AI 요청은 HTTP 422로 차단됐다.
- 프로젝트 생성 창의 이름 유지, 폴더 선택 취소, 중복·포트·역할·구성 검사, 진행 조회 오류 복구와 실패 후 재시도는 모의 응답을 섞어 확인했다. 실제 DB에는 연결하지 않았다.
- 별도 모의 변경안을 적용한 뒤 로컬 생성 API로 임시 프로젝트를 만들었다. DB, 설치, 로컬 환경 파일, Git 초기화 옵션을 껐다. 생성 파일 33개에서 OpenAI 명칭·AI 경로·요청 문장이 검출되지 않았다. `generated.json` 최상위에는 프로젝트명·역할 선택 두 값·홈 설정만 있었다.
- 임시 프로젝트의 `frontend`에서 `pnpm.cmd install --frozen-lockfile`, `pnpm.cmd lint`, `pnpm.cmd build`, `pnpm.cmd dev`가 통과했다. 17547 포트에서 사용자와 관리자 경로의 직접 진입·새로고침, 제목·인사말·표시 옵션, 사이드바와 모바일 메뉴 초점을 확인했다. API 요청은 0건이었고 검증용 서버는 종료했다.

실기기 대신 Chrome 뷰포트를 사용했다. 실제 OpenAI 검증은 제목 변경 한 건으로 제한했고 오류와 나머지 편집 항목은 모의 응답으로 검증했다. 취소해도 전송된 요청에는 비용이 발생할 수 있다. 입력에 섞인 모든 민감한 정보를 자동으로 식별할 수 없으므로 보내기 전에 문장과 설정 값을 확인해야 한다.
