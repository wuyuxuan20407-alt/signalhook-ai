import { useState } from "react";
import { Check, Copy, Building2 } from "lucide-react";
import { toast } from "sonner";
import type { Customer, Grade, Stage } from "@/lib/types";
import { cn } from "@/lib/utils";

export function Mark({ size = 27 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="9" fill="#101828" />
      <path
        fill="white"
        d="M15 6h12l-3 5H12zm-5 7h14l-3 5H7zm-2 7h12l-3 5H5z"
      />
    </svg>
  );
}
export function CompanyIcon({
  customer,
  size = 30,
}: {
  customer: Customer;
  size?: number;
}) {
  const logos: Record<string, [string, string]> = {
    hongda: ["#2563eb", "M10 9h6l-6 18H4zm4 7h8l-2 5h-8zm10-7h6l-6 18h-6z"],
    yunfan: ["#1d4ed8", "M4 25 19 6l-4 17zm13-2 4-14 10 15-13 5-12-2z"],
    senyuan: [
      "#e29239",
      "M17 4 4 14l5 3 8-6 9 6 5-3zm0 10L4 23l5 4 8-6 9 6 5-4zm0 10-6 5h12z",
    ],
  };
  const logo = logos[customer.id];
  if (!logo)
    return (
      <span
        className="grid shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"
        style={{ height: size, width: size }}
      >
        <Building2 size={size * 0.57} />
      </span>
    );
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 34 34"
      aria-hidden
      className="shrink-0"
    >
      <rect width="34" height="34" rx="8" fill={logo[0]} />
      <path fill="white" d={logo[1]} />
    </svg>
  );
}

const gradeNames = { S: "高买单", A: "可跟进", B: "观望", D: "劝退" };
export function GradeBadge({
  grade,
  small = false,
}: {
  grade?: Grade;
  small?: boolean;
}) {
  return (
    <span className={cn("pill", grade, small && "small")}>
      {grade
        ? small
          ? grade
          : `${grade} 级 · ${gradeNames[grade]}`
        : "待评级"}
    </span>
  );
}
export function StageBadge({ stage }: { stage: Stage }) {
  return (
    <span
      className={cn(
        "pill",
        stage === "已成交"
          ? "S"
          : stage === "待破局" || stage === "待复盘"
            ? "B"
            : stage === "跟进中"
              ? "A"
              : "",
      )}
    >
      <i className="size-1.5 rounded-full bg-current" />
      {stage}
    </span>
  );
}

export function CopyButton({
  value,
  label,
}: {
  value: string;
  label?: string;
}) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("复制失败，请选中文字手动复制");
    }
  }
  return (
    <button
      type="button"
      className="icon-btn"
      onClick={copy}
      title={copied ? "已复制" : "复制"}
      aria-label={copied ? "已复制" : "复制"}
    >
      {copied ? (
        <Check size={15} className="text-blue-600" />
      ) : (
        <Copy size={15} />
      )}
      {label && (copied ? "已复制" : label)}
    </button>
  );
}
