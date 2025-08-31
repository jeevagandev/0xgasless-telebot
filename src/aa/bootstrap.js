

import { randomBytes } from "crypto";
import { Wallet, ethers } from "ethers";
import { Agentkit, AgentkitToolkit } from "@0xgasless/agentkit";

import UserAccount from "../models/UserAccount.js";
import { encryptPrivKey, decryptPrivKey } from "../crypto/keys.js";

const { API_KEY, RPC_URL, CHAIN_ID, KEY_ENC_SECRET, USDC_ADDRESS } = process.env;

async function ensureDeployed(agentkit) {
  for (const fn of ["deployAccountIfNeeded","deploySmartAccountIfNeeded","deployIfNeeded","ensureDeployed"]) {
    if (typeof agentkit[fn] === "function") {
      try { await agentkit[fn](); return; } catch {}
    }
  }
}

async function resolveSmartAccount(agentkit) {
  try {
    if (typeof agentkit.getAccount === "function") {
      const acc = await agentkit.getAccount();
      if (acc && acc.getAddress) return await acc.getAddress();
    }
  } catch {}
  const guess = agentkit.smartAccountAddress || agentkit.account?.address || agentkit.walletAddress || "";
  return /^0x[a-fA-F0-9]{40}$/.test(guess) ? guess : "";
}

export async function ensureUserSmartAccount(telegramUser) {
  let rec = await UserAccount.findOne({ telegramId: String(telegramUser.id) });
  if (!rec) {
    const privHex = "0x" + randomBytes(32).toString("hex");
    const eoaPrivEncrypted = encryptPrivKey(privHex, KEY_ENC_SECRET);
    const eoaAddress = new Wallet(privHex).address;

    const agentkit = await Agentkit.configureWithWallet({
      privateKey: privHex,
      rpcUrl: RPC_URL,
      apiKey: API_KEY,
      chainID: Number(CHAIN_ID)
    });

    await ensureDeployed(agentkit);

    let smartAccount = await resolveSmartAccount(agentkit);
    if (!smartAccount) smartAccount = eoaAddress;

    rec = await UserAccount.create({
      telegramId: String(telegramUser.id),
      telegramUsername: telegramUser.username || "",
      eoaPrivEncrypted,
      eoaAddress,
      smartAccount
    });
  } else if (telegramUser.username && telegramUser.username !== rec.telegramUsername) {
    rec.telegramUsername = telegramUser.username;
    await rec.save();
  }

  return rec;
}

export async function getUserSmartAccount(telegramUser) {
  const rec = await ensureUserSmartAccount(telegramUser);
  return rec.smartAccount;
}

export async function buildUserAgent(userRec) {
  const priv = decryptPrivKey(userRec.eoaPrivEncrypted, KEY_ENC_SECRET);
  const agentkit = await Agentkit.configureWithWallet({
    privateKey: priv,
    rpcUrl: RPC_URL,
    apiKey: API_KEY,
    chainID: Number(CHAIN_ID)
  });
  await ensureDeployed(agentkit);
  return { agentkit };
}

export function getUsdcAddress() { return USDC_ADDRESS; }
