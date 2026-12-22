import { jsonError, jsonOk, requireViewer } from "@/lib/api-auth";
import {
  addCard,
  addCardPayback,
  addCategory,
  addCheerPhoto,
  addDebtRepayment,
  addFixedCost,
  addJar,
  addJarEntry,
  addResellBuy,
  addResist,
  addSavingsGoal,
  addSubscription,
  addTransaction,
  bulkUpdateTransactions,
  closeDay,
  deleteCard,
  deleteCardPayback,
  deleteCategory,
  deleteCheerPhoto,
  deleteDebtRepayment,
  deleteFixedCost,
  deleteJar,
  deleteJarEntry,
  deleteResellItem,
  deleteResist,
  deleteSavingsGoal,
  deleteSubscription,
  deleteTransaction,
  getDashboard,
  processSideIncomeSplit,
  reopenDay,
  saveDebt,
  saveMilestoneLabels,
  saveSavingsLog,
  settleResellSale,
  setBudgetAllocations,
  updateCard,
  updateCategory,
  updateJar,
  updateTransaction,
  updateFixedCost,
  updatePaydayCheck,
  updateSavingsGoal,
  updateSettings,
  updateSubscription,
} from "@/lib/ledger-store";

export async function GET(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  try {
    const url = new URL(request.url);
    const date = url.searchParams.get("date") ?? undefined;
    const data = await getDashboard(viewer.sub, date);
    return jsonOk(data);
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "COTD를 불러오지 못했습니다.",
      500,
    );
  }
}

export async function POST(request: Request) {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const action = typeof body.action === "string" ? body.action : "";
  const date = typeof body.date === "string" ? body.date : undefined;

  try {
    let createdId: string | undefined;
    if (action === "add_tx") {
      const created = await addTransaction(viewer.sub, body);
      createdId = created.id;
    } else if (action === "update_tx") {
      await updateTransaction(viewer.sub, body);
    } else if (action === "delete_tx") {
      await deleteTransaction(viewer.sub, String(body.id ?? ""));
    } else if (action === "bulk_update_tx") {
      await bulkUpdateTransactions(viewer.sub, body);
    } else if (action === "update_settings") {
      await updateSettings(viewer.sub, body);
    } else if (action === "add_category") {
      await addCategory(viewer.sub, body);
    } else if (action === "update_category") {
      await updateCategory(viewer.sub, body);
    } else if (action === "delete_category") {
      await deleteCategory(viewer.sub, String(body.id ?? ""));
    } else if (action === "add_subscription") {
      await addSubscription(viewer.sub, body);
    } else if (action === "update_subscription") {
      await updateSubscription(viewer.sub, body);
    } else if (action === "delete_subscription") {
      await deleteSubscription(viewer.sub, String(body.id ?? ""));
    } else if (action === "add_resist") {
      await addResist(viewer.sub, body);
    } else if (action === "delete_resist") {
      await deleteResist(viewer.sub, String(body.id ?? ""));
    } else if (action === "add_fixed_cost") {
      await addFixedCost(viewer.sub, body);
    } else if (action === "update_fixed_cost") {
      await updateFixedCost(viewer.sub, body);
    } else if (action === "delete_fixed_cost") {
      await deleteFixedCost(viewer.sub, String(body.id ?? ""));
    } else if (action === "update_payday_check") {
      await updatePaydayCheck(viewer.sub, body);
    } else if (action === "save_savings_log") {
      await saveSavingsLog(viewer.sub, body);
    } else if (action === "add_card") {
      await addCard(viewer.sub, body);
    } else if (action === "update_card") {
      await updateCard(viewer.sub, body);
    } else if (action === "delete_card") {
      await deleteCard(viewer.sub, String(body.id ?? ""));
    } else if (action === "add_savings_goal") {
      await addSavingsGoal(viewer.sub, body);
    } else if (action === "update_savings_goal") {
      await updateSavingsGoal(viewer.sub, body);
    } else if (action === "delete_savings_goal") {
      await deleteSavingsGoal(viewer.sub, String(body.id ?? ""));
    } else if (action === "add_cheer_photo") {
      await addCheerPhoto(viewer.sub, body);
    } else if (action === "delete_cheer_photo") {
      await deleteCheerPhoto(viewer.sub, String(body.id ?? ""));
    } else if (action === "close_day") {
      await closeDay(viewer.sub, body);
    } else if (action === "reopen_day") {
      await reopenDay(viewer.sub, body);
    } else if (action === "save_debt") {
      await saveDebt(viewer.sub, body);
    } else if (action === "add_debt_repayment") {
      await addDebtRepayment(viewer.sub, body);
    } else if (action === "delete_debt_repayment") {
      await deleteDebtRepayment(viewer.sub, String(body.id ?? ""));
    } else if (action === "add_jar") {
      await addJar(viewer.sub, body);
    } else if (action === "update_jar") {
      await updateJar(viewer.sub, body);
    } else if (action === "delete_jar") {
      await deleteJar(viewer.sub, String(body.id ?? ""));
    } else if (action === "add_jar_entry") {
      await addJarEntry(viewer.sub, body);
    } else if (action === "delete_jar_entry") {
      await deleteJarEntry(viewer.sub, String(body.id ?? ""));
    } else if (action === "split_side_income") {
      await processSideIncomeSplit(viewer.sub, body);
    } else if (action === "save_milestone_labels") {
      await saveMilestoneLabels(viewer.sub, body);
    } else if (action === "set_budget_allocations") {
      await setBudgetAllocations(viewer.sub, body);
    } else if (action === "add_card_payback") {
      await addCardPayback(viewer.sub, body);
    } else if (action === "delete_card_payback") {
      await deleteCardPayback(viewer.sub, String(body.id ?? ""));
    } else if (action === "add_resell_buy") {
      const created = await addResellBuy(viewer.sub, body);
      createdId = created.id;
    } else if (action === "settle_resell_sale") {
      await settleResellSale(viewer.sub, body);
    } else if (action === "delete_resell_item") {
      await deleteResellItem(viewer.sub, String(body.id ?? ""));
    } else {
      return jsonError("알 수 없는 요청입니다.");
    }
    const data = await getDashboard(viewer.sub, date);
    // 새로 만든 기록 id를 함께 돌려줘 바로 기록 토스트의 "되돌리기"가 기존 삭제 API를 쓸 수 있게 한다.
    return jsonOk(createdId ? { ...data, createdId } : data);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "저장하지 못했습니다.";
    const status = message.includes("찾을 수 없습니다") ? 404 : 400;
    return jsonError(message, status);
  }
}
