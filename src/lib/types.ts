export const stages = [
  "待拜访",
  "待复盘",
  "跟进中",
  "待破局",
  "已成交",
  "已搁置",
] as const;
export const grades = ["S", "A", "B", "D"] as const;
export type Stage = (typeof stages)[number];
export type Grade = (typeof grades)[number];

export interface Seller {
  id: string;
  name: string;
  product: string;
  price: string;
  audience: string;
  cases: string[];
  files: { name: string; url: string }[];
}

export interface Message {
  role: "user" | "assistant";
  text: string;
  time: string;
  images?: string[];
  intent?: string;
  trace?: string;
  suggestion?: string;
  copies?: { label: string; text: string }[];
  debrief?: import("./skills/debrief_extract_skill").Debrief;
  sources?: import("./research").Source[];
}

export type Field =
  | "team"
  | "standing"
  | "status"
  | "kp"
  | "style"
  | "need"
  | "tier"
  | "competitor"
  | "blocker"
  | "budget"
  | "next"
  | "draft";
export interface Customer extends Partial<Record<Field, string>> {
  id: string;
  sellerId: string;
  name: string;
  grade?: Grade;
  stage: Stage;
  summary: string;
  messages: Message[];
}

export interface Workspace {
  sellers: Seller[];
  sellerId: string;
  customers: Customer[];
  customerId: string;
  settings: Record<string, string>;
}
