// GET /api/admin/activity — কে কখন কী করেছে (শুধু মালিক)
import { json, bad } from "../../../lib/shared.js";
export async function onRequestGet({ env, data }) {
  if (!data.user.owner) return bad("শুধু মালিক এটা দেখতে পারবেন", 403);
  const { results } = await env.DB.prepare("SELECT at, who, action, detail FROM activity ORDER BY id DESC LIMIT 300").all();
  return json({ ok: true, activity: results });
}
