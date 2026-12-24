import { embedMany } from "ai";
import { z } from "zod";
import {
  checkRequest,
  failure,
  gateway,
  settingsSchema,
} from "@/lib/server/gateway";

const schema = z.object({
  settings: settingsSchema,
  values: z.array(z.string().min(1).max(2000)).min(1).max(32),
});
export async function POST(req: Request) {
  try {
    checkRequest(req, 256 * 1024);
    const { settings, values } = schema.parse(await req.json());
    const { provider, model } = gateway(settings);
    const { embeddings } = await embedMany({
      model: provider.embeddingModel(model("MODEL_EMBEDDING")),
      values,
      maxRetries: 0,
      abortSignal: AbortSignal.any([req.signal, AbortSignal.timeout(12000)]),
    });
    return Response.json({ embeddings });
  } catch (error) {
    return failure(error);
  }
}
