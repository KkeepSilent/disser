// In-process transport for the subset of PostgREST used by the HTTP checks.
// Keep the Supabase client, real SQL, constraints and RPCs. Reject unknown syntax.
import assert from "node:assert/strict";

function identifier(value) {
  assert.match(value, /^[a-z_][a-z0-9_]*$/);
  return '"' + value + '"';
}

function projection(table, fields) {
  if (fields === "*" && table === "course_lessons") return "*";
  if (table === "staff_sessions" && fields === "staff_accounts!inner(id,username,role,disabled)") {
    return `(select to_jsonb(a) from (select id,username,role,disabled from public.staff_accounts
      where id=staff_sessions.staff_id) a) as staff_accounts`;
  }
  if (table === "organization_teachers" && fields === "teaching_organizations!inner(id,name,seats)") {
    return `(select to_jsonb(o) from (select id,name,seats from public.teaching_organizations
      where id=organization_teachers.organization_id) o) as teaching_organizations`;
  }
  if (table === "teaching_organizations" &&
      fields === "id,name,seats,organization_teachers(app_users(username),teaching_classes(class_members(student_id)))") {
    return `id,name,seats,array(
      select jsonb_build_object('app_users',jsonb_build_object('username',u.username),
        'teaching_classes',array(select jsonb_build_object('class_members',array(
          select jsonb_build_object('student_id',m.student_id) from public.class_members m where m.class_id=c.id))
          from public.teaching_classes c where c.teacher_id=t.teacher_id and c.organization_id=t.organization_id))
      from public.organization_teachers t join public.app_users u on t.teacher_id=u.id
      where t.organization_id=teaching_organizations.id) as organization_teachers`;
  }
  return fields.split(",").map(identifier).join(",");
}

async function execute(db, request) {
  const { pathname, searchParams: params } = new URL(request.url);
  const match = /^\/rest\/v1\/(rpc\/)?([a-z_]+)$/.exec(pathname);
  assert.ok(match, "Unknown local database route " + pathname);
  const [, rpc, table] = match;
  const name = "public." + identifier(table);
  const values = [];
  const bind = value => "$" + values.push(value !== null && typeof value === "object" ? JSON.stringify(value) : value);
  const { method, headers } = request;
  const body = request.body ? await request.json() : {};
  if (rpc) {
    assert.equal(method, "POST");
    const args = Object.entries(body).map(([k, v]) => identifier(k) + " => " + bind(v));
    const { rows } = await db.query("select to_jsonb(" + name + "(" + args.join(",") + ")) as result", values);
    return Response.json(rows[0].result ?? null);
  }

  const fields = params.get("select");
  const select = fields && projection(table, fields);
  const filters = [];
  for (const [key, expression] of params) {
    if (["select", "order", "limit", "offset"].includes(key)) continue;
    const column = identifier(key);
    if (expression === "is.null") filters.push(column + " is null");
    else if (expression === "in.(buy,sell)") filters.push(column + " in ('buy','sell')");
    else if (expression.startsWith("eq.")) filters.push(column + "=" + bind(expression.slice(3)));
    else if (expression.startsWith("gt.")) filters.push(column + ">" + bind(expression.slice(3)));
    else throw Error("Unsupported filter on " + key);
  }
  const where = filters.length ? " where " + filters.join(" and ") : "";
  let sql, count;
  if (method === "GET") {
    assert.ok(select);
    sql = "select " + select + " from " + name + where;
    if (headers.get("prefer")?.includes("count=exact")) {
      count = (await db.query("select count(*) as n from " + name + where, values)).rows[0].n;
    }
    if (params.has("order")) {
      sql += " order by " + params.get("order").split(",").map(order => {
        assert.match(order, /^[a-z_]+\.(asc|desc)$/);
        return order.replace(".", " ");
      }).join(",");
    }
    for (const key of ["limit", "offset"]) if (params.has(key)) sql += " " + key + " " + bind(params.get(key));
  } else {
    const keys = Object.keys(body);
    if (method === "POST") {
      assert.equal(where, "");
      sql = "insert into " + name + "(" + keys.map(identifier) + ") values (" + keys.map(k => bind(body[k])) + ")";
    } else {
      assert.ok(where);
      if (method === "DELETE") sql = "delete from " + name + where;
      else {
        assert.equal(method, "PATCH");
        sql = "update " + name + " set " + keys.map(k => identifier(k) + "=" + bind(body[k])) + where;
      }
    }
    if (select) sql += " returning " + select;
  }
  if (!select) {
    await db.query(sql, values);
    return new Response(null, { status: 204 });
  }
  // Serialize numeric columns and composite records as the REST API does.
  const result = await db.query("with items as (" + sql + ") select to_jsonb(items) as item from items", values);
  const rows = result.rows.map(row => row.item);
  if (headers.get("accept")?.includes("vnd.pgrst.object")) {
    if (rows.length !== 1) return Response.json({ code: "PGRST116", details: "The result contains " + rows.length + " rows" }, { status: 406 });
    return Response.json(rows[0]);
  }
  return Response.json(rows, { headers: count == null ? {} : { "Content-Range": "*/" + count } });
}

export function localTransport(db) {
  // Use one transaction per REST call. PGlite queues transactions on its
  // single connection, including when two HTTP requests arrive together.
  return async (input, init) => {
    try {
      return await db.transaction(tx => execute(tx, new Request(input, init)));
    } catch (error) {
      if (!/^[A-Z0-9]{5}$/.test(error.code)) {
        console.error("Local database adapter", error.message);
        throw error;
      }
      if (!["P0403", "P0409", "P0002", "23505"].includes(error.code)) console.error(error.code, error.message);
      return Response.json({ code: error.code, message: error.message }, { status: 400 });
    }
  };
}
