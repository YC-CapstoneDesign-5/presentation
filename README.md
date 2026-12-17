<div align="center">

<img src="docs/cover.jpg" width="820" alt="행정 구조대 발표 표지">

# 행정 구조대 · 발표자료

**60개 부서의 엑셀, 한 화면에서 정산합니다**<br>
행정 구조대 · 15분 발표

[![Deploy](https://github.com/YC-CapstoneDesign-5/presentation/actions/workflows/deploy.yml/badge.svg)](https://github.com/YC-CapstoneDesign-5/presentation/actions/workflows/deploy.yml)

### [▶ 발표 바로 보기](https://yc-capstonedesign-5.github.io/presentation/)

</div>

---

## 한눈에

|  |  |
|---|---|
| <img src="docs/solve.jpg" alt="해결: 한 흐름"> | <img src="docs/tour.jpg" alt="웹 둘러보기"> |
| **한 흐름** — 제출부터 지급까지 5단계 | **웹 둘러보기** — 실제 화면을 커서가 직접 조작 |
| <img src="docs/game.jpg" alt="오류 찾기 체험"> | <img src="docs/mobile.jpg" alt="모바일 전자출결"> |
| **오류 찾기 체험** — 청중이 10초 동안 직접 | **모바일 전자출결** — 출결부터 서명까지 |

<p align="center"><img src="docs/end.jpg" width="600" alt="마무리: 5일에서 1일로"></p>

## 발표하는 법

| 키 | 동작 |
|---|---|
| `→` `Space` | 다음 단계 |
| `←` | 이전 단계 |
| `P` | **발표자 창** — 대본·타이머·다음 장 |
| `D` | 직접 조작 장에서 시연 커서 바로 실행 |
| `O` | 전체 보기 |
| `F` | 전체 화면 |
| `B` | 화면 끄기 |
| `R` | 타이머 초기화 |

- 단축키는 한글 입력 상태에서도 동작합니다.
- 발표자 창은 지금 단계의 대본 줄을 강조하고, 늦어지면 빨간색으로 알려 줍니다.
- 직접 만져야 하는 장(오류 찾기·계산 근거·개인정보·효과 계산기)은 화면에 안내 칩이 뜹니다. 마우스가 5초 동안 멈춰 있으면 커서가 대신 시연하고, 마우스를 움직이면 멈춥니다.

### 발표 당일 체크

- [ ] 발표 노트북·프로젝터에서 한 번 끝까지 넘겨 보기 (비행기 모드로도 한 번)
- [ ] 인터넷이 없으면 저장소를 받아 `python3 -m http.server`로 열기 (파일을 직접 열면 3D가 안 뜸)
- [ ] 데모 서버 확인 — 불안정하면 주소 끝에 `?nodemo`를 붙여 데모 QR 숨기기
- [ ] 듀얼 모니터·팝업 허용 확인, 안 되면 대본을 다른 기기로

## 구성 (19장 · 13.5분 + 여유 1.5분)

| 흐름 | 장 |
|---|---|
| 문제 | 표지 · 매달 5일 · 왜 오래 걸리나 · 오류 찾기 체험 |
| 해결 | 한 흐름 · 지금 방식과 비교 · 웹 둘러보기 |
| 차별점 | 오늘의 브리핑 · 계산 근거 · 사람이 확정 · 2,000명의 흐름 · 모바일 전자출결 |
| 신뢰 | 개인정보 보호 · 숫자로 검증 · 한계와 다음 계획 · 효과 계산기 |
| 마무리 | 기술 스택 · 팀 · 마무리 |

## 로컬에서 보기

빌드 없이 정적 파일만 씁니다.

```bash
python3 -m http.server 8000
# http://localhost:8000
```

`main`에 푸시하면 GitHub Actions가 GitHub Pages로 배포합니다.

```
index.html   슬라이드·대본(data-notes)·장별 위젯
app.js       슬라이드 엔진, 발표자 창 동기화
style.css    디자인 토큰·모션
wow/         3D(Three.js)·데이터 흐름 애니메이션
assets/      실제 배포 화면 캡처, 아이콘, QR
```

## 출처

- 화면 캡처: [행정 구조대 · 전자출결 체험 사이트](https://jinju-haengjeong-demo.vercel.app) ([업무 웹](https://jinju-haengjeong-demo.vercel.app/work/) · [전자출결](https://jinju-haengjeong-demo.vercel.app/attendance/)) · 2026-12-17, 예시 데이터
- 3D 아이콘: [Microsoft Fluent Emoji](https://github.com/microsoft/fluentui-emoji) (MIT)
- 3D: [Three.js](https://threejs.org) (MIT) · 글꼴: [Pretendard](https://github.com/orioncactus/pretendard) (SIL OFL, `assets/fonts`에 포함)
