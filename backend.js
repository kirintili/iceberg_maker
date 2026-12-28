const sb = supabase.createClient(CONFIG.url, CONFIG.key);
const picUrl = name => sb.storage.from("pics").getPublicUrl(name).data.publicUrl;
const check = ({ data, error }) => { if (error) throw error; return data; };

async function signIn() {
  if (check(await sb.auth.getSession()).session) return;
  const el = id => document.getElementById(id);
  el("login").addEventListener("cancel", e => e.preventDefault());
  el("login").showModal();
  await new Promise(done => {
    const go = async () => {
      const { error } = await sb.auth.signInWithPassword({ email: CONFIG.email, password: el("pw").value });
      if (error) { el("err").textContent = error.message; return; }
      el("login").close(); done();
    };
    el("enter").onclick = go;
    el("pw").onkeydown = e => { if (e.key === "Enter") go(); };
  });
}

// ?b=name picks a separate iceberg; no ?b is the original one
const board = (new URLSearchParams(location.search).get("b") || "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 30);
const full = path => board ? board + ":" + path : path;

async function connect() {
  await signIn();
  const watchers = [];
  const refresh = () => watchers.forEach(w => w());
  sb.channel("items").on("postgres_changes", { event: "*", schema: "public", table: "items" }, refresh)
    .subscribe(status => { if (status === "SUBSCRIBED") refresh(); });

  const watch = (load, fail) => {
    let latest = 0;
    const run = async () => {
      const n = ++latest;
      try { const send = await load(); if (n === latest) send(); } catch (e) { fail(e); }
    };
    watchers.push(run); run();
  };
  const table = () => sb.from("items");

  const db = {
    doc: (name, path = full(name)) => ({
      async set(data) { check(await table().upsert({ path, data })); refresh(); },
      async update(patch) { check(await sb.rpc("merge_item", { p: path, patch })); refresh(); },
      async delete() { check(await table().delete().eq("path", path)); refresh(); },
      onSnapshot(cb, fail) {
        watch(async () => {
          const row = check(await table().select("data").eq("path", path).maybeSingle());
          return () => cb({ exists: !!row, data: () => row.data });
        }, fail);
      }
    }),
    collection: name => ({
      onSnapshot(cb, fail) {
        watch(async () => {
          const rows = check(await table().select().like("path", full(name) + "/%"));
          return () => cb({ docs: rows.map(r => ({ id: r.path.split("/")[1], data: () => r.data })) });
        }, fail);
      }
    })
  };

  const assets = {
    async upload(blob) {
      const id = crypto.randomUUID() + "." + blob.type.split("/")[1];
      check(await sb.storage.from("pics").upload(id, blob, { contentType: blob.type }));
      return { id };
    },
    async delete(id) { check(await sb.storage.from("pics").remove([id])); }
  };
  return { db, assets };
}
