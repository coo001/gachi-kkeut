/* 예시 상차림과 조리 시간 출처.
 * src에 출처 키가 있는 칸만 공개 자료에서 분 단위로 확인한 값이다. 나머지는 모두 '예시값'(사용자가 고치는 값)이다. */
(function (root) {
'use strict';
const SOURCES = {
  rda: { n: 1, label: '농촌진흥청 「우리쌀」(2017-01-11), 쇠고기 떡국', url: 'https://www.rda.go.kr/download_file/act/bookcafe089.PDF', note: '육수를 센 불에 8분 → 흰떡 넣고 3분 → 파·간 맞추고 2분 더. 합계 13분. 육수는 미리 우려 둔 것으로 가정.' },
  galbi: { n: 2, label: '농사로 「마갈비찜」', url: 'http://www.nongsaro.go.kr/portal/ps/psz/psza/contentSub.ps?cntntsNo=100324&menuId=PS03200&seCode=293001', note: '양념한 갈비를 40분 조리고, 부재료와 물엿을 넣어 20분 더. 합계 60분. 핏물 빼기 2시간·삶기 30분·재우기 30분은 전날 끝낸 것으로 가정.' },
  kong: { n: 3, label: '농사로 「콩나물무침」', url: 'https://www.nongsaro.go.kr/portal/ps/psr/psrc/areaCkRyDtl.ps?cntntsNo=90822&menuId=PS03934', note: '콩나물을 뚜껑 덮고 약 15분 삶기.' },
  cal: { n: 4, label: '우주항공청 「2027년 월력요항」(2026-06-29 발표)', url: 'https://www.kasa.go.kr/prog/plcyBrf/brief/kor/sub01_01_04/view.do?plcyBrfNo=431', note: '설날(음력 1월 1일)은 2027-02-07(일). 설 연휴는 2/6(토)~2/8(월)에 대체공휴일 2/9(화)가 붙는다. 한국천문연구원 달력자료(astro.kasi.re.kr)도 같은 날짜.' }
};
const SEOL = { date: '2027-02-07', weekday: '일', holiday: '2027-02-06 ~ 02-09' };

const M = {
  tteokguk: () => ({ name: '떡국', prep: 8, heat: 13, finish: 2, attended: false, src: { heat: 'rda' }, hint: { prep: '떡 썰어 씻기·지단 부치기', heat: '끓으면 8분 뒤 떡을 넣고 3분, 파·간 맞추고 2분', finish: '그릇에 담고 고명' } }),
  jeon: () => ({ name: '전', prep: 15, heat: 12, finish: 3, attended: true, src: {}, hint: { prep: '재료에 밀가루·달걀옷 입히기', heat: '팬에 부치기 (손이 계속 필요)', finish: '접시에 담기' } }),
  japchae: () => ({ name: '잡채', prep: 20, heat: 12, finish: 3, attended: true, src: {}, hint: { prep: '채소·고기 썰기, 당면 불리기', heat: '볶아 섞기 (손이 계속 필요)', finish: '참기름·깨 넣고 담기' } }),
  kong: () => ({ name: '콩나물무침', prep: 5, heat: 15, finish: 3, attended: false, src: { heat: 'kong' }, hint: { prep: '콩나물 다듬어 씻기', heat: '뚜껑 덮고 삶기', finish: '물기 빼고 양념에 무치기' } }),
  galbi: () => ({ name: '갈비찜', prep: 15, heat: 60, finish: 5, attended: false, src: { heat: 'galbi' }, hint: { prep: '밤·무·당근 손질', heat: '40분 조린 뒤 부재료 넣고 20분', finish: '지단 올려 담기' } }),
  spinach: () => ({ name: '시금치나물', prep: 6, heat: 2, finish: 5, attended: false, src: {}, hint: { prep: '시금치 다듬어 씻기', heat: '데치기', finish: '물기 짜고 무치기' } })
};

const SCENES = [
  { id: 'weekday', title: '오늘 저녁', sub: '밥 · 국 · 반찬', meal: '19:00', soon: true, burners: 2, date: null, story: '지금 열어도 바로 쓰도록, 지금 시작해 10분쯤 여유 있게 끝나는 시각을 먹을 시각으로 잡았어요. 시간은 모두 예시값이니 내 레시피대로 고쳐 쓰세요.', menus: [
    { name: '냄비밥', prep: 4, heat: 18, finish: 2, attended: false, src: {}, hint: {} },
    { name: '된장국', prep: 5, heat: 12, finish: 1, attended: false, src: {}, hint: {} },
    { name: '계란말이', prep: 4, heat: 8, finish: 2, attended: true, src: {}, hint: {} }] },
  { id: 'seol-eve', title: '설 연휴 저녁 6시', sub: '떡국 · 전 · 잡채', meal: '18:00', burners: 2, date: '2027-02-06', story: '설 연휴 첫날(2027-02-06 토). 떡국, 전, 잡채를 한 손으로 6시에 같이 내야 하는 저녁.', menus: [M.tteokguk(), M.jeon(), M.japchae()] },
  { id: 'seol-lunch', title: '설날 점심 12시 반', sub: '갈비찜 · 떡국 · 나물 둘', meal: '12:30', burners: 3, date: '2027-02-07', story: '설날(2027-02-07 일) 점심. 한 시간짜리 갈비찜을 중심으로 나머지를 같은 시각에 맞추는 상.', menus: [M.galbi(), M.tteokguk(), M.spinach(), M.kong()] },
  { id: 'one-burner', title: '화구 하나뿐인 부엌', sub: '떡국 · 전', meal: '18:00', burners: 1, date: null, story: '인덕션·가스 화구가 하나뿐인 자취방. 둘 다 따뜻할 때 내려면 어떻게 해야 할까.', menus: [M.tteokguk(), M.jeon()] }
];
const api = { SOURCES, SEOL, SCENES };
if (typeof module !== 'undefined') module.exports = api;
root.Scenes = api;
})(typeof window !== 'undefined' ? window : globalThis);
