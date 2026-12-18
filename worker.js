export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cors = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Content-Type": "application/json"
    };

    if (request.method === "OPTIONS") return new Response(null, { headers: cors });

    // 1. 验证卡密接口：GET /api/check-code?code=TEST-001
    if (url.pathname === "/api/check-code") {
      const code = (url.searchParams.get("code") || "").trim().toUpperCase();
      if (!code) return new Response(JSON.stringify({ ok: false, msg: "请输入兑换码" }), { headers: cors });
      const row = await env.DB.prepare("SELECT is_used FROM codes WHERE code = ?").bind(code).first();
      if (!row) return new Response(JSON.stringify({ ok: false, msg: "兑换码不存在" }), { headers: cors });
      if (row.is_used === 1) return new Response(JSON.stringify({ ok: false, msg: "该兑换码已被使用" }), { headers: cors });
      return new Response(JSON.stringify({ ok: true }), { headers: cors });
    }

    // 2. 保存盲盒并核销卡密（生成短链接）：POST /api/save
    if (url.pathname === "/api/save" && request.method === "POST") {
      const { code, data } = await request.json();
      const upperCode = (code || "").trim().toUpperCase();
      const row = await env.DB.prepare("SELECT is_used FROM codes WHERE code = ?").bind(upperCode).first();
      if (!row || row.is_used === 1) {
        return new Response(JSON.stringify({ ok: false, msg: "兑换码无效或已使用" }), { status: 403, headers: cors });
      }
      // 生成 6 位随机短 ID
      const id = Math.random().toString(36).slice(2, 8);
      await env.DB.batch([
        env.DB.prepare("INSERT INTO boxes (id, data) VALUES (?, ?)").bind(id, JSON.stringify(data)),
        env.DB.prepare("UPDATE codes SET is_used = 1, used_at = CURRENT_TIMESTAMP WHERE code = ?").bind(upperCode)
      ]);
      return new Response(JSON.stringify({ ok: true, id }), { headers: cors });
    }

    // 3. 读取盲盒数据接口：GET /api/get?id=xxxxxx
    if (url.pathname === "/api/get") {
      const id = url.searchParams.get("id");
      if (!id) return new Response(JSON.stringify({ ok: false }), { status: 400, headers: cors });
      const row = await env.DB.prepare("SELECT data FROM boxes WHERE id = ?").bind(id).first();
      if (!row) return new Response(JSON.stringify({ ok: false, msg: "未找到该盲盒" }), { status: 404, headers: cors });
      return new Response(JSON.stringify({ ok: true, data: JSON.parse(row.data) }), { headers: cors });
    }

    // 其他所有请求（editor.html / view.html）照常返回静态网页
    return env.ASSETS.fetch(request);
  }
};
