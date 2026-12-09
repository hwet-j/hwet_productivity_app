# 나의 오피스 (My Office)

서버 없이 브라우저만으로 동작하는 개인용 오피스 앱입니다. 빌드/설치 과정이 없습니다.

## 실행 / 설치

```bash
git clone https://github.com/hwet-j/hwet_productivity_app.git
cd hwet_productivity_app
python3 -m http.server 8000    # http://localhost:8000
```

브라우저에서 `http://localhost:8000`을 열고, 주소창의 설치 아이콘(또는 왼쪽 하단 **⬇️ 앱 설치**)으로 앱처럼 설치하면
이후에는 서버 없이 **오프라인**으로 실행됩니다. (PWA는 `localhost` 또는 https에서만 동작)
정적 파일뿐이라 GitHub Pages 같은 곳에 올려 https 주소로 접속하면 휴대폰에서도 설치할 수 있습니다
(iOS Safari: 공유 → 홈 화면에 추가).

> 앱 파일을 수정했다면 `sw.js`의 `VERSION`을 올려야 설치된 앱에 반영됩니다.

## 기능

| 메뉴 | 내용 |
|---|---|
| 홈 | 오늘 일정, 마감 임박 할 일, 최근 작업 |
| 문서 | 리치 텍스트(제목/목록/정렬/색/링크), **이미지 삽입·붙여넣기·크기 조절**, HTML 저장, 인쇄(PDF) |
| 스프레드시트 | 수식 60여 개(SUM/AVERAGE/IF/IFERROR/SUMIF/COUNTIF/VLOOKUP/INDEX/MATCH/TEXT/날짜/문자열 …), 서식(굵게·기울임·밑줄·글자색·채우기·정렬·테두리), 표시 형식(숫자·통화·%·날짜·텍스트), 열 너비 조절, 행/열 삽입·삭제(수식 참조 자동 갱신), 복사·붙여넣기·채우기(Ctrl+D/R)에서 상대 참조 이동, 정렬, 자동 합계, 실행 취소/다시 실행, **셀 위 이미지(이동·크기·삭제)**, CSV 가져오기·내보내기 |
| 프레젠테이션 | 슬라이드 편집, 이미지 삽입, 테마 색, 전체화면 발표(←/→, Esc) |
| 할 일 | 마감일·우선순위, 필터 |
| 메모 | 마크다운 + 실시간 미리보기, 체크리스트 클릭, #태그 자동 분류, `[[메모 제목]]` 연결, 고정·색상·보관함·휴지통(30일), 검색·정렬, 이미지 붙여넣기, .md 내보내기/가져오기 |
| 캘린더 | 월간 보기, 일정 관리, 마감일 있는 할 일 함께 표시 |

## 데이터

데이터는 브라우저 **IndexedDB**에 저장됩니다(이미지 포함 대용량 가능, 이전 버전의 localStorage 데이터는 자동 이전).
브라우저 데이터를 지우면 사라지므로 왼쪽 하단 **백업**(JSON) / **복원**을 주기적으로 사용하세요.

## 구조

```
index.html  manifest.webmanifest  sw.js(오프라인 캐시)
icons/
css/style.css
js/common.js   IndexedDB 저장소·컬렉션·이미지·HTML 정리
js/docs.js sheet.js slides.js tasks.js memo.js calendar.js home.js
js/main.js     라우터·테마·백업
```

## 로드맵 아이디어

시트 차트·셀 병합·xlsx 가져오기, 기기 간 동기화(선택), 데스크톱 패키징(Tauri).
