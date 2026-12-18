const $ = (selector) => document.querySelector(selector);
const api = "/api/blog/admin/posts";
const contactApi = "/api/contact/admin";
let posts = [];
let messages = [];

const today = () => new Date().toISOString().slice(0, 10);
const slugify = (value) =>
  value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function showOnly(id) {
  ["#loading", "#login-panel", "#set-password-panel", "#forbidden-panel", "#editor-app", "#messages-app"].forEach((selector) => {
    $(selector).hidden = selector !== id;
  });
}

function detectAuthToken() {
  const hash = location.hash.slice(1);
  const match = hash.match(/(invite|recovery)_token=([^&]+)/);
  if (!match) return null;
  return { kind: match[1], token: decodeURIComponent(match[2]) };
}

function clearForm() {
  $("#post-form").reset();
  $("#post-id").value = "";
  $("#post-author").value = "Dr. Mark Hagen";
  $("#post-date").value = today();
  $("#post-time").value = "07:00";
  $("#post-featured-image").value = "";
  $("#image-preview-wrap").hidden = true;
  $("#delete-post-button").hidden = true;
  $("#save-message").textContent = "";
  document.querySelectorAll(".post-list button").forEach((button) => button.classList.remove("active"));
}

function fillForm(post) {
  $("#post-id").value = post.id;
  $("#post-title").value = post.title;
  $("#post-slug").value = post.slug;
  $("#post-description").value = post.description;
  $("#post-author").value = post.author;
  const scheduled = new Date(post.date);
  const easternParts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(scheduled).reduce((a, p) => (a[p.type] = p.value, a), {});
  $("#post-date").value = `${easternParts.year}-${easternParts.month}-${easternParts.day}`;
  $("#post-time").value = `${easternParts.hour}:${easternParts.minute}`;
  $("#post-status").value = post.status;
  $("#post-featured-image").value = post.featuredImage || "";
  $("#post-image-alt").value = post.imageAlt || "";
  $("#post-body").value = post.body;
  $("#delete-post-button").hidden = false;
  if (post.featuredImage) {
    $("#image-preview").src = post.featuredImage;
    $("#image-preview").alt = post.imageAlt || "";
    $("#image-preview-wrap").hidden = false;
  } else {
    $("#image-preview-wrap").hidden = true;
  }
}

function renderList() {
  const list = $("#post-list");
  list.innerHTML = "";
  if (!posts.length) {
    list.innerHTML = "<p>No posts yet. Create the first one.</p>";
    return;
  }
  posts.forEach((post) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.id = post.id;
    button.innerHTML = `<strong></strong><small></small>`;
    button.querySelector("strong").textContent = post.title;
    const isScheduled = post.status === "scheduled" || (post.status === "published" && new Date(post.date) > new Date());
    const displayStatus = isScheduled ? "Scheduled" : post.status;
    button.querySelector("small").textContent = `${displayStatus} · ${new Date(post.date).toLocaleString("en-US", { timeZone: "America/New_York", dateStyle: "medium", timeStyle: "short" })} ET`;
    button.addEventListener("click", () => {
      document.querySelectorAll(".post-list button").forEach((item) => item.classList.remove("active"));
      button.classList.add("active");
      fillForm(post);
    });
    list.append(button);
  });
}

async function loadPosts() {
  const response = await fetch(api, { credentials: "same-origin" });
  if (response.status === 401) return showOnly("#login-panel");
  if (response.status === 403) return showOnly("#forbidden-panel");
  if (!response.ok) throw new Error("Could not load posts.");
  posts = await response.json();
  showOnly("#editor-app");
  renderList();
  clearForm();
  refreshUnreadBadge();
}

function updateUnreadBadge() {
  const unread = messages.filter((message) => !message.read).length;
  const badge = $("#unread-badge");
  badge.textContent = String(unread);
  badge.hidden = unread === 0;
}

async function refreshUnreadBadge() {
  try {
    const response = await fetch(contactApi, { credentials: "same-origin" });
    if (!response.ok) return;
    messages = await response.json();
    updateUnreadBadge();
  } catch {
    // Non-critical — the badge just won't update this time.
  }
}

function renderMessages() {
  const list = $("#message-list");
  list.innerHTML = "";
  if (!messages.length) {
    list.innerHTML = "<p>No messages yet.</p>";
    return;
  }
  messages.forEach((message) => {
    const card = document.createElement("article");
    card.className = message.read ? "message-card" : "message-card unread";

    const submitted = new Date(message.submittedAt);
    const details = [
      ["Phone", message.phone],
      ["Preferred contact", message.preferredContact],
      ["Membership interest", message.membershipInterest],
      ["Best time to contact", message.bestTime],
      ["Consent to be contacted", message.consent ? "Yes" : "No"],
    ].filter(([, value]) => value);

    card.innerHTML = `
      <div class="message-card-header">
        <h3></h3>
        <span class="message-card-meta"></span>
      </div>
      <dl></dl>
      <p class="message-card-question"></p>
      <div class="message-card-actions">
        <button type="button" class="secondary-button" data-action="toggle-read">${message.read ? "Mark unread" : "Mark read"}</button>
        <button type="button" class="danger-button" data-action="delete">Delete</button>
      </div>
    `;
    card.querySelector("h3").textContent = `${message.fullName} — ${message.email}`;
    card.querySelector(".message-card-meta").textContent = submitted.toLocaleString();
    const dl = card.querySelector("dl");
    details.forEach(([label, value]) => {
      const dt = document.createElement("dt");
      dt.textContent = label;
      const dd = document.createElement("dd");
      dd.textContent = value;
      dl.append(dt, dd);
    });
    card.querySelector(".message-card-question").textContent = message.mainQuestion;

    card.querySelector('[data-action="toggle-read"]').addEventListener("click", async () => {
      const response = await fetch(`${contactApi}?id=${encodeURIComponent(message.id)}`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ read: !message.read }),
      });
      if (!response.ok) return;
      await loadMessages();
    });
    card.querySelector('[data-action="delete"]').addEventListener("click", async () => {
      if (!confirm("Delete this message permanently?")) return;
      const response = await fetch(`${contactApi}?id=${encodeURIComponent(message.id)}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (!response.ok) return;
      await loadMessages();
    });

    list.append(card);
  });
}

async function loadMessages() {
  const response = await fetch(contactApi, { credentials: "same-origin" });
  if (response.status === 401) return showOnly("#login-panel");
  if (response.status === 403) return showOnly("#forbidden-panel");
  if (!response.ok) throw new Error("Could not load messages.");
  messages = await response.json();
  updateUnreadBadge();
  renderMessages();
}

$("#show-messages-button").addEventListener("click", async () => {
  showOnly("#messages-app");
  await loadMessages();
});
$("#show-posts-button").addEventListener("click", () => showOnly("#editor-app"));

$("#set-password-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const password = $("#set-password-password").value;
  const confirm = $("#set-password-confirm").value;
  $("#set-password-message").textContent = "Saving…";
  if (password !== confirm) {
    $("#set-password-message").textContent = "Passwords do not match.";
    return;
  }
  const response = await fetch("/api/blog/accept-invite", {
    method: "POST",
    credentials: "same-origin",
    body: new URLSearchParams({
      token: $("#set-password-token").value,
      kind: $("#set-password-kind").value,
      password,
      confirm,
    }),
  });
  if (!response.ok) {
    $("#set-password-message").textContent = await response.text();
    return;
  }
  location.href = "/admin/";
});

$("#new-post-button").addEventListener("click", clearForm);
$("#post-title").addEventListener("input", () => {
  if (!$("#post-id").value) $("#post-slug").value = slugify($("#post-title").value);
});

$("#post-image-file").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  $("#save-message").textContent = "Uploading image…";
  const response = await fetch("/api/blog/admin/upload", {
    method: "POST",
    credentials: "same-origin",
    headers: {
      "content-type": file.type,
      "x-file-name": encodeURIComponent(file.name),
    },
    body: file,
  });
  if (!response.ok) {
    $("#save-message").textContent = await response.text();
    return;
  }
  const result = await response.json();
  $("#post-featured-image").value = result.url;
  $("#image-preview").src = result.url;
  $("#image-preview").alt = $("#post-image-alt").value;
  $("#image-preview-wrap").hidden = false;
  $("#save-message").textContent = "Image uploaded.";
});

$("#post-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("#save-message").textContent = "Saving…";
  const payload = {
    id: $("#post-id").value || undefined,
    title: $("#post-title").value.trim(),
    slug: slugify($("#post-slug").value),
    description: $("#post-description").value.trim(),
    author: $("#post-author").value.trim(),
    date: `${$("#post-date").value}T${$("#post-time").value}:00`,
    status: $("#post-status").value,
    featuredImage: $("#post-featured-image").value,
    imageAlt: $("#post-image-alt").value.trim(),
    body: $("#post-body").value,
  };
  const response = await fetch(api, {
    method: payload.id ? "PUT" : "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    $("#save-message").textContent = await response.text();
    return;
  }
  const saved = await response.json();
  $("#save-message").textContent = "Saved.";
  await loadPosts();
  const button = document.querySelector(`.post-list button[data-id="${CSS.escape(saved.id)}"]`);
  if (button) button.click();
});

$("#delete-post-button").addEventListener("click", async () => {
  const id = $("#post-id").value;
  if (!id || !confirm("Delete this post permanently?")) return;
  const response = await fetch(`${api}?id=${encodeURIComponent(id)}`, {
    method: "DELETE",
    credentials: "same-origin",
  });
  if (!response.ok) {
    $("#save-message").textContent = await response.text();
    return;
  }
  await loadPosts();
});

const authToken = detectAuthToken();
if (authToken) {
  history.replaceState(null, "", location.pathname + location.search);
  $("#set-password-token").value = authToken.token;
  $("#set-password-kind").value = authToken.kind;
  if (authToken.kind === "recovery") {
    $("#set-password-heading").textContent = "Reset your password";
    $("#set-password-copy").textContent = "Choose a new password for your blog editor account.";
  }
  showOnly("#set-password-panel");
} else {
  loadPosts().catch((error) => {
    $("#loading").innerHTML = `<p>${error.message}</p>`;
  });
}

/* Private editor-only batch scheduling. A preview never writes posts. */
function setupBulkImport() {
  const toolbar = document.querySelector("#editor-app .toolbar-actions");
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "secondary-button";
  trigger.id = "bulk-import-button";
  trigger.textContent = "Import scheduled posts";
  toolbar.prepend(trigger);
  const panel = document.createElement("section");
  panel.className = "panel stack-form";
  panel.id = "bulk-import-panel";
  panel.hidden = true;
  panel.innerHTML = `<h2>Import scheduled posts</h2>
    <p>Select a JSON file containing future posts. Preview checks URLs and dates without saving. Exact existing posts are skipped; conflicts stop the import. Only scheduled posts are accepted.</p>
    <label>Post JSON file <input id="bulk-import-file" type="file" accept=".json,application/json"></label>\n    <label>Or paste post JSON <textarea id="bulk-import-json" rows="4" placeholder="Paste the contents of a scheduled posts JSON file"></textarea></label>
    <div class="form-actions">
      <button type="button" class="secondary-button" id="bulk-preview">Preview import</button>
      <button type="button" class="primary-button" id="bulk-save" disabled>Schedule posts</button>
      <button type="button" class="secondary-button" id="bulk-close">Close</button>
    </div>
    <p id="bulk-result" class="save-message" role="status" aria-live="polite"></p>
    <ol id="bulk-list"></ol>`;
  document.querySelector("#editor-app .editor-toolbar").after(panel);
  const file = $("#bulk-import-file"), raw = $("#bulk-import-json"), preview = $("#bulk-preview"), save = $("#bulk-save"),
    close = $("#bulk-close"), result = $("#bulk-result"), list = $("#bulk-list");
  let prepared = null;
  const invalidate = () => { prepared = null; save.disabled = true; list.replaceChildren(); result.textContent = ""; };
  trigger.addEventListener("click", () => { panel.hidden = !panel.hidden; });
  close.addEventListener("click", () => { panel.hidden = true; });
  file.addEventListener("change", invalidate);\n  raw.addEventListener("input", invalidate);
  const request = async (bulk, previewOnly) => {
    const response = await fetch(api, {method: "POST", credentials:"same-origin",
      headers: {"content-type":"application/json"}, body: JSON.stringify({bulk, preview:previewOnly})});
    if (!response.ok) throw new Error(await response.text());
    return response.json();
  };
  preview.addEventListener("click", async () => {
    invalidate();
    if (!file.files[0] && !raw.value.trim()) { result.textContent = "Select a JSON file or paste its contents first."; return; }\n    if (file.files[0] && raw.value.trim()) { result.textContent = "Choose only one source: file or pasted JSON."; return; }
    preview.disabled = true;
    file.disabled = true;
    result.textContent = "Checking existing posts…";
    try {
      const parsed = JSON.parse(file.files[0] ? await file.files[0].text() : raw.value);
      if (!Array.isArray(parsed)) throw new Error("Expected an array of posts.");
      const rows = parsed.map(p => ({
        title:p.title, slug:p.slug, description:p.summary ?? p.description,
        author:p.author, date:p.date ?? (p.publish_date + "T" + p.publish_time + ":00"),
        status:String(p.status || "").toLowerCase(),
        featuredImage:p.featured_image ?? p.featuredImage ?? "", imageAlt:p.featured_image_description ?? p.imageAlt ?? "",
        body:p.article ?? p.body
      }));
      const response = await request(rows, true);
      prepared = rows;
      for (const row of response.posts) {
        const li = document.createElement("li");
        li.textContent = row.title + " — " + new Date(row.date).toLocaleString("en-US", { timeZone:"America/New_York", dateStyle:"medium", timeStyle:"short" }) + " ET — " + row.action;
        list.append(li);
      }
      result.textContent = "Preview: " + response.create + " new scheduled posts; " + response.skip + " already present. Nothing saved.";
      save.disabled = response.create === 0;
    } catch (error) { result.textContent = error.message; }
    finally { preview.disabled = false; file.disabled = raw.disabled = false; }
  });
  save.addEventListener("click", async () => {
    if (!prepared) return;
    const rows = prepared;
    save.disabled = preview.disabled = file.disabled = raw.disabled = close.disabled = true;
    result.textContent = "Scheduling " + rows.length + " posts. Please keep this page open…";
    try {
      const response = await request(rows, false);
      result.textContent = "Scheduled: " + response.created + " new posts; " + response.skipped + " exact existing posts. Refreshing list…";
      await loadPosts();
      result.textContent = "Import complete: " + response.created + " new posts scheduled; " + response.skipped + " exact existing posts skipped.";
      prepared = null;
    } catch (error) {
      result.textContent = "Import stopped: " + error.message + " Preview the same file again to safely resume; already saved posts will be skipped.";
      prepared = null;
    } finally { preview.disabled = file.disabled = raw.disabled = close.disabled = false; }
  });
}
setupBulkImport();
