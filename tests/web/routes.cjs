const { chromium } = require("playwright-core");
const { readdirSync } = require("node:fs");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.EDGE_PATH || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    headless: true,
  });
  try {
    const api = "http://127.0.0.1:4000/api/v1/";
    assert.equal((await (await fetch(api + "mode")).json()).demo, true);
    await Promise.all(
      ["admin", "host", "guest"].map(async (role, i) => {
        if (process.env.JAMAN_ROUTE_ROLE && process.env.JAMAN_ROUTE_ROLE !== role) return;
        const data = await (
          await fetch(api + "workspace", { headers: { Authorization: "Bearer " + role } })
        ).json();
        const p = await browser.newPage();
        if (role === "admin") {
          await p.goto("http://localhost:3002/admin/login");
          await p.locator("form button[type=submit]").click();
          await p.locator(".workspace").waitFor();
        }
        const errors = [];
        p.on("pageerror", (e) => errors.push(e.message));
        const files = readdirSync("jaman/" + role + "-web/app", { recursive: true })
          .map((s) => s.replaceAll("\\", "/"))
          .filter((s) => s.endsWith("page.tsx"));
        const stay = data.stays[0];
        const booking = data.bookings.find((b) => data.stays.some((s) => s.id === b.stayId));
        const blog = role === "guest" ? await (await fetch(api + "blog")).json() : null;
        let absent = 0;
        for (const file of files) {
          const slug = !file.includes("[slug]")
            ? undefined
            : file.startsWith("blog/category/")
              ? blog.categories[0]?.slug
              : file.startsWith("blog/tag/")
                ? blog.rows
                    .filter((r) => r.kind === "post")
                    .flatMap((r) => r.tags.split(/[,،]/))
                    .map((t) => t.trim())
                    .find(Boolean)
                : blog.rows.find((r) => r.kind === (file.startsWith("pages/") ? "page" : "post"))?.slug;
          let path =
            "/" +
            file
              .replace(/\/?page\.tsx$/, "")
              .replace("[ticketId]", data.tickets[0]?.id || "00000000-0000-0000-0000-000000000000")
              .replace("[slug]", encodeURIComponent(slug || "missing-route-fixture"))
              .replace("[userId]", "guest")
              .replace("[stayId]", stay.id)
              .replace("[bookingId]", booking.id)
              .replace("[receipt]", booking.id);
          if (path.endsWith("/disputes/details")) {
            const disputes = await (
              await fetch(api + (role === "admin" ? "admin/" : "") + "disputes", {
                headers: { Authorization: "Bearer " + role },
              })
            ).json();
            if (disputes.rows.length) path += "?id=" + disputes.rows[0].id;
          }
          if (path.startsWith("/checkout/"))
            path += "?arrival=" + booking.arrival + "&departure=" + booking.departure;
          // Close the previous document's dev-server connection before compiling the next route.
          await p.goto("about:blank");
          console.log("checking", role, file);
          const res = await p.goto("http://localhost:" + (3002 - i) + path, { timeout: 60000 });
          if (file.includes("[slug]") && !slug) {
            if (res.status() === 200)
              await p
                .locator('meta[name="robots"][content*="noindex"]')
                .first()
                .waitFor({ state: "attached" });
            else assert.equal(res.status(), 404, path);
            assert.equal(await p.locator(".journal").count(), 0);
            absent++;
            continue;
          }
          assert.equal(res.status(), 200, path);
          const guestSelector =
            role !== "guest"
              ? ""
              : path === "/blog" || slug
                ? ".journal"
                : path.startsWith("/auth/")
                  ? ".gl"
                  : path.startsWith("/account/profile") ||
                      path === "/account/settings" ||
                      path === "/account/verification"
                    ? ".gp"
                    : path.startsWith("/properties/")
                      ? ".pd"
                      : path.startsWith("/payment/")
                        ? ".jp"
                        : "";
          await p
            .locator(
              guestSelector ||
                (file.includes("[")
                  ? file.includes("[ticketId]")
                    ? data.tickets.length
                      ? ".tk-message"
                      : ".tk [role=alert]"
                    : file.includes("[userId]")
                      ? ".person-details"
                      : file.includes("edit")
                        ? "form [name=title]"
                        : ".dialog"
                  : path === "/host/register"
                    ? ".host-signup"
                    : path === "/admin/login"
                      ? "form button[type=submit]"
                      : ".workspace,.catalog"),
            )
            .first()
            .waitFor({ timeout: 45000 })
            .catch(async (e) => {
              console.error("Route failed", path, p.url(), (await p.locator("body").innerText()).slice(-400));
              throw e;
            });
          if (path.includes("/disputes/details?id=")) await p.locator(".dp-event").first().waitFor();
          if (path === "/admin/hosts") await p.locator(".hosts table").waitFor();
          assert.deepEqual(errors, [], path);
        }
        console.log(
          "PASS",
          role,
          files.length - absent,
          "pages,",
          absent,
          "unpublished routes verified as missing",
        );
      }),
    );
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
