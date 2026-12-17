export const COMPANIES = ["혜송산업개발", "신진조경", "나린산업"];

export interface AppUser {
  id: string;
  name: string;
  isAdmin: boolean;
  projectIds: string[];
}

export interface Worker {
  id: string;
  name: string;
  jobType: string;
  idFront: string;
  phone: string;
  bankName: string;
  account: string;
}

export interface Vendor {
  id: string;
  name: string;
  bizRegNo: string;
  ceoName: string;
  managerName: string;
  phone: string;
  mobile: string;
  bankName: string;
  account: string;
  email: string;
}

export interface EquipmentVendor {
  id: string;
  name: string;
  contactName: string;
  bizRegNo: string;
  mobile: string;
  bankName: string;
  account: string;
  email: string;
}

export interface Milestone {
  id: string;
  title: string;
  date: string;
  done: boolean;
}

export interface WorkItem {
  id: string;
  name: string;
  spec: string;
  unit: string;
  qty: number;
  unitPrice: number;
  amount: number;
  isHeader: boolean;
  level: number;
}

export interface LaborLog {
  id: string;
  type: string;
  jobType: string;
  name: string;
  qty: number;
  unit: string;
  rate: number;
  amount: number;
  date: string;
  note: string;
  vendor: string;
  taxInvoice: boolean;
  workItemId: string | null;
  receipt?: { id: string } | null;
  updatedAt?: string;
  source?: string;
  checkInAt?: string | null;
  checkOutAt?: string | null;
}

export interface DailyNote {
  id: string;
  date: string;
  content: string;
}

export interface Project {
  id: string;
  company: string;
  name: string;
  location: string;
  startDate: string;
  endDate: string;
  contractAmount: number;
  progress: number;
  memo: string;
  completed: boolean;
  isFixedSite?: boolean;
  qrEnabled?: boolean;
  workItemsTotal: number;
  workItemsFileName: string | null;
  sortOrder: number;
  milestones: Milestone[];
  laborLogs: LaborLog[];
  workItems: WorkItem[];
  dailyNotes: DailyNote[];
}

export function formatWon(n: number | string | null | undefined): string {
  return Number(n || 0).toLocaleString("ko-KR");
}

export function todayStr(): string {
  const d = new Date();
  return (
    d.getFullYear() +
    "-" +
    String(d.getMonth() + 1).padStart(2, "0") +
    "-" +
    String(d.getDate()).padStart(2, "0")
  );
}

export function daysUntil(dateStr?: string | null): number | null {
  if (!dateStr) return null;
  const d = new Date(dateStr + "T00:00:00");
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return Math.round((d.getTime() - now.getTime()) / 86400000);
}

export function fmtDate(d?: string | null): string {
  return d || "-";
}

export function totalInvestedCost(p: Project): number {
  return (p.laborLogs || []).reduce((s, l) => s + (Number(l.amount) || 0), 0);
}

export function autoProgressEnabled(p: Project): boolean {
  return Number(p.contractAmount) > 0;
}

export function computeProgress(p: Project): number {
  if (!autoProgressEnabled(p)) return Number(p.progress) || 0;
  const invested = totalInvestedCost(p);
  const pct = Math.round((invested / Number(p.contractAmount)) * 100);
  // Intentionally not capped at 100 — a project that has spent more than its
  // contract amount should visibly show it (e.g. 118%), not silently hide it.
  return Math.max(0, pct);
}

export function getWorkItemProgress(p: Project, itemId: string) {
  const invested = (p.laborLogs || [])
    .filter((l) => l.workItemId === itemId)
    .reduce((s, l) => s + (Number(l.amount) || 0), 0);
  const item = (p.workItems || []).find((w) => w.id === itemId);
  const budget = item ? Number(item.amount) || 0 : 0;
  const pct = budget > 0 ? Math.round((invested / budget) * 100) : 0;
  return { invested, budget, pct };
}

// 이름(항목명)별로 가장 최근에 입력·수정한 기록의 단가·직종 등을 돌려준다.
// "최근" = 마지막으로 저장(입력 또는 수정)한 시각 → 같으면 투입 날짜 → 같으면 등록 순서.
// 그래서 단가를 고쳐 저장하면 다음 입력부터 고친 단가가 불려온다.
export function getKnownNames(projects: Project[]) {
  const logs = projects.flatMap((pr) => pr.laborLogs || []).filter((l) => l.name);
  logs.sort(
    (a, b) =>
      (a.updatedAt || "").localeCompare(b.updatedAt || "") ||
      (a.date || "").localeCompare(b.date || "") ||
      a.id.localeCompare(b.id)
  );
  const map = new Map<string, { name: string; type: string; rate: number; unit: string; vendor: string; jobType: string }>();
  logs.forEach((l) => {
    // 같은 이름이 인력·장비 등 다른 항목에 있을 수 있어 항목+이름으로 구분
    map.set(`${l.type}||${l.name}`, {
      name: l.name,
      type: l.type,
      rate: l.rate || 0,
      unit: l.unit || "",
      vendor: l.vendor || "",
      jobType: l.jobType || "",
    });
  });
  return Array.from(map.values());
}

export function getKnownJobTypes(projects: Project[]) {
  const set = new Set(["조경공", "보통인부", "잔디공"]);
  projects.forEach((pr) => {
    (pr.laborLogs || []).forEach((l) => {
      if (l.jobType) set.add(l.jobType);
    });
  });
  return Array.from(set);
}
