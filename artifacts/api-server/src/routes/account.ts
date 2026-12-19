import { Router, type IRouter } from "express";
import { fetchBalance, fetchLockedZusd } from "../lib/krakenBot";
import { XtClient } from "../lib/xtClient";
import { MexcClient } from "../lib/mexcClient";
import { AsterClient } from "../lib/asterClient";
import { GateClient } from "../lib/gateClient";
import { KucoinClient } from "../lib/kucoinClient";
import { GetAccountBalanceResponse } from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/account/balance", async (req, res): Promise<void> => {
  try {
    const [balances, lockedZusd] = await Promise.all([fetchBalance(), fetchLockedZusd()]);
    const usedNum = parseFloat(lockedZusd);

    const result = Object.entries(balances)
      .filter(([, v]) => parseFloat(v) > 0)
      .map(([asset, balance]) => {
        if (asset === "ZUSD") {
          const total = parseFloat(balance);
          const free  = Math.max(0, total - usedNum);
          return {
            asset,
            balance,
            used: usedNum.toFixed(4),
            free: free.toFixed(4),
          };
        }
        return { asset, balance };
      });

    res.json(GetAccountBalanceResponse.parse(result));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    req.log.error({ err: msg }, "Balance fetch error");
    res.status(500).json({ error: msg });
  }
});

router.get("/account/xt-balance", async (req, res): Promise<void> => {
  try {
    const xtClient = new XtClient(
      process.env["XT_API_KEY"] ?? "",
      process.env["XT_API_SECRET"] ?? ""
    );
    const balances = await xtClient.getBalance();
    res.json(balances);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    req.log.warn({ err: msg }, "XT balance fetch failed (returning empty)");
    res.json([]);
  }
});

router.get("/account/mexc-balance", async (req, res): Promise<void> => {
  try {
    const mexcClient = new MexcClient(
      process.env["MEXC_API_KEY"] ?? "",
      process.env["MEXC_API_SECRET"] ?? ""
    );
    const balances = await mexcClient.getBalance();
    res.json(balances);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    req.log.warn({ err: msg }, "MEXC balance fetch failed (returning empty)");
    res.json([]);
  }
});

router.get("/account/aster-balance", async (req, res): Promise<void> => {
  try {
    const asterClient = new AsterClient(
      process.env["ASTER_USER"] ?? "",
      process.env["ASTER_SIGNER"] ?? "",
      process.env["ASTER_SIGNER_PRIVATE_KEY"] ?? "",
      process.env["ASTER_CHAIN"] === "Testnet" ? "Testnet" : "Mainnet"
    );
    const balances = await asterClient.getBalance();
    res.json(balances);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    req.log.warn({ err: msg }, "Aster balance fetch failed (returning empty)");
    res.json([]);
  }
});

router.get("/account/gate-balance", async (req, res): Promise<void> => {
  try {
    const gateClient = new GateClient(
      process.env["GATE_API_KEY"] ?? "",
      process.env["GATE_API_SECRET"] ?? ""
    );
    const balances = await gateClient.getBalance();
    res.json(balances);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    req.log.warn({ err: msg }, "Gate balance fetch failed (returning empty)");
    res.json([]);
  }
});

router.get("/account/kucoin-balance", async (req, res): Promise<void> => {
  try {
    const kucoinClient = new KucoinClient(
      process.env["KUCOIN_API_KEY"] ?? "",
      process.env["KUCOIN_API_SECRET"] ?? "",
      process.env["KUCOIN_API_PASSPHRASE"] ?? "",
      process.env["KUCOIN_API_KEY_VERSION"] === "1" ? "1" : process.env["KUCOIN_API_KEY_VERSION"] === "3" ? "3" : "2"
    );
    const balances = await kucoinClient.getBalance();
    res.json(balances);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    req.log.warn({ err: msg }, "KuCoin balance fetch failed (returning empty)");
    res.json([]);
  }
});

export default router;
