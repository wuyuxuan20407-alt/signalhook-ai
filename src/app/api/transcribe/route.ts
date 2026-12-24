import {
  gateway,
  settingsSchema,
  checkRequest,
  RequestError,
  failure,
  providerError,
} from "@/lib/server/gateway";

const limit = 24 * 1024 ** 2;
export async function POST(req: Request) {
  try {
    checkRequest(req, limit + 65536);
    const data = await req.formData();
    const file = data.get("file");
    if (
      !(file instanceof File) ||
      !file.size ||
      file.size > limit ||
      !/^audio\/(webm|ogg|mp4|mpeg|wav|x-m4a|m4a)$/i.test(
        file.type.split(";")[0],
      )
    )
      throw new RequestError("请提供不超过 24 MB 的有效录音");
    const settings = settingsSchema.parse(
      JSON.parse(String(data.get("settings") || "{}")),
    );
    const { model, baseURL, apiKey } = gateway(settings);
    const body = new FormData();
    body.set("model", model("MODEL_STT"));
    body.set("file", file, file.name);
    body.set("language", "zh");
    const res = await fetch(baseURL + "/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: "Bearer " + apiKey },
      body,
      redirect: "error",
      signal: AbortSignal.any([req.signal, AbortSignal.timeout(60000)]),
    });
    if (!res.ok)
      throw new RequestError(providerError({ statusCode: res.status }), 502);
    const value = await res.json();
    const text = typeof value?.text === "string" ? value.text.trim() : "";
    if (!text) throw new RequestError("未识别到语音，请重新录制", 422);
    return Response.json({ text });
  } catch (error) {
    return failure(error);
  }
}
