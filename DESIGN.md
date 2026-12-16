# Project Builder 화면 설계

**현재** 편집기는 밝은 색으로 고정되어 있다. 홈 한 페이지를 사용자와 관리자 시점으로 편집한다. 관리자를 골라도 편집기 색은 그대로다. 생성한 React 프로젝트에는 선택한 사용자 `/`와 관리자 `/admin` 경로가 있다. 두 홈에 공통 라이트·다크 테마를 제공하는 것은 향후 목표다.

편집기는 「Project Builder 상세 화면설계서 1.0」의 B안 작업 공간을 따른다. [현재 조작 상태](#현재-조작-상태)와 [현재 화면 검수](#현재-화면-검수)는 저장소 구현 기준이다. [출력물 설계안](#출력물-설계안과-검수)은 구현 전 제안이며 순서는 [PLAN.md](PLAN.md)를 따른다.

## 현재 색상표

[styles.css](frontend/src/styles.css)의 `:root`와 [panels.css](frontend/src/panels.css)는 편집기에, [preview.css](frontend/src/preview.css)의 `.home-preview`와 `[data-role="admin"]`은 홈에 적용한다. [editor.ts](frontend/src/editor.ts)의 `roles[role].color`를 [HomePreview.tsx](frontend/src/HomePreview.tsx)가 `--home-bg`로 전달한다. 아래 투명색은 원본 8자리 HEX와 반올림한 RGBA를 함께 적었다.

| 적용 대상 | 편집기 · 고정 | 사용자 홈 · 고정 | 관리자 홈 · 고정 |
| --- | --- | --- | --- |
| 작업 영역 / 본문 바탕 | `.stage` `#F3F5FA`, 16px 격자에 `#DCE0EB` 점 1px | `--home-bg` `#F6F8FC` | `--home-bg` `#14185A` |
| 좌우 패널·요구사항 / 사이드바·상단바 | `.panel`, `.requirements` `#FFFFFF` | `--surface` `#FFFFFF` | `--surface` `#14185A` |
| 기본 글자 | `--ink` `#1C273B` | `--text` `#1C2941` | `--text` `#FFFFFF` |
| 보조 글자 | 레이블·안내·입력 예시·경로 `--sub` `#58667D`, 일부 아이콘과 비활성 페이지 추가 `--muted` `#6D7C93` | 빈 화면 설명·메뉴 버튼 `--secondary` `#58667D` | 같은 위치 `--secondary` `#BDC9F1` |
| 내부 구분선 1px | `--line` `#E2E6EE` | `--edge` `#E5E9F1` | `--edge` `#FFFFFF24` ≈ `rgba(255,255,255,0.1412)` |
| 강조 글자·아이콘·초점 | `--accent` `#3959ED` | `--highlight` `#3C5AEA` | `--highlight` `#B7C8FF` |
| 선택 면 | `--accent-light` `#EDF1FF` | `--selection` `#EDF1FF` | `--selection` `#FFFFFF1A` ≈ `rgba(255,255,255,0.1020)` |
| 외곽선·가림막 | `.panel-shade` `#0A153952` ≈ `rgba(10,21,57,0.3216)` | 외곽 `#DCE2EC`, `.drawer-shade` `#07163166` = `rgba(7,22,49,0.4)` | 외곽 `#14185A`, 메뉴 가림막은 사용자와 동일 |

편집기 상단과 도구 모음에는 별도 배경색이 없다. 흰 브라우저 바탕에서 보이는 흰색과 CSS에 직접 선언한 흰 면을 구분한다. 연결 상태는 편집기에서만 표시한다. 두 홈에 성공·경고·오류 상태나 별도 다크 팔레트를 적용하지 않는다.

## 목표 색상표

사용자와 관리자 **본문**은 같은 테마를 따른다. 메뉴와 상단바만 아래 역할별 표로 구분한다. 편집기 다크 색값과 전환 방식은 **미정**이다. 결과 화면의 색 설정은 편집기 설정과 독립적으로 유지한다.

표는 IPOM의 실제 구현을 바탕으로 한 **출력물 설계안**이다. 이 절부터 IPOM 경로는 그 저장소 기준이다. `frontend/src/index.css`의 `@theme` → `.dark` 순으로 읽고, 표의 토큰 이름에는 `--color-`를 붙인다. `frontend/src/main.tsx`의 `initTheme()`와 `frontend/src/store/themeStore.ts`는 저장값이 없으면 `system`으로 시작해 OS 설정을 따르고, `light`·`dark`를 택하면 기기에 저장해 `html.dark`와 `color-scheme`을 바꾼다. Project Builder의 초기 테마와 저장 방식은 미정이다.

| 두 홈에 적용할 위치 | 라이트 | 다크 | IPOM 토큰 |
| --- | --- | --- | --- |
| 본문 바탕 / 카드·입력·팝업 | `#FAFAFA` / `#FFFFFF` | `#000000` / `#181818` | `background` / `surface-container-lowest` |
| 표 머리·행 hover / 열린 상단 버튼의 면(사용자) | `#F5F5F5` / `#E4E4E4` | `#1D1D1D` / `#2A2A2A` | `surface-container-low` / `surface-container-high` |
| 기본 글자 / 제목 / 레이블 | `#181818` / `#262626` / `#222222` | `#EDEDED` / `#FFFFFF` / `#D4D4D4` | `on-surface` / `heading` / `label` |
| 설명 / 입력 예시 | `#525252` / `#747474` | `#A4A4A4` / `#8A8A8A` | `body` / `muted` |
| 카드·입력 경계 / 사용자 메뉴 경계 | `#E4E4E4` / `#E4E4E4` | `#262626` / `#333333` | `border-default` / `outline-variant` |
| 주 버튼·포커스 / 강조 글자 | `#3F5EC2` / `#3F5EC2` | `#3F5EC2` / `#9AB0E5` | `primary` / `primary-text` |
| 성공 / 주의 / 오류 글자와 점 | `#108C3D` / `#9B6829` / `#DF2225` | `#4ADE80` / `#D8A45C` / `#FF6467` | `success-text` / `lemon` / `error` |
| 오류 아이콘 / 받침 면 | `#861213` / `#FFE7E4` | `#FDC9C4` / `#4F1A18` | `on-error-container` / `error-container` |
| 정보성 건수 칩 글자 / 면 | `#3F5EC2` / `#DBE6F6` | `#9AB0E5` / `#1E2550` | `primary-text` / `primary-soft` |

상태별 근거는 IPOM `frontend/src/components/StatusDot.tsx`의 `TONE`과 지름 8px 점, `AsyncState.tsx`의 `StatePanel`, `Page.tsx`의 `CountChip`이다. 성공 점·글자에는 `success-text`를 쓴다. `success` `#15BE53`은 `frontend/src/lib/ui.ts`의 `btnSmDone`에서 `rgba(21,190,83,0.1)`로 깔리는 배경이다.

### 목표 사이드바와 상단바

IPOM `frontend/src/components/AppLayout.tsx`에서 `SIDE_TONE.partner`는 사용자, `SIDE_TONE.admin`은 관리자에 해당한다. `AdminLayout.tsx`도 같은 `AppShell`을 사용한다. 아래 한 쌍은 **글자 / 면** 순서다. 투명 면은 해당 메뉴의 바탕을 그대로 보여 준다.

| 위치와 상태 | 사용자 라이트 | 사용자 다크 | 관리자 라이트·다크 공통 |
| --- | --- | --- | --- |
| `aside` 바탕과 오른쪽 선 | `#FFFFFF`, `#E4E4E4` | `#181818`, `#333333` | `brand-dark` `#14185A`, `rgba(255,255,255,0.20)` |
| `group` 제목 | `#747474` | `#A4A4A4` | `rgba(255,255,255,0.50)` |
| `itemIdle` 기본 | `#525252` / 투명 | `#D4D4D4` / 투명 | `rgba(255,255,255,0.70)` / 투명 |
| `itemIdle` hover | `#262626` / `#F5F5F5` | `#FFFFFF` / `#1D1D1D` | `#FFFFFF` / `rgba(255,255,255,0.10)` |
| `itemActive` 선택 | `#14185A` / `#DBE6F6` | `#DBE6F6` / `#1E2550` | `#FFFFFF` / `rgba(255,255,255,0.15)` |
| 오른쪽 3px `barHover` → `barActive` | `rgba(63,94,194,0.35)` → `#3F5EC2` | 라이트와 동일 | `rgba(154,176,229,0.40)` → `#9AB0E5` |
| `title` / `header` | `#262626` / `rgba(255,255,255,0.80)` | `#FFFFFF` / `rgba(24,24,24,0.80)` | `#FFFFFF` / `rgba(20,24,90,0.85)` |
| `control` hover·열림 / 기본 아이콘 | 면 `#E4E4E4`, 아이콘 `#525252` | 면 `#2A2A2A`, 아이콘 `#A4A4A4` | 면 `rgba(255,255,255,0.10)`, 아이콘 `rgba(255,255,255,0.70)` |

상단바는 `backdrop-blur-md`와 메뉴 경계색의 아래 선을 쓴다. `navItemClass`는 양쪽 모두 키보드 초점에 안쪽 2px `rgba(63,94,194,0.40)` 링을 표시한다. 선택 항목은 `aria-current="page"`와 채운 아이콘, 선택선과 같은 색의 `0 0 8px` 그림자를 유지한다. hover 선은 선택선 아래에 깐다. 비활성·오류 메뉴용 색은 정의되지 않았다.

## 현재 조작 상태

[App.tsx](frontend/src/App.tsx)와 [Panels.tsx](frontend/src/Panels.tsx)의 버튼·입력은 `styles.css` 및 여기서 먼저 불러오는 `panels.css`를 함께 확인한다. 아래 조합은 **글자 / 면**이다.

| 컴포넌트와 근거 | 기본 → hover 또는 선택 | 포커스·비활성·오류 |
| --- | --- | --- |
| 공통 `button`, `input` | 버튼은 글자색 상속 / 투명 → 활성 버튼 hover에서 `--faint` `#F4F6FA`. `input::placeholder`는 `#58667D`, 불투명도 1 | `:focus-visible`에서 `#3959ED` 실선 2px, 바깥 간격 2px. `:disabled`와 `[aria-disabled="true"]`는 클릭 불가 커서, 공통 hover 제외 |
| 미리보기·편집기로, 요구사항 추가 `.primary` | `#FFFFFF` / `#3959ED` → `#FFFFFF` / `#2746D9` | 공통 초점. 공백뿐인 요구사항은 추가 버튼 `#FFFFFF` / `#8396EB`, 그림자 없음 |
| 역할·크기 `.segmented button` | `#58667D` / 그룹 면 `#F0F2F7` → `#F4F6FA`. `[aria-pressed="true"]`는 `#3959ED` / `#FFFFFF` | 선택 시 hover에도 흰 면과 그림자 유지. 키보드 초점은 선택과 별개 |
| 페이지·레이어 `.current-page`, `.tree [aria-pressed="true"]` | 미선택 `#58667D` / 흰 면, 선택 `#3959ED` / `#EDF1FF`. 둘 다 hover 면 `#F4F6FA` | 공통 hover의 선택자 우선순위가 더 높아 선택 글자색만 유지된다. 레이어 아이콘 `#6D7C93`. `.add-page`는 비활성 `#6D7C93`, ‘준비 중’ 면 `#F4F6FA` |
| 속성 `.field input`, `.locked-field` | 글자 `#1C273B`, 입력 면 `#FFFFFF`, 경계 `#D9DFE9`. 별도 hover 없음 | 공통 초점. 경로는 `readOnly`여서 초점을 받는다. 잠금 면 `#F8F9FC`, 글자 `#58667D`, 선 `#E2E6EE` |
| `.switch-row input` | 꺼짐 `#B9C2D1` → `:checked` `#3959ED`, 손잡이 `#FFFFFF`, 글자 `#414F66` | 별도 hover 없음. 키보드 초점은 공통 규칙, Space로 전환 |
| `.requirements form` | 흰 패널 위 선 `#D3DAE6`, 입력 면 `#FFFFFF`, 글자 `#1C273B`, 예시 `#58667D` | `:focus-within`이면 선 `#3959ED`, 그림자 `0 0 0 2px #EDF1FF`. 키보드 입력 초점에는 뒤에 선언된 `input:focus-visible`도 적용된다 |
| `.api-status [data-state]::before` | 글자 `#58667D`, 7px 점 ‘확인 중’ `#99A6BC` → ‘연결됨’ `#16B887`와 3px `#E5F8F1` 테두리 효과 | ‘연결 안 됨’ 점 `#E99A34`. 다시 확인 아이콘 `#6D7C93`. 확인 중에는 `aria-disabled="true"`로 표시하고 중복 요청을 막되 초점을 유지한다. 실패도 `role="status"` 문장으로 전달 |
| 두 홈 `.home-link`, `.profile b`, `.home-topbar button` | 현재 홈과 이니셜은 `--highlight` / `--selection`. 메뉴 열기·접기·닫기는 `--secondary` / 투명 → `--highlight` / `--selection` | `.home-preview button:focus-visible`은 공통 선의 색을 `--highlight`로 교체. 현재 홈 항목 한 개만 있어 미선택·비활성 메뉴가 없다 |

페이지 이름이 공백뿐이면 ‘홈’으로 표시한다. 페이지 이름 24자, 인사말 50자를 넘는 입력은 이전 값을 유지하고 초과 안내를 표시한다. 요구사항은 빈 값 제출을 막는다. API의 주황 점은 연결 실패 표시에만 쓴다.

### 프로젝트 생성 창

[ProjectDialog.tsx](frontend/src/ProjectDialog.tsx)와 [project.css](frontend/src/project.css)는 편집기 상단에서 여는 모달 창을 정의한다. 760px 미만에서는 상단의 프로젝트명과 구분 화살표, 450px 미만에서는 미리보기 버튼의 문구를 숨긴다. 아이콘 버튼의 접근 가능한 이름은 유지한다. 370px 미만에서는 로고 그림과 생성 버튼 아이콘을 숨긴다.

- 창은 최대 660px이고 540px 미만에서는 전체 화면 한 열로 바뀐다. 제목과 단계, 하단 동작은 유지하고 내용만 스크롤한다. 처음에는 프로젝트명에 초점이 간다. 요청이 끝난 뒤 Escape 또는 닫기 버튼으로 돌아가면 생성 버튼에 초점이 복귀한다.
- **기본 정보 → 구성 및 설치 → 최종 확인 → 생성 결과** 순서다. 현재 단계는 `aria-current="step"`으로 표시한다. [ProjectOptions.tsx](frontend/src/ProjectOptions.tsx)에서 실행 구성과 포트, DB 옵션을 조절하고 [ProjectResult.tsx](frontend/src/ProjectResult.tsx)에서 생성 전에 경로와 홈 설정을 대조한다.
- 검사 성공은 `#087446`, 오류는 `#B42336`으로 표시하고 각각 문구를 제공한다. 비밀번호 입력은 가리고 요약에서 제외한다. 진행률은 응답 배열의 전체 단계 중 완료 및 건너뜀 개수로 계산한다. 실패한 단계와 조회 중단을 구분하여 재시도 또는 진행 다시 확인을 제공한다.
- 작업을 접수한 뒤 창을 닫으면 비밀번호를 제외한 제출 설정과 마지막 작업을 탭 메모리에 유지한다. 다시 열 때 진행 중이면 기존 ID로 조회하고 종료됐다면 결과를 표시한다. 재시도에 필요한 비밀번호는 다시 입력한다. ‘새 프로젝트 생성’은 작업 종료 후에만 표시한다.
- [생성한 앱](skeleton/frontend/src/App.tsx)은 프로젝트명을 메뉴 상단에 표시하고 현재 홈의 글자와 표시 옵션, 역할별 배경색, 메뉴 초기 접힘을 사용한다. [메뉴 스타일](skeleton/frontend/src/styles.css)은 1024px 이상에서 220px와 72px, 미만에서 최대 220px의 드로어를 쓴다. 관리자로만 생성하면 `/`에서 `/admin`으로 이동한다.

## 목표 조작 상태

IPOM `frontend/src/lib/ui.ts`의 공용 클래스와 개별 컴포넌트에서 확인한 조합이다. 표의 파일 경로는 IPOM `frontend/src/` 기준이다. **라이트 → 다크** 순서이며 단일 값은 두 테마에 공통이다.

| 적용 예시 | 기본 및 hover | 선택·초점·비활성·오류 |
| --- | --- | --- |
| 저장 등 `btnPrimary` | 글자 `#FFFFFF`, 면 `#3F5EC2`, hover 면 `#34509F` | `btnBase`는 누름 `scale(0.98)`, 비활성은 전체 `opacity: 0.5`와 누름 배율 1. 공용 버튼의 명시적 초점색·지속 선택 상태는 없음 |
| 취소 등 `btnOutline` | 글자 `#262626` → `#FFFFFF`, 카드 면과 기본 경계, hover 면 `#F5F5F5` → `#1D1D1D` | 같은 `btnBase`. `btnDangerOutline`은 오류 글자, 선 `rgba(223,34,37,0.4)` → `rgba(255,100,103,0.4)`, hover 면 `#FFE7E4` → `#4F1A18` |
| 삭제 확인 `components/ConfirmDialog.tsx` | 글자 `#FFFFFF`, 면 `#DF2225` → `#FF6467`, hover `rgba(223,34,37,0.9)` → `rgba(255,100,103,0.9)` | 위험 확인창 초기 초점은 취소 버튼. 위험 버튼 색을 일반 입력 오류 배경으로 쓰지 않는다 |
| 텍스트 필드 `input` | 제목색 글자, `muted` 예시, 카드 면과 1px 기본 경계. 별도 hover 없음 | 초점은 `#3F5EC2` 선과 2px `rgba(63,94,194,0.2)` 링. 공통 오류·비활성 규칙 없음. 개별 예인 `pages/AccountsPage.tsx`는 `border-error`와 `text-error` 문구, `disabled:opacity-60`을 추가 |
| 상단 `headerControl`, 목록 `menuItem` | 상단 버튼 초점은 2px `rgba(63,94,194,0.2)`. 목록 기본은 제목색과 카드 면, hover·키보드 이동 면은 `#F5F5F5` → `#1D1D1D` | `components/Select.tsx` 선택 글자 `#14185A` → `#DBE6F6`, 면 `#DBE6F6` → `#1E2550`, 체크와 `aria-selected`. 방향키·Home·End로 이동, Enter·Space로 확정, Escape·Tab으로 닫기 |
| 표와 쪽 이동 `trClickable`, `components/Page.tsx` | 행 hover는 머리 면, 누름 면 `#EBEBEB` → `#222222`. 쪽 번호는 설명색, hover 시 제목색과 머리 면 | 현재 쪽은 제목색 면과 카드색 글자, `aria-current="page"`. 처음·끝의 비활성 화살표는 `#E4E4E4` → `#333333`, hover 면 투명 |

**제안** · 출력용 버튼에 별도 초점 표시가 필요하면 `primary` 2px 외곽선과 2px 간격부터 검토한다. 오류 입력에는 오류 위치와 수정 방법을 적고 입력값을 보존한다. 오류와 초점이 겹칠 때의 최종 선·링, 비활성 메뉴 처리는 미정이다.

## 대표 글자 대비

일반 글자의 검토선은 **4.5:1**로 잡았다. sRGB 채널을 0~1로 바꾸고 투명도 `a`는 `a × 앞색 + (1 − a) × 바탕`으로 먼저 합성했다. 채널 `c`가 0.04045 이하면 `c / 12.92`, 그 밖에는 `((c + 0.055) / 1.055)^2.4`로 선형화한다. 상대 휘도 `L = 0.2126R + 0.7152G + 0.0722B`로 `(밝은 L + 0.05) / (어두운 L + 0.05)`를 구했다. 중간 반올림 없이 최종값만 소수 둘째 자리로 표시했다.

| 화면과 글자 | 글자 / 바탕 | 대비 | 판정 |
| --- | --- | --- | --- |
| 현재 편집기 본문, 주 버튼 | `#1C273B` / `#FFFFFF`, `#FFFFFF` / `#3959ED` | 14.97:1, 5.49:1 | 충족 |
| 현재 편집기 선택 행 | `#3959ED` / `#EDF1FF` | 4.87:1 | 충족 |
| 현재 임시 편집·사이드바·요구사항 안내, 이름·인사말·요구사항 입력 예시 | `#58667D` / `#FFFFFF` | 5.81:1 | 충족 |
| 현재 읽기 전용 경로 | `#58667D` / `#F8F9FC` | 5.52:1 | 충족 |
| 현재 사용자 홈 기본 글자, 선택 메뉴 | `#1C2941` / `#F6F8FC`, `#3C5AEA` / `#EDF1FF` | 13.69:1, 4.85:1 | 충족 |
| 현재 사용자·관리자 빈 화면 설명 | `#58667D` / `#F6F8FC`, `#BDC9F1` / `#14185A` | 5.47:1, 9.78:1 | 충족 |
| 현재 관리자 기본 글자, 선택 메뉴 | `#FFFFFF` / `#14185A`, `#B7C8FF` / `#14185A` 위 `#FFFFFF1A` | 16.05:1, 7.34:1 | 충족 |
| IPOM 사용자 선택 메뉴 라이트·다크 | `#14185A` / `#DBE6F6`, `#DBE6F6` / `#1E2550` | 12.74:1, 11.61:1 | 충족 |
| IPOM 관리자 선택 메뉴 | `#FFFFFF` / `#14185A` 위 흰색 15% | 10.35:1 | 충족 |
| IPOM 주 버튼, 다크 위험 확인 버튼 | `#FFFFFF` / `#3F5EC2`, `#FFFFFF` / `#FF6467` | 5.85:1, 2.89:1 | **위험 버튼 미달** |
| IPOM 라이트 성공 글자, 위험 외곽선 버튼 hover | `#108C3D` / `#FFFFFF`, `#DF2225` / `#FFE7E4` | 4.34:1, 4.05:1 | **미달** |

위 수치는 선언색 조합의 계산 결과다. 미달은 검토 사항으로 남긴다. 편집기 입력 예시는 값을 지운 뒤 흰 입력 면과 불투명도 1을 확인한다. 아이콘·초점선·입력 경계·스위치 등 비문자 요소는 이 표의 일반 글자 판정에서 제외한다.

## 현재 치수와 서체

[main.tsx](frontend/src/main.tsx)가 Pretendard Variable을 불러온다. `:root`는 `'Pretendard Variable', 'Malgun Gothic', sans-serif`, 기본 14px, `font-synthesis: none`이다. `box-sizing: border-box`를 적용한다. 따로 지정하지 않은 행간은 브라우저 기본값을 따른다.

| 근거 | 배치·치수 | 글자·세부 모양 |
| --- | --- | --- |
| `.app`, `.app-header` | 높이 `100dvh`, 최소 540px. 상단 64px, 좌우 20/24px, 간격 16px, 로고 32px | 제목 20px·760·자간 −0.65px, 프로젝트명 14px·600, ‘임시 편집’ 13px |
| `.workspace`, `.toolbar`, `.stage` | 왼쪽 `clamp(188px, 15.1vw, 248px)`, 중앙 `minmax(0, 1fr)`, 오른쪽 `clamp(232px, 18.6vw, 304px)`. 중앙 위 56px, 캔버스 여백 `clamp(16px, 2vw, 36px)` | `.segmented` 안쪽 3px·간격 2px·반경 9px, 항목 높이 30px·13px·선택 굵기 670. 선택 그림자 `0 1px 4px #23305521` ≈ `rgba(35,48,85,0.1294)`, 바깥선 `0 0 0 1px #E2E5EC` |
| `button`, `.primary` | 일반 반경 6px, 아이콘 17px, 간격 7px. 주 버튼 높이 36px·좌우 16px·반경 8px | 굵기 550 → 주 버튼 600. 주 버튼 `inset 0 -1px 0 #1533BC38` ≈ `rgba(21,51,188,0.2196)`. 글자와 면 전환 150ms |
| `.panel h2`, `.page-list`, `.tree` | 패널 제목 높이 56px, 좌우 20px. 페이지 행 38px, 레이어 행 36px, 레이어·요구사항 토글 50px | 제목 15px·700·자간 −0.2px, 레이어 행 13px, 선택 굵기 660. 긴 페이지명은 한 줄 말줄임 |
| `.property-group`, `.field`, `.switch-row` | 그룹 안쪽 20px, 필드 간 16px. 입력 높이 37px·좌우 11px·반경 7px·위 7px. 스위치 32×18px | 레이블 13px·530, 입력 14px, 12px 손잡이 14px 이동·150ms. `.swatch` 108×32px, Consolas·monospace, 색 견본 16px |
| `.requirements` | 양옆 20px, 폼 반경 9px, 입력·추가 높이 32px. 목록 최대 `min(14vh, 140px)`, 내부 스크롤 | 항목·추가 13px, 안내 12px·행간 1.5. 긴 항목은 단어 중간에서도 줄바꿈 |
| `.home-preview`, `.home-sidebar` | 홈 외곽 1px·반경 13px. 메뉴 220px → 72px, 폭 전환 180ms. 좌우 14px, 메뉴와 본문 각각 스크롤 | 홈 그림자 `0 5px 16px #263A7110`과 `0 1px 3px #263A710B`, 각각 `rgba(38,58,113,0.0627)`, `rgba(38,58,113,0.0431)` |
| `.home-brand`, `.home-link`, `.home-topbar` | 브랜드와 상단바 각 56px, 홈 버튼 42px·위 16px·반경 8px. 상단 좌우 15/22px, 메뉴 버튼 32px, 프로필 원 30px | 브랜드 18px·자간 −0.5px, 홈 버튼 굵기 650, 상단 제목 15px·630, 프로필 13px·570. 접으면 아이콘만 남고 `title`에 페이지명 유지 |
| `.home-body`, `.empty-home` | 여백 `clamp(18px, 2.2vw, 36px)`. 빈 영역 상하 20/34px, 그림 폭 `min(70%, clamp(138px, 23vh, 212px))`, 아래 16px | 인사 `clamp(18px, 4.5cqi, 26px)`·730·행간 1.35·자간 −0.8px. 빈 제목 18px·680, 설명 14px·행간 1.5·위 8px |

## 현재 화면 검수

아래는 [App.tsx](frontend/src/App.tsx)의 `drawer = narrow || (phone && !preview)`와 CSS 경계를 재현하는 절차다. 별도 표시가 없으면 **브라우저** 크기를 바꾼다. 테스트 전 새로고침하면 작성 중인 내용이 사라진다.

| 조건과 조작 | 통과 기준 |
| --- | --- |
| 폭 1024px, ‘화면에 맞춤’ | 세 열과 고정 메뉴가 보인다. 접기·펼치기로 220px와 72px를 오간다. 중앙이 1024px보다 좁아도 이 규칙이 유지된다 |
| 같은 폭에서 ‘모바일’ → ‘미리보기’ → ‘편집기로’ | 양 패널을 유지한 채 홈만 최대 390px와 220px 드로어로 바뀐다. 미리보기에서는 390px 제한, 패널·도구 모음·요구사항, 캔버스 여백과 홈 외곽 장식이 사라진다. 상단에 역할과 복귀 버튼이 남고 고정 메뉴가 보인다. 복귀하면 모바일 보기와 편집 내용이 남는다 |
| 폭 1023px | 양쪽 패널 대신 도구 모음 버튼이 보인다. 패널은 `min(300px, 86vw)`, 홈 메뉴는 별도 220px 드로어다. 전체 폭 미리보기에서도 홈 드로어를 쓴다. 1024px 경계를 넘으면 열린 편집 패널이 닫힌다 |
| 폭 620px → 619px, 모바일 폭 390px | 상단 64 → 56px, 도구 모음 56 → 50px, 제목 20 → 17px, 캔버스 여백 12px, 요구사항 토글 43px·안내 11px. 화면 크기 선택·프로젝트명·임시 편집을 숨기고 역할과 패널 버튼은 유지한다. 전체 폭 미리보기에서는 앱 제목도 숨긴다 |
| `.home-body` 콘텐츠 폭 330px → 329px | `@container` 조건으로 빈 제목 18 → 16px, 설명 14 → 13px. 인사말은 본문 폭의 4.5%를 위 범위로 제한한다 |
| 높이 720px → 719px | `@media` 조건으로 본문 안쪽 16px, 빈 영역 상하 8px, 그림 폭 120px·아래 8px. 폭 조건과 동시에 적용된다 |
| 동작 줄이기 사용 | `prefers-reduced-motion: reduce`에서 메뉴 폭, 스위치, 버튼 색 전환이 없어야 한다 |

### 편집과 키보드

1. 넓은 화면에서 편집기 상단에 ‘새 프로젝트’, ‘임시 편집’, ‘프로젝트 생성’, ‘미리보기’가 보인다. 초기 사용자 홈은 메뉴가 펼쳐지고 ‘홈’, ‘안녕하세요, 사용자님!’, 프로필과 ‘아직 콘텐츠가 없어요’가 보인다. Tab으로 페이지를 찾아 Enter로 선택한다. 이름은 최대 24자, 공백뿐이면 메뉴·상단에 ‘홈’이 보인다. `/`는 읽기 전용, ‘페이지 추가’는 비활성이다.
2. ‘본문’에서 인사말을 50자까지 바꾸고 Space로 표시 스위치를 조작한다. ‘상단바’에서 프로필, ‘사이드바’에서 접힘을 바꾼다. 관리자로 바꿔도 같은 `settings`가 유지된다. 프로필을 켜면 U·사용자 ↔ A·관리자, 인사 호칭은 사용자님 ↔ 관리자님으로 변한다. 로그인·권한 판정은 없다.
3. 요구사항에 공백만 넣으면 추가할 수 없다. 최대 500자로 입력하고 Enter 또는 ‘추가’로 등록한다. 앞뒤 공백 제거, 입력 초기화와 초점 복귀, 개수 증가를 확인한다. 390×650px에서 짧은 문구 6개를 추가하면 목록만 스크롤되어 마지막 항목이 보인다. 접기·펼치기와 미리보기 복귀 후에도 목록이 유지된다. ‘3번 요구사항 삭제’처럼 번호로 대상을 구분한다. 삭제하면 개수가 줄고 다음 항목의 삭제 버튼으로 초점이 이동한다. 다음 항목이 없으면 이전 버튼, 목록이 비면 입력란으로 돌아간다. 새로고침하면 설정과 목록이 초기화된다.
4. 페이지·레이어·역할 선택은 `aria-current="page"`와 `aria-pressed`를 구분한다. 레이어 선택 중에도 홈이 현재 페이지다. 펼침은 `aria-expanded`, 스위치는 `role="switch"`로 확인한다. 아이콘 버튼 이름과 장식 그림 `alt=""`도 확인한다.
5. API를 켜거나 끄고 ‘API 연결 다시 확인’을 누른다. 첫 로드와 재확인에서 `/api/health`의 성공 응답과 JSON `status === 'ok'`를 모두 확인해야 ‘연결됨’이다. HTTP 실패·잘못된 본문·5초 후 요청 취소 시 ‘연결 안 됨’으로 바뀌고 편집은 계속된다.
6. 320×568px에서 공백 없는 한글 인사말 50자, 빈 화면 안내, 요구사항 6개를 표시한다. 두 역할에서 ‘메뉴 열기’ 다음 Tab으로 ‘홈 본문’에 진입한다. `.home-body:focus-visible`은 `--highlight` 실선 2px을 안쪽에 표시한다. PageDown·End로 마지막 설명을 읽고 Shift+Tab과 Tab으로 빠져나온다. 인사말과 안내를 모두 끄면 빈 본문은 Tab 순서에서 빠진다.

색상 검수 시 ‘본문’을 선택하고 속성의 배경색 견본과 홈의 `--home-bg`가 사용자 `#F6F8FC` → 관리자 `#14185A`로 함께 바뀌는지 확인한다. 선택 레이어의 면은 포인터를 빼면 두 역할 모두 `#EDF1FF`, 올리면 `#F4F6FA`다. Tab으로 홈 메뉴에 이동하면 초점선이 사용자 `#3C5AEA`, 관리자 `#B7C8FF`로 보이고 편집기 초점선은 `#3959ED`를 유지해야 한다.

### 드로어 초점

[useDrawerFocus.ts](frontend/src/useDrawerFocus.ts)는 열린 영역의 첫 버튼에 초점을 준다. `button:enabled, input:enabled` 중 마지막에서 Tab, 처음에서 Shift+Tab을 눌러 반대 끝으로 이동하는지 확인한다.

- 1023px에서 ‘페이지 목록’ → ‘페이지 닫기’로 초점이 이동한다. 레이어를 고르면 ‘속성 닫기’로 옮겨 간다. Escape·닫기·배경 클릭 후 처음 열었던 ‘페이지 목록’으로 돌아와야 한다. ‘속성 열기’로 직접 열면 그 버튼으로 돌아온다. 패널이 열리면 `main`에 `inert`가 적용된다.
- ‘메뉴 열기’ → ‘메뉴 닫기’ → Tab으로 홈 → Enter를 누른다. 메뉴가 닫히고 ‘메뉴 열기’로 돌아와야 한다. Escape·닫기·배경 클릭도 같은 결과다. 이때 `inert` 대상은 `.home-view`다. 두 가림막은 `tabIndex={-1}`로 Tab 순서에서 제외한다.
- ‘페이지 닫기’에서 Shift+Tab으로 ‘API 연결 다시 확인’에 이동해 Enter를 누른다. 확인 중과 완료 후 모두 Tab과 Shift+Tab으로 두 버튼을 순환하고 Escape로 닫아 ‘페이지 목록’에 복귀할 수 있다. 확인 중 추가 입력은 요청을 늘리지 않는다.
- 홈 메뉴에서 편집 패널을 열면 메뉴가 닫히고 `.home-view`의 `inert`가 해제된다. 1023px에서 1024px로 넓히면 열린 드로어가 닫힌다. 편집 패널은 같은 패널의 첫 번째 보이는 버튼이나 입력으로, 홈 메뉴는 상단바의 메뉴 버튼으로 초점이 이동한다.

## 출력물 설계안과 검수

### IPOM 문서와 소스의 차이

IPOM 루트 `DESIGN.md`는 Indigo Mono의 원칙을 설명한다. 오른쪽 열에는 IPOM 소스에서 확인한 값을 담았다. 출력물에서 채택을 검토할 수 있는 예시이며 현재 편집기와 미리보기에는 적용하지 않는다.

| 항목 | IPOM 설계서 | IPOM 소스와 출력물 적용안 |
| --- | --- | --- |
| 색 토큰 | `on-primary` `#EFF6FF`, 제목 `#000000`, 다크 경계 `#242424`, 다크 활성 면 `#333333` | `frontend/src/index.css`에서 버튼 글자 `#FFFFFF`, 밝은 제목 `#262626`, 다크 기본 선 `#262626`·메뉴 선 `#333333`. 메뉴 선택은 `primary-fixed` `#1E2550`. `secondary`도 `#3F5EC2`이므로 회색 채움은 `neutral-fill` `#EBEBEB` → `#222222` 사용 |
| 글꼴·크기 | Noto Sans KR 중심, `body-md` 16/24px, `label-md` 14/16px | `frontend/src/fonts.css`와 `index.css`의 `NanumSquareNeo` → `Noto Sans KR Variable` → `Noto Sans Variable` → sans-serif, 자간 0em. `PageHeader` 제목 24px·600·행간 1.2, `body-md` 14/20px·400, `label-md` 13/18px·400. 관리자 표는 `[data-area="admin"] table`에서 본문·라벨 10/14px로 덮는다. 이 표 크기의 채택 여부는 미정 |
| 간격·반경 | 4px 단위, 반경 기준 8px, 주 버튼 반경 6px | `--spacing: 0.25rem`, `:root`의 `--radius: 0.75rem`. 16px 루트 기준 `sm/md/lg·xl/2xl·3xl` 반경 8/10/12/16px. `lib/ui.ts`의 주 버튼 `rounded-xl`·좌우 16px·상하 10px·간격 8px·글자 13px/600, 입력 `rounded-xl`·좌우 12px·상하 8px |
| 그림자 | 인디고 15%의 3단계 | `index.css`의 `--shadow-level-*` 4단계 중 `tableCard`·주 버튼은 1단계 `0.25px 1px 3px 0 rgba(20,24,90,0.15)`, `menuPanel`은 3단계 `0.25px 12px 28px -8px rgba(20,24,90,0.18)`, 모바일 메뉴는 4단계 `0.25px 16px 36px -12px rgba(20,24,90,0.25)` |

### 출력 화면 경계와 예외

기본 홈에는 홈 링크, 상단바, 인사와 빈 본문 안내만 둔다. IPOM은 뷰포트 기준이다. Project Builder 편집 중에는 **캔버스 안쪽 폭**으로 아래 배치를 판단하는 것이 목표다. 수치는 IPOM Tailwind의 `sm/md/lg/xl` 40/48/64/80rem을 16px 기준으로 환산했다.

| 경계 | 구현 후 판정 | IPOM `frontend/src/` 근거 |
| --- | --- | --- |
| 639 → 640px | 프로필 이름·테마 버튼이 접힌 메뉴에서 상단으로 나온다. 본문 좌우 8 → 16px, 상하 16px, 구획 간격 24px | `components/AppLayout.tsx`, `components/Page.tsx` |
| 767 → 768px | 본문 안쪽 16 → 32px. 요청한 목록은 두 줄 카드에서 한 줄 표 형식으로 바뀌고 가로 스크롤은 표 안에만 생긴다 | `components/Page.tsx`, `pages/DashboardPage.tsx` |
| 1023 → 1024px | `min(220px, 80vw)` 드로어와 `rgba(0,0,0,0.4)` 배경에서 고정 메뉴로 바뀐다. 경로 이동 시 드로어를 닫는다. 브랜드 64px, 상단바 56px. 접힘을 기기에 저장하고 220 ↔ 72px 폭·상단 위치·본문 여백을 300ms에 함께 전환한다. 동작 줄이기를 우선한다 | `components/AppLayout.tsx`, `index.css`의 `--spacing-sidebar`·`--spacing-sidebar-rail`·`--spacing-sidebar-full`·`--spacing-topbar` |
| 1279 → 1280px | 선택한 요약 카드 4개는 2×2 → 4열, 간격 12 → 16px. 사용자 보조 영역이 있으면 목록 옆 360px, 없으면 목록 전체 폭. 관리자 차트 2개를 선택했으면 같은 폭 두 열로 배치 | `pages/DashboardPage.tsx`, `pages/AdminHomePage.tsx` |

- **사용자 OUT-01**은 공개된 샘플만 조회하고 상세에서 돌아올 때 검색 조건과 목록 위치를 복원한다. **관리자 OUT-02**는 요청한 기능만 등록·수정·삭제한다. 저장 실패 시 입력을 보존하고 삭제 전 대상 이름을 확인한다. 영역별 메뉴·페이지·마지막 선택은 분리한다.
- 블록 미배치, 조회 결과 없음, 로딩과 실패를 구분한다. 실패한 항목에는 이유와 재시도 버튼을 둔다. 끌기와 추가 버튼으로 같은 위치에 블록을 넣고 잘못된 위치에는 삽입선을 표시하지 않는다.
- 요구사항 적용 전에는 대상과 변경 전후를 보여 주고 취소하면 원본을 유지한다. 결과 화면과 내보낸 파일에 편집기 상단·패널·요구사항·선택선·삽입선이 없어야 한다. 키보드 조작, 확대와 긴 한국어 문구에서 잘림, 표 내부 스크롤, 화면별 설명 번호를 확인한다.
