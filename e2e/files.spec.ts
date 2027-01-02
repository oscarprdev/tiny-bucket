import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

import { E2E_DEMO_FOLDER, E2E_OTHER_USER, E2E_PROXY_KEY, E2E_PROXY_URL, E2E_USER } from "./env";

async function signIn(page: Page, user = E2E_USER) {
  await page.goto("/login");
  await page.getByRole("textbox", { name: "Email" }).fill(user.email);
  await page.getByLabel("Password").fill(user.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/files$/);
}

/** Leaves the browser with a session cookie Auth Manager no longer knows. */
async function useEndedSession(page: Page, baseURL = "") {
  await page.context().addCookies([{ name: "tb_session", value: "ended-session", url: baseURL }]);
}

test("sends signed-out visitors to sign in, and back where they were after", async ({ page }) => {
  await page.goto("/files?view=1");
  await expect(page).toHaveURL(/\/login\?next=/);

  await page.getByRole("textbox", { name: "Email" }).fill(E2E_USER.email);
  await page.getByLabel("Password").fill("not the password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("That email or password isn't right.")).toBeVisible();

  await page.getByLabel("Password").fill(E2E_USER.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/files\?view=1$/);
});

test("lets a visitor whose session ended sign in again", async ({ page, baseURL }) => {
  await useEndedSession(page, baseURL);
  await page.goto("/files");
  await expect(page).toHaveURL(/\/login$/);
  // Next follows a streamed redirect with a delayed meta refresh. A full load
  // cancels it, so it can't reload the form halfway through signing in.
  await page.goto("/login");

  await page.getByRole("textbox", { name: "Email" }).fill(E2E_USER.email);
  await page.getByLabel("Password").fill(E2E_USER.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/files$/);

  await page.reload();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await expect(page).toHaveURL(/\/files$/);
});

test("opens the sign-in and sign-up pages with an ended session", async ({ page, baseURL }) => {
  await useEndedSession(page, baseURL);

  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/signup");
  await expect(page.getByRole("button", { name: "Create account" })).toBeVisible();
  await expect(page).toHaveURL(/\/signup$/);
});

test("keeps an ended session away from files", async ({ page, baseURL }) => {
  await useEndedSession(page, baseURL);
  expect((await page.request.get("/api/files/x.txt")).status()).toBe(401);
});

test("says sign-in can't be checked while Auth Manager is down, without signing anyone out", async ({
  page,
  baseURL,
}) => {
  // The fake Auth Manager answers 503 to this one token.
  await page.context().addCookies([{ name: "tb_session", value: "e2e-outage", url: baseURL ?? "" }]);

  for (const [path, button] of [
    ["/login", "Sign in"],
    ["/signup", "Create account"],
  ]) {
    await page.goto(path);
    await expect(page.getByRole("button", { name: button })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
  }

  await page.goto("/files");
  await expect(page.getByText("Can't check your sign-in right now.")).toBeVisible();
  await expect(page).toHaveURL(/\/files$/);
  expect((await page.request.get("/api/files/x.txt")).status()).toBe(503);
});

test("sends signed-in visitors from the sign-in pages to their files", async ({ page }) => {
  await signIn(page);
  for (const path of ["/login", "/signup"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/files$/);
  }
});

test("offers the demo account in a toast and signs in with it", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByText("A demo account is ready")).toBeVisible();
  await page.getByRole("button", { name: "Try demo" }).click();
  await expect(page).toHaveURL(/\/files$/);
});

test("signs out and asks to sign in again", async ({ page }) => {
  await signIn(page);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/files");
  await expect(page).toHaveURL(/\/login\?next=/);
});

test("keeps files private from signed-out requests", async ({ request }) => {
  const response = await request.get("/api/files/anything.txt");
  expect(response.status()).toBe(401);
});

test("refuses an account that isn't the owner, and lets it sign out", async ({ page }) => {
  await signIn(page, E2E_OTHER_USER);
  await expect(page.getByText("No access to this bucket")).toBeVisible();
  await expect(page).toHaveURL(/\/files$/);
  expect((await page.request.get("/api/files/x.txt")).status()).toBe(403);

  // A refused account is still signed in, so the sign-in page sends it back.
  await page.goto("/login");
  await expect(page).toHaveURL(/\/files$/);
  await expect(page.getByRole("main").getByText("No access to this bucket")).toBeVisible();

  // Loads the page again so the redirect's delayed refresh can't cut the sign-out short.
  await page.goto("/files");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test("serves the owner's thumbnails only with their token", async ({ page }) => {
  const file = `my pixel ${Date.now().toString(36)}.png`;
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64",
  );
  await signIn(page);

  const optimized = page.waitForResponse(
    (response) => response.url().includes("/_next/image") && response.url().includes("my%2520pixel"),
  );
  await page.locator('input[type="file"]').first().setInputFiles({ name: file, mimeType: "image/png", buffer: png });
  const response = await optimized;
  expect(response.status()).toBe(200);

  const url = new URL(response.url());
  const source = new URL(url.searchParams.get("url") ?? "", url);
  source.searchParams.set("t", `${source.searchParams.get("t")}x`);
  url.searchParams.set("url", `${source.pathname}${source.search}`);
  expect((await page.request.get(url.href)).status()).toBe(401);
});

test("creates a folder, uploads a file and moves it with the folder search", async ({ page }) => {
  const id = Date.now().toString(36);
  const folder = `Archive ${id}`;
  const file = `notes-${id}.txt`;
  const files = page.getByRole("region", { name: "Files" });

  await signIn(page);

  await page.getByRole("button", { name: "New folder" }).click();
  await page.getByLabel("Folder name").fill(folder);
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.getByRole("link", { name: folder })).toBeVisible();

  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name: file, mimeType: "text/plain", buffer: Buffer.from("hello from e2e") });
  await expect(files.getByText(file, { exact: true })).toBeVisible();

  await files.getByText(file, { exact: true }).hover();
  await page.getByRole("button", { name: `Actions for ${file}` }).click();
  await page.getByRole("menuitem", { name: "Move" }).click();

  const search = page.getByRole("combobox", { name: "Destination folder" });
  await search.fill(id);
  await expect(page.getByRole("option")).toHaveCount(1);
  await expect(page.getByRole("option", { name: folder })).toBeVisible();
  await search.press("Enter");

  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(files.getByText(file, { exact: true })).toBeHidden();

  await page.getByRole("link", { name: folder }).click();
  await expect(page.getByRole("heading", { name: folder })).toBeVisible();
  await expect(page.getByRole("region", { name: "Files" }).getByText(file, { exact: true })).toBeVisible();
});

test("shows files and folders added outside the app after Refresh", async ({ page, request }) => {
  const id = Date.now().toString(36);
  const file = `from-r2-${id}.txt`;
  const folder = `From R2 ${id}`;
  const files = page.getByRole("region", { name: "Files" });
  const headers = { Authorization: `Bearer ${E2E_PROXY_KEY}` };

  await signIn(page);
  await expect(files.getByText(file, { exact: true })).toBeHidden();

  // Another service writes straight to the bucket through the proxy.
  const upload = await request.put(`${E2E_PROXY_URL}/v1/objects/${file}`, {
    headers: { ...headers, "Content-Type": "text/plain" },
    data: "added by another service",
  });
  expect(upload.ok()).toBe(true);
  const create = await request.post(`${E2E_PROXY_URL}/v1/folders`, { headers, data: { path: folder } });
  expect(create.ok()).toBe(true);

  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(files.getByText(file, { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: folder })).toBeVisible();
});

/** Empties the demo folder of the fake bucket, since it keeps its files between tests and retries. */
async function emptyDemoFolder(request: APIRequestContext) {
  const headers = { Authorization: `Bearer ${E2E_PROXY_KEY}` };
  const listing = await request.get(`${E2E_PROXY_URL}/v1/objects?folder=${E2E_DEMO_FOLDER}&recursive=true`, {
    headers,
  });
  const { files = [], folders = [] } = (await listing.json()) as {
    files?: { key: string }[];
    folders?: { path: string }[];
  };
  for (const file of files) await request.delete(`${E2E_PROXY_URL}/v1/objects/${encodeURI(file.key)}`, { headers });
  for (const folder of folders)
    await request.delete(`${E2E_PROXY_URL}/v1/folders/${encodeURI(folder.path)}`, { headers });
}

test("keeps the demo account in its own folder and inside its limits", async ({ page, request }) => {
  const id = Date.now().toString(36);
  const secret = `private-${id}.txt`;
  await emptyDemoFolder(request);

  // A file outside the demo folder, which the demo account must never see.
  const mine = await request.put(`${E2E_PROXY_URL}/v1/objects/${secret}`, {
    headers: { Authorization: `Bearer ${E2E_PROXY_KEY}`, "Content-Type": "text/plain" },
    data: "mine",
  });
  expect(mine.ok()).toBe(true);

  await page.goto("/login");
  await page.getByRole("button", { name: "Try demo" }).click();
  await expect(page).toHaveURL(/\/files$/);
  await expect(page.getByText("This folder is empty")).toBeVisible();
  await expect(page.getByText(secret)).toBeHidden();

  // One folder is allowed, a second is turned away in the dialog that asked for it.
  await page.getByRole("button", { name: "New folder" }).click();
  await page.getByLabel("Folder name").fill("First");
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.getByRole("link", { name: "First" })).toBeVisible();

  // It lives inside the demo folder of the owner's bucket.
  const stored = await request.get(`${E2E_PROXY_URL}/v1/objects?folder=${E2E_DEMO_FOLDER}`, {
    headers: { Authorization: `Bearer ${E2E_PROXY_KEY}` },
  });
  expect(((await stored.json()) as { folders: { path: string }[] }).folders.map((folder) => folder.path)).toEqual([
    `${E2E_DEMO_FOLDER}First/`,
  ]);

  await page.getByRole("button", { name: "New folder" }).click();
  await page.getByLabel("Folder name").fill("Second");
  await page.getByRole("button", { name: "Create" }).click();
  await expect(page.getByText("Demo accounts can have 1 folder.")).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();

  // A file over the 2 MB allowance never leaves the browser.
  await page
    .locator('input[type="file"]')
    .first()
    .setInputFiles({ name: "big.bin", mimeType: "application/octet-stream", buffer: Buffer.alloc(3 * 1024 * 1024) });
  await expect(page.getByText("That file is 3 MB. Demo accounts can store up to 2 MB in total.")).toBeVisible();
});
