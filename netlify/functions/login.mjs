import { json, login } from "../lib/http.mjs";

export default async (req) => {
  const body = await req.json().catch(() => ({}));
  const result = login(body.username, body.password);
  if (result.error) {
    await new Promise((r) => setTimeout(r, 700)); // perlambat tebak-tebakan password
    return json({ error: result.error }, result.status);
  }
  return json(result);
};
export const config = { path: "/api/login", method: "POST" };
