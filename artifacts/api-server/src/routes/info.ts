import { Router, type IRouter } from "express";
import { fetchBalance } from "../lib/krakenBot";
import { XtClient } from "../lib/xtClient";
import { MexcClient } from "../lib/mexcClient";
import { AsterClient } from "../lib/asterClient";
import { GateClient } from "../lib/gateClient";
import { KucoinClient } from "../lib/kucoinClient";
import { logger } from "../lib/logger";

const router: IRouter = Router();

async function fetchPublicIp(): Promise<string> {
  const resp = await fetch("https://api.ipify.org?format=json", {
    signal: AbortSignal.timeout(5000),
  });
  const json = (await resp.json()) as { ip: string };
  return json.ip;
}

router.get("/info", async (req, res): Promise<void> => {
  let publicIp: string | null = null;
  let ipError: string | null = null;
  let krakenConnected = false;
  let krakenError: string | null = null;
  let xtConnected = false;
  let xtError: string | null = null;
  let mexcConnected = false;
  let mexcError: string | null = null;
  let asterConnected = false;
  let asterError: string | null = null;
  let gateConnected = false;
  let gateError: string | null = null;
  let kucoinConnected = false;
  let kucoinError: string | null = null;

  const xtClient = new XtClient(
    process.env["XT_API_KEY"] ?? "",
    process.env["XT_API_SECRET"] ?? ""
  );

  const mexcKey = process.env["MEXC_API_KEY"] ?? "";
  const mexcSecret = process.env["MEXC_API_SECRET"] ?? "";
  const mexcClient = new MexcClient(mexcKey, mexcSecret);

  const asterUser = process.env["ASTER_USER"] ?? "";
  const asterSigner = process.env["ASTER_SIGNER"] ?? "";
  const asterSignerPk = process.env["ASTER_SIGNER_PRIVATE_KEY"] ?? "";
  const asterClient = new AsterClient(
    asterUser,
    asterSigner,
    asterSignerPk,
    process.env["ASTER_CHAIN"] === "Testnet" ? "Testnet" : "Mainnet"
  );

  const gateKey = process.env["GATE_API_KEY"] ?? "";
  const gateSecret = process.env["GATE_API_SECRET"] ?? "";
  const gateClient = new GateClient(gateKey, gateSecret);

  const kucoinKey = process.env["KUCOIN_API_KEY"] ?? "";
  const kucoinSecret = process.env["KUCOIN_API_SECRET"] ?? "";
  const kucoinPass = process.env["KUCOIN_API_PASSPHRASE"] ?? "";
  const kucoinClient = new KucoinClient(
    kucoinKey,
    kucoinSecret,
    kucoinPass,
    process.env["KUCOIN_API_KEY_VERSION"] === "1" ? "1" : process.env["KUCOIN_API_KEY_VERSION"] === "3" ? "3" : "2"
  );

  const [ipResult, krakenResult, xtResult, mexcResult, asterResult, gateResult, kucoinResult] = await Promise.allSettled([
    fetchPublicIp(),
    fetchBalance(),
    xtClient.getBalance(),
    mexcKey && mexcSecret ? mexcClient.getBalance() : Promise.reject(new Error("Kredensial MEXC belum dikonfigurasi")),
    asterUser && asterSigner && asterSignerPk ? asterClient.getBalance() : Promise.reject(new Error("Kredensial Aster belum dikonfigurasi")),
    gateKey && gateSecret ? gateClient.getBalance() : Promise.reject(new Error("Kredensial Gate belum dikonfigurasi")),
    kucoinKey && kucoinSecret && kucoinPass ? kucoinClient.getBalance() : Promise.reject(new Error("Kredensial KuCoin belum dikonfigurasi")),
  ]);

  if (ipResult.status === "fulfilled") {
    publicIp = ipResult.value;
  } else {
    ipError = ipResult.reason instanceof Error ? ipResult.reason.message : String(ipResult.reason);
    logger.warn({ err: ipError }, "Could not fetch public IP");
  }

  if (krakenResult.status === "fulfilled") {
    krakenConnected = true;
  } else {
    krakenError =
      krakenResult.reason instanceof Error
        ? krakenResult.reason.message
        : String(krakenResult.reason);
    req.log.warn({ err: krakenError }, "Kraken connection test failed");
  }

  if (xtResult.status === "fulfilled") {
    xtConnected = true;
  } else {
    xtError =
      xtResult.reason instanceof Error
        ? xtResult.reason.message
        : String(xtResult.reason);
    req.log.warn({ err: xtError }, "XT connection test failed");
  }

  if (mexcResult.status === "fulfilled") {
    mexcConnected = true;
  } else {
    mexcError =
      mexcResult.reason instanceof Error
        ? mexcResult.reason.message
        : String(mexcResult.reason);
    req.log.warn({ err: mexcError }, "MEXC connection test failed");
  }

  if (asterResult.status === "fulfilled") {
    asterConnected = true;
  } else {
    asterError =
      asterResult.reason instanceof Error
        ? asterResult.reason.message
        : String(asterResult.reason);
    req.log.warn({ err: asterError }, "Aster connection test failed");
  }

  if (gateResult.status === "fulfilled") {
    gateConnected = true;
  } else {
    gateError = gateResult.reason instanceof Error ? gateResult.reason.message : String(gateResult.reason);
    req.log.warn({ err: gateError }, "Gate connection test failed");
  }

  if (kucoinResult.status === "fulfilled") {
    kucoinConnected = true;
  } else {
    kucoinError = kucoinResult.reason instanceof Error ? kucoinResult.reason.message : String(kucoinResult.reason);
    req.log.warn({ err: kucoinError }, "KuCoin connection test failed");
  }

  res.json({
    publicIp, ipError,
    krakenConnected, krakenError,
    xtConnected, xtError,
    mexcConnected, mexcError,
    asterConnected, asterError,
    gateConnected, gateError,
    kucoinConnected, kucoinError,
  });
});

export default router;
