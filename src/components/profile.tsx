import { useState } from "react";
import {
  Users,
  ChartNoAxesCombined,
  Trophy,
  ContactRound,
  MessagesSquare,
  Target,
  Box,
  Layers,
  CalendarDays,
  CircleAlert,
  ListChecks,
  MessageCircle,
  ChevronDown,
  Pencil,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { grades, stages, type Customer, type Field } from "@/lib/types";
import { cn } from "@/lib/utils";
import { GradeBadge, StageBadge, CompanyIcon, CopyButton } from "./common";

const sections: { name: string; fields: [Field, string, LucideIcon][] }[] = [
  {
    name: "企业画像",
    fields: [
      ["team", "公司规模与团队", Users],
      ["standing", "行业地位", Trophy],
      ["status", "近期业务状况", ChartNoAxesCombined],
    ],
  },
  {
    name: "决策与需求",
    fields: [
      ["kp", "关键决策人 (KP)", ContactRound],
      ["style", "沟通风格", MessagesSquare],
      ["need", "核心需求", Target],
      ["tier", "意向产品", Box],
    ],
  },
  {
    name: "竞品与预算",
    fields: [
      ["competitor", "在用竞品", Layers],
      ["blocker", "核心顾虑卡点", CircleAlert],
      ["budget", "预算与采购节点", CalendarDays],
    ],
  },
  {
    name: "下一步跟进",
    fields: [
      ["next", "跟进待办", ListChecks],
      ["draft", "待发跟进草稿", MessageCircle],
    ],
  },
];

function Editable({
  label,
  value,
  save,
  title = false,
}: {
  label: string;
  value?: string;
  save: (v: string) => void;
  title?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  if (!editing)
    return (
      <button
        type="button"
        aria-label={`编辑${label}，${value || "待下次摸底"}`}
        className={cn(
          "group/value flex min-h-8 w-full items-center gap-1 rounded-md px-2 py-1 text-left whitespace-pre-wrap hover:bg-accent",
          !value && "text-subtle",
          title && "text-[21px] font-semibold tracking-tight",
        )}
        onClick={() => setEditing(true)}
      >
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          {value || "待下次摸底"}
        </span>
        <Pencil
          size={13}
          className="invisible shrink-0 text-subtle group-hover/value:visible"
        />
      </button>
    );
  return (
    <textarea
      autoFocus
      rows={1}
      aria-label={label}
      defaultValue={value}
      maxLength={title ? 60 : 2000}
      className="block min-h-8 w-full resize-none rounded-md border border-ring px-2 py-1 outline-none [field-sizing:content]"
      onFocus={(e) => e.target.select()}
      onBlur={(e) => {
        const next = e.target.value.trim();
        if (next !== (value ?? "")) save(next);
        setEditing(false);
      }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Escape") {
          e.currentTarget.value = value ?? "";
          e.currentTarget.blur();
        }
        if (e.key === "Enter" && (title || !e.shiftKey)) {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
    />
  );
}

function Picker({
  options,
  value,
  onChange,
  children,
  label,
}: {
  options: readonly string[];
  value?: string;
  onChange: (value: string) => void;
  children: React.ReactNode;
  label: string;
}) {
  return (
    <label className="relative inline-flex rounded-md hover:brightness-95 focus-within:ring-1 focus-within:ring-ring">
      {children}
      <select
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        aria-label={label}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((item) => (
          <option key={item} value={item}>
            {item || "待评级"}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Profile({
  customer: c,
  flash,
  update,
}: {
  customer: Customer;
  flash: string[];
  update: (patch: Partial<Customer>) => void;
}) {
  return (
    <div className="profile mx-auto max-w-[900px]">
      <div className="flex items-center gap-3.5 pt-6 pb-5">
        <CompanyIcon customer={c} size={50} />
        <div className="min-w-0 flex-1">
          <div className="-ml-2">
            <Editable
              label="客户名称"
              title
              value={c.name}
              save={(name) => update({ name, summary: "已更新客户名称" })}
            />
          </div>
          <div className="mt-1 flex flex-wrap gap-2">
            <Picker
              options={[...grades, ""]}
              label="买单度评级"
              value={c.grade}
              onChange={(grade) =>
                update({
                  grade: (grade as Customer["grade"]) || undefined,
                  summary: "已修改买单度评级",
                })
              }
            >
              <GradeBadge grade={c.grade} />
            </Picker>
            <div
              className={cn(
                "inline-flex items-center gap-1 rounded-md",
                flash.includes("stage") && "attribute fresh !flex !p-0",
              )}
            >
              <Picker
                options={stages}
                label="当前阶段"
                value={c.stage}
                onChange={(stage) =>
                  update({
                    stage: stage as Customer["stage"],
                    summary: "阶段更新为" + stage,
                  })
                }
              >
                <StageBadge stage={c.stage} />
              </Picker>
              {flash.includes("stage") && (
                <span className="pill S">
                  <Sparkles size={12} />
                  刚自动归位
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
      {sections.map((section) => (
        <details
          key={section.name}
          open
          className="group/section border-t pb-3"
        >
          <summary className="flex cursor-pointer list-none items-center gap-2 pt-4 pb-2 font-semibold">
            {section.name}
            <ChevronDown
              size={14}
              className="text-subtle transition-transform group-not-open/section:-rotate-90"
            />
          </summary>
          {section.fields.map(([field, label, Icon]) => {
            const fresh = flash.includes(field);
            const editor = (
              <Editable
                label={label}
                value={c[field]}
                save={(v) =>
                  update({ [field]: v, summary: `${label} · ${v || "已清空"}` })
                }
              />
            );
            return (
              <div
                key={field}
                className={cn(
                  "attribute",
                  fresh && "fresh",
                  field === "draft" && "draft",
                )}
              >
                <div className="flex min-h-8 items-center gap-2 text-[13px] text-muted-foreground">
                  <Icon size={15} />
                  {label}
                  {field === "draft" && c.draft && (
                    <div className="ml-auto">
                      <CopyButton value={c.draft} label="复制" />
                    </div>
                  )}
                </div>
                <div className="min-w-0">
                  {editor}
                  {fresh && (
                    <span className="pill S ml-2">
                      <Sparkles size={12} />
                      刚自动归位
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </details>
      ))}
    </div>
  );
}
