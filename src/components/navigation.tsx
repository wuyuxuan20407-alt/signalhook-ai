import { useState } from "react";
import {
  Layers,
  ChevronsUpDown,
  CloudUpload,
  Plus,
  Settings2,
  PanelLeftClose,
  Search,
  Check,
  BookOpen,
  CloudCheck,
  CloudOff,
  Ellipsis,
  Pencil,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import type { Seller, Workspace } from "@/lib/types";
import { Mark, CompanyIcon, GradeBadge } from "./common";
import { cn } from "@/lib/utils";

export type CustomerAction = { action: "rename" | "delete"; id: string };
export type Modal =
  "settings" | "customer" | "library" | "newSeller" | CustomerAction;

export function Navigation({
  data,
  seller,
  select,
  changeSeller,
  open,
  close,
  saved,
}: {
  data: Pick<Workspace, "sellers" | "customers" | "customerId">;
  seller: Seller;
  select: (id: string) => void;
  changeSeller: (id: string) => void;
  open: (modal: Modal) => void;
  close: () => void;
  saved: boolean;
}) {
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState(false);
  const [menuId, setMenuId] = useState<string>();
  return (
    <nav className="flex h-full w-[220px] shrink-0 flex-col border-r bg-muted">
      <header className="bar gap-2 px-4">
        <Mark />
        <span className="text-[17px] font-semibold tracking-[-.6px]">
          SignalHook AI
        </span>
        <button className="icon-btn ml-auto" title="收起导航" onClick={close}>
          <PanelLeftClose size={17} />
        </button>
      </header>
      <div className="px-3 pt-5">
        <DropdownMenu>
          <DropdownMenuTrigger className="flex w-full items-center gap-2.5 rounded-lg border bg-white p-2.5 text-left shadow-xs hover:border-input">
            <span className="grid size-8 shrink-0 place-items-center rounded-md bg-[#eff5ff] text-blue-600">
              <Layers size={18} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-xs text-muted-foreground">
                我的公司知识库
              </span>
              <strong className="mt-0.5 block truncate text-sm">
                {seller.name}
              </strong>
            </span>
            <ChevronsUpDown size={15} className="text-muted-foreground" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-52">
            {data.sellers.map((s) => (
              <DropdownMenuItem key={s.id} onSelect={() => changeSeller(s.id)}>
                <Layers />
                <span className="truncate">{s.name}</span>
                {s.id === seller.id && <Check className="ml-auto" />}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => open("library")}>
              <BookOpen />
              管理当前知识库
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => open("newSeller")}>
              <Plus />
              新建公司知识库
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <button
          className="my-2 flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-[#475467] hover:bg-accent"
          onClick={() => open("library")}
        >
          <CloudUpload size={17} />
          上传产品资料
        </button>
        <div className="flex items-center gap-2 border-t px-1 pt-4 pb-2 text-[13px] font-medium text-muted-foreground">
          跟进客户
          <span className="text-xs text-subtle">{data.customers.length}</span>
          <button
            className="icon-btn ml-auto"
            title={search ? "关闭搜索" : "搜索客户"}
            onClick={() => {
              setSearch(!search);
              setQuery("");
            }}
          >
            {search ? <X size={15} /> : <Search size={15} />}
          </button>
        </div>
        {search && (
          <input
            autoFocus
            className="mb-2 w-full rounded-md border bg-white px-2 py-1.5"
            placeholder="搜索客户"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        )}
        <Button
          className="mb-3 w-full"
          variant="outline"
          onClick={() => open("customer")}
        >
          <Plus />
          新客户摸底
        </Button>
      </div>
      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2.5">
        {data.customers
          .filter((c) =>
            c.name.toLowerCase().includes(query.trim().toLowerCase()),
          )
          .map((c) => (
            <div
              key={c.id}
              onContextMenu={(event) => {
                event.preventDefault();
                setMenuId(c.id);
              }}
              className={cn(
                "group relative flex items-center rounded-lg border",
                data.customerId === c.id
                  ? "bg-white shadow-xs"
                  : "border-transparent hover:bg-accent",
              )}
            >
              <button
                onClick={() => select(c.id)}
                aria-current={data.customerId === c.id}
                className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg p-2.5 text-left"
              >
                <CompanyIcon customer={c} />
                <span className="min-w-0 flex-1">
                  <strong className="block truncate font-medium">
                    {c.name}
                  </strong>
                  <span className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <i
                      className={cn(
                        "size-1.5 rounded-full",
                        c.stage === "待破局"
                          ? "bg-orange-400"
                          : c.stage === "待复盘"
                            ? "bg-amber-400"
                            : c.stage === "待拜访"
                              ? "bg-blue-500"
                              : "bg-blue-600",
                      )}
                    />
                    {c.stage}
                  </span>
                </span>
                <span
                  className={cn(
                    "grid w-6 place-items-center group-hover:invisible group-focus-within:invisible pointer-coarse:invisible",
                    menuId === c.id && "invisible",
                  )}
                >
                  <GradeBadge grade={c.grade} small />
                </span>
              </button>
              <DropdownMenu
                open={menuId === c.id}
                onOpenChange={(shown) => setMenuId(shown ? c.id : undefined)}
              >
                <DropdownMenuTrigger
                  aria-label={c.name + "的更多操作"}
                  className="icon-btn absolute right-2 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 data-[state=open]:opacity-100 pointer-coarse:opacity-100 hover:bg-black/5"
                >
                  <Ellipsis size={16} />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-36">
                  <DropdownMenuItem
                    onSelect={() => open({ action: "rename", id: c.id })}
                  >
                    <Pencil />
                    重命名
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={() => open({ action: "delete", id: c.id })}
                  >
                    <Trash2 />
                    删除客户
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          ))}
        <p className="hidden p-3 text-center text-muted-foreground only:block">
          未找到客户
        </p>
      </div>
      <div className="m-3 border-t pt-2">
        <button
          onClick={() => open("settings")}
          className="flex w-full items-center gap-2.5 rounded-md p-2 hover:bg-accent"
        >
          <Settings2 size={17} />
          模型与 API 设置
        </button>
        <div className="flex items-center gap-2 p-2 text-xs text-muted-foreground">
          {saved ? (
            <>
              <CloudCheck size={15} />
              已保存至本地
            </>
          ) : (
            <>
              <CloudOff size={15} />
              未保存，请检查存储空间
            </>
          )}
        </div>
      </div>
    </nav>
  );
}
