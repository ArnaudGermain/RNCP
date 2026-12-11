const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawn, execFileSync } = require("node:child_process");
const { randomBytes } = require("node:crypto");
const { setTimeout: delay } = require("node:timers/promises");
const { PrismaClient } = require("@prisma/client");

test("Permissions JWT, isolation entre entreprises et conflits de planning", async t => {
  const mardi = new Date();
  mardi.setUTCDate(mardi.getUTCDate() + 7 + (9 - mardi.getUTCDay()) % 7);
  const date = mardi.toISOString().slice(0, 10);
  const heureParis = new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Europe/Paris", hour: "2-digit", timeZoneName: "longOffset",
  });
  const offset = heureParis.formatToParts(new Date(date + "T12:00Z"))
    .find(part => part.type === "timeZoneName").value.slice(3);
  const instant = heure => new Date(date + "T" + String(heure).padStart(2, "0") + ":00:00" + offset).toISOString();
  const db = new PrismaClient();
  const ids = [];
  const env = { ...process.env, HOST: "127.0.0.1", PORT: "13827", JWT_SECRET: randomBytes(32).toString("hex") };
  const url = "http://127.0.0.1:" + env.PORT;
  const api = spawn(process.execPath, ["dist/main.js"], { env, stdio: ["ignore", "ignore", "inherit"] });
  t.after(async () => {
    api.kill();
    try {
      await db.$transaction([
        ...[db.utilisateur, db.intervention, db.contrat, db.equipement, db.technicien, db.client]
          .map(model => model.deleteMany({ where: { entrepriseId: { in: ids } } })),
        db.entreprise.deleteMany({ where: { id: { in: ids } } }),
      ]);
    } finally {
      await db.$disconnect();
    }
  });
  for (let i = 0; i < 60; i++) {
    await delay(100);
    assert.equal(api.exitCode, null);
    if (await fetch(url + "/health").then(r => r.ok, () => false)) break;
  }

  async function request(token, method, path, status, body) {
    const headers = { "Content-Type": "application/json" };
    if (token) headers.authorization = "Bearer " + token;
    const response = await fetch(url + path, { method, headers, body: JSON.stringify(body) });
    assert.equal(response.status, status, method + " " + path + " returned " + response.status);
    const result = response.status === 204 ? null : await response.json();
    assert.ok(!JSON.stringify(result).includes("passwordHash"));
    return result;
  }

  async function login(entrepriseId, email, password) {
    const result = await request(null, "POST", "/auth/login", 200, { entrepriseId, email, password });
    return result.accessToken;
  }

  const admins = [];
  const clients = [];
  for (const nom of ["JWT Test A", "JWT Test B"]) {
    const company = await db.entreprise.create({ data: { nom } });
    ids.push(company.id);
    const email = "admin@example.org";
    const password = execFileSync(process.execPath, ["dist/auth/create-admin.js", company.id, email],
      { env, encoding: "utf8" }).trim().split("\n").at(-1);
    const admin = await login(company.id, email, password);
    admins.push(admin);
    clients.push(await request(admin, "POST", "/clients", 201, { nom }));
  }
  const [admin, other] = admins;
  const clientId = clients[0].id;
  const password = randomBytes(24).toString("hex");
  const tech = await request(admin, "POST", "/techniciens", 201, { nom: "Test", prenom: "A", email: "tech@example.org" });
  const equipment = await request(admin, "POST", "/equipements", 201, { nom: "Test", clientId });
  const data = { titre: "Test", type: "CORRECTIVE", clientId, equipementId: equipment.id };
  const job = await request(admin, "POST", "/interventions", 201, { ...data, technicienId: tech.id });
  const free = await request(admin, "POST", "/interventions", 201, data);
  const clientData = { email: "client@example.org", password, role: "CLIENT", clientId };
  await request(admin, "POST", "/utilisateurs", 400, { ...clientData, clientId: clients[1].id });
  const user = await request(admin, "POST", "/utilisateurs", 201, clientData);
  await request(admin, "POST", "/utilisateurs", 201, { email: tech.email, role: "TECHNICIEN", password, technicienId: tech.id });
  let client = await login(ids[0], user.email, password);
  const generic = await request(null, "POST", "/auth/password-reset", 202,
    {entrepriseId:ids[0],email:user.email});
  const unknown = await request(null, "POST", "/auth/password-reset", 202,
    {entrepriseId:ids[0],email:"missing@example.org"});
  assert.equal(generic.message,unknown.message);
  const resetToken = randomBytes(32).toString("base64url");
  const tokenHash = require("node:crypto").createHash("sha256").update(resetToken).digest("hex");
  await db.passwordResetToken.create({data:{tokenHash,utilisateurId:user.id,expiresAt:new Date(Date.now()+60_000)}});
  await request(null,"POST","/auth/password-reset/confirm",204,{token:resetToken,password:"New-Secure-Password-2026"});
  await request(null,"POST","/auth/password-reset/confirm",400,{token:resetToken,password:"Another-Secure-Password-2026"});
  await request(null,"POST","/auth/login",401,{entrepriseId:ids[0],email:user.email,password});
  const resetLogin=await login(ids[0],user.email,"New-Secure-Password-2026");
  await request(client,"GET","/auth/me",401);
  await request(resetLogin,"GET","/auth/me",200);
  client = await login(ids[0],user.email,"New-Secure-Password-2026");
  const expiredToken=randomBytes(32).toString("base64url");
  await db.passwordResetToken.create({data:{tokenHash:require("node:crypto").createHash("sha256").update(expiredToken).digest("hex"),utilisateurId:user.id,expiresAt:new Date(Date.now()-1000)}});
  await request(null,"POST","/auth/password-reset/confirm",400,{token:expiredToken,password:"Another-Secure-Password-2026"});
  const technician = await login(ids[0], tech.email, password);
  await request(null, "POST", "/auth/login", 401, { entrepriseId: ids[1], email: user.email, password });
  await request(client + "x", "GET", "/auth/me", 401);
  await request(null, "GET", "/clients", 401);
  await request(other, "GET", "/clients/" + clientId, 404);
  await request(other, "PATCH", "/utilisateurs/" + user.id, 404, { actif: false });
  await request(client, "GET", "/utilisateurs", 403);
  await request(client, "POST", "/clients", 403, { nom: "Tentative" });
  const unrelated = await request(admin, "POST", "/clients", 201, { nom: "Autre" });
  for (const token of [client, technician]) {
    await request(token, "GET", "/clients/" + unrelated.id, 404);
    assert.deepEqual((await request(token, "GET", "/clients", 200)).map(c => c.id), [clientId]);
    await request(token, "GET", "/equipements/" + equipment.id, 200);
  }
  const path = "/interventions/" + job.id;
  await request(client, "PATCH", path, 403, { statut: "TERMINEE" });
  await request(technician, "PATCH", path, 403, { technicienId: null });
  await request(technician, "PATCH", "/interventions/" + free.id, 404, { statut: "EN_COURS" });
  const slot = { technicienId: tech.id, statut: "PLANIFIEE",
    planifieePour: instant(9), finPrevue: instant(10) };
  await request(technician, "PATCH", path, 403, slot);
  await request(other, "PATCH", path, 404, slot);
  await request(admin, "PATCH", path, 400, { ...slot, finPrevue: slot.planifieePour });
  const horaires = "/disponibilites/" + tech.id;
  const semaine = [[], [["09:00","12:00"],["14:00","18:00"]], [], [], [], [], []];
  const config = {version:0,semaine,absences:[
    {type:"CONGE",debut:date + "T14:00",fin:date + "T15:00"},
    {type:"ABSENCE",debut:date + "T16:00",fin:date + "T17:00"},
  ]};
  await request(technician,"GET","/disponibilites",403);
  await request(client,"PUT",horaires,403,config);
  await request(other,"PUT",horaires,404,config);
  await request(admin,"PUT",horaires,400,{...config,absences:config.absences.concat(config.absences)});
  await request(admin,"PUT",horaires,200,config);
  await request(admin,"PUT",horaires,409,config);
  assert.deepEqual(await request(other,"GET","/disponibilites",200),[]);
  for (const h of [12,14,16]) {
    await request(admin,"PATCH",path,409,{...slot,planifieePour:instant(h),finPrevue:instant(h+1)});
  }
  await request(admin,"PATCH",path,200,{...slot,planifieePour:instant(15),finPrevue:instant(16)});
  await request(admin,"PUT",horaires,409,{version:1,semaine:Array.from({length:7},()=>[]),absences:[]});
  const paths = [path, "/interventions/" + free.id];
  const responses = await Promise.all(paths.map(route => fetch(url + route, {
    method: "PATCH", headers: { Authorization: "Bearer " + admin, "Content-Type": "application/json" },
    body: JSON.stringify(slot),
  })));
  assert.deepEqual(responses.map(r=>r.status).sort(), [200,409]);
  const next = paths[responses.findIndex(r=>r.status===409)];
  await request(admin, "PATCH", next, 200, { ...slot, planifieePour: slot.finPrevue, finPrevue: instant(11) });
  await request(admin, "PATCH", paths[1], 200, { statut: "A_PLANIFIER", planifieePour: null, finPrevue: null, technicienId: null });
  await request(technician, "PATCH", path, 200, { statut: "EN_COURS", compteRendu: "Diagnostic" });
  await request(admin, "PATCH", path, 200, { statut: "ANNULEE" });
  await request(technician, "PATCH", path, 404, { statut: "EN_COURS" });
  await request(other, "DELETE", path, 404);
  await request(technician, "DELETE", path, 403);
  await request(admin, "PATCH", "/techniciens/" + tech.id, 200, { actif: false });
  await request(technician, "GET", "/auth/me", 401);
  const route = "/utilisateurs/" + user.id;
  const edit = { email: "nouveau@example.org", role: "TECHNICIEN", technicienId: tech.id, actif: true };
  await request(client, "PUT", route, 403, edit);
  await request(other, "PUT", route, 404, edit);
  await request(admin, "PUT", route, 400, { ...edit, clientId });
  await request(admin, "PUT", route, 400, { ...edit, role: "CLIENT", technicienId: null, clientId: clients[1].id });
  await request(admin, "PUT", route, 409, { ...edit, email: tech.email });
  const self = await request(admin, "GET", "/auth/me", 200);
  await request(admin, "PUT", "/utilisateurs/" + self.id, 400, edit);
  await request(admin, "PATCH", "/techniciens/" + tech.id, 200, { actif: true });
  const updated = await request(admin, "PUT", route, 200, edit);
  assert.equal(updated.clientId, null);
  await request(client, "GET", "/auth/me", 401);
  const fresh = await login(ids[0], edit.email, "New-Secure-Password-2026");
  assert.equal((await request(fresh, "GET", "/auth/me", 200)).role, "TECHNICIEN");
  for (const actif of [false, true]) {
    await request(admin, "PATCH", "/utilisateurs/" + user.id, 200, { actif });
    await request(fresh, "GET", "/auth/me", 401);
  }
});
