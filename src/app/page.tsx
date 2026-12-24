"use client";

import { useEffect, useLayoutEffect, useState, useRef, useMemo } from "react";
import { Group, Panel, Separator } from "react-resizable-panels";
import {
  ContactRound,
  Table2,
  Maximize2,
  Minimize2,
  ArrowLeft,
  PanelLeftOpen,
  Plus,
} from "lucide-react";
import { toast } from "sonner";
import { applyDebrief } from "@/lib/skills/debrief_extract_skill";
import { initialWorkspace } from "@/data/seeds";
import type { Workspace, Customer, Message } from "@/lib/types";
import { Navigation, type Modal } from "@/components/navigation";
import { CustomerActionDialog, WorkspaceDialog } from "@/components/dialogs";
import { Button } from "@/components/ui/button";
import {
  companyCustomers,
  migrateWorkspace,
  nameTaken,
  selectCompanyCustomer,
} from "@/lib/workspace";
import { Profile } from "@/components/profile";
import { CustomerTable } from "@/components/customer-table";
import { Chat, type Draft } from "@/components/chat";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";

import { defaults, localConfig, type Config } from "@/lib/settings";
import { libraryChunks, clearVectors } from "@/lib/rag";
import { answer } from "@/lib/conversation";

const storageKey = "signalhook.workspace.v1";
function loadWorkspace(): Workspace {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const data = JSON.parse(raw) as Workspace;
      const migrated = migrateWorkspace(data);
      if (
        migrated.customerId !== data.customerId ||
        migrated.sellerId !== data.sellerId ||
        migrated.customers.some((c, i) => c !== data.customers[i])
      ) {
        try {
          localStorage.setItem(storageKey, JSON.stringify(migrated));
        } catch {
          toast.error("无法保存客户归属，请检查本地存储空间");
        }
      }
      return migrated;
    }
  } catch {
    toast.error("无法读取本地记录，使用演示数据");
  }
  return initialWorkspace;
}

export default function Home() {
  const [workspace, setWorkspace] = useState<Workspace>();
  useEffect(() => {
    const id = requestAnimationFrame(() => setWorkspace(loadWorkspace()));
    return () => cancelAnimationFrame(id);
  }, []);
  return workspace ? <Workbench initial={workspace} /> : null;
}

function Workbench({ initial }: { initial: Workspace }) {
  const [data, setData] = useState(initial);
  const latest = useRef(data);
  const [config, setConfig] = useState<Config>(localConfig);
  const [pending, setPending] = useState<Record<string, Message | undefined>>(
    {},
  );
  useEffect(() => {
    const ctrl = new AbortController();
    fetch("/api/config", { signal: ctrl.signal, cache: "no-store" })
      .then((r) => r.json())
      .then((server: Config) => {
        if (!server.defaults || ctrl.signal.aborted) return;
        setConfig(server);
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, []);
  const settings = { ...config.defaults, ...data.settings };
  if (config.visionPinned)
    settings.MODEL_VISION_SCREENSHOT = config.defaults.MODEL_VISION_SCREENSHOT;
  if (!data.settings.configured) {
    for (const key in defaults) {
      if (settings[key] === defaults[key]) settings[key] = config.defaults[key];
    }
  }
  const [saved, setSaved] = useState(true);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [modal, setModal] = useState<Modal>();
  const [tab, setTab] = useState("profile");
  const [expanded, setExpanded] = useState(false);
  const [narrow, setNarrow] = useState(() => window.innerWidth < 950);
  const [collapsed, setCollapsed] = useState(() => window.innerWidth < 1050);
  const [revision, setRevision] = useState(0);
  const [flash, setFlash] = useState<{ id: string; fields: string[] }>();
  const customers = useMemo(() => companyCustomers(data), [data]);
  const customer = customers.find((c) => c.id === data.customerId);
  const target =
    typeof modal === "object"
      ? customers.find((c) => c.id === modal.id)
      : undefined;
  const seller = data.sellers.find((s) => s.id === data.sellerId)!;
  const chunks = useMemo(() => libraryChunks(seller), [seller]);
  const draft = drafts[data.customerId] ?? { text: "", images: [] };
  const profilePane = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (profilePane.current) profilePane.current.scrollTop = 0;
  }, [data.customerId]);

  useEffect(() => {
    const mobile = matchMedia("(max-width: 949px)");
    const compact = matchMedia("(max-width: 1049px)");
    function resize() {
      setNarrow(mobile.matches);
      setCollapsed(compact.matches);
      setExpanded(false);
    }
    mobile.addEventListener("change", resize);
    compact.addEventListener("change", resize);
    return () => {
      mobile.removeEventListener("change", resize);
      compact.removeEventListener("change", resize);
    };
  }, []);
  useEffect(() => {
    if (!flash) return;
    const timer = setTimeout(() => setFlash(undefined), 6500);
    return () => clearTimeout(timer);
  }, [flash]);
  function commit(patch: Partial<Workspace>) {
    const next = selectCompanyCustomer({ ...latest.current, ...patch });
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setSaved(true);
      latest.current = next;
      setData(next);
      return true;
    } catch {
      setSaved(false);
      toast.error(
        "本地保存失败，未应用此次更改。请移除大文件或检查浏览器存储权限。",
      );
      return false;
    }
  }
  function showProfile() {
    setTab("profile");
    setExpanded(false);
    if (narrow) setCollapsed(true);
  }
  function select(id: string) {
    if (customers.some((c) => c.id === id) && commit({ customerId: id }))
      showProfile();
  }
  function update(patch: Partial<Customer>, id = customer?.id) {
    if (!id || !customers.some((c) => c.id === id)) return false;
    if ("name" in patch && (!patch.name || nameTaken(data, patch.name, id))) {
      toast.error("请填写不重复的客户名称");
      return false;
    }
    return commit({
      customers: latest.current.customers.map((c) =>
        c.id === id ? { ...c, ...patch } : c,
      ),
    });
  }
  function removeCustomer(id: string) {
    if (
      !commit({
        customers: latest.current.customers.filter((c) => c.id !== id),
      })
    )
      return;
    setDrafts((prev) => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
    setModal(undefined);
    toast.success("已删除客户");
  }
  function edit(patch: Partial<Draft>) {
    if (!customer) return;
    setDrafts((prev) => ({
      ...prev,
      [customer.id]: {
        ...(prev[customer.id] ?? { text: "", images: [] }),
        ...patch,
      },
    }));
  }
  function submit(search: boolean) {
    if (!customer || pending[customer.id]) return false;
    const time = new Date().toLocaleTimeString("zh-CN", {
      hour: "2-digit",
      minute: "2-digit",
    });
    const message: Message = {
      role: "user",
      time,
      text: draft.text.trim(),
      images: draft.images,
    };
    if (!update({ messages: [...customer.messages, message] })) return false;
    edit({ text: "", images: [] });
    const progress = (reply?: Message) =>
      setPending((prev) => ({ ...prev, [customer.id]: reply }));
    progress({
      role: "assistant",
      time,
      intent: "识别意图",
      trace: seller.name,
      text: "正在判断本次沟通场景…",
    });
    void answer({
      customer,
      seller,
      chunks,
      settings,
      config,
      message,
      search,
      progress,
    })
      .catch((): Message => ({
        role: "assistant",
        time,
        intent: "本地检索",
        trace: "检索中断",
        text: "无法读取资料，请检查网络和文档格式后重试。",
      }))
      .then((reply) => {
        const state = latest.current;
        const active = state.customers.find((c) => c.id === customer.id);
        if (!active) return;
        const {
          customer: updated,
          fields,
          reply: final,
        } = reply.debrief
          ? applyDebrief(
              customer,
              active,
              message.text,
              reply.debrief,
              reply,
              state.customers
                .filter(
                  (c) =>
                    c.sellerId === customer.sellerId && c.id !== customer.id,
                )
                .map((c) => c.name),
            )
          : { customer: active, fields: [], reply };
        const customers = state.customers.map((c) =>
          c.id === active.id
            ? { ...updated, messages: [...active.messages, final] }
            : c,
        );
        if (
          commit({ customers }) &&
          fields.length &&
          state.customerId === active.id
        ) {
          setFlash({ id: active.id, fields });
          setRevision((n) => n + 1);
          setTab("profile");
          if (narrow) setExpanded(true);
        }
      })
      .finally(() => progress(undefined));
    return true;
  }
  const chat = customer ? (
    <Chat
      key={customer.id}
      customer={customer}
      customers={customers}
      select={select}
      settings={settings}
      config={config}
      pending={pending[customer.id]}
      appendSpeech={(text) =>
        setDrafts((prev) => {
          const old = prev[customer.id] ?? { text: "", images: [] };
          return {
            ...prev,
            [customer.id]: {
              ...old,
              text: [old.text, text].filter(Boolean).join("\n"),
            },
          };
        })
      }
      draft={draft}
      submit={submit}
      edit={edit}
      showNav={collapsed ? () => setCollapsed(false) : undefined}
      showCanvas={narrow ? () => setExpanded(true) : undefined}
    />
  ) : (
    <main className="flex h-full flex-col">
      <header className="bar gap-2 px-5">
        {collapsed && (
          <button
            className="icon-btn"
            title="打开导航"
            onClick={() => setCollapsed(false)}
          >
            <PanelLeftOpen size={17} />
          </button>
        )}
        <strong className="truncate">{seller.name}</strong>
      </header>
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        <ContactRound className="text-subtle" size={26} />
        <p className="font-medium">当前公司还没有客户</p>
        <Button variant="outline" onClick={() => setModal("customer")}>
          <Plus />
          新客户摸底
        </Button>
      </div>
    </main>
  );
  const canvas = (
    <Tabs
      value={tab}
      onValueChange={setTab}
      className="canvas h-full min-w-0 flex-1 gap-0"
    >
      <header className="bar justify-between px-5">
        {narrow && (
          <button
            className="icon-btn"
            title="返回对话"
            onClick={() => setExpanded(false)}
          >
            <ArrowLeft size={18} />
          </button>
        )}
        <TabsList variant="line" className="gap-5 p-0">
          <TabsTrigger value="profile">
            <ContactRound />
            客户活页档案
          </TabsTrigger>
          <TabsTrigger value="table">
            <Table2 />
            全局客户总表
          </TabsTrigger>
        </TabsList>
        {!narrow && (
          <button
            className="icon-btn"
            title={expanded ? "退出全屏" : "展开画布"}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
        )}
      </header>
      <TabsContent
        value="profile"
        className="min-h-0 overflow-y-auto"
        ref={profilePane}
        key={data.customerId + ":" + revision}
      >
        {customer ? (
          <Profile
            customer={customer}
            update={update}
            flash={flash?.id === customer.id ? flash.fields : []}
          />
        ) : (
          <p className="p-8 text-center text-muted-foreground">
            新建客户后，档案将在这里显示。
          </p>
        )}
      </TabsContent>
      <TabsContent value="table" className="min-h-0">
        <CustomerTable key={seller.id} customers={customers} select={select} />
      </TabsContent>
    </Tabs>
  );

  return (
    <div className="flex h-dvh w-full overflow-hidden">
      {!collapsed && !expanded && (
        <div
          className={
            narrow ? "fixed inset-0 z-30 flex bg-black/20" : "contents"
          }
        >
          <Navigation
            key={seller.id}
            data={{ ...data, customers }}
            seller={seller}
            saved={saved}
            open={setModal}
            close={() => setCollapsed(true)}
            select={select}
            changeSeller={(sellerId) => commit({ sellerId })}
          />
          {narrow && (
            <button
              className="flex-1"
              aria-label="关闭导航"
              onClick={() => setCollapsed(true)}
            />
          )}
        </div>
      )}
      {expanded ? (
        canvas
      ) : narrow ? (
        <div className="w-full">{chat}</div>
      ) : (
        <Group orientation="horizontal" className="min-w-0 flex-1">
          <Panel defaultSize="50%" minSize={345}>
            {chat}
          </Panel>
          <Separator className="handle" />
          <Panel defaultSize="50%" minSize={365}>
            {canvas}
          </Panel>
        </Group>
      )}
      {typeof modal === "object" && target && (
        <CustomerActionDialog
          action={modal.action}
          customer={target}
          close={() => setModal(undefined)}
          rename={(name) => {
            if (update({ name }, target.id)) setModal(undefined);
          }}
          remove={() => removeCustomer(target.id)}
        />
      )}
      {typeof modal === "string" && (
        <WorkspaceDialog
          mode={modal}
          config={config}
          data={{ ...data, settings }}
          seller={seller}
          close={() => setModal(undefined)}
          save={(patch) => {
            if (commit(patch)) {
              setModal(undefined);
              if (patch.customerId) showProfile();
              if (patch.sellers && patch.sellerId)
                void clearVectors(patch.sellerId);
              toast.success("已保存至本地");
            }
          }}
        />
      )}
    </div>
  );
}
