import { json, requireAdmin } from "../lib/http.mjs";
import { updateRuleDates } from "../lib/service.mjs";
import { mutateState } from "../lib/store.mjs";

export default async (req) => {
  const unauthorized = requireAdmin(req);
  if (unauthorized) return unauthorized;
  try {
    const body = await req.json();
    const result = await mutateState((state) => updateRuleDates(state, Number(body.ruleId), { mode: body.mode, start: body.start, end: body.end }));
    return result.error ? json({ error: result.error }, result.status) : json(result);
  } catch (error) {
    console.error(error);
    return json({ error: "Gagal mengoreksi tanggal.", detail: error.message }, 500);
  }
};
export const config = { path: "/api/rules/update", method: "POST" };
