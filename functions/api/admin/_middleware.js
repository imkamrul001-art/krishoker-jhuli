// /api/admin/* — শুধু লগইন করা মালিক/মডারেটর; কে কোন কাজ পারবে তা প্রতিটি ফাইলে can() দিয়ে দেখা হয়
import { bad, ensureCatalog } from "../../../lib/shared.js";
import { currentStaff } from "../../../lib/staff.js";

export async function onRequest(context) {
  const { request, env } = context, url = new URL(request.url);
  // অন্য সাইট থেকে পাঠানো অনুরোধ আটকানো
  const origin = request.headers.get("origin");
  if (request.method !== "GET" && origin && origin !== url.origin) return bad("ভুল অনুরোধ", 403);
  await ensureCatalog(env);
  if (url.pathname.replace(/\/+$/, "") === "/api/admin/login") return context.next();
  const user = await currentStaff(request, env);
  if (!user) return bad("আবার লগইন করুন", 401);
  context.data.user = user;
  return context.next();
}
