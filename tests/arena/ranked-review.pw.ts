import { expect, test, type Page } from "@playwright/test";
import market from "../../evidence/arena/network/Dt8PW59G9uQY4PryP71MiHJjDiqSZAKVkpveMgSjWb4n.receipt.json" with { type: "json" };
import classic from "../../evidence/arena/network/7MeM3hNQCXv8pMib3h4rkCFWvd6gJHQBvE4DdTnD95WX.receipt.json" with { type: "json" };

// Offline UI regression from the stored room bytes. Live verification is separate.
async function watch(page: Page, record: typeof market | typeof classic) {
  const context = { slot: record.slot };
  const account = {
    owner: record.program,
    data: [record.account, "base64"],
    executable: false,
    lamports: 4107125,
    rentEpoch: 0,
  };
  const replies: Record<string, unknown> = {
    getGenesisHash: record.genesis,
    getAccountInfo: {
      context,
      value: {
        ...account,
        data: ["", "base64"],
        executable: true,
        owner: "BPFLoaderUpgradeab1e11111111111111111111111",
      },
    },
    getMultipleAccounts: { context, value: [account, null] },
  };
  await page.routeWebSocket("wss://api.devnet.solana.com/**", (ws) =>
    ws.onMessage(() => {}),
  );
  await page.route("https://api.devnet.solana.com/**", async (route) => {
    const { method, id } = route.request().postDataJSON();
    expect(Object.hasOwn(replies, method)).toBe(true);
    await route.fulfill({
      json: { id, jsonrpc: "2.0", result: replies[method] },
    });
  });
  await page.goto("/arena.html#/arena/watch/" + record.room);
  await expect(page.getByText(/Collectible unclaimed/)).toBeVisible();
}

test("spectator opens on the winning order even when the second buyer sold first", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await watch(page, market);
  const replay = page.getByRole("slider", { name: "Replay accepted orders" });
  await expect(replay).toHaveValue("1");
  await expect(replay).toHaveAttribute(
    "aria-valuetext",
    /Order 2 of 2.*\+\$0\.50/,
  );
  await expect(page.getByText(/Exit #9 .*proceeds/)).toBeVisible();
  const prev = page.getByRole("button", { name: "Previous order" });
  const next = page.getByRole("button", { name: "Next order" });
  await expect(next).toBeDisabled();
  await prev.click();
  await expect(replay).toHaveValue("0");
  await expect(prev).toBeDisabled();
  await expect(page.getByText(/Exit #10 .*proceeds/)).toBeVisible();
  await next.click();
  await expect(replay).toHaveValue("1");
  await replay.press("Home");
  await expect(replay).toHaveValue("0");
  await expect(page.getByText(/Whole round · all orders/)).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
  ).toBe(0);
});

test("a tied Classic replay explains why the earlier accepted order wins", async ({
  page,
}) => {
  await watch(page, classic);
  await expect(
    page.getByText(/The top scores tied. The earlier accepted order won./),
  ).toBeVisible();
  await expect(
    page.getByRole("slider", { name: "Replay accepted orders" }),
  ).toHaveValue("0");
  await expect(page.getByText(/Host · Winner/)).toBeVisible();
  await expect(page.getByText(/Host · Ready/)).toHaveCount(0);
});
