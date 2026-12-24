export const defaults: Record<string, string> = {
  AIHUBMIX_BASE_URL: "https://aihubmix.com/v1",
  AIHUBMIX_API_KEY: "",
  DEEPSEEK_BASE_URL: "https://api.deepseek.com/v1",
  DEEPSEEK_API_KEY: "",
  MODEL_PRIMARY: "deepseek-v4.1-flash-1214",
  MODEL_VISION_SCREENSHOT: "gpt-4o-mini",
  MODEL_STT: "whisper-1",
  MODEL_EMBEDDING: "text-embedding-3-small",
  TAVILY_API_KEY: "",
};
export type Settings = Record<string, string>;
export interface Config {
  defaults: Settings;
  visionPinned?: boolean;
  hub: boolean;
  deepseek: boolean;
  tavily: boolean;
}
export const localConfig: Config = {
  defaults,
  hub: false,
  deepseek: false,
  tavily: false,
};
export function capabilities(settings: Settings, server: Config) {
  const hub = !!settings.AIHUBMIX_API_KEY || server.hub;
  return {
    hub,
    text: hub || !!settings.DEEPSEEK_API_KEY || server.deepseek,
    tavily: !!settings.TAVILY_API_KEY || server.tavily,
  };
}
export function hubSettings(s: Settings) {
  return {
    AIHUBMIX_BASE_URL: s.AIHUBMIX_BASE_URL,
    AIHUBMIX_API_KEY: s.AIHUBMIX_API_KEY,
    MODEL_EMBEDDING: s.MODEL_EMBEDDING,
  };
}
