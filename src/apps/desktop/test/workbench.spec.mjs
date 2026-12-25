import { expect, test } from "@playwright/test";
import { join } from "node:path";
import { build } from "vite";

test.use({
  launchOptions: {
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  },
});

async function mount(page, managed = false) {
  const root = join(import.meta.dirname, "..");
  const entry = join(root, "workbench-fixture.jsx");
  const [bundle] = await build({
    root,
    logLevel: "error",
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    build: {
      write: false,
      lib: { entry, name: "WorkbenchFixture", formats: ["iife"] },
    },
    plugins: [
      {
        name: "workbench-fixture",
        resolveId: (id) => (id === entry ? id : null),
        load: (id) =>
          id !== entry
            ? null
            : `
        import {createRoot} from "react-dom/client";
        import {WorkbenchWindow} from "../../packages/app/src/workbench/WorkbenchWindow";
        import {FormatProvider} from "../../packages/ui/src/format-context.tsx";
        import "@agent-hud/app/styles.css";
        const session={id:"sample",source:"codex",title:"界面验证",model:"old",cwd:"/project",state:"running"};
        const snapshot={sessions:[session],settings:{quotaDisplay:"remaining"},quotas:[
          {vendor:"codex",name:"5h limit",usedPercent:20},
          {vendor:"claude",name:"Weekly limit · All models",usedPercent:45},
          {vendor:"antigravity",name:"Gemini Models · Five Hour Limit Remaining",usedPercent:10}
        ]};
        const act=async (method)=>method==="sessions"?{items:[session],revision:0}:{session:{...session,currentModel:"gpt-6.3-astra",reasoningEffort:"high"},messages:[],children:[],turns:[]};
        createRoot(document.getElementById("root")).render(<FormatProvider setting="zh-Hans"><WorkbenchWindow windowActive theme="light" snapshot={snapshot} act={act}/></FormatProvider>);
      `,
      },
    ],
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("http://localhost/", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<!doctype html><meta http-equiv="Content-Security-Policy" content="img-src \'self\' asset: data:"><div id="root"></div>',
    }),
  );
  await page.goto("http://localhost/");
  await page.evaluate((managed) => {
    window.isTauri = true;
    window.__TAURI_INTERNALS__ = {
      metadata: {
        currentWindow: { label: "main" },
        currentWebview: { label: "main" },
      },
      transformCallback: () => 1,
      invoke: async (cmd, args) => {
        if (cmd !== "workbench_request") return null;
        const { method, params } = args;
        if (method === "targets")
          return {
            sessions: [
              {
                id: "sample",
                client: "codex",
                reachable: true,
                messageChoices: { model: managed, reasoningEffort: managed },
              },
            ],
            starts: [{ client: "codex", folders: ["/project"] }],
          };
        if (method === "models")
          return {
            clients: [
              {
                client: "codex",
                perMessage: false,
                default: "other",
                models: [
                  {
                    id: "gpt-6.3-astra",
                    name: "GPT-6.3 Astra",
                    supportedReasoningEfforts: [{ id: "high" }, { id: "low" }],
                  },
                  {
                    id: "other",
                    name: "Other",
                    supportedReasoningEfforts: [{ id: "medium" }],
                  },
                  { id: "fixed", name: "Fixed" },
                ],
              },
            ],
          };
        if (method === "send") {
          window.sent = JSON.parse(JSON.stringify(params.target));
          return { state: "sent" };
        }
        if (method === "project_list")
          return {
            entries: params.path
              ? [{ name: "main.ts", directory: false }]
              : [{ name: "src", directory: true }],
            truncated: false,
          };
        if (method === "project_preview")
          return { kind: "text", content: "const a = 123;", truncated: false };
        if (method === "project_pick") return "/other";
        if (method === "save_image" && params.dataBase64)
          return { path: "/tmp/test.png" };
        return {};
      },
    };
  }, managed);
  for (const file of bundle.output)
    if (file.fileName.endsWith(".css"))
      await page.addStyleTag({ content: file.source });
  await page.addScriptTag({
    content: bundle.output.find((f) => f.isEntry).code,
  });
  await expect(page.locator(".wb-composer textarea")).toBeVisible();
  await expect(page.locator(".wb-choice > span").first()).toHaveText(
    "gpt-6.3-astra",
  );
  await expect(page.locator(".wb-choice > span").last()).toHaveText("高");
  return errors;
}

test("desktop workbench panels, locked model, Chinese quotas, and pasted images under desktop CSP", async ({
  page,
}) => {
  const errors = await mount(page);
  await expect(page.locator('.wb-main [title="统计"]')).toHaveCount(0);
  await expect(page.locator(".wb-sidebar-header button")).toHaveCount(1);
  await expect(page.locator(".wb-sidebar-header")).toHaveText("");
  await expect(page.locator('.wb-choice[aria-disabled="true"]')).toHaveCount(2);
  await page.locator(".wb-choice").first().hover();
  await expect(page.locator(".wb-choice").first()).toHaveAttribute(
    "data-tip",
    /不支持随消息切换/,
  );
  expect(
    await page
      .locator(".wb-choice")
      .first()
      .evaluate((el) => getComputedStyle(el, "::after").content),
  ).toContain("不支持随消息切换");
  await page.locator(".wb-sidebar-new-btn").click();
  await expect(page.locator(".wb-modal")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".wb-modal")).toHaveCount(0);
  await page.locator(".wb-composer textarea").fill("test");
  await page.locator(".wb-send-btn").click();
  await expect
    .poll(() => page.evaluate(() => window.sent))
    .toEqual({ kind: "session", sessionId: "sample", client: "codex" });
  const pills = page.locator(".wb-header-quota-pill");
  await expect(pills).toHaveCount(3);
  const tips = await pills.evaluateAll((items) =>
    items.map((i) => i.title).join(" "),
  );
  expect(tips).toContain("5 小时额度 · 剩余 80%");
  expect(tips).toContain("每周额度 · 全部模型");
  expect(tips).toContain("Gemini 模型 · 5 小时额度 · 剩余 90%");
  const resize = async (side, dx) => {
    const divider = page.getByRole("separator").nth(side);
    const { x, y, height } = await divider.boundingBox();
    await page.mouse.move(x + 5, y + height / 2);
    await page.mouse.down();
    await page.mouse.move(x + 5 + dx, y + height / 2, { steps: 6 });
    await page.mouse.up();
  };
  await resize(0, 50);
  await expect(page.locator(".wb-sidebar")).toHaveCSS("width", "326px");
  await page.getByTitle("打开或收起右侧栏").click();
  await expect(page.locator(".wb-tab.is-active")).toHaveText("时间线");
  await page.locator(".wb-tab").filter({ hasText: "文件" }).click();
  await resize(1, -40);
  await expect(page.locator(".wb-inspector")).toHaveCSS("width", "372px");
  await page.getByTitle("src", { exact: true }).click();
  await page.getByTitle("main.ts", { exact: true }).click();
  await expect(page.locator(".wb-project-preview pre")).toHaveText(
    "const a = 123;",
  );
  await page.getByTitle("关闭预览").click();
  await page.getByTitle("返回上级目录").click();
  await page.getByText("打开文件夹", { exact: true }).click();
  await expect(page.locator(".wb-project-files-path")).toContainText("other");
  await page.getByTitle("打开或收起右侧栏").click();
  await page.getByTitle("打开或收起右侧栏").click();
  await expect(page.locator(".wb-tab.is-active")).toHaveText("时间线");
  await page.locator("textarea").evaluate(async (el) => {
    const canvas = document.createElement("canvas");
    canvas.width = 42;
    canvas.height = 32;
    canvas.getContext("2d").fillRect(0, 0, 42, 32);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve));
    for (let i = 0; i < 2; i++) {
      const data = new DataTransfer();
      data.items.add(new File([blob], "paste.png", { type: "image/png" }));
      el.dispatchEvent(
        new ClipboardEvent("paste", {
          clipboardData: data,
          bubbles: true,
          cancelable: true,
        }),
      );
    }
  });
  const thumbs = page.locator(".wb-image-chip img");
  await expect(thumbs).toHaveCount(2);
  await expect(thumbs.first()).toHaveJSProperty("naturalWidth", 42);
  await page.getByLabel("移除图片").first().click();
  await expect(thumbs).toHaveCount(1);
  await page.setViewportSize({ width: 960, height: 620 });
  await expect(page.locator(".wb-main")).toHaveCSS("width", "440px");
  await expect(page.getByTitle("打开或收起右侧栏")).toBeInViewport();
  await page.locator(".wb-choice").last().hover();
  if (process.env.HUD_OUT)
    await page.screenshot({ path: process.env.HUD_OUT + "/small.png" });
  const strip = page.locator(".wb-header-quotas");
  expect(await strip.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await page.getByRole("separator").first().press("ArrowLeft");
  await expect(page.locator(".wb-sidebar")).toHaveCSS("width", "244px");
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByRole("separator").first().dblclick();
  await expect(page.locator(".wb-sidebar")).toHaveCSS("width", "276px");
  expect(errors).toEqual([]);
});

test("session controls override generic catalog flags and discard incompatible effort", async ({
  page,
}) => {
  const errors = await mount(page, true);
  const model = page.getByRole("combobox", { name: "模型" });
  const effort = page.getByRole("combobox", { name: "思考强度" });
  await effort.selectOption("low");
  await model.selectOption("other");
  await expect(effort).toHaveValue("");
  await effort.selectOption("medium");
  await page.locator(".wb-composer textarea").fill("test");
  await page.locator(".wb-send-btn").click();
  await expect
    .poll(() => page.evaluate(() => window.sent))
    .toMatchObject({ model: "other", reasoningEffort: "medium" });
  await model.selectOption("fixed");
  await expect(effort).toHaveCount(0);
  await expect(page.locator(".wb-choice").last()).toHaveAttribute(
    "data-tip",
    /未提供可选/,
  );
  await page.locator(".wb-composer textarea").fill("test 2");
  await page.locator(".wb-send-btn").click();
  await expect
    .poll(() => page.evaluate(() => window.sent))
    .toEqual({
      kind: "session",
      sessionId: "sample",
      client: "codex",
      model: "fixed",
    });
  expect(errors).toEqual([]);
});
