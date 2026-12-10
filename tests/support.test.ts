import { describe, expect, it } from "vitest";
import {
  DISCORD_URL,
  TELEGRAM_URL,
  USDT_ASSET,
  USDT_BEP20_ADDRESS,
  USDT_BSC_ADDRESS,
  USDT_NETWORK,
  USDT_NETWORK_SHORT,
} from "../lib/support";

describe("Aniraku support surface logic", () => {
  it("publishes the current website USDT BEP20 donation identity without network ambiguity", () => {
    expect(USDT_ASSET).toBe("USDT");
    expect(USDT_NETWORK_SHORT).toBe("BEP20");
    expect(USDT_NETWORK).toContain("BEP20");
    // Must stay byte-identical to the address shown on aniraku.tech.
    expect(USDT_BEP20_ADDRESS).toBe("0x4f30f37d12a55245b30e847bad3e2243d87f8377");
    expect(USDT_BSC_ADDRESS).toBe(USDT_BEP20_ADDRESS);
  });

  it("publishes the official community channels used by the website", () => {
    expect(DISCORD_URL).toBe("https://discord.com/invite/kFajq9R9Ft");
    expect(TELEGRAM_URL).toBe("https://t.me/aniraku_updates");
  });
});
