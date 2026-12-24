import { Download, Filter, Search } from "lucide-react";
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";
import { stages, type Customer } from "@/lib/types";
import { Button } from "./ui/button";
import { GradeBadge, StageBadge, CompanyIcon } from "./common";

const columns: ColumnDef<Customer>[] = [
  {
    accessorKey: "name",
    header: "客户名称",
    cell: ({ row }) => (
      <span className="flex items-center gap-2 font-medium">
        <CompanyIcon size={22} customer={row.original} />
        {row.original.name}
      </span>
    ),
  },
  {
    accessorKey: "grade",
    header: "买单度评级",
    cell: ({ row }) => <GradeBadge grade={row.original.grade} />,
  },
  {
    accessorKey: "stage",
    header: "当前阶段",
    filterFn: "equalsString",
    cell: ({ row }) => <StageBadge stage={row.original.stage} />,
  },
  { accessorKey: "blocker", header: "核心卡点" },
  { accessorKey: "budget", header: "预算时间" },
  { accessorKey: "summary", header: "最近更新摘要" },
];

function exportCSV(rows: unknown[][]) {
  const csv = rows
    .map((row) =>
      row
        .map((value) => {
          const raw = String(value ?? "");
          const safe = /^\s*[=+@-]/.test(raw) ? "'" + raw : raw;
          return '"' + safe.replaceAll('"', '""') + '"';
        })
        .join(","),
    )
    .join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
  );
  link.download = "客户跟进总表.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function CustomerTable({
  customers,
  select,
}: {
  customers: Customer[];
  select: (id: string) => void;
}) {
  // TanStack Table exposes a mutable table instance.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    columns,
    data: customers,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });
  const rows = table.getRowModel().rows;
  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-2 p-4">
        <label className="flex h-8 items-center gap-1.5 rounded-md border px-2 text-[13px]">
          <Filter size={14} />
          <select
            onChange={(e) =>
              table.getColumn("stage")?.setFilterValue(e.target.value)
            }
            aria-label="按阶段筛选"
          >
            <option value="">全部阶段</option>
            {stages.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label className="flex h-8 min-w-20 flex-1 items-center gap-1.5 rounded-md border px-2">
          <Search size={14} className="shrink-0 text-subtle" />
          <input
            className="w-full min-w-0 text-[13px] outline-none"
            placeholder="搜索客户"
            onChange={(e) =>
              table.getColumn("name")?.setFilterValue(e.target.value)
            }
          />
        </label>
        <Button
          size="sm"
          variant="outline"
          disabled={!rows.length}
          onClick={() =>
            exportCSV([
              columns.map((c) => c.header),
              ...rows.map((r) => r.getVisibleCells().map((c) => c.getValue())),
            ])
          }
        >
          <Download />
          导出 CSV
        </Button>
      </div>
      <div className="overflow-auto border-y">
        <table className="w-full border-separate border-spacing-0 text-left text-[13px]">
          <thead>
            {table.getHeaderGroups().map((h) => (
              <tr key={h.id}>
                {h.headers.map((cell) => (
                  <th key={cell.id}>
                    {flexRender(
                      cell.column.columnDef.header,
                      cell.getContext(),
                    )}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.id}
                onClick={() => select(r.original.id)}
                className="cursor-pointer hover:bg-muted"
              >
                {r.getVisibleCells().map((cell, i) => (
                  <td key={cell.id}>
                    {i === 0 ? (
                      <button className="text-left hover:text-ring">
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext(),
                        )}
                      </button>
                    ) : cell.getValue() ? (
                      flexRender(cell.column.columnDef.cell, cell.getContext())
                    ) : (
                      "—"
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && (
          <p className="p-8 text-center text-muted-foreground">
            未找到符合条件的客户
          </p>
        )}
      </div>
      <span className="p-4 text-xs text-muted-foreground">
        共 {rows.length} 位客户
      </span>
    </div>
  );
}
