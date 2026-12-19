import { expect, test, type Page } from "@playwright/test";

import { E2E_PASSWORD } from "./env";

async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Password").fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/files$/);
}

test("sends signed-out visitors to sign in, and back where they were after", async ({ page }) => {
  await page.goto("/files?view=1");
  await expect(page).toHaveURL(/\/login\?next=/);

  await page.getByLabel("Password").fill("not the password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("That password isn't right.")).toBeVisible();

  await page.getByLabel("Password").fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/files\?view=1$/);
});

test("keeps files private from signed-out requests", async ({ request }) => {
  const response = await request.get("/api/files/anything.txt");
  expect(response.status()).toBe(401);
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
