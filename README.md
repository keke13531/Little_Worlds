# Little Worlds

손으로 만든 미니어처를 제작하고 수집하며 작은 공방을 성장시키는 힐링·수집·경영 웹 게임.

- 첫 테마: European Village
- 대상: PC 웹 및 모바일 가로 웹
- 배포 목표: GitHub Pages (정적 호스팅)
- 현재 단계: P2 전체 마일스톤(P2-01~P2-07) 로컬 구현 및 자동 테스트·빌드 완료 — 실제 PC/모바일 브라우저 최종 검수 및 공개 배포 승인 대기
- 작업명 및 슬로건: Little Worlds — Small hands, endless worlds. (작업용)

## 문서 지도 및 읽는 순서

| 순서 | 경로 | 역할 |
|---|---|---|
| 1 | [GDD](01_Planning/Little_Worlds_GDD.md) | 게임 규칙과 핵심 경험 |
| 2 | [PLM](01_Planning/Little_Worlds_PLM.md) | 개발 단계 및 승인 |
| 3 | [MVP Scope](04_Development/Little_Worlds_MVP_Scope.md) | 현재 구현 범위 |
| 4 | [Art Bible](02_Art_Direction/Little_Worlds_Art_Bible.md) | 모델링·재질·조명 |
| 5 | [UI/UX](03_UI_UX/Little_Worlds_UI_UX_Specification.md) | 화면 및 입력 |
| 6 | [Implementation](04_Development/Little_Worlds_Implementation_Specification.md) | 기술 설계 및 작업 ID |
| 7 | [QA](04_Development/Little_Worlds_QA_Checklist.md) | 테스트 및 승인 조건 |

[AGENTS.md](AGENTS.md)는 공통 작업 규칙이다. [First_Development_Prompt.md](First_Development_Prompt.md)는 최초 작업 요청이다. [Reference_Guide.md](Reference_Guide.md)를 읽고 02_Art_Direction/References 및 03_UI_UX/References의 대표 이미지를 참고한다. _Archive는 비교용이다. 실제 경로가 다르면 먼저 보고한다.

## 개발 단계

- P0: 작은 주택 1종, 종이·목재·물감, 직접/간편 제작, 기본 보관·기록·저장, PC/모바일 조작 검증.
- P1: P0 승인 후 상점·의뢰·판매·컬렉션·작은 디오라마·기본 성장 연결.
- P2: 별도 승인 후 첫 공개 버전.
- P3: 유지보수 및 후속 확장 검토.

P0에서는 상점, 판매, 의뢰, 디오라마, 전시, 가공·조색 및 다른 도안을 선행 구현하지 않는다.

## 개발 환경 및 실행

채택 스택: Vite + TypeScript + Three.js + HTML/CSS + Vitest (`package-lock.json` 포함).

```sh
npm ci
npm run dev
npm run test
npm run build
npm run preview
```

Windows PowerShell에서 `npm.ps1` 실행 정책 제한이 있는 환경에서는 `npm.cmd`로 실행하거나 `ExecutionPolicy`를 확인합니다.

### 의존성 및 라이선스 (확인됨)
- `three` (`0.174.0`): MIT
- `@types/three` (`0.174.0`): MIT
- `typescript` (`5.9.3`, dev): Apache-2.0
- `vite` (`6.4.6`, dev): MIT
- `vitest` (`3.2.7`, dev): MIT

## 배포 및 상태

GitHub Pages 하위 경로 호환을 위해 `vite.config.ts`에 `base: './'`를 설정했습니다. P0에서는 로컬 정적 빌드(`npm run build`)와 미리보기 서버(`npm run preview`, HTTP 200 응답)를 확인했으며, 공개 배포는 별도 승인 후 진행합니다.

- 구현 완료(로컬):
  - `P0-01 ~ P0-09`: 작은 주택(`house_small`) 1종 전체 제작(재단·조립·채색·선택적 마감·간편 제작·재료 예약/차감)
  - `P1-01 ~ P1-09`: 재료 견본집/상점(크라프트지·점토·스펀지 이끼 추가), `빵집(bakery)`·`꽃집(florist)` 고유 실루엣 도안, 보관함/컬렉션 분리, 자유 판매 및 사양형 의뢰, 기본 공방 성장(`Lv.2 미니어처 공방` 외관 변화), 작은 디오라마(`8×6` 그리드 건물/울타리/돌길 연결 + 나무·화분·벤치 자유 배치 + 추천 가이드 + 감상 모드), 저장 스키마 v1/v2→v3 마이그레이션, 첫 플레이 안내, 경제·회귀 테스트.
- 미검증/미구현: 실제 PC·모바일 기기 브라우저 플레이 및 성능·터치 실측, `P2` 기능(가공·조색, 관찰 장면, 전시 수익, 사운드, 추가 테마). 출시일 미확정.
