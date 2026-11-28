import { json } from "../lib/http.mjs";
import { listTrains } from "../lib/service.mjs";
import { readState } from "../lib/store.mjs";

export default async () => {
  try {
    return json({ trains: listTrains(await readState()) });
  } catch (error) {
    console.error(error);
    return json({ error: "Gagal membaca master KA.", detail: error.message }, 500);
  }
};
export const config = { path: "/api/trains", method: "GET" };
