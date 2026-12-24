export type Source = { source: string; text: string; url?: string };
export type Research = {
  method: "Jina" | "Tavily" | "网页未读取";
  sources: Source[];
};

export function publicUrl(raw: string) {
  try {
    const url = new URL(/^www\./i.test(raw) ? "https://" + raw : raw);
    if (
      !["https:", "http:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.port ||
      !/^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*$/i.test(url.hostname) ||
      /\.(local|internal|localhost|lan)$/i.test(url.hostname)
    )
      return;
    url.hash = "";
    url.search = "";
    return url.href;
  } catch {
    return;
  }
}

export function findWebsite(text: string) {
  const match = text.match(
    /(?:https?:\/\/|www\.)[^\s<>，。！？、；：‘’“”【】（）"']+/i,
  );
  if (match) return match[0].replace(/[.,;!?)\]]+$/, "");
  const domain = text.trim();
  if (
    /^(?:[a-z0-9-]+\.)+(com|cn|net|org|io|ai|co|tech|biz)(?:\/[^\s]*)?$/i.test(
      domain,
    )
  ) {
    return "https://" + domain;
  }
}
