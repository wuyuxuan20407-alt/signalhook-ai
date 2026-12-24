import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  ArrowUp,
  Globe,
  ChevronDown,
  Compass,
  Database,
  ImagePlus,
  MessageCircle,
  MessagesSquare,
  PanelLeftOpen,
  PanelRightOpen,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type { Customer, Message } from "@/lib/types";
import { exampleFor } from "@/data/seeds";
import { readFile } from "@/lib/files";
import { capabilities, type Settings, type Config } from "@/lib/settings";
import { findWebsite } from "@/lib/research";
import { cn } from "@/lib/utils";
import { CopyButton, Mark, CompanyIcon } from "./common";
import { VoiceButton } from "./voice";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  DropdownMenuItem,
} from "./ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "./ui/dialog";

export type Draft = { text: string; images: string[] };

function Pictures({
  images,
  remove,
}: {
  images: string[];
  remove?: (idx: number) => void;
}) {
  const [url, setUrl] = useState("");
  return (
    <div className="flex flex-wrap gap-2">
      {images.map((img, i) => (
        <div key={i} className="relative">
          <button className="block" onClick={() => setUrl(img)}>
            {/* The image is a browser-local data URL. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              className={cn(
                "rounded-md border object-cover",
                remove ? "size-14" : "h-28 max-w-full",
              )}
              alt={`截图 ${i + 1}`}
              src={img}
            />
          </button>
          {remove && (
            <button
              className="absolute -top-1 -right-1 rounded-full border bg-white p-0.5"
              title="移除截图"
              onClick={() => remove(i)}
            >
              <X size={12} />
            </button>
          )}
        </div>
      ))}
      <Dialog open={!!url} onOpenChange={() => setUrl("")}>
        <DialogContent className="sm:max-w-3xl">
          <DialogTitle>截图预览</DialogTitle>
          <DialogDescription className="sr-only">
            查看本地上传的截图
          </DialogDescription>
          {url && (
            // eslint-disable-next-line @next/next/no-img-element -- Local preview never leaves the browser.
            <img
              src={url}
              alt="截图大图"
              className="mx-auto max-h-[75dvh] object-contain"
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Reply({
  message: m,
  live = false,
}: {
  message: Message;
  live?: boolean;
}) {
  return (
    <article className="reply">
      <div className="flex items-center gap-2">
        <Mark size={24} />
        <strong className="tracking-tight">SignalHook AI</strong>
        <time className="ml-1 text-xs text-subtle">{m.time}</time>
      </div>
      <div className="mt-3 mb-3.5 flex flex-wrap gap-2 text-xs">
        <span className="trace bg-[#eff6ff] text-[#175cd3]">
          <Compass size={13} />
          {m.intent}
        </span>
        <span className="trace bg-muted text-muted-foreground">
          <Database size={13} />
          {m.trace}
        </span>
      </div>
      <div className={cn("answer", live && "typing")}>
        {m.sources ? (
          <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
            {m.text}
          </p>
        ) : (
          m.text.split("\n").map((line, i) => {
            const [key, desc] = line.split("｜");
            if (desc)
              return (
                <p key={i} className="step">
                  <strong>{key}</strong>，{desc}
                </p>
              );
            if (line === "可以分两步跟进")
              return (
                <strong className="mb-1 block" key={i}>
                  {line}
                </strong>
              );
            return line ? (
              <p key={i}>{line}</p>
            ) : (
              <div key={i} className="h-3" />
            );
          })
        )}
      </div>
      {!live &&
        m.copies?.map(({ label, text }) => (
          <div key={label} className="mt-3 rounded-[10px] border px-4 py-3">
            <div className="mb-1.5 flex items-center gap-2 text-[13px] font-medium">
              <MessageCircle size={16} className="text-[#475467]" />
              {label}
              <span className="ml-auto">
                <CopyButton value={text} label="复制" />
              </span>
            </div>
            <p className="leading-[1.8] text-[#344054]">{text}</p>
          </div>
        ))}
      {!live && !!m.sources?.length && (
        <details className="mt-3 rounded-lg border px-3 py-2 text-[13px]">
          <summary className="text-muted-foreground">
            查看检索原文 · {m.sources.length} 条
          </summary>
          {m.sources.map((item, i) => (
            <div
              key={i}
              className="mt-2 border-t pt-2 [overflow-wrap:anywhere]"
            >
              {item.url ? (
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-ring hover:underline"
                >
                  {item.source} ↗
                </a>
              ) : (
                <strong>{item.source}</strong>
              )}
              <p className="mt-1 max-h-52 overflow-y-auto whitespace-pre-wrap text-muted-foreground">
                {item.text}
              </p>
            </div>
          ))}
        </details>
      )}
      {!live && m.suggestion && (
        <div className="mt-4 rounded-[10px] border px-4 py-3">
          <div className="mb-1.5 flex items-center gap-2 text-[13px] font-medium">
            <MessageCircle size={16} className="text-[#475467]" />
            微信跟进话术
            <span className="ml-auto">
              <CopyButton value={m.suggestion} label="复制" />
            </span>
          </div>
          <p className="leading-[1.8] text-[#344054]">{m.suggestion}</p>
        </div>
      )}
      {!live && (
        <div className="mt-2 -ml-1">
          <CopyButton
            value={[
              m.text,
              ...(m.copies ?? []).map((c) => c.label + "\n" + c.text),
              m.suggestion,
            ]
              .filter(Boolean)
              .join("\n\n")
              .replaceAll("｜", "，")}
          />
        </div>
      )}
    </article>
  );
}

type ChatProps = {
  customer: Customer;
  customers: Customer[];
  select: (id: string) => void;
  showNav?: () => void;
  showCanvas?: () => void;
  draft: Draft;
  edit: (patch: Partial<Draft>) => void;
  settings: Settings;
  config: Config;
  pending?: Message;
  appendSpeech: (text: string) => void;
  submit: (search: boolean) => boolean;
};
export function Chat({
  customer: c,
  customers,
  select,
  showNav,
  showCanvas,
  draft,
  edit,
  submit,
  settings,
  config,
  pending,
  appendSpeech,
}: ChatProps) {
  const input = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLDivElement>(null);

  const [reading, setReading] = useState(false);
  const sample = exampleFor(c);
  const [searchChoice, setSearch] = useState<boolean>();
  const availability = capabilities(settings, config);
  const search =
    availability.tavily && (searchChoice ?? draft.text.trim() === c.name);
  const website = findWebsite(draft.text);
  const isSample =
    draft.text.trim() === sample && !draft.images.length && !search;
  const vision = !!draft.images.length;
  const active = vision ? availability.hub : availability.text;
  const model = vision
    ? settings.MODEL_VISION_SCREENSHOT
    : settings.MODEL_PRIMARY;
  const canSend =
    !!(draft.images.length || draft.text.trim()) && !reading && !pending;

  useEffect(() => {
    const area = log.current!;
    area.scrollTop = area.scrollHeight;
    let pinned = true;
    function trackPosition() {
      pinned = area.scrollHeight - area.clientHeight - area.scrollTop < 50;
    }
    area.addEventListener("scroll", trackPosition);
    const observer = new ResizeObserver(() => {
      if (pinned) area.scrollTop = area.scrollHeight;
    });
    observer.observe(area.firstElementChild!);
    return () => {
      observer.disconnect();
      area.removeEventListener("scroll", trackPosition);
    };
  }, [c.messages.length]);
  async function addImages(files: File[]) {
    if (!files.length || reading) return;
    if (files.some((f) => !/^image\/(png|jpeg|webp|gif)$/i.test(f.type)))
      return toast.error("请选择 PNG、JPEG、WebP 或 GIF 图片");
    if (files.length + draft.images.length > 4)
      return toast.error("每条消息最多 4 张截图");
    if (files.reduce((n, f) => n + f.size, 0) > 3 * 1024 ** 2)
      return toast.error("每次最多上传 3 MB 的截图");
    setReading(true);
    try {
      edit({
        images: [...draft.images, ...(await Promise.all(files.map(readFile)))],
      });
    } catch {
      toast.error("截图读取失败");
    } finally {
      setReading(false);
    }
  }
  const onPaste = useEffectEvent((event: ClipboardEvent) => {
    if (!event.clipboardData?.files.length || event.defaultPrevented) return;
    const target = event.target;
    if (
      target instanceof Element &&
      target !== input.current &&
      target.closest('input,textarea,[contenteditable],[role="dialog"]')
    )
      return;
    event.preventDefault();
    void addImages(Array.from(event.clipboardData.files));
  });
  useEffect(() => {
    const paste = (event: ClipboardEvent) => onPaste(event);
    document.addEventListener("paste", paste);
    return () => document.removeEventListener("paste", paste);
  }, []);
  function send() {
    if (canSend && submit(search || !!website)) {
      setSearch(undefined);
    }
  }
  return (
    <main className="chat flex h-full min-w-0 flex-col">
      <header className="bar gap-2 px-5">
        {showNav && (
          <button className="icon-btn" title="打开导航" onClick={showNav}>
            <PanelLeftOpen size={17} />
          </button>
        )}
        <MessagesSquare size={18} className="shrink-0 text-muted-foreground" />
        <DropdownMenu>
          <DropdownMenuTrigger className="flex min-w-0 items-center gap-2 font-semibold">
            <span className="truncate">{c.name}</span>
            <ChevronDown size={15} className="shrink-0 text-muted-foreground" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {customers.map((item) => (
              <DropdownMenuItem key={item.id} onSelect={() => select(item.id)}>
                <CompanyIcon customer={item} size={18} />
                {item.name}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <span
          title={active ? model : "未设置可用密钥，使用本地检索"}
          className="ml-auto flex max-w-[45%] items-center gap-2 text-xs text-muted-foreground"
        >
          <i
            className={cn(
              "size-1.5 shrink-0 rounded-full",
              active ? "bg-[#2563eb]" : "bg-subtle",
            )}
          />
          <span className="truncate">{active ? model : "本地检索"}</span>
        </span>
        {showCanvas && (
          <button
            className="icon-btn"
            title="查看客户画布"
            onClick={showCanvas}
          >
            <PanelRightOpen size={18} />
          </button>
        )}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto" ref={log} role="log">
        <div className="chat-inner space-y-6 py-6">
          {c.messages.length === 0 ? (
            <div className="mt-20 space-y-3 text-center">
              <div className="flex justify-center">
                <Mark size={36} />
              </div>
              <h2 className="text-lg font-semibold">开始摸底{c.name}</h2>
              <p className="text-muted-foreground">
                贴上客户线索、聊天截图，或试试示例复盘。
              </p>
            </div>
          ) : null}
          {c.messages.map((m, i) =>
            m.role === "user" ? (
              <div
                key={i}
                className="ml-auto w-fit max-w-[88%] rounded-xl rounded-tr-sm bg-[#f4f5f7] px-4 py-3 leading-[1.8] [overflow-wrap:anywhere]"
              >
                {!!m.images?.length && <Pictures images={m.images} />}
                <p className="whitespace-pre-wrap">{m.text}</p>
              </div>
            ) : (
              <Reply key={i} message={m} />
            ),
          )}
          {pending && <Reply key="pending" message={pending} live />}
        </div>
      </div>
      <div className="chat-inner w-full pt-2 pb-4">
        <div className="mb-2.5 flex flex-wrap items-center gap-2">
          <button
            className="inline-flex items-center gap-1.5 rounded-lg border bg-white px-2.5 py-1.5 text-xs text-[#475467] shadow-xs hover:border-input hover:bg-muted"
            onClick={() => {
              setSearch(undefined);
              edit({ text: sample });
              input.current?.focus();
            }}
          >
            <Sparkles size={14} className="text-ring" />
            一键填入示例复盘
          </button>
          {website ? (
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              <Globe size={13} />
              读取官网
            </span>
          ) : (
            availability.tavily && (
              <button
                title={"发送时用 Tavily 搜索" + c.name}
                aria-pressed={search}
                onClick={() => setSearch(!search)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs",
                  search ? "bg-blue-50 text-ring" : "text-muted-foreground",
                )}
              >
                <Globe size={14} />
                {search ? "已选企业搜索" : "查企业"}
              </button>
            )
          )}
          {isSample && (
            <span className="text-xs text-muted-foreground">
              发送后按本次口述归档
            </span>
          )}
        </div>
        <div
          className="composer"
          onDrop={(e) => {
            if (e.dataTransfer.files.length) {
              e.preventDefault();
              void addImages(Array.from(e.dataTransfer.files));
            }
          }}
          onDragOver={(e) => e.preventDefault()}
        >
          {!!draft.images.length && (
            <Pictures
              images={draft.images}
              remove={(idx) =>
                edit({ images: draft.images.filter((_, i) => i !== idx) })
              }
            />
          )}
          <textarea
            maxLength={24000}
            aria-label="输入消息"
            ref={input}
            rows={2}
            placeholder="输入客户信息、粘贴聊天截图，或直接语音复盘…"
            value={draft.text}
            onChange={(e) => edit({ text: e.target.value })}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.nativeEvent.isComposing &&
                !e.shiftKey &&
                e.keyCode !== 229
              ) {
                e.preventDefault();
                send();
              }
            }}
          />
          <div className="flex flex-wrap items-center gap-1">
            <VoiceButton
              settings={settings}
              enabled={availability.hub}
              onText={appendSpeech}
            />
            <input
              type="file"
              aria-label="上传截图"
              ref={picker}
              hidden
              multiple
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={(e) => {
                void addImages(Array.from(e.target.files ?? []));
                e.target.value = "";
              }}
            />
            <button
              className="tool"
              disabled={reading}
              onClick={() => picker.current?.click()}
            >
              <ImagePlus size={17} />
              {reading ? "读取中" : "传截图"}
            </button>
            <button
              title="发送"
              className="ml-auto grid size-8 place-items-center rounded-lg bg-primary text-white enabled:hover:bg-[#1d2939] disabled:cursor-default"
              disabled={!canSend}
              onClick={send}
            >
              <ArrowUp size={19} strokeWidth={2.2} />
            </button>
          </div>
        </div>
        <div className="mt-2.5 text-center text-[11px] text-subtle">
          Enter 发送　 Shift + Enter 换行
        </div>
      </div>
    </main>
  );
}
