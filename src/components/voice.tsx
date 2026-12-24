import { useRef, useState, useEffect } from "react";
import { Mic, X } from "lucide-react";
import { toast } from "sonner";
import { hubSettings, type Settings } from "@/lib/settings";

export function VoiceButton({
  enabled,
  settings,
  onText,
}: {
  enabled: boolean;
  settings: Settings;
  onText: (text: string) => void;
}) {
  const recorder = useRef<MediaRecorder | null>(null);
  const pressed = useRef(false);
  const [state, setState] = useState<
    "idle" | "waiting" | "recording" | "uploading"
  >("idle");
  const original = useRef<Blob | null>(null);
  const [retry, setRetry] = useState(false);
  const [audio, setAudio] = useState("");
  useEffect(
    () => () => {
      if (audio) URL.revokeObjectURL(audio);
    },
    [audio],
  );
  useEffect(
    () => () => {
      pressed.current = false;
      recorder.current?.stream.getTracks().forEach((t) => t.stop());
      recorder.current = null;
    },
    [],
  );

  async function transcribe(blob: Blob) {
    if (!enabled) {
      setRetry(true);
      toast("已保留录音。请在模型设置中填写 AiHubMix Key 后重试");
      return;
    }
    setState("uploading");
    setRetry(false);
    try {
      const form = new FormData();
      const ext = blob.type.includes("mp4")
        ? "mp4"
        : blob.type.includes("ogg")
          ? "ogg"
          : "webm";
      form.append("file", blob, "recording." + ext);
      form.append(
        "settings",
        JSON.stringify({
          ...hubSettings(settings),
          MODEL_STT: settings.MODEL_STT,
        }),
      );
      const response = await fetch("/api/transcribe", {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(65000),
      });
      const data = await response.json();
      if (!response.ok || !data.text) {
        toast.error(data.error || "未识别到语音，请重试");
        setRetry(true);
        return;
      }
      onText(data.text);
      toast.success("转写已填入录音时的客户草稿");
    } catch {
      toast.error("转写失败，录音已保留，可重试");
      setRetry(true);
    } finally {
      setState("idle");
    }
  }
  async function start() {
    if (state !== "idle") return;
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      toast.error("当前浏览器无法录音，请使用示例复盘");
      return;
    }
    pressed.current = true;
    setState("waiting");
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!pressed.current) {
        stream.getTracks().forEach((t) => t.stop());
        setState("idle");
        toast("麦克风已就绪，再次按住开始录音");
        return;
      }
      const current = new MediaRecorder(stream);
      recorder.current = current;
      const started = performance.now();
      const chunks: Blob[] = [];
      current.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      current.onstop = () => {
        current.stream.getTracks().forEach((t) => t.stop());
        if (recorder.current !== current) return;
        setState("idle");
        recorder.current = null;
        if (chunks.length && performance.now() - started >= 300) {
          const blob = new Blob(chunks, {
            type: current.mimeType.split(";")[0] || "audio/webm",
          });
          original.current = blob;
          setAudio(URL.createObjectURL(blob));
          void transcribe(blob);
        } else toast("录音太短，请重试");
      };
      current.start();
      setState("recording");
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      setState("idle");
      toast.error("无法使用麦克风，请检查权限或使用示例复盘");
    }
  }
  function stop() {
    pressed.current = false;
    if (recorder.current?.state === "recording") recorder.current.stop();
  }
  return (
    <>
      <button
        type="button"
        className="tool touch-none select-none"
        title={
          enabled ? "按住录音，松开转写" : "按住录音，未配置密钥时仅本地试听"
        }
        disabled={state === "uploading"}
        onPointerDown={(e) => {
          if (e.button === 0) {
            e.currentTarget.setPointerCapture(e.pointerId);
            void start();
          }
        }}
        onLostPointerCapture={stop}
        onPointerUp={stop}
        onPointerCancel={stop}
        onBlur={stop}
        onKeyDown={(e) => {
          if ([" ", "Enter"].includes(e.key)) {
            e.preventDefault();
            if (!e.repeat) void start();
          }
        }}
        onKeyUp={stop}
      >
        {state === "recording" ? (
          <>
            <i className="size-2 animate-pulse rounded-full bg-red-500" />
            松开结束
          </>
        ) : (
          <>
            <Mic size={17} />
            {state === "waiting"
              ? "等待授权"
              : state === "uploading"
                ? "转写中…"
                : "语音复盘"}
          </>
        )}
      </button>
      {audio && (
        <div className="order-first flex w-full flex-wrap items-center gap-2 p-1 text-xs text-muted-foreground">
          {retry ? (
            <button
              className="text-ring"
              onClick={() =>
                original.current && void transcribe(original.current)
              }
            >
              重试转写
            </button>
          ) : (
            "本地试听"
          )}
          <audio
            controls
            className="h-9 min-w-40 flex-1"
            src={audio}
            onError={() => {
              setAudio("");
              toast.error("浏览器无法播放录音，请重新录制");
            }}
          />
          <button
            className="icon-btn"
            title="移除录音"
            disabled={state === "uploading"}
            onClick={() => {
              setAudio("");
              original.current = null;
            }}
          >
            <X size={15} />
          </button>
        </div>
      )}
    </>
  );
}
