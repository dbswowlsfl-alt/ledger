export type TxType = "expense" | "income";
export type FoodGroup = "eat_out" | "delivery" | "grocery" | "cafe";
export type FoodBucket = "meal" | "drink";
export type SubCycle = "monthly" | "yearly";
export type LimitStatus = "none" | "ok" | "warn" | "over";
export type SpendLevel = "unset" | "easy" | "ok" | "tight" | "hard";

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
  isReward: boolean;
  excludedFromBudget: boolean;
  cardId: string | null;
  cardName: string | null;
  prepaid: boolean;
  prepaidSource: string;
  prepaidAt: string | null;
  installmentMonths: number;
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
  expectedIncluded: number;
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

export type ResistLog = {
  id: string;
  date: string;
  amount: number;
  memo: string;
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
  cardMonthTotal: number;
  unassignedCardSpend: number;
  resists: ResistLog[];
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

export const SALARY_CATEGORY_NAME = "월급";
export const SIDE_INCOME_CATEGORY_NAME = "부업";

export const DEFAULT_INVEST_NAME = "ISA · S&P";

export const CARD_COLORS = [
  "#1f9d6a",
  "#3d7ea6",
  "#7a5ea7",
  "#e07a3d",
  "#d4533e",
  "#4c8f8a",
];
