export type TxType = "expense" | "income";
export type FoodGroup = "eat_out" | "delivery" | "grocery" | "cafe";
export type FoodBucket = "meal" | "drink";
export type SubCycle = "monthly" | "yearly";
export type LimitStatus = "none" | "ok" | "warn" | "over";
export type SpendLevel = "unset" | "easy" | "ok" | "tight" | "hard";
export type CheerQuoteTone = "zero" | "light" | "moderate" | "high";
/** 구간별 사용자 응원 문구. 키가 없거나 빈 배열이면 기본 문구 풀을 쓴다. */
export type CheerQuotes = Partial<Record<CheerQuoteTone, string[]>>;

export type Category = {
  id: string;
  name: string;
  color: string;
  kind: TxType;
  sortOrder: number;
  weeklyLimit: number;
  foodGroup: FoodGroup | null;
  foodBucket: FoodBucket | null;
};

export type Transaction = {
  id: string;
  date: string;
  type: TxType;
  amount: number;
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  foodGroup: FoodGroup | null;
  foodBucket: FoodBucket | null;
  memo: string;
  /** 품목 (예: 닭가슴살). 기존 거래는 빈 문자열로 읽힌다. */
  item: string;
  isReward: boolean;
  excludedFromBudget: boolean;
  cardId: string | null;
  cardName: string | null;
  prepaid: boolean;
  prepaidSource: string;
  prepaidAt: string | null;
  installmentMonths: number;
  /** 리셀 매입 거래: 생활비·예산에서는 빠지지만 카드 사용액·실적에는 포함된다. */
  resellBuy: boolean;
};

export type QuickPreset = {
  id: string;
  kind: TxType;
  amount: number;
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  cardId: string | null;
  cardName: string | null;
  memo: string;
  item: string;
  createdAt: string;
};

/** 같은 kind+amount+사용처가 2회 이상일 때 '자주 쓰는 내역' 등록을 제안한다. */
export type PresetSuggestion = {
  kind: TxType;
  amount: number;
  categoryId: string;
  cardId: string | null;
  memo: string;
  item: string;
  count: number;
};

export type ResellStatus = "pending" | "sold";

export type ResellItem = {
  id: string;
  title: string;
  costAmount: number;
  cardId: string | null;
  cardName: string | null;
  costTxId: string | null;
  boughtAt: string;
  saleAmount: number | null;
  soldAt: string | null;
  status: ResellStatus;
  netProfit: number | null;
  saleTxId: string | null;
  createdAt: string;
};

export type CardAccount = {
  id: string;
  name: string;
  color: string;
  monthLimit: number;
  performanceTarget: number;
  benefit: string;
  billingDay: number;
  statementAmount: number;
  includeExpectedBill: boolean;
  sortOrder: number;
  active: boolean;
};

export type CardPayback = {
  id: string;
  cardId: string;
  cardName: string;
  amount: number;
  /** 정산 월 (YYYY-MM) — 이 달의 결제일 납부액에서 차감된다. */
  monthKey: string;
  date: string;
  memo: string;
  createdAt: string;
};

export type CardSpend = {
  cardId: string;
  name: string;
  color: string;
  monthLimit: number;
  performanceTarget: number;
  benefit: string;
  spent: number;
  remaining: number;
  ratio: number;
  status: LimitStatus;
  performanceRemaining: number;
  performanceRatio: number;
  performanceMet: boolean;
  performanceDaysLeft: number;
  performanceDailyNeed: number;
  billingDay: number;
  statementAmount: number;
  includeExpectedBill: boolean;
  dueAmount: number;
  billingDue: number;
  dueDate: string;
  daysUntilDue: number;
  dueManual: boolean;
  computedDue: number;
  prepaidThisMonth: number;
  prepaidDeduction: number;
  /** 정산 월에 기록된 모두의카드 페이백 합계 (결제일 납부액에서 차감) */
  paybackDeduction: number;
  expectedIncluded: number;
  /** 실제 사용 − 선결제 − 모두의카드 페이백 차감 (결제일 납부액) */
  nextMonthExpected: number;
};

export type Subscription = {
  id: string;
  name: string;
  amount: number;
  cycle: SubCycle;
  billingDay: number;
  cancelCandidate: boolean;
  active: boolean;
  monthlyAmount: number;
  nextDate: string;
  daysUntil: number;
};

export type FixedCost = {
  id: string;
  name: string;
  amount: number;
  billingDay: number;
  active: boolean;
  nextDate: string;
  daysUntil: number;
};

export type ResistAllocationKind = "none" | "debt" | "jar";

export type ResistLog = {
  id: string;
  date: string;
  amount: number;
  memo: string;
  allocationKind: ResistAllocationKind;
  allocationJarId: string | null;
  allocationLabel: string;
  allocationAmount: number;
};

export type SavingsJar = {
  id: string;
  name: string;
  color: string;
  balance: number;
  targetAmount: number;
  ratio: number;
  sortOrder: number;
  createdAt: string;
  entries: JarEntry[];
};

export type JarEntryKind = "deposit" | "withdraw" | "resist" | "side_split";

export type JarEntry = {
  id: string;
  jarId: string;
  kind: JarEntryKind;
  amount: number;
  memo: string;
  date: string;
  sourceKind: string;
  createdAt: string;
};

export type DebtRepaymentSource = "manual" | "resist" | "side_split";

export type DebtRepayment = {
  id: string;
  amount: number;
  date: string;
  memo: string;
  sourceKind: DebtRepaymentSource;
  createdAt: string;
};

export type DebtMilestonePercent = 0 | 25 | 50 | 75 | 100;

export type DebtSummary = {
  initialAmount: number;
  remainingAmount: number;
  monthlyTarget: number;
  payday: number | null;
  repaidAmount: number;
  progress: number;
  milestone: DebtMilestonePercent;
  monthsLeft: number | null;
  payoffLabel: string;
  repaidThisMonth: number;
  repayments: DebtRepayment[];
};

export type MilestoneItem = {
  amount: number;
  label: string;
  achieved: boolean;
};

export type ResistSummary = {
  total: number;
  thisMonth: number;
  currentAmount: number | null;
  currentLabel: string;
  nextAmount: number | null;
  nextLabel: string | null;
  remainingToNext: number;
  progressToNext: number;
  headline: string;
  items: MilestoneItem[];
};

export type BudgetAllocationBucket = {
  id: string;
  label: string;
  amount: number;
};

export type BudgetPlan = {
  periodKey: string;
  expectedIncome: number;
  assigned: number;
  unassigned: number;
  buckets: BudgetAllocationBucket[];
  updatedAt: string | null;
};

export type NetWorthPoint = {
  month: string;
  label: string;
  jars: number;
  savings: number;
  debt: number;
  card: number;
  netWorth: number;
};

export type PaydayCheck = {
  periodKey: string;
  savingsDone: boolean;
  emergencyDone: boolean;
  investDone: boolean;
  subsReviewed: boolean;
};

export type SavingsLog = {
  id: string;
  periodKey: string;
  savedAmount: number;
  investAmount: number;
  emergencyAmount: number;
  memo: string;
};

export type SavingsGoal = {
  id: string;
  name: string;
  targetAmount: number;
  savedAmount: number;
  remaining: number;
  ratio: number;
  monthsLeft: number;
  sortOrder: number;
};

export type UserSettings = {
  monthStartDay: number;
  weekStartDay: number;
  payday: number;
  salaryAmount: number;
  savingsAmount: number;
  emergencyAmount: number;
  hideAmounts: boolean;
  investAmount: number;
  investName: string;
  foodMonthLimit: number;
  savingsGoalName: string;
  savingsGoalAmount: number;
  savingsGoalSaved: number;
  emergencyMonths: number;
  emergencySaved: number;
  existingSavingsAmount: number;
  existingSavingsNote: string;
  budgetStartMonth: string;
  debtInitialAmount: number;
  debtRemainingAmount: number;
  debtMonthlyTarget: number;
  debtPayday: number | null;
  milestoneLabels: Record<string, string>;
  sideSplitDebt: number;
  sideSplitJar1: number;
  sideSplitJar2: number;
  cheerQuotes: CheerQuotes;
};

export type CategorySpend = {
  categoryId: string;
  name: string;
  color: string;
  foodGroup: FoodGroup | null;
  weeklyLimit: number;
  foodBucket: FoodBucket | null;
  spent: number;
  remaining: number;
  ratio: number;
  status: LimitStatus;
};

export type DiagnosisBar = {
  key: string;
  name: string;
  spent: number;
  salaryRatio: number;
};

export type CheerPhoto = {
  id: string;
  dataUrl: string;
  createdAt: string;
};

export type DailyRecap = {
  date: string;
  closed: boolean;
  closedAt: string | null;
};

export type Dashboard = {
  today: string;
  weekStart: string;
  weekEnd: string;
  monthStart: string;
  monthEnd: string;
  monthLabel: string;
  periodKey: string;
  budgetStartMonth: string;
  budgetActive: boolean;
  settings: UserSettings;
  categories: Category[];
  todayExpense: number;
  todayFood: number;
  weekExpense: number;
  weekProjectedExpense: number;
  weekFood: number;
  weekReward: number;
  weekResist: number;
  monthExpense: number;
  expectedBillIncluded: number;
  monthIncome: number;
  monthSalaryIncome: number;
  monthSideIncome: number;
  monthOtherIncome: number;
  salaryReceived: boolean;
  cardDueTotal: number;
  monthFood: number;
  prevWeekExpense: number;
  prevMonthSamePeriodExpense: number;
  dailyAverageSpend: number;
  elapsedDays: number;
  topSpendName: string;
  topSpendAmount: number;
  topSpendRatio: number;
  noSpendDays: number;
  livingBudget: number;
  livingLeft: number;
  weeklyLivingBudget: number;
  weekLivingLeft: number;
  subscriptionMonthly: number;
  fixedCostMonthly: number;
  investMonthly: number;
  transferSavings: number;
  foodMonthLimit: number;
  foodMonthLeft: number;
  foodSalaryRatio: number;
  spendRatio: number;
  spendLevel: SpendLevel;
  diagnosisBars: DiagnosisBar[];
  savingsGoalRemaining: number;
  savingsGoalMonthsLeft: number;
  savingsGoals: SavingsGoal[];
  emergencyTarget: number;
  emergencyRemaining: number;
  paydayDate: string;
  paydayAdjusted: boolean;
  paydayNominalDate: string;
  daysUntilPayday: number;
  paydayCheck: PaydayCheck;
  savingsLogs: SavingsLog[];
  accumulatedSaved: number;
  accumulatedInvest: number;
  accumulatedEmergency: number;
  thisMonthLog: SavingsLog | null;
  categorySpend: CategorySpend[];
  foodSpend: CategorySpend[];
  todayItems: Transaction[];
  weekItems: Transaction[];
  monthItems: Transaction[];
  recentItems: Transaction[];
  subscriptions: Subscription[];
  fixedCosts: FixedCost[];
  cards: CardAccount[];
  cardSpend: CardSpend[];
  cardPaybacks: CardPayback[];
  cardMonthTotal: number;
  unassignedCardSpend: number;
  resists: ResistLog[];
  resistAll: ResistLog[];
  resistTotal: number;
  monthResist: number;
  resistSummary: ResistSummary;
  debt: DebtSummary;
  savingsJars: SavingsJar[];
  monthJarAdded: number;
  monthDebtRepaid: number;
  budgetPlan: BudgetPlan;
  netWorthHistory: NetWorthPoint[];
  splitSideIncomeIds: string[];
  resellItems: ResellItem[];
  quickPresets: QuickPreset[];
  cheerPhotos: CheerPhoto[];
  todayRecap: DailyRecap;
  calendarDays: Array<{
    date: string;
    expense: number;
    income: number;
    overLimit: boolean;
    payday: boolean;
    paydayAdjusted: boolean;
    cardDue: boolean;
    bill: boolean;
    noSpend: boolean;
    resist: boolean;
    debtRepay: boolean;
  }>;
};

export const FOOD_GROUP_LABEL: Record<FoodGroup, string> = {
  eat_out: "외식",
  delivery: "배달",
  grocery: "장보기",
  cafe: "카페",
};

export const FOOD_BUCKET_LABEL: Record<FoodBucket, string> = {
  meal: "밥",
  drink: "카페음료",
};

export const SPEND_LEVEL_LABEL: Record<SpendLevel, string> = {
  unset: "월급을 넣으면 진단이 나옵니다",
  easy: "저축 여유가 있습니다",
  ok: "보통입니다",
  tight: "줄일 항목을 봐야 합니다",
  hard: "저축이 어렵습니다",
};

export const DEFAULT_EXPENSE_CATEGORIES: Array<{
  name: string;
  color: string;
  weeklyLimit: number;
  foodGroup: FoodGroup | null;
  foodBucket: FoodBucket | null;
}> = [
  { name: "식비", color: "#e07a3d", weeklyLimit: 110000, foodGroup: "eat_out", foodBucket: "meal" },
  { name: "카페", color: "#c9842a", weeklyLimit: 15000, foodGroup: "cafe", foodBucket: "drink" },
  { name: "교통", color: "#3d7ea6", weeklyLimit: 20000, foodGroup: null, foodBucket: null },
  { name: "쇼핑", color: "#7a5ea7", weeklyLimit: 20000, foodGroup: null, foodBucket: null },
  { name: "쿠팡", color: "#d4533e", weeklyLimit: 20000, foodGroup: null, foodBucket: null },
  { name: "생활", color: "#5b6b73", weeklyLimit: 35000, foodGroup: null, foodBucket: null },
];

export const CATEGORY_BADGE: Record<string, { mark: string; bg: string; fg: string }> = {
  식비: { mark: "식", bg: "#FFE8D6", fg: "#C46B3A" },
  카페: { mark: "카", bg: "#FFF1CC", fg: "#B8860B" },
  교통: { mark: "교", bg: "#DCEEFF", fg: "#2F6F9F" },
  쇼핑: { mark: "쇼", bg: "#EDE4FF", fg: "#6B4EA3" },
  쿠팡: { mark: "쿠", bg: "#FFE0E0", fg: "#C44B4B" },
  생활: { mark: "생", bg: "#E4F3EA", fg: "#2F8A5B" },
  월급: { mark: "월", bg: "#E5F6EE", fg: "#1F9D6A" },
  부업: { mark: "부", bg: "#E5F6EE", fg: "#1F9D6A" },
  용돈: { mark: "용", bg: "#E5F6EE", fg: "#1F9D6A" },
  "환급/정산": { mark: "환", bg: "#E5F6EE", fg: "#1F9D6A" },
  기타수입: { mark: "수", bg: "#E5F6EE", fg: "#1F9D6A" },
};

export const DEFAULT_INCOME_CATEGORIES = [
  { name: "월급", color: "#1f9d6a" },
  { name: "부업", color: "#2f9e6b" },
  { name: "용돈", color: "#d98a2b" },
  { name: "환급/정산", color: "#4c8f8a" },
  { name: "기타수입", color: "#3d7ea6" },
];

/** 새 지출 카테고리 선택 목록에서 숨기는 이름 (기존 거래 조회·통계는 유지). */
export const HIDDEN_EXPENSE_CATEGORY_NAMES: readonly string[] = ["쿠팡"];
export const SALARY_CATEGORY_NAME = "월급";
export const SIDE_INCOME_CATEGORY_NAME = "부업";
export const RESELL_LOSS_CATEGORY_NAME = "리셀 손실";

export const DEFAULT_INVEST_NAME = "ISA · S&P";

export const CARD_COLORS = [
  "#1f9d6a",
  "#3d7ea6",
  "#7a5ea7",
  "#e07a3d",
  "#d4533e",
  "#4c8f8a",
];
