/* FaiZab product admin. Reads /config.js from the main site. Real protection is in the Firestore rules. */
firebase.initializeApp(FIREBASE_CONFIG);
const auth = firebase.auth(), db = firebase.firestore(), col = db.collection("products");
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const tk = n => "৳ " + Number(n).toLocaleString("en-US");
let items = [], editId = null;

$("#cols").innerHTML = Array.from({ length: 8 }, (_, i) => `<input class="c" placeholder="Color ${i + 1}" aria-label="Color ${i + 1}">`).join("");
$("#szs").innerHTML = SIZES.map(s => `<div class="cell"><span>${s}</span><input class="s" data-s="${s}" type="number" min="0" placeholder="0" aria-label="Stock ${s}"></div>`).join("");

$("#in").onclick = () => auth.signInWithPopup(new firebase.auth.GoogleAuthProvider()).catch(() => say("Login failed.", 1));
$("#out").onclick = () => auth.signOut();
auth.onAuthStateChanged(async u => {
  $("#out").hidden = !u; $("#who").textContent = u ? u.email : "";
  $("#gate").hidden = !!u; $("#panel").hidden = true; $("#deny").hidden = true;
  if (!u) return;
  try { await db.collection("orders").limit(1).get(); $("#panel").hidden = false; load(); }
  catch (e) {
    if (e.code === "permission-denied") { $("#dm").textContent = u.email; $("#deny").hidden = false; }
    else { $("#panel").hidden = false; load(); }
  }
});
function say(t, bad) { const m = $("#msg"); m.textContent = t; m.className = bad ? "er" : "ok"; }

async function load() {
  try {
    const s = await col.orderBy("createdAt", "desc").get();
    items = s.docs.map(d => ({ id: d.id, ...d.data() }));
  } catch (e) { items = []; say("Could not load products.", 1); }
  draw();
}
const total = p => SIZES.reduce((a, s) => a + Number(p.sizes?.[s] || 0), 0);
function draw() {
  $("#cnt").textContent = `(${items.length})`;
  $("#list").innerHTML = items.length ? items.map(p => `<tr>
    <td><img src="${esc(p.images?.[0] || "")}" alt=""></td>
    <td><span class="nm" onclick="tog('${p.id}')">${esc(p.name)}</span>${p.hotDeal ? " 🔥" : ""}</td>
    <td>${tk(p.price)}${p.oldPrice > p.price ? `<br><small><s>${tk(p.oldPrice)}</s></small>` : ""}</td>
    <td>${total(p)}</td>
    <td><button class="btn alt sm" onclick="edit('${p.id}')">Edit</button> <button class="btn del sm" onclick="del('${p.id}')">Delete</button></td></tr>
    <tr class="dt" id="d-${p.id}" hidden><td></td><td colspan="4">${SIZES.map(s => `${s}: <b>${Number(p.sizes?.[s] || 0)}</b>`).join(" &nbsp; ")}${p.colors?.length ? `<br>Colors: ${p.colors.map(esc).join(", ")}` : ""}</td></tr>`).join("")
    : `<tr><td colspan="5">No products yet.</td></tr>`;
}
const tog = id => { const r = $("#d-" + id); r.hidden = !r.hidden; };

async function upload(file) {
  const fd = new FormData(); fd.append("file", file); fd.append("upload_preset", CLOUDINARY.uploadPreset);
  const r = await fetch(`https://api.cloudinary.com/v1_1/${CLOUDINARY.cloudName}/image/upload`, { method: "POST", body: fd });
  if (!r.ok) throw new Error("upload");
  return (await r.json()).secure_url;
}

$("#f").onsubmit = async e => {
  e.preventDefault();
  const b = $("#save"), files = [...$("#imgs").files], old = editId ? items.find(x => x.id === editId) : null;
  if (!files.length && !old?.images?.length) return say("Please choose at least one image.", 1);
  b.disabled = true; say("Saving... uploading images may take a moment.");
  try {
    const images = files.length ? await Promise.all(files.map(upload)) : old.images;
    const sizes = {}; document.querySelectorAll(".s").forEach(i => sizes[i.dataset.s] = Number(i.value || 0));
    const data = {
      name: $("#name").value.trim(), price: Number($("#price").value), oldPrice: Number($("#old").value || 0),
      hotDeal: $("#hot").checked, desc: $("#desc").value.trim(), images, sizes,
      colors: [...document.querySelectorAll(".c")].map(i => i.value.trim()).filter(Boolean)
    };
    if (editId) await col.doc(editId).update(data);
    else await col.add({ ...data, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
    reset(); say("Saved.", 0); await load();
  } catch (err) {
    say(err.code === "permission-denied" ? "This Google account is not an admin." : "Could not save. Please try again.", 1);
  }
  b.disabled = false;
};

function reset() {
  editId = null; $("#f").reset(); $("#ft").textContent = "Add new product";
  $("#cancel").hidden = true; $("#imgnote").textContent = "";
}
$("#cancel").onclick = () => { reset(); say(""); };
function edit(id) {
  const p = items.find(x => x.id === id); if (!p) return;
  editId = id; $("#ft").textContent = "Edit product"; $("#cancel").hidden = false;
  $("#name").value = p.name || ""; $("#price").value = p.price || ""; $("#old").value = p.oldPrice || "";
  $("#hot").checked = !!p.hotDeal; $("#desc").value = p.desc || "";
  document.querySelectorAll(".c").forEach((i, k) => i.value = p.colors?.[k] || "");
  document.querySelectorAll(".s").forEach(i => i.value = p.sizes?.[i.dataset.s] || "");
  $("#imgs").value = ""; $("#imgnote").textContent = "Leave empty to keep the current images. Choosing new images replaces them.";
  scrollTo({ top: 0, behavior: "smooth" });
}
async function del(id) {
  const p = items.find(x => x.id === id);
  if (!confirm(`Delete "${p?.name}"? This cannot be undone.`)) return;
  try { await col.doc(id).delete(); if (editId === id) reset(); await load(); }
  catch (e) { say("Could not delete. Is this an admin account?", 1); }
}
