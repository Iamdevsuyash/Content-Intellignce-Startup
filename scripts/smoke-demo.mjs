// End-to-end demo smoke test against a running server. Usage: node smoke.mjs http://localhost:3123
import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";

const B = process.argv[2] ?? "http://localhost:3123";
const OUT = process.argv[3] ?? ".";
let cookie = "";
let failures = 0;

async function req(method, path, body, raw = false) {
  const headers = { cookie };
  let payload;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) {
    headers["content-type"] = "application/json";
    payload = JSON.stringify(body);
  }
  const res = await fetch(B + path, { method, headers, body: payload, redirect: "manual" });
  const set = res.headers.get("set-cookie");
  if (set) cookie = set.split(/,(?=\s*\w+=)/).map((c) => c.split(";")[0]).join("; ");
  if (raw) return res;
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 120) };
  }
  return { status: res.status, json };
}

function check(name, cond, info = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${info ? `  — ${info}` : ""}`);
  if (!cond) failures++;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitGen(id) {
  for (let i = 0; i < 40; i++) {
    const r = await req("GET", `/api/generations/${id}`);
    if (r.json.data && !["queued", "running"].includes(r.json.data.status)) return r.json.data;
    await sleep(500);
  }
  return null;
}

function png(w, h) {
  const crc = (buf) => {
    let c = ~0;
    for (const b of buf) {
      c ^= b;
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return ~c >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const rows = [];
  for (let y = 0; y < h; y++) {
    const row = Buffer.alloc(1 + w * 3);
    for (let x = 0; x < w; x++) row.set([(x * 255) / w, 140, (y * 255) / h], 1 + x * 3);
    rows.push(row);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(Buffer.concat(rows))), chunk("IEND", Buffer.alloc(0))]);
}

await req("GET", "/demo", undefined, true);
check("demo cookie set", cookie.includes("="), cookie.slice(0, 40));

// Analytics-backed AI
const analytics = await req("GET", "/api/calendar");
const posts = await req("POST", "/api/ai/analyze", {});
check("analyze account", posts.status === 200);
const postId = (await (await fetch(`${B}/api/ai/analyze`, { headers: { cookie } })).json()).data?.topPosts?.[0]?.id;
const seedPost = postId ?? "post_001";
const ap = await req("POST", "/api/ai/analyze-post", { postId: seedPost });
check("analyze single post", ap.status === 200 || ap.status === 404, `${ap.status} ${JSON.stringify(ap.json).slice(0, 80)}`);
check("calendar list", analytics.status === 200 && analytics.json.data.length > 0);

// Writes in demo
const cal = await req("POST", "/api/calendar", { id: "smoke1", title: "Smoke", date: "2026-10-08", platform: "instagram", format: "reel", category: "educational", status: "idea" });
check("calendar add (demo)", cal.status === 200 || cal.status === 201, String(cal.status));
const delCal = await req("DELETE", "/api/calendar", { id: "smoke1" });
check("calendar delete (demo)", delCal.status < 300, String(delCal.status));
const comp = await req("POST", "/api/competitors", { name: "Smoke Dental", handle: "@smokedental", platform: "instagram" });
check("competitor add (demo)", comp.status < 300, String(comp.status));

// Asset upload → generation with that photo → regenerate
const form = new FormData();
form.append("file", new Blob([png(1200, 1500)], { type: "image/png" }), "team.png");
form.append("type", "team");
form.append("description", "Our dentist explaining gum care to a patient");
form.append("tags", "gums,team,dentist");
const asset = await req("POST", "/api/assets", form);
check("asset upload (demo)", asset.status === 201, `${asset.status} ${JSON.stringify(asset.json).slice(0, 80)}`);
const assetId = asset.json.data?.id;

const g = await req("POST", "/api/generations", { topic: "Gum care tips from our dentist", platform: "instagram", assetIds: assetId ? [assetId] : undefined });
check("generation queued", g.status === 202);
const done = g.json.data ? await waitGen(g.json.data.id) : null;
check("generation completed", done?.status === "completed", done?.error ?? "");
check("used the business photo (no AI image)", done?.stages.image_generation.status === "skipped", done?.stages.image_generation.provider);
if (done?.outputAssetId) {
  const f = await req("GET", `/api/assets/${done.outputAssetId}/file`, undefined, true);
  writeFileSync(`${OUT}/smoke-post.png`, Buffer.from(await f.arrayBuffer()));
  check("output png served", f.status === 200 && f.headers.get("content-type") === "image/png");
}
const regen = done ? await req("POST", `/api/generations/${done.id}/regenerate`, { fromStage: "storyboard", feedback: "Try a framed layout" }) : null;
const rdone = regen?.json.data ? await waitGen(regen.json.data.id) : null;
check("regenerate from storyboard", rdone?.status === "completed" && rdone.version === 2, `v${rdone?.version}`);
check("regenerate reused script", rdone?.stages.script.attempts === 0);
const badRegen = await req("POST", `/api/generations/nope/regenerate`, { fromStage: "script" });
check("regenerate unknown id → 404", badRegen.status === 404);
const badGen = await req("POST", "/api/generations", { topic: "x" });
check("generation validation → 400", badGen.status === 400);

// Co-worker
const brief = await req("GET", "/api/coworker/brief");
check("co-worker brief", brief.json.data?.status === "ready" || brief.json.data?.status === "generating");
const rebuild = await req("POST", "/api/coworker/brief");
check("co-worker rebuild", rebuild.status === 202);
const cw = await req("POST", "/api/coworker/chat", { messages: [{ role: "user", content: "Which products should I stock?" }] });
check("co-worker chat", cw.status === 200 && cw.json.data.reply.length > 20);

// Customers
const noConsent = await req("POST", "/api/customers", { name: "No Consent" });
check("customer without consent rejected", noConsent.status === 400);
const c = await req("POST", "/api/customers", { name: "Smoke Patient", phone: "9876500000", notes: "Hypertension", consent: true, tags: ["bp"] });
check("customer created", c.status === 201);
const cid = c.json.data.id;
const token = c.json.data.accessToken;
const tip = await req("POST", "/api/customers/tips", { topic: "What to eat in the morning", customerId: cid });
check("tip drafted", tip.status === 200 && tip.json.data.body.length > 20);
const sendTip = await req("POST", `/api/customers/${cid}/messages`, { kind: "tip", title: tip.json.data.title, body: tip.json.data.body });
check("tip sent + whatsapp link", sendTip.status === 201 && sendTip.json.data.share.whatsapp.includes("wa.me/919876500000"));
const rx = await req("POST", `/api/customers/${cid}/messages`, { kind: "prescription", prescription: { doctorName: "Dr. Smoke", registrationNumber: "REG-1", items: [{ medicine: "Amlodipine 5 mg", dose: "1 tablet", frequency: "Morning", duration: "30 days" }] } });
check("prescription sent", rx.status === 201);
const portal = await req("GET", `/api/portal/${token}`);
check("portal loads", portal.status === 200 && portal.json.data.messages.length === 2);
check("portal hides private notes", !JSON.stringify(portal.json).includes("Hypertension"));
const ask = await req("POST", `/api/portal/${token}`, { message: "When should I take my tablet?" });
check("assistant restates prescription", ask.status === 200 && ask.json.data.reply.includes("Amlodipine"));
const emerg = await req("POST", `/api/portal/${token}`, { message: "I have severe chest pain" });
check("emergency escalated", emerg.json.data?.escalated === true);
const withdraw = await req("PATCH", `/api/customers/${cid}`, { consent: false });
check("consent withdrawn", withdraw.status === 200 && withdraw.json.data.consentAt === null);
const blocked = await req("POST", `/api/customers/${cid}/messages`, { kind: "note", title: "Hello", body: "Should be blocked" });
check("sending blocked after withdrawal", blocked.status === 403);
const rotated = await req("POST", `/api/customers/${cid}/rotate-link`);
const oldPortal = await req("GET", `/api/portal/${token}`);
check("rotated link revokes old", rotated.status === 200 && oldPortal.status === 404);
const del = await req("DELETE", `/api/customers/${cid}`);
check("customer deleted", del.status === 200);
const bc = await req("POST", "/api/customers/broadcast", { kind: "tip", title: "Stay hydrated", body: "Drink water through the day." });
check("broadcast", bc.status === 200 && bc.json.data.sent >= 1, JSON.stringify(bc.json.data));
const st = await req("PUT", "/api/assistant/settings", { name: "SmileBot", instructions: "Clinic open 10am–8pm" });
check("assistant settings saved", st.json.data?.name === "SmileBot");

// Stock & margins
const stock = await req("GET", "/api/stock");
check("stock analysis", stock.status === 200 && stock.json.data.analyses.length >= 5, JSON.stringify(stock.json.data?.summary));
const paste = stock.json.data.analyses.find((a) => a.product.id === "prod_demo_paste");
check("best supplier uses scheme + credit, not cheapest invoice", paste?.best?.quote.supplier === "Kashi Pharma Distributors", paste?.best?.quote.supplier);
const np = await req("POST", "/api/stock", { name: "Smoke item", mrp: 100, sellingPrice: 95, stock: 2, reorderLevel: 5, monthlySales: 10 });
check("product added", np.status === 201);
const nq = await req("POST", `/api/stock/${np.json.data.id}`, { supplier: "Smoke Wholesale", costPrice: 70, creditDays: 15 });
check("quote added", nq.status === 201);
const after = await req("GET", "/api/stock");
const item = after.json.data.analyses.find((a) => a.product.id === np.json.data.id);
check("new item analysed with reorder", Boolean(item?.best && item.reorder.needed), `${item?.best?.marginPct}%`);
check("product deleted", (await req("DELETE", `/api/stock/${np.json.data.id}`)).status === 200);

// Appointments
const appts = await req("GET", "/api/appointments");
check("appointments + stats", appts.status === 200 && appts.json.data.appointments.length >= 3, JSON.stringify(appts.json.data?.stats));
check("follow-up due from demo data", appts.json.data.followUps.length >= 1);
const na = await req("POST", "/api/appointments", { customerId: "cust_demo_priya", startsAt: new Date(Date.now() + 86_400_000).toISOString(), service: "Smoke check" });
check("appointment booked", na.status === 201);
const rem = await req("POST", `/api/appointments/${na.json.data.id}`);
check("reminder link", rem.status === 200 && rem.json.data.whatsapp.startsWith("https://wa.me/91"), rem.json.data?.text?.slice(0, 60));
const ns = await req("PATCH", `/api/appointments/${na.json.data.id}`, { status: "no-show" });
check("status updated", ns.json.data?.status === "no-show");
const badAp = await req("POST", "/api/appointments", { customerId: "nope", startsAt: new Date().toISOString() });
check("unknown customer rejected", badAp.status === 404);

// Plans: downgrade locks features (API 402 + page shows upgrade), upgrade restores them
check("plan read", (await req("GET", "/api/plan")).json.data?.plan === "pro");
await req("PUT", "/api/plan", { plan: "starter" });
const locked = await req("GET", "/api/stock");
check("starter: stock locked (402)", locked.status === 402, locked.json.error);
check("starter: co-worker locked (402)", (await req("POST", "/api/coworker/chat", { messages: [{ role: "user", content: "hi" }] })).status === 402);
check("starter: content still works", (await req("GET", "/api/generations")).status === 200);
const page = await req("GET", "/stock", undefined, true);
check("starter: /stock shows upgrade card", (await page.text()).replace(/<!-- -->/g, "").includes("Unlock with"));
const portalLocked = await req("GET", "/api/portal/demo-patient-priya");
check("starter: portal still shows messages, assistant off", portalLocked.status === 200 && portalLocked.json.data.assistant.enabled === false);
await req("PUT", "/api/plan", { plan: "growth" });
check("growth (clinic): appointments on", (await req("GET", "/api/appointments")).status === 200);
check("growth (clinic): pharmacy stock still Pro", (await req("GET", "/api/stock")).status === 402);
await req("PUT", "/api/plan", { plan: "pro" });
check("pro: stock back", (await req("GET", "/api/stock")).status === 200);
for (const p of ["/stock", "/appointments", "/plan", "/plan?feature=stock", "/settings", "/coworker", "/customers"]) {
  const r = await req("GET", p, undefined, true);
  check(`page ${p}`, r.status === 200, String(r.status));
}

console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
process.exit(failures ? 1 : 0);
