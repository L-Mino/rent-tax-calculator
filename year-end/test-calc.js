// 연말정산 3종 계산 로직 검증 (Node)
const fs = require("fs");
const path = require("path");

const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
const m = html.match(/\/\* @calc-core-start \*\/([\s\S]*?)\/\* @calc-core-end \*\//);
if (!m) { console.error("calc-core block not found"); process.exit(1); }
const TC = new Function(m[1] + "\nreturn TC;")();

let pass = 0, fail = 0;
function eq(name, got, want, tol = 1) {
  const ok = Math.abs(got - want) <= tol;
  if (ok) { pass++; } else { fail++; console.log(`FAIL ${name}: got ${got}, want ${want}`); }
}
const MAN = 10000;

// 1) 근로소득공제
eq("근로소득공제 5,000만", TC.earnedDeduction(5000 * MAN), 1275 * MAN);
eq("근로소득공제 3,000만", TC.earnedDeduction(3000 * MAN), 750 * MAN + 1500 * MAN * 0.15);
eq("근로소득공제 1억 초과 상한", TC.earnedDeduction(20000 * MAN), 2000 * MAN);

// 2) 산출세액 (누진공제 검증)
eq("산출세액 1,400만", TC.taxOf(1400 * MAN), 84 * MAN);
eq("산출세액 5,000만", TC.taxOf(5000 * MAN), 624 * MAN);
eq("산출세액 8,800만", TC.taxOf(8800 * MAN), 1536 * MAN);
eq("산출세액 1.5억", TC.taxOf(15000 * MAN), 3706 * MAN);
eq("산출세액 3억", TC.taxOf(30000 * MAN), 9406 * MAN);
eq("산출세액 10억", TC.taxOf(100000 * MAN), 38406 * MAN);
eq("한계세율 3,000만", TC.bracketOf(3000 * MAN).rate, 0.15, 1e-9);
eq("한계세율 6,000만", TC.bracketOf(6000 * MAN).rate, 0.24, 1e-9);

// 3) 의료비: 총급여 5,000만, 일반 500만, 실손 100만 → (400만-150만)*15% = 37만5천
let med = TC.medical({ salary: 5000 * MAN, dependents: 1, family: 500 * MAN, indemnity: 100 * MAN });
eq("의료비 문턱", med.threshold, 150 * MAN);
eq("의료비 일반 대상액", med.excess.general, 250 * MAN);
eq("의료비 세액공제", med.credit, 375000);

// 4) 3% 문턱은 낮은 공제율 칸부터 (본인 300만 + 난임 1,000만)
med = TC.medical({ salary: 5000 * MAN, dependents: 0, personal: 300 * MAN, infertility: 1000 * MAN });
eq("문턱-본인 차감", med.excess.personal, 150 * MAN);
eq("난임 전액 유지", med.excess.infertility, 1000 * MAN);
eq("난임 포함 공제 합계", med.credit, 150 * MAN * 0.15 + 1000 * MAN * 0.30);

// 5) 일반 700만 한도는 3% 차감 후 적용
med = TC.medical({ salary: 5000 * MAN, dependents: 0, family: 1050 * MAN });
eq("700만 한도 대상액", med.excess.general, 700 * MAN);
eq("700만 한도 공제액", med.credit, 105 * MAN);

// 6) 안경 1인 50만 한도 (부양가족 2명 → 150만)
med = TC.medical({ salary: 5000 * MAN, dependents: 2, glasses: 200 * MAN });
eq("안경 적용 한도", med.glassesApplied, 150 * MAN);
// 7) 산후조리원 200만 한도
med = TC.medical({ salary: 5000 * MAN, dependents: 0, postpartum: 350 * MAN });
eq("산후조리원 한도", med.postpartumApplied, 200 * MAN);
// 8) 미숙아 20%
med = TC.medical({ salary: 6000 * MAN, dependents: 0, premature: 500 * MAN });
eq("미숙아 20%", med.credit, (500 * MAN - 180 * MAN) * 0.20);

// 9) 카드: 총급여 5,000만 / 신용 1,800만·체크 500만·전통 100만·대중 50만
let c = TC.cardDeduction({ salary: 5000 * MAN, children: 0, credit: 1800 * MAN, debit: 500 * MAN, market: 100 * MAN, transit: 50 * MAN });
eq("카드 문턱", c.threshold, 1250 * MAN);
eq("카드 공제액", c.deduction, 2925000);

// 10) 자녀 2명 한도 400만
c = TC.cardDeduction({ salary: 5000 * MAN, children: 2, credit: 4000 * MAN, debit: 2000 * MAN });
eq("자녀2명 기본한도", c.baseLimit, 400 * MAN);
eq("자녀2명 공제액", c.deduction, 400 * MAN);

// 11) 총급여 7,000만 초과 → 한도 275만, 추가한도 200만
c = TC.cardDeduction({ salary: 8000 * MAN, children: 1, credit: 5000 * MAN, debit: 3000 * MAN, market: 500 * MAN, transit: 500 * MAN });
eq("7천만 초과 자녀1 한도", c.baseLimit, 275 * MAN);
const wantExtra = Math.min(Math.max(0, c.rawDeduction - c.baseLimit), c.used.market * 0.4 + c.used.transit * 0.4, 200 * MAN);
eq("7천만 초과 추가한도", c.extraDeduction, wantExtra);
// 12) 추가한도 상한 300만
c = TC.cardDeduction({ salary: 6000 * MAN, children: 0, credit: 6000 * MAN, market: 2000 * MAN });
eq("추가한도 상한", c.extraDeduction <= 300 * MAN, true, 0);

// 13) 청약
let k = TC.cheongyakDeduction({ salary: 5000 * MAN, paid: 300 * MAN, eligible: true });
eq("청약 공제 120만", k.deduction, 120 * MAN);
k = TC.cheongyakDeduction({ salary: 5000 * MAN, paid: 500 * MAN, eligible: true });
eq("청약 납입 300만 한도", k.deduction, 120 * MAN);
k = TC.cheongyakDeduction({ salary: 8000 * MAN, paid: 300 * MAN, eligible: true });
eq("청약 총급여 초과", k.deduction, 0);
k = TC.cheongyakDeduction({ salary: 5000 * MAN, paid: 300 * MAN, eligible: false });
eq("청약 요건 미충족", k.deduction, 0);

// 14) 전체 시뮬레이션 합계 = 각 항목 합
const s = TC.simulate({
  salary: 5000 * MAN, dependents: 1, children: 0,
  medFamily: 500 * MAN, medIndemnity: 100 * MAN,
  cardCredit: 1800 * MAN, cardDebit: 500 * MAN, cardMarket: 100 * MAN, cardTransit: 50 * MAN,
  ckPaid: 300 * MAN, ckEligible: true
});
eq("합계 = 항목 합", s.total, s.creditSaving + s.cardSaving + s.ckSaving, 2);
eq("음수 없음", s.total > 0, true, 0);
eq("의료비 절세(지방세 포함)", s.creditSaving, 375000 * 1.1, 2);
eq("청약 절세 > 0", s.ckSaving > 0, true, 0);

// 15) 소득공제는 한계세율만큼만 절세 (24% 구간 대비 15% 구간)
const lowBr = TC.simulate({ salary: 4000 * MAN, dependents: 0, ckPaid: 300 * MAN, ckEligible: true });
const highBr = TC.simulate({ salary: 7000 * MAN, dependents: 0, ckPaid: 300 * MAN, ckEligible: true });
eq("고소득 구간 청약 절세가 더 큼", highBr.ckSaving > lowBr.ckSaving, true, 0);

// 16) 과세표준 직접 입력이 추정보다 우선
const withOverride = TC.simulate({ salary: 5000 * MAN, dependents: 1, taxableInput: 3000 * MAN, ckPaid: 300 * MAN, ckEligible: true });
eq("과세표준 직접 입력", withOverride.taxable, 3000 * MAN);

// 17) 산출세액보다 큰 세액공제는 소멸
const capped = TC.simulate({ salary: 2000 * MAN, dependents: 0, taxableInput: 100 * MAN, medFamily: 1000 * MAN });
eq("세액공제 상한(소멸분 존재)", capped.creditLost > 0, true, 0);
eq("공제 후 세금 음수 없음", capped.creditSaving >= 0, true, 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
