// The guest account behind everything a visitor does on the landing page: one
// per visit, made the first time something has to reach the server.
import api, { saveAuth } from "../../lib/api";

let making = null;

export function ensureGuest() {
  making ??= api.post("/auth/guest").then(({ data }) => { saveAuth(data); return data.user; });
  making.catch(() => { making = null; }); // the next try may work
  return making;
}
