// Push notification ke HP (Web Push). Kunci VAPID diambil dari environment variable Netlify.
import * as webpush from "web-push";
import { mutateJSON, readJSON } from "./store.mjs";

const SUBS_KEY = "push-subscriptions-v1";

export function pushPublicKey() {
  return process.env.VAPID_PUBLIC_KEY || null;
}
export function pushConfigured() {
  return Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

export function validSubscription(sub) {
  return sub && typeof sub.endpoint === "string" && /^https:\/\//.test(sub.endpoint) && sub.endpoint.length < 1000
    && sub.keys && typeof sub.keys.p256dh === "string" && typeof sub.keys.auth === "string";
}

export async function addSubscription(sub) {
  return mutateJSON(SUBS_KEY, { subs: [] }, (data) => {
    data.subs = data.subs.filter((s) => s.endpoint !== sub.endpoint);
    data.subs.push({ endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth }, created_at: new Date().toISOString() });
    if (data.subs.length > 5000) data.subs.splice(0, data.subs.length - 5000);
    return data.subs.length;
  });
}

export async function removeSubscription(endpoint) {
  return mutateJSON(SUBS_KEY, { subs: [] }, (data) => {
    data.subs = data.subs.filter((s) => s.endpoint !== endpoint);
    return data.subs.length;
  });
}

/** Kirim satu notifikasi ke semua pelanggan; hapus langganan yang sudah tidak berlaku. */
export async function sendToAll(payload) {
  if (!pushConfigured()) return { sent: 0, failed: 0, configured: false };
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "https://tamankeretadao2026.netlify.app", process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
  const { subs } = await readJSON(SUBS_KEY, { subs: [] });
  const body = JSON.stringify(payload);
  const results = await Promise.allSettled(subs.map((s) => webpush.sendNotification(s, body, { TTL: 86400, urgency: "high" })));
  const gone = [];
  let sent = 0;
  results.forEach((r, i) => {
    if (r.status === "fulfilled") sent++;
    else if ([404, 410].includes(r.reason?.statusCode)) gone.push(subs[i].endpoint);
  });
  if (gone.length) await mutateJSON(SUBS_KEY, { subs: [] }, (data) => { data.subs = data.subs.filter((s) => !gone.includes(s.endpoint)); });
  return { sent, failed: subs.length - sent, configured: true };
}

export function noticeToPush(notice) {
  const lines = notice.items.slice(0, 3).map((i) => `KA ${i.ka} ${i.name}, ${i.period}: ${i.text}`);
  if (notice.items.length > 3) lines.push(`+${notice.items.length - 3} perubahan lain`);
  return { title: notice.title, body: lines.join("\n"), url: notice.firstDate ? `/?date=${notice.firstDate}` : "/", tag: `notice-${notice.id}` };
}
