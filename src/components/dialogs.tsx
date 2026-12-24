import { useState, useMemo } from "react";
import { CloudUpload, FileText, X } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogFooter,
  DialogHeader,
} from "./ui/dialog";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { documentChunks } from "@/lib/rag";
import { defaults, type Config } from "@/lib/settings";
import { readFile } from "@/lib/files";
import type { Customer, Seller, Workspace } from "@/lib/types";
import { nameTaken } from "@/lib/workspace";
import type { Modal, CustomerAction } from "./navigation";

const fields = {
  MODEL_PRIMARY: "主力文本模型",
  MODEL_VISION_SCREENSHOT: "截图视觉模型",
  MODEL_STT: "语音转写模型",
  MODEL_EMBEDDING: "向量模型",
  AIHUBMIX_BASE_URL: "AiHubMix 接口地址",
  AIHUBMIX_API_KEY: "AiHubMix API Key",
  DEEPSEEK_BASE_URL: "DeepSeek 接口地址",
  DEEPSEEK_API_KEY: "DeepSeek API Key",
  TAVILY_API_KEY: "Tavily API Key",
};
const titles = {
  customer: "新客户摸底",
  library: "我的公司知识库",
  newSeller: "新建公司知识库",
  settings: "模型与 API 设置",
};

export function WorkspaceDialog({
  mode,
  config,
  data,
  seller,
  close,
  save,
}: {
  mode: Exclude<Modal, CustomerAction>;
  config: Config;
  data: Workspace;
  seller: Seller;
  close: () => void;
  save: (patch: Partial<Workspace>) => void;
}) {
  const [files, setFiles] = useState(mode === "library" ? seller.files : []);
  const counts = useMemo(
    () => files.map((f) => documentChunks(f).length),
    [files],
  );
  const [busy, setBusy] = useState(false);
  const isLibrary = mode === "library" || mode === "newSeller";
  const source = mode === "library" ? seller : undefined;
  async function addFiles(selection: FileList) {
    const batch = Array.from(selection);
    if (!batch.length || busy) return;
    if (batch.some((f) => !/[.](md|txt|pdf|docx)$/i.test(f.name)))
      return toast.error("请选择 MD、TXT、PDF 或 DOCX 文件");
    if (batch.reduce((n, f) => n + f.size, 0) > 3 * 1024 ** 2)
      return toast.error("每次最多上传 3 MB，请选择较小的文档");
    setBusy(true);
    try {
      const incoming = await Promise.all(
        batch.map(async (f) => ({ name: f.name, url: await readFile(f) })),
      );
      setFiles((prev) => [...prev, ...incoming]);
    } catch {
      toast.error("文件读取失败，请重新选择");
    } finally {
      setBusy(false);
    }
  }
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values = Object.fromEntries(
      [...new FormData(e.currentTarget)].map(([k, v]) => [k, String(v).trim()]),
    );
    if (mode === "settings") {
      if (Object.entries(values).some(([k, v]) => !k.endsWith("_KEY") && !v))
        return toast.error("请填写模型 ID 和接口地址");
      for (const k of ["AIHUBMIX_BASE_URL", "DEEPSEEK_BASE_URL"]) {
        values[k] = values[k].replace(/\/+$/, "");
        if (
          values[k] !== config.defaults[k].replace(/\/+$/, "") &&
          !(
            values[k] === defaults[k] &&
            values[k.replace("BASE_URL", "API_KEY")]
          )
        )
          return toast.error("自定义接口地址须先在服务端 .env.local 配置");
      }
      save({ settings: { ...values, configured: "yes" } });
    } else if (!values.name) return toast.error("请输入名称");
    else if (mode === "customer") {
      if (nameTaken(data, values.name))
        return toast.error("客户已存在，请从列表中选择");
      const id = crypto.randomUUID();
      save({
        customerId: id,
        customers: [
          {
            id,
            sellerId: seller.id,
            name: values.name,
            stage: "待拜访",
            summary: "新建客户，待摸底",
            messages: [],
          },
          ...data.customers,
        ],
      });
    } else {
      if (!values.product || !values.price || !values.audience)
        return toast.error("请补全业务名片");
      if (
        data.sellers.some((s) => s.name === values.name && s.id !== source?.id)
      )
        return toast.error("知识库名称已存在");
      const item = {
        id: source?.id ?? crypto.randomUUID(),
        name: values.name,
        product: values.product,
        price: values.price,
        audience: values.audience,
        files,
        cases: source?.cases ?? [],
      };
      save({
        sellerId: item.id,
        sellers: source
          ? data.sellers.map((s) => (s.id === source.id ? item : s))
          : [...data.sellers, item],
      });
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(value) => {
        if (!value) close();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto shadow-md">
        <DialogHeader>
          <DialogTitle>{titles[mode]}</DialogTitle>
          <DialogDescription>
            {mode === "settings"
              ? "留空时使用服务端密钥。填写的 Key 将以明文保存在本机浏览器。启用网关后，对话、截图、语音及向量检索所需资料会发送到对应服务。"
              : isLibrary
                ? "MD 和 TXT 自动切片，首次查询时按需向量化。PDF 和 DOCX 仅本地保存。"
                : `在「${seller.name}」下建立独立的对话和客户档案。`}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid min-w-0 gap-4">
          {mode === "settings" ? (
            Object.entries(fields).map(([k, label]) => (
              <label key={k}>
                {label}
                {k === "MODEL_VISION_SCREENSHOT" && config.visionPinned && (
                  <span className="ml-2 text-xs text-muted-foreground">
                    由服务端配置
                  </span>
                )}
                <Input
                  className="mt-1.5"
                  name={k}
                  readOnly={
                    k === "MODEL_VISION_SCREENSHOT" && config.visionPinned
                  }
                  type={
                    k.endsWith("_KEY")
                      ? "password"
                      : k.endsWith("_URL")
                        ? "url"
                        : "text"
                  }
                  autoComplete="off"
                  defaultValue={data.settings[k]}
                  required={!k.endsWith("_KEY")}
                  placeholder={
                    (k === "AIHUBMIX_API_KEY" && config.hub) ||
                    (k === "DEEPSEEK_API_KEY" && config.deepseek) ||
                    (k === "TAVILY_API_KEY" && config.tavily)
                      ? "已在服务端配置"
                      : "可选"
                  }
                />
              </label>
            ))
          ) : (
            <label>
              {isLibrary ? "知识库名称" : "客户名称"}
              <Input
                name="name"
                className="mt-1.5"
                placeholder={isLibrary ? "公司或产品名" : "输入公司名称"}
                maxLength={60}
                defaultValue={source?.name}
                required
              />
            </label>
          )}
          {isLibrary && (
            <>
              {(["product", "price", "audience"] as const).map((key, i) => (
                <label key={key}>
                  {["产品与服务", "客单价与档位", "目标客户与常见竞品"][i]}
                  <textarea
                    className="mt-1.5 block w-full rounded-md border px-3 py-2 leading-relaxed focus:border-ring"
                    name={key}
                    rows={2}
                    required
                    defaultValue={source?.[key]}
                  />
                </label>
              ))}
              {source?.cases.length ? (
                <details>
                  <summary className="cursor-pointer font-medium">
                    成交案例 · {source.cases.length} 个样例
                  </summary>
                  {source.cases.map((c) => (
                    <p
                      key={c}
                      className="mt-2 rounded-md bg-muted p-3 leading-relaxed"
                    >
                      {c}
                    </p>
                  ))}
                </details>
              ) : null}
              <label
                className="flex cursor-pointer flex-col items-center gap-1.5 rounded-lg border border-dashed border-input p-4 text-sm hover:bg-muted"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  void addFiles(e.dataTransfer.files);
                }}
              >
                <CloudUpload size={20} />
                {busy ? "正在读取…" : "点击或拖拽上传产品资料"}
                <span className="text-xs text-muted-foreground">
                  MD、TXT、PDF、DOCX · 每次最多 3 MB
                </span>
                <input
                  type="file"
                  multiple
                  className="sr-only"
                  accept=".md,.txt,.pdf,.docx"
                  disabled={busy}
                  onChange={(e) => {
                    if (e.target.files) void addFiles(e.target.files);
                    e.target.value = "";
                  }}
                />
              </label>
              {files.map((f, i) => (
                <div className="flex min-w-0 items-center gap-2" key={i}>
                  <FileText size={16} />
                  <a
                    className="flex-1 truncate hover:underline"
                    href={f.url}
                    download={f.name}
                  >
                    {f.name}
                  </a>
                  <span className="text-xs text-muted-foreground">
                    {/\.(md|txt)$/i.test(f.name)
                      ? counts[i]
                        ? counts[i] + " 个切片"
                        : "无有效文本"
                      : "仅存档"}
                  </span>
                  <button
                    className="icon-btn"
                    type="button"
                    title="移除文件"
                    onClick={() => setFiles(files.filter((_, n) => i !== n))}
                  >
                    <X size={15} />
                  </button>
                </div>
              ))}
            </>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close}>
              取消
            </Button>
            <Button disabled={busy}>
              {mode === "customer" ? "创建客户" : "保存"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function CustomerActionDialog({
  action,
  customer,
  close,
  rename,
  remove,
}: {
  action: CustomerAction["action"];
  customer: Customer;
  close: () => void;
  rename: (name: string) => void;
  remove: () => void;
}) {
  const deleting = action === "delete";
  return (
    <Dialog
      open
      onOpenChange={(shown) => {
        if (!shown) close();
      }}
    >
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{deleting ? "删除客户？" : "重命名客户"}</DialogTitle>
          <DialogDescription className="break-all">
            {deleting
              ? `将永久删除「${customer.name}」的客户档案和对话记录，此操作无法撤销。`
              : "修改名称会同步更新客户列表、档案和总表。"}
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (deleting) remove();
            else
              rename(String(new FormData(e.currentTarget).get("name")).trim());
          }}
        >
          {!deleting && (
            <label>
              客户名称
              <Input
                className="mt-1.5"
                name="name"
                defaultValue={customer.name}
                maxLength={60}
                required
                onFocus={(e) => e.target.select()}
              />
            </label>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close}>
              取消
            </Button>
            <Button
              type="submit"
              variant={deleting ? "destructive" : "default"}
            >
              {deleting ? "确认删除" : "保存"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
