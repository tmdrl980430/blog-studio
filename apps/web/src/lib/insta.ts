import type { PromptPair } from "./prompt";

/** 인스타 카드 뉴스 — 데스크톱 InstaCards 와 같은 프롬프트·정리 규칙·카드 구성 (1080×1350). */

export interface InstaSlide {
  heading: string;
  lines: string[];
}

export interface InstaCardText {
  cover: string;
  subtitle: string;
  slides: InstaSlide[];
  caption: string;
  hashtags: string[];
}

export const INSTA_WIDTH = 1080;
export const INSTA_HEIGHT = 1350;
export const MAX_SLIDES = 4;

const FONT = "'Noto Sans KR','Malgun Gothic','Apple SD Gothic Neo',sans-serif";

export function buildInstaPrompt(postFileText: string, author: string): PromptPair {
  return {
    system: `당신은 블로그 글을 인스타그램 카드 뉴스로 바꾸는 에디터입니다. 블로그 주인: ${author.trim() || "글쓴이"}.
아래 JSON 하나만 출력합니다 (설명·코드 펜스 금지):
{"cover": "표지 제목 (줄바꿈 \\n 포함 최대 2줄, 줄당 12자 이내)", "subtitle": "표지 아래 한 줄 (20자 이내)",
 "slides": [{"heading": "카드 제목 (14자 이내)", "lines": ["한 줄 22자 이내", "…최대 4줄"]}],
 "caption": "피드 캡션 3~5문장, 첫 문장은 훅, 마지막은 '자세한 내용은 블로그에' 안내", "hashtags": ["태그", "…8~12개, # 없이"]}
규칙: slides는 2~${MAX_SLIDES}장. 글에 있는 내용만 쓰고 사실을 지어내지 않습니다. 이모지는 캡션에만 1~3개.`,
    user: "[블로그 글]\n" + postFileText,
  };
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const strings = (v: unknown) => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);

/** Claude 응답에서 JSON을 꺼낸다 (앞뒤 설명이나 코드 펜스가 붙어도). 데스크톱 InstaCards.Parse 와 같은 규칙. */
export function parseInstaCards(response: string): InstaCardText {
  const start = response.indexOf("{");
  const end = response.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("카드 내용(JSON)을 찾지 못했어요");
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(response.slice(start, end + 1));
  } catch (e) {
    throw new Error("카드 내용(JSON)을 읽지 못했어요: " + (e as Error).message);
  }
  // 데스크톱은 이름 대소문자를 가리지 않는다
  const get = (key: string) => raw[Object.keys(raw ?? {}).find((k) => k.toLowerCase() === key) ?? key];
  const slides = (Array.isArray(get("slides")) ? (get("slides") as Record<string, unknown>[]) : [])
    .map((s) => ({ heading: str(s?.heading ?? s?.Heading), lines: strings(s?.lines ?? s?.Lines).slice(0, 5) }))
    .filter((s) => s.heading)
    .slice(0, MAX_SLIDES);
  const cover = str(get("cover"));
  if (!cover || slides.length === 0) throw new Error("표지나 카드 내용이 비었어요");
  return { cover, subtitle: str(get("subtitle")), slides, caption: str(get("caption")), hashtags: strings(get("hashtags")).slice(0, 15) };
}

/** 캡션 + 빈 줄 + #태그 (띄어쓰기·앞의 # 제거) — 데스크톱 CaptionWithTags 와 같음. */
export const captionWithTags = (t: InstaCardText) =>
  t.caption.trim() + "\n\n" + t.hashtags.map((h) => "#" + h.trim().replace(/^#+/, "").replace(/ /g, "")).join(" ");

/** 글자 폭을 재서 줄바꿈 (띄어쓰기 우선, 긴 단어는 글자 단위). measure 는 캔버스 measureText 너비. */
export function wrapText(text: string, measure: (s: string) => number, maxWidth: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of (text ?? "").split(" ").filter(Boolean)) {
    const candidate = line ? line + " " + word : word;
    if (measure(candidate) <= maxWidth) {
      line = candidate;
      continue;
    }
    if (line) {
      out.push(line);
      line = "";
    }
    for (const ch of word) {
      if (measure(line + ch) > maxWidth && line) {
        out.push(line);
        line = "";
      }
      line += ch;
    }
  }
  if (line) out.push(line);
  return out;
}

function page(bg: string) {
  const c = document.createElement("canvas");
  c.width = INSTA_WIDTH;
  c.height = INSTA_HEIGHT;
  const g = c.getContext("2d");
  if (!g) throw new Error("이 브라우저에서는 카드를 그릴 수 없어요");
  g.fillStyle = bg;
  g.fillRect(0, 0, INSTA_WIDTH, INSTA_HEIGHT);
  g.textBaseline = "alphabetic";
  return { c, g };
}

const wrapWith = (g: CanvasRenderingContext2D, text: string, max: number) => wrapText(text, (s) => g.measureText(s).width, max);

function renderCover(t: InstaCardText, accent: string, handle: string) {
  const { c, g } = page(accent);
  const left = 84, max = INSTA_WIDTH - 168;
  g.font = `bold 92px ${FONT}`;
  const title = t.cover.split("\n").flatMap((l) => wrapWith(g, l, max)).slice(0, 3);
  g.font = `40px ${FONT}`;
  const sub = wrapWith(g, t.subtitle, max).slice(0, 2);
  let y = INSTA_HEIGHT / 2 - title.length * 56;
  g.fillStyle = "#fff";
  g.font = `bold 92px ${FONT}`;
  for (const l of title) { y += 100; g.fillText(l, left, y); y += 12; }
  y += 24;
  g.fillStyle = "rgba(255,255,255,0.86)";
  g.font = `40px ${FONT}`;
  for (const l of sub) { y += 48; g.fillText(l, left, y); y += 8; }
  g.font = `30px ${FONT}`;
  g.fillText(handle, left, INSTA_HEIGHT - 72);
  g.textAlign = "right";
  g.fillText("넘겨 보기 →", INSTA_WIDTH - 84, INSTA_HEIGHT - 72);
  return c.toDataURL("image/png");
}

function renderSlide(s: InstaSlide, accent: string, n: number, total: number, handle: string) {
  const { c, g } = page("#FAF8F5");
  const left = 96, max = INSTA_WIDTH - 192;
  g.fillStyle = accent;
  g.font = `bold 34px ${FONT}`;
  g.fillText(String(n).padStart(2, "0"), left, 170);
  g.fillRect(left, 196, 64, 8);
  g.fillStyle = "#15171A";
  g.font = `bold 72px ${FONT}`;
  let y = 300;
  for (const l of wrapWith(g, s.heading, max).slice(0, 2)) { g.fillText(l, left, y); y += 92; }
  y += 56;
  g.font = `46px ${FONT}`;
  for (const item of s.lines) {
    g.fillStyle = accent;
    g.beginPath();
    g.arc(left + 10, y - 15, 8, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#15171A";
    for (const l of wrapWith(g, item, max - 44).slice(0, 3)) { g.fillText(l, left + 44, y); y += 66; }
    y += 34;
    if (y > INSTA_HEIGHT - 200) break;
  }
  g.fillStyle = "#6B7280";
  g.font = `30px ${FONT}`;
  g.fillText(handle, left, INSTA_HEIGHT - 80);
  g.textAlign = "right";
  g.fillText(`${n} / ${total}`, INSTA_WIDTH - left, INSTA_HEIGHT - 80);
  return c.toDataURL("image/png");
}

function renderEnd(accent: string, handle: string) {
  const { c, g } = page(accent);
  const mid = INSTA_WIDTH / 2, h = INSTA_HEIGHT / 2;
  g.textAlign = "center";
  g.fillStyle = "#fff";
  g.font = `bold 76px ${FONT}`;
  g.fillText("자세한 내용은", mid, h - 70);
  g.fillText("블로그에서", mid, h + 30);
  g.fillStyle = "rgba(255,255,255,0.86)";
  g.font = `42px ${FONT}`;
  g.fillText("프로필 링크 확인", mid, h + 130);
  g.fillText(handle, mid, INSTA_HEIGHT - 110);
  return c.toDataURL("image/png");
}

/** 표지 + 내용 카드 + 마지막 안내 카드 (PNG data URL 목록). 웹은 글 사진이 없어 표지는 트랙 색 단색. */
export function renderInstaCards(t: InstaCardText, accent: string, handle: string): string[] {
  const total = t.slides.length + 2;
  return [renderCover(t, accent, handle), ...t.slides.map((s, i) => renderSlide(s, accent, i + 2, total, handle)), renderEnd(accent, handle)];
}
