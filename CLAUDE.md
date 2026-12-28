# 공사현황관리 ERP — 작업 안내 (Claude용)

혜송산업개발 · 신진조경 · 나린산업 공사현황관리 웹앱. 사용자는 비개발자이고 한국어로 소통한다.

## 배포 (중요)
- 기본 브랜치는 `master` (main 아님).
- **`master`에 push하면 Vercel이 자동 배포**한다 (GitHub 연동, 1~2분). 실제 사이트: https://hyesong-sinjin-erp.vercel.app
- 빌드 명령이 `prisma db push --accept-data-loss`로 **운영 DB 스키마를 바꾼다.**
  - 그래서 `vercel.json`의 `ignoreCommand`로 master 외 브랜치는 빌드하지 않는다. 이 설정을 지우지 말 것.
  - 스키마 변경은 추가만 하고, 새 필수 컬럼에는 반드시 `@default(...)`를 줄 것 (기존 데이터 보호).
- 배포 결과 확인: `gh api repos/ttl4503-glitch/hyesong-sinjin-erp/commits/<sha>/statuses --jq '.[0].state'`

## 구조
- Next.js 14 (App Router) + Prisma + PostgreSQL(Neon). 주요 화면은 `components/ProjectSheet.tsx`(공사 상세·일일 투입 입력).
- 투입 기록은 모두 `LaborLog` 한 테이블, `type`으로 구분:
  관리자 · 인력 · 장비 · 자재 · 식대 · 참 · 운반비 · 외주비 · 잡자재
- `ProjectSheet.tsx` 상단 상수로 항목별 동작을 정한다:
  - `RATE_TYPES` (관리자·인력·장비): 금액 = 공수 × 단가 (항상)
  - `OPTIONAL_RATE_TYPES` (자재·외주비): 단가를 넣으면 수량 × 단가, 아니면 금액 직접 입력
  - `AMOUNT_ONLY_TYPES` (운반비): 금액·업체명만
  - `FIELD_WIDTH`: 일일 입력 칸 너비 (CSS `.wi-w-*`)
  - 일일 입력 칸 순서 — 자재·외주비: 수량·규격/단위·단가·금액·업체명
- 새 항목 type을 추가하면 서버 라우트(`app/api/projects/[id]/laborlogs/*`의 세금계산서·직종 조건), `lib/dailyReportDoc.ts`, `app/daily-report/page.tsx`, 월별 집계(`app/api/export/monthly`)도 함께 확인.
- QR 출근·퇴근 화면(`/checkin`)은 로그인 없이 열려야 한다 (`components/AuthProvider.tsx`의 `PUBLIC_PATHS`). 작업자는 ERP 계정이 없음.
- QR 출역 관리(📱 QR 창): `Project.qrEnabled`(QR 받기), `isFixedSite`(고정 현장=출근+퇴근). 완료된 공사나 QR 받기 꺼짐이면 `/api/checkin`이 403으로 거절.
- 누적 집계표 인쇄: 공사 상세 머리의 "🖨 누적 인쇄"(← 옆) → `/print/[projectId]/summary/[기준일]`. 공사 시작~기준일 투입 전체를 항목별·월별·인력·장비·자재 등·공종·일자별로 집계.
- QR 출근(사람): 화면엔 인력만 있지만, 그 사람의 가장 최근 기록이 관리자면 관리자로 저장 (`app/api/checkin/route.ts`). 집계표 월별 표는 금액만, 인력·장비 집계의 출역/투입일수 = 공수 합계(0.5공수 날은 0.5일). 장비 집계는 운전자(jobType) 기준으로 묶음 (업체명 무관).
- 노무비 신고용 집계(`app/api/export/labor-report`)는 **인력만** (관리자 제외 — 사용자 결정).
- 단가 자동 불러오기(`getKnownNames` in `lib/erp.ts`)는 마지막으로 저장(입력·수정)한 기록 기준 (`updatedAt`).

## 확인 방법
- `npx tsc --noEmit`, `npx next build`
- 화면 확인은 DB 없이 가능: `npx next start` 후 Playwright로 `/api/**`를 가짜 데이터로 가로채고,
  localStorage `erp_user`에 `{"id":"u1","name":"관리자","isAdmin":true,"projectIds":[]}`를 넣어 로그인 상태로 본다.
  휴대폰 폭(iPhone 13, 390px)에서 화면이 옆으로 넘치지 않는지도 확인.

## 알려진 과제
- 로그인/권한이 `x-user-id` 헤더(또는 `?uid=`)만 믿는 구조라 위조 가능 (`lib/authServer.ts`). 정식 운영 전 보완 필요.
