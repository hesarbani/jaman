export const payoutStates: Record<string, string> = {
  waiting: "در انتظار بررسی",
  reviewed: "در انتظار تأیید دوم",
  held: "متوقف",
  approved: "در انتظار واریز",
  paid: "واریز شده",
  rejected: "رد شده",
  cancelled: "لغو شده",
  failed: "ناموفق",
};
export type Payout = {
  id: string;
  amountIrr: string;
  lastFour: string;
  state: string;
  createdUtc: string;
  paidUtc: string | null;
};
export const bank = (v: string) => (v ? "•••• " + v : "نامشخص");
