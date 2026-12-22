// run against an Expo web export using an externally installed Playwright
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const { createServer } = require("node:http");
const { resolve, extname, sep } = require("node:path");
const { readFile } = require("node:fs/promises");
const assert = require("node:assert/strict");
const { Buffer } = require("node:buffer");
const { once } = require("node:events");

(async () => {
  assert.ok(
    process.argv[2],
    "Pass the path to a web export as the first argument.",
  );
  const base = resolve(process.argv[2]);
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(
      new URL(req.url, "http://127.0.0.1").pathname,
    );
    let file = path === "/" ? "index.html" : path.slice(1);
    if (/^chats\/\d+$/.test(file)) file = "chats/[id].html";
    if (["chats", "profile", "settings", "contacts"].includes(file))
      file += "/index.html";
    else if (!extname(file)) file += ".html";
    try {
      const path = resolve(base, file);
      if (!path.startsWith(base + sep)) throw new Error("Invalid path");
      const body = await readFile(path);
      const mime = {
        ".html": "text/html",
        ".js": "application/javascript",
        ".css": "text/css",
        ".woff2": "font/woff2",
        ".png": "image/png",
        ".jpg": "image/jpeg",
      };
      res.setHeader(
        "Content-Type",
        mime[extname(file)] || "application/octet-stream",
      );
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end();
    }
  }).listen(0, "127.0.0.1");
  server.unref();
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch({
    executablePath: process.env.TEXTING_CHROMIUM,
    headless: true,
  });
  const context = await browser.newContext({
    viewport: { width: 360, height: 680 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  page.on("pageerror", (error) => console.log("PAGE ERROR:", error.message));
  page.on("dialog", (dialog) => dialog.accept());
  const user = {
    userId: 4,
    fullName: "Sample User",
    username: "sample_user",
    phoneNumber: "01700000000",
    bio: "Sample bio",
  };
  const chat = {
    CHAT_ID: 1,
    CHAT_TYPE: "DIRECT",
    DISPLAY_NAME: "Sample chat",
    OTHER_USER_ID: 5,
    OTHER_FULL_NAME: "Sample chat",
  };
  const mediaRows = [
    ["TEXT", "Forwarded sample", []],
    [
      "IMAGE",
      null,
      [
        {
          FILE_NAME: "sample.png",
          FILE_TYPE: "image/png",
          URL: "https://example.test/sample.png",
        },
      ],
    ],
    [
      "VIDEO",
      null,
      [
        {
          FILE_NAME: "sample.mp4",
          FILE_TYPE: "video/mp4",
          URL: "https://example.test/sample.mp4",
        },
      ],
    ],
    [
      "DOCUMENT",
      null,
      [
        {
          FILE_NAME: "sample.pdf",
          FILE_TYPE: "application/pdf",
          URL: "https://example.test/sample.pdf",
        },
      ],
    ],
    ["TEXT", "Normal sample", []],
  ].map(([MESSAGE_TYPE, MESSAGE_TEXT, ATTACHMENTS], index) => ({
    MESSAGE_ID: index + 10,
    CHAT_ID: 1,
    SENDER_ID: index % 2 ? 4 : 5,
    SENDER_FULL_NAME: "Sample User",
    IS_FORWARDED: index < 4 ? "Y" : null,
    SENT_AT: "2026-12-22T05:00:00Z",
    MESSAGE_TYPE,
    MESSAGE_TEXT,
    ATTACHMENTS,
  }));
  const otp = [];
  let loginMode = false;
  let forwarded;
  let uploadCalls = 0;
  let completeUpload;
  let uploadFailure = true;
  await page.route("https://example.test/**", (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    let json = {};
    if (path === "/api/auth/check-phone") json = { exists: loginMode };
    if (path === "/api/auth/check-username") json = { available: true };
    if (path === "/api/auth/send-otp") {
      otp.push(request.postDataJSON());
      json = { exists: loginMode || undefined, message: "OTP sent" };
    }
    if (path === "/api/auth/register" || path === "/api/auth/login") {
      assert.equal(request.postDataJSON().password, "StrongPass8");
      json = { token: "test-session", user };
    }
    if (path === "/api/user/profile") json = { user };
    if (path === "/api/chats") json = { chats: [chat], hasMore: false };
    if (path === "/api/messages/1")
      json = { messages: mediaRows, hasMore: false };
    if (path === "/api/media/attachments") {
      uploadCalls += 1;
      await new Promise((resolve) => {
        completeUpload = resolve;
      });
      if (uploadFailure) {
        await route.fulfill({
          status: 502,
          json: { message: "Upload failed. Please try again." },
          headers: { "Access-Control-Allow-Origin": "*" },
        });
        return;
      }
      json = {
        secure_url: "https://example.test/browser.pdf",
        bytes: 10,
        kind: "document",
        resource_type: "raw",
      };
    }
    if (path === "/api/messages" && request.method() === "POST") {
      const body = request.postDataJSON();
      forwarded = body;
      const row = {
        MESSAGE_ID: mediaRows.length + 10,
        CHAT_ID: 1,
        SENDER_ID: 4,
        MESSAGE_TYPE: body.messageType,
        MESSAGE_TEXT: body.messageText,
        ATTACHMENTS: body.attachments || [],
        IS_FORWARDED: body.isForwarded ? "Y" : "N",
        SENT_AT: "2026-12-22T05:01:00Z",
      };
      mediaRows.push(row);
      json = { data: row };
    }
    await route.fulfill({
      json,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "*",
      },
    });
  });
  const route = (path) =>
    page.waitForURL((url) => url.pathname === path, { timeout: 8000 });
  const textButton = (value) => page.getByText(value, { exact: true }).last();
  const go = async (path) => {
    await page.goto(origin + path);
    await route(path);
  };
  const expectUploads = async (count) => {
    for (let i = 0; i < 50 && uploadCalls < count; i++) {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    assert.equal(uploadCalls, count);
  };
  const boundary = async (action) => {
    await action.waitFor({ state: "visible" });
    await action.scrollIntoViewIfNeeded();
    const rect = await action.boundingBox();
    assert.ok(
      rect.x >= 0 &&
        rect.y >= 0 &&
        rect.x + rect.width <= 360 &&
        rect.y + rect.height <= 680,
    );
  };

  try {
    await page.goto(origin);
    await route("/welcome");
    await page.goto(
      origin +
        "/register/password?phone=01700000000&username=sample_user&fullName=Sample%20User&email=sample%40example.test",
    );
    const password = page.getByPlaceholder("Enter your password", {
      exact: true,
    });
    const confirmation = page.getByPlaceholder("Enter your password again");
    await password.focus();
    await confirmation.focus();
    assert.equal(
      await textButton("Password must be between 8 and 20 characters.").count(),
      0,
    );
    await password.fill("abc");
    await confirmation.focus();
    await textButton("Password must be between 8 and 20 characters.").waitFor();
    await password.fill("StrongPass8");
    await confirmation.fill("StrongPass8");
    assert.equal(
      await textButton("Password must be between 8 and 20 characters.").count(),
      0,
    );
    await textButton("Continue").click();
    await route("/otp");
    assert.ok(!page.url().includes("StrongPass8"));
    assert.deepEqual(otp, [
      { phoneNumber: "01700000000", purpose: "REGISTRATION" },
    ]);
    await Promise.all([
      page.waitForResponse((res) => res.url().endsWith("/api/auth/send-otp")),
      page.getByText(/verification code\? Resend/).click(),
    ]);
    assert.deepEqual(otp.at(-1), {
      phoneNumber: "01700000000",
      purpose: "REGISTRATION",
    });
    await page.goBack();
    await route("/register/password");
    await password.fill("StrongPass8");
    await confirmation.fill("StrongPass8");
    await textButton("Continue").click();
    await route("/otp");
    await page.locator("input[autocomplete=one-time-code]").fill("123456");
    await route("/chats");
    await page.goBack();
    await route("/chats");
    await page.goto(origin + "/register/password");
    await route("/chats");
    await page.reload();
    await route("/chats");
    console.log(
      "PASS registration, incomplete back, authenticated back/deep link/reload, and password/OTP separation",
    );

    await go("/profile");
    const username = page
      .getByRole("button", { name: "Username, @sample_user" })
      .or(page.getByRole("button", { name: /Username,.*sample_user/ }));
    await username.scrollIntoViewIfNeeded();
    await username.click();
    const edit = page
      .getByTestId("menu-item")
      .filter({ hasText: "Edit username" });
    await boundary(edit);
    await edit.click();
    await route("/profile/edit");
    console.log(
      "PASS small-viewport profile menu opens and its actions receive taps",
    );

    await go("/chats/1");
    await page
      .getByText("Forwarded", { exact: true })
      .first()
      .waitFor({ timeout: 8000 });
    assert.equal(await page.getByText("Forwarded", { exact: true }).count(), 4);
    await page.reload();
    await page
      .getByText("Forwarded", { exact: true })
      .first()
      .waitFor({ timeout: 8000 });
    assert.equal(await page.getByText("Forwarded", { exact: true }).count(), 4);
    console.log(
      "PASS text, image, video, and document markers render for both sides and persist after reload",
    );
    await page
      .getByText("Normal sample", { exact: true })
      .click({ delay: 500 });
    const forward = page.getByText("Forward", { exact: true });
    await boundary(forward);
    await forward.click();
    await page.getByText("Sample chat", { exact: true }).last().click();
    await Promise.all([
      page.waitForResponse(
        (res) =>
          res.request().method() === "POST" &&
          new URL(res.url()).pathname === "/api/messages",
        { timeout: 5000 },
      ),
      page
        .getByText(/^Forward/)
        .last()
        .click({ timeout: 4000 }),
    ]);
    assert.equal(forwarded.isForwarded, true);
    assert.equal(forwarded.messageText, "Normal sample");
    console.log(
      "PASS long-press menu and forwarding serialize the flag through the composer",
    );
    const add = page.getByLabel("Add attachment", { exact: true });
    const send = page.getByLabel("Send message", { exact: true });
    const pickDocument = async (name, size) => {
      await add.click();
      const chooser = page.waitForEvent("filechooser");
      await page.getByText("Document", { exact: true }).click();
      await (
        await chooser
      ).setFiles({
        name,
        mimeType: "application/pdf",
        buffer: Buffer.alloc(size, 65),
      });
    };
    await pickDocument("too-large.pdf", 12 * 1024 * 1024 + 1);
    await page.getByText("Document size cannot exceed 12 MB.").waitFor();
    assert.equal(uploadCalls, 0);
    await pickDocument("sample-upload.pdf", 10);
    await page.getByText("sample-upload.pdf", { exact: true }).waitFor();
    await send.click();
    await page.getByText("Uploading attachment…").waitFor();
    assert.equal(await add.getAttribute("aria-disabled"), "true");
    await expectUploads(1);
    const textBox = page.getByPlaceholder("Message", { exact: true });
    await textBox.fill("Text during upload");
    await send.click();
    await page.getByText("Text during upload", { exact: true }).waitFor();
    assert.equal(uploadCalls, 1);
    completeUpload();
    await page.getByText("Upload failed. Please try again.").waitFor();
    await add.waitFor();
    assert.equal(await add.isEnabled(), true);
    await send.click();
    await page.getByText("Uploading attachment…").waitFor();
    await expectUploads(2);
    await page.getByLabel("Cancel upload").click();
    await page.getByText("Uploading attachment…").waitFor({ state: "hidden" });
    assert.equal(await add.isEnabled(), true);
    completeUpload?.();
    await send.click();
    await page.getByText("Uploading attachment…").waitFor();
    await expectUploads(3);
    uploadFailure = false;
    completeUpload();
    await page.getByText("Uploading attachment…").waitFor({ state: "hidden" });
    assert.equal(await add.isEnabled(), true);
    console.log(
      "PASS oversize rejection, one upload, text while uploading, failure, cancel, and retry completion",
    );
    await go("/settings");
    await page.getByText("Log out", { exact: false }).first().click();
    await page.getByText("Log out", { exact: false }).last().click();
    await route("/welcome");
    await page.goto(origin + "/chats");
    await route("/welcome");
    loginMode = true;
    await page.goto(origin + "/login/password?phone=01700000000");
    await password.fill("StrongPass8");
    await textButton("Continue").click();
    await route("/otp");
    await page.locator("input[autocomplete=one-time-code]").fill("123456");
    await route("/chats");
    console.log(
      "PASS logout removes protected history and login navigates back to chats",
    );
  } catch (error) {
    console.log("URL", page.url());
    console.log((await page.locator("body").innerText()).slice(0, 850));
    throw error;
  } finally {
    await browser.close();
    server.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
