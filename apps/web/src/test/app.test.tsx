import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import App from "../App";

// React 18 act 환경
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("App", () => {
  beforeEach(() => localStorage.clear());

  it("처음 열면 설정 창, 카테고리 5개, 빈 미리보기", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    await act(async () => createRoot(host).render(<App />));

    expect(host.querySelector('[role="dialog"]')).not.toBeNull();           // API 키가 없으니 설정부터
    const options = [...host.querySelectorAll("aside select option")].map((o) => o.textContent);
    expect(options).toEqual(["기술 공부 · 오늘의 주제", "맛집·카페", "여행·일상", "패션·코디", "제품 리뷰"]);
    expect(host.textContent).toContain("글 만들기");
    expect(host.querySelector(".empty")).not.toBeNull();
  });

  it("일상 카테고리를 고르면 메모 칸이 나온다", async () => {
    localStorage.setItem("blog-studio:v1", JSON.stringify({ settings: { apiKey: "k" }, progress: {}, posts: [] }));
    const host = document.createElement("div");
    document.body.appendChild(host);
    await act(async () => createRoot(host).render(<App />));
    expect(host.querySelector('[role="dialog"]')).toBeNull();

    const select = host.querySelector("aside select") as HTMLSelectElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!;
      setter.call(select, "food");
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(host.textContent).toContain("내 메모");
    expect((host.querySelector("aside textarea") as HTMLTextAreaElement).placeholder).toContain("가게 이름");
  });

  it("글을 열면 발행 전 점검을 보여 준다", async () => {
    const post = {
      id: "p1", createdAt: "2026-11-17T00:00:00Z", publishedTo: [], title: "BFS 정리", tags: ["BFS"], summary: "요약",
      body: "## 본문\n\n내용 (확인 필요)\n\n```svg\n<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>\n```\n", topic: "BFS", track: "algorithm", date: "2026-11-17", thumbnail: [],
    };
    localStorage.setItem("blog-studio:v1", JSON.stringify({ settings: { apiKey: "k" }, progress: {}, posts: [post] }));
    const host = document.createElement("div");
    document.body.appendChild(host);
    await act(async () => createRoot(host).render(<App />));
    await act(async () => (host.querySelector(".history button") as HTMLButtonElement).click());

    const checks = host.querySelector(".checks")!;
    expect(checks.querySelector("summary")!.textContent).toContain("확인할 것 5개");
    const texts = [...checks.querySelectorAll("li")].map((li) => li.textContent);
    expect(texts).toContain("✓ 이미지 2장"); // 썸네일 + 그림 1개 (그림 자리로 세지 않음)
    expect(texts.some((t) => t?.startsWith("! '(확인 필요)' 1곳"))).toBe(true);
    expect(texts.some((t) => t?.includes("처리 안 된"))).toBe(false);
  });

  describe("AI 직원", () => {
    afterEach(() => vi.unstubAllGlobals());

    const reply = (text: string) =>
      vi.fn(async () => new Response(JSON.stringify({ content: [{ type: "text", text }], usage: {} }), { status: 200 }));
    const click = async (host: HTMLElement, label: string) => {
      const b = [...host.querySelectorAll("button")].find((x) => x.textContent === label)!;
      expect(b, label).toBeTruthy();
      await act(async () => b.click());
    };

    it("기획자 추천 주제를 고르면 오늘 주제가 바뀐다", async () => {
      localStorage.setItem("blog-studio:v1", JSON.stringify({ settings: { apiKey: "k" }, progress: {}, posts: [] }));
      const fetchMock = reply("주제 | 키워드 | 이유 | 카테고리\n1. 성수 브런치 카페 고르는 법 | 성수 브런치 | 검색 많음 | 생활 > 맛집·카페\n2. 서울 디저트 지도 | 디저트 | 시즌 | 없는 카테고리");
      vi.stubGlobal("fetch", fetchMock);
      const host = document.createElement("div");
      document.body.appendChild(host);
      await act(async () => createRoot(host).render(<App />));
      const select = host.querySelector("aside select") as HTMLSelectElement;
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, "food");
        select.dispatchEvent(new Event("change", { bubbles: true }));
      });

      await click(host, "기획자에게 주제 추천받기");
      const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
      expect(body.model).toContain("haiku");
      expect(body.system[0].text).toContain("주제 기획자");
      expect(body.system[0].text.startsWith("<!--")).toBe(false);
      expect(body.messages[0].content).toContain("[이 트랙 기본 카테고리] 생활 > 맛집·카페");
      const ideas = [...host.querySelectorAll(".ideas button")];
      expect(ideas).toHaveLength(2);
      expect(ideas[1].textContent).not.toContain("없는 카테고리");

      await act(async () => (ideas[0] as HTMLButtonElement).click());
      expect(host.querySelector(".topic")!.textContent).toBe("성수 브런치 카페 고르는 법");
      expect(host.textContent).toContain("기획자 추천 · 성수 브런치 · 생활 > 맛집·카페");
      expect(host.querySelector(".ideas")).toBeNull();
    });

    it("분석가 추천을 누르면 그 트랙으로 옮겨 기획자에게 방향을 넘긴다", async () => {
      localStorage.setItem("blog-studio:v1", JSON.stringify({ settings: { apiKey: "k" }, progress: {}, posts: [] }));
      const fetchMock = reply("트랙 | 방향 | 이유\n맛집·카페 | 성수 브런치 | 글이 없음\nCS 기초 | 캐시 지역성 | 쉬는 중\n없는 트랙 | x | y");
      vi.stubGlobal("fetch", fetchMock);
      const bodyOf = (i: number) => JSON.parse((fetchMock.mock.calls[i] as unknown as [string, RequestInit])[1].body as string);
      const host = document.createElement("div");
      document.body.appendChild(host);
      await act(async () => createRoot(host).render(<App />));

      await click(host, "분석가에게 묻기");
      expect(bodyOf(0).model).toContain("haiku");
      expect(bodyOf(0).system[0].text).toContain("성과 분석가");
      expect(bodyOf(0).messages[0].content).toContain("- 맛집·카페: 아직 글 없음");
      let picks = [...host.querySelectorAll(".analyst button")] as HTMLButtonElement[];
      expect(picks).toHaveLength(2);

      // 기술 트랙: 카테고리는 기술 그대로, 트랙만 이번 한 편 바뀜
      fetchMock.mockImplementation(async () =>
        new Response(JSON.stringify({ content: [{ type: "text", text: "캐시 라인 이해 | 캐시 | 다음 단계 | 개발 > CS 기초" }], usage: {} }), { status: 200 }));
      await act(async () => picks[1].click());
      expect((host.querySelector("aside select") as HTMLSelectElement).value).toBe("tech");
      expect(host.querySelector(".card .muted")!.textContent).toContain("분석가 추천");
      expect(bodyOf(1).system[0].text).toContain("주제 기획자");
      expect(bodyOf(1).messages[0].content).toContain("[트랙] CS 기초");
      expect(bodyOf(1).messages[0].content).toContain("[요청] 캐시 지역성");
      expect(host.querySelector(".analyst")).toBeNull();
      expect(host.querySelectorAll(".ideas button")).toHaveLength(1);

      // 일상 트랙: 그 카테고리로 옮기고, 이미 적힌 추가 요청은 덮어쓰지 않음
      fetchMock.mockImplementation(reply("맛집·카페 | 성수 브런치 | 글이 없음").getMockImplementation()!);
      await click(host, "분석가에게 묻기");
      picks = [...host.querySelectorAll(".analyst button")] as HTMLButtonElement[];
      await act(async () => picks[0].click());
      expect((host.querySelector("aside select") as HTMLSelectElement).value).toBe("food");
      expect(host.querySelector(".card .muted")!.textContent).not.toContain("분석가 추천");
      expect(bodyOf(3).messages[0].content).toContain("[트랙] 맛집·카페");
      expect(bodyOf(3).messages[0].content).toContain("[요청] 캐시 지역성");
    });

    it("편집자 검수 결과를 보여 주고 의견대로 고치기를 요청한다", async () => {
      const post = {
        id: "p1", createdAt: "2026-11-17T00:00:00Z", publishedTo: [], title: "BFS 정리", tags: ["BFS"], summary: "요약",
        body: "## 본문\n\n내용", topic: "BFS", track: "algorithm", date: "2026-11-17", thumbnail: [],
      };
      localStorage.setItem("blog-studio:v1", JSON.stringify({ settings: { apiKey: "k", author: "승기" }, progress: {}, posts: [post] }));
      const fetchMock = reply("판정: 수정 후 발행\n- 제목 앞에 키워드\n- 첫 문단에 답");
      vi.stubGlobal("fetch", fetchMock);
      const host = document.createElement("div");
      document.body.appendChild(host);
      await act(async () => createRoot(host).render(<App />));
      await act(async () => (host.querySelector(".history button") as HTMLButtonElement).click());

      await click(host, "편집자 검수");
      const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
      expect(body.system[0].text).toContain("블로그 주인 승기");
      expect(body.messages[0].content).toContain('title: "BFS 정리"');
      const review = host.querySelector(".review")!;
      expect(review.textContent).toContain("판정: 수정 후 발행");
      expect(review.querySelectorAll("li")).toHaveLength(2);

      fetchMock.mockImplementation(async () =>
        new Response(JSON.stringify({ content: [{ type: "text", text: '---\ntitle: "BFS 최단 거리 정리"\ntags: [BFS]\nsummary: 요약\n---\n\n## 본문\n\n고친 내용' }], usage: {} }), { status: 200 }));
      await click(host, "의견대로 고치기");
      const revise = JSON.parse((fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1].body as string);
      expect(revise.messages[0].content).toContain("- 제목 앞에 키워드\n- 첫 문단에 답");
      expect(host.querySelector("article h1")!.textContent).toBe("BFS 최단 거리 정리");
      expect(host.querySelector(".review")).toBeNull();
    });

    it("제목 추천 후보를 누르면 제목만 바뀌어 저장된다", async () => {
      const post = {
        id: "p1", createdAt: "2026-11-17T00:00:00Z", publishedTo: [], title: "BFS 정리", tags: ["BFS"], summary: "요약",
        body: "## 본문\n\n내용", topic: "BFS", track: "algorithm", date: "2026-11-17", thumbnail: [],
      };
      localStorage.setItem("blog-studio:v1", JSON.stringify({ settings: { apiKey: "k", model: "opus" }, progress: {}, posts: [post] }));
      const fetchMock = reply("1. BFS 최단 거리 구하는 법\n2) \"파이썬 BFS 코테 정리\"\n- BFS 최단 거리 구하는 법");
      vi.stubGlobal("fetch", fetchMock);
      const host = document.createElement("div");
      document.body.appendChild(host);
      await act(async () => createRoot(host).render(<App />));
      await act(async () => (host.querySelector(".history button") as HTMLButtonElement).click());

      await click(host, "제목 추천");
      const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
      expect(body.model).toBe("claude-haiku-5-5");                  // 가벼운 모델
      expect(body.messages[0].content).toContain("[지금 제목] BFS 정리");
      const box = host.querySelector('[aria-label="제목 후보"]')!;
      expect([...box.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["BFS 최단 거리 구하는 법", "파이썬 BFS 코테 정리"]);

      await click(host, "파이썬 BFS 코테 정리");
      expect(host.querySelector("article h1")!.textContent).toBe("파이썬 BFS 코테 정리");
      expect(host.querySelector('[aria-label="제목 후보"]')).toBeNull();
      const saved = JSON.parse(localStorage.getItem("blog-studio:v1")!).posts[0];
      expect(saved.title).toBe("파이썬 BFS 코테 정리");
      expect(saved.body).toBe(post.body);
      expect(saved.tags).toEqual(["BFS"]);
    });

    it("인스타 카드: 가벼운 모델로 문구 → 표지+카드+안내 장수, 캡션 복사", async () => {
      const post = {
        id: "p1", createdAt: "2026-11-17T00:00:00Z", publishedTo: [], title: "BFS 정리", tags: ["BFS"], summary: "요약",
        body: "## 본문\n\n내용", topic: "BFS", track: "algorithm", date: "2026-11-17", thumbnail: [],
      };
      localStorage.setItem("blog-studio:v1", JSON.stringify({ settings: { apiKey: "k", model: "opus", blogName: "승기 블로그" }, progress: {}, posts: [post] }));
      const fake = new Proxy({ measureText: (t: string) => ({ width: t.length * 40 }) } as Record<string, unknown>, {
        get: (o, k) => (k in o ? o[k as string] : () => {}),
        set: () => true,
      });
      vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(fake as unknown as CanvasRenderingContext2D);
      vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png;base64,AA==");
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
      const fetchMock = reply(JSON.stringify({
        cover: "BFS\n한 번에", subtitle: "최단 거리", caption: "BFS를 정리했어요.",
        slides: [{ heading: "큐", lines: ["가까운 곳부터"] }, { heading: "방문", lines: ["한 번만"] }], hashtags: ["BFS", "코딩 테스트"],
      }));
      vi.stubGlobal("fetch", fetchMock);
      const host = document.createElement("div");
      document.body.appendChild(host);
      await act(async () => createRoot(host).render(<App />));
      await act(async () => (host.querySelector(".history button") as HTMLButtonElement).click());

      await click(host, "인스타 카드");
      const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
      expect(body.model).toBe("claude-haiku-5-5");
      expect(body.messages[0].content).toContain("[블로그 글]");
      const box = host.querySelector('[aria-label="인스타 카드"]')!;
      expect(box.querySelectorAll("img").length).toBe(4);            // 표지 + 2장 + 안내
      expect(box.querySelector("a")!.getAttribute("download")).toBe("insta-01.png");
      await click(host, "캡션 복사");
      expect(writeText).toHaveBeenCalledWith("BFS를 정리했어요.\n\n#BFS #코딩테스트");
      vi.restoreAllMocks();
    });
  });
});

describe("블로그 준비 가이드", () => {
  beforeEach(() => localStorage.clear());

  it("버튼을 누르면 가이드 창, 탭 전환·테마 바꾸기·복사 버튼", async () => {
    localStorage.setItem("blog-studio:v1", JSON.stringify({ settings: { apiKey: "k" }, progress: {}, posts: [] }));
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const host = document.createElement("div");
    document.body.appendChild(host);
    await act(async () => createRoot(host).render(<App />));

    const open = [...host.querySelectorAll("header button")].find((b) => b.textContent === "블로그 준비") as HTMLButtonElement;
    await act(async () => open.click());
    const dialog = host.querySelector('[role="dialog"][aria-label="블로그 준비"]')!;
    expect(dialog).not.toBeNull();
    const tabs = [...dialog.querySelectorAll('[role="tab"]')] as HTMLButtonElement[];
    expect(tabs.length).toBe(3);
    expect(dialog.querySelector(".preview")!.textContent).toContain("알고리즘·코테 / CS 기초");

    const tistoryTab = tabs.find((t) => t.textContent!.includes("티스토리"))!;
    await act(async () => tistoryTab.click());
    const copyBtn = [...dialog.querySelectorAll(".copy-list button")][0] as HTMLButtonElement;
    expect(copyBtn.textContent).toContain("CSS · ");
    await act(async () => copyBtn.click());
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(dialog.textContent).toContain("복사했어요");

    const select = dialog.querySelector("select") as HTMLSelectElement;
    await act(async () => {
      select.value = "life";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(dialog.querySelector(".preview")!.textContent).toContain("맛집·카페 / 여행·일상");
    expect(dialog.textContent).not.toContain("{theme.");
  });
});
