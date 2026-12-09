# 나의 오피스 (My Office)

서버 없이 브라우저만으로 동작하는 개인용 오피스 앱입니다. 빌드/설치 과정이 없습니다.

## 실행

`index.html`을 브라우저로 열거나, 정적 서버로 실행합니다.

```bash
python3 -m http.server 8000   # http://localhost:8000
```

## 기능

| 메뉴 | 내용 |
|---|---|
| 홈 | 오늘 일정, 마감 임박 할 일, 최근 작업 |
| 문서 | 리치 텍스트 편집(제목/목록/정렬/색/링크), HTML 저장, 인쇄(PDF) |
| 스프레드시트 | 26열×100행, 수식(SUM, AVERAGE, MIN, MAX, COUNT, IF, ROUND …), 범위 선택/복사·붙여넣기, CSV 가져오기·내보내기 |
| 프레젠테이션 | 슬라이드 편집, 테마 색, 썸네일, 전체화면 발표(←/→, Esc) |
| 할 일 | 마감일·우선순위, 필터 |
| 메모 | 색상, 고정, 검색 |
| 캘린더 | 월간 보기, 일정 관리, 마감일 있는 할 일 함께 표시 |

## 데이터

모든 데이터는 브라우저 `localStorage`에 저장됩니다. 브라우저 데이터를 지우면 사라지므로
왼쪽 하단 **백업**(JSON) / **복원**을 주기적으로 사용하세요.

## 구조

```
index.html
css/style.css
js/common.js   저장소·컬렉션·목록 패널·HTML 정리
js/docs.js sheet.js slides.js tasks.js memo.js calendar.js home.js
js/main.js     라우터·테마·백업
```

## 로드맵 아이디어

PWA(오프라인 설치), 시트 서식/차트, 슬라이드 이미지, 메모 마크다운, 데스크톱 패키징(Tauri).
