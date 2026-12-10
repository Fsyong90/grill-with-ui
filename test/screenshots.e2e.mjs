// End-to-end check of staged screenshots against a real `serve`: attach on a question and on
// the visual, see them staged, remove one, send, and read the event line the agent receives.
// Needs Playwright with Chromium, like page.e2e.mjs:
//   PLAYWRIGHT_PKG=/path/to/node_modules/@playwright/test/index.mjs node test/screenshots.e2e.mjs
import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = await import(process.env.PLAYWRIGHT_PKG || "@playwright/test");
const SERVER = join(dirname(fileURLToPath(import.meta.url)), "..", "server.mjs");
const env = { ...process.env, GRILL_HOME: mkdtempSync(join(tmpdir(), "grill-shots-home-")) };
const { session } = JSON.parse(execFileSync(process.execPath, [SERVER, "new", "--topic", "Screenshots"], { encoding: "utf8", env, cwd: mkdtempSync(join(tmpdir(), "grill-shots-proj-")) }));
const patch = (p) => execFileSync(process.execPath, [SERVER, "patch", "--session", session], { env, input: JSON.stringify(p) });
patch({ agent: { status: "waiting", handled: 0 }, visual: { kind: "diagram", version: 1 },
  questions: [{ id: "q1", round: 1, title: "Which layout?", body: "Pick one.", options: [{ k: "A", text: "Inbox" }, { k: "B", text: "Tree" }], rec: { option: "A", why: "Simpler." } }] });
writeFileSync(join(session, "visual.html"), "<!doctype html><title>v</title><p>visual</p>");

const child = spawn(process.execPath, [SERVER, "serve", "--session", session], { env, stdio: ["ignore", "pipe", "inherit"] });
const lines = []; let buf = "";
child.stdout.on("data", (d) => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { lines.push(buf.slice(0, i)); buf = buf.slice(i + 1); } });
const line = async (n) => { while (lines.length < n) await new Promise((r) => setTimeout(r, 20)); return JSON.parse(lines[n - 1]); };
const { url } = await line(1);

const failed = []; let total = 0;
const check = (name, ok, extra = "") => { total++; if (!ok) { failed.push(name); console.log("FAIL", name, extra); } };
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
const png = (name) => ({ name, mimeType: "image/png", buffer: PNG });
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
try {
  const page = await browser.newPage();
  await page.goto(url);
  await page.locator(".item").first().waitFor();

  // on a question: the picker, then a paste
  await page.locator("#shot-file").setInputFiles(png("one.png"));
  await page.locator(".msg.staged .shots img").first().waitFor();
  await page.evaluate(async (b64) => {
    const file = new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], "pasted.png", { type: "image/png" });
    const dt = new DataTransfer(); dt.items.add(file);
    document.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, PNG.toString("base64"));
  await page.waitForFunction(() => document.querySelectorAll(".msg.staged .shots img").length === 2);
  check("question: a picked and a pasted screenshot both stage", (await page.locator("#send").textContent()) === "Send 2 to Agent" && (await page.locator("#staged-list").textContent()).includes("Q1 +2 screenshots"));
  check("question: the thumbnail is served by this session", await page.locator(".msg.staged .shots img").first().evaluate((img) => img.complete && img.naturalWidth === 1));
  // click a thumbnail: it opens enlarged over the page, and Esc closes it without leaving the question
  await page.locator(".msg.staged .shots a").first().click();
  await page.locator("#lightbox img").waitFor();
  check("lightbox: a thumbnail opens enlarged in place, with the close button focused", page.url() === url && await page.evaluate(() => document.activeElement.id === "lightbox-close" && document.querySelector("#lightbox img").src.includes("/attachment/")));
  await page.keyboard.press("Escape");
  check("lightbox: Esc closes it and nothing was staged or lost", await page.locator("#lightbox").count() === 0 && (await page.locator("#send").textContent()) === "Send 2 to Agent");
  await page.locator(".msg.staged .shots a").first().click();
  await page.locator("#lightbox").click({ position: { x: 5, y: 5 } });
  check("lightbox: a click outside the image closes it", await page.locator("#lightbox").count() === 0);
  await page.locator("[data-rmi]").first().click();
  check("question: a staged screenshot can be removed", (await page.locator("#send").textContent()) === "Send 1 to Agent");
  await page.locator("#shot-file").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("not an image") });
  check("question: a file that is not an image stages nothing", (await page.locator("#send").textContent()) === "Send 1 to Agent");
  await page.reload();
  await page.locator(".msg.staged .shots img").waitFor();
  check("question: a staged screenshot survives a reload", (await page.locator("#send").textContent()) === "Send 1 to Agent");

  // on the visual: the same picker in the feedback panel
  await page.locator("#visualize").click();
  await page.locator("#feedback-in").waitFor();
  await page.locator("#shot-file").setInputFiles(png("visual.png"));
  await page.locator("#aside .msg.staged .shots img").waitFor();
  check("visual: a screenshot stages beside the feedback", (await page.locator("#staged-list").textContent()).includes("visual +1 screenshot") && (await page.locator("#send").textContent()) === "Send 2 to Agent");

  await page.locator("#send").click();
  const ev = await line(2);
  const [onQ, onVisual] = ev.actions;
  check("send: one image action for the question, one without q for the visual", ev.actions.length === 2 && onQ.type === "image" && onQ.q === "q1" && onVisual.type === "image" && !("q" in onVisual) && onVisual.subagent === true, JSON.stringify(ev.actions));
  check("send: each action carries the path of a real file in the session's attachments folder", [onQ, onVisual].every((a) => a.path === join(session, "attachments", a.name) && existsSync(a.path) && readFileSync(a.path).equals(PNG)));
  await page.locator("#aside .msg.pending .shots img").waitFor();
  check("send: the sent screenshot shows as pending until the agent handles it", await page.locator("#aside .msg.staged").count() === 0);

  // the agent records both; the page shows them in the threads
  patch({ agent: { status: "waiting", handled: ev.seq }, visual: { thread: [{ who: "user", text: "(screenshot)", images: [onVisual.name] }, { who: "agent", text: "Seen." }] },
    questions: [{ id: "q1", thread: [{ who: "user", text: "(screenshot)", images: [onQ.name] }, { who: "agent", text: "I see the overlap.\n\n- It is the sidebar." }] }] });
  await page.waitForFunction(() => document.querySelectorAll("#aside .msg.pending").length === 0);
  check("recorded: the visual's thread shows the screenshot", await page.locator("#aside .msg.user .shots img").count() === 1);
  await page.locator("#visualize").click();
  check("recorded: the question's thread shows the screenshot and the agent's reply as a list", await page.locator("#aside .msg.user .shots img").count() === 1 && await page.locator("#aside .msg.agent .text li").count() === 1);
} finally { await browser.close(); child.kill(); }
console.log(`screenshots e2e: ${total - failed.length}/${total} checks passed${failed.length ? " — FAILED: " + failed.join("; ") : ""}`);
process.exit(failed.length ? 1 : 0);
