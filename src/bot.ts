import dotenv from "dotenv";
dotenv.config();

import mongoose from "mongoose";
import { Telegraf } from "telegraf";

import UserWallet from "./models/UserWallet.js";
import Tip from "./models/Tip.js";
import UserAccount from "./models/UserAccount.js";

import { parseTipMessage } from "./parser.js";
import { TOKEN_MAP, normalizeSymbol, isEvmAddress, SUPPORTED_TOKENS } from "./config.js";
import { ensureUserSmartAccount, buildUserAgent, getUserSmartAccount, getUsdcAddress } from "./aa/bootstrap.js";
import { runAgentForTransfer } from "./agent.js";

const { TELEGRAM_BOT_TOKEN, MONGO_URI, CHAIN_ID } = process.env;
if (!TELEGRAM_BOT_TOKEN) throw new Error("TELEGRAM_BOT_TOKEN missing");
if (!MONGO_URI) throw new Error("MONGO_URI missing");
if (!CHAIN_ID) throw new Error("CHAIN_ID missing");

await mongoose.connect(MONGO_URI);
console.log("✅ MongoDB connected");

const bot = new Telegraf(TELEGRAM_BOT_TOKEN);

bot.start(async (ctx) => {
  await ensureUserSmartAccount(ctx.from); 
  await ctx.reply(
`👋 Welcome to Gasless Tip Bot (Avalanche Fuji).

Your tips are executed on-chain from YOUR smart account.
Gas is sponsored (you don't need AVAX). You only need the token you tip (e.g., USDC).

Commands:
  /address    - show your smart account
  /deposit    - where to send USDC
  /history    - last 5 tips
  /register 0x... - optional: set a plain receiver wallet
  /mywallet   - view your registered wallet
  /unlink     - remove registered wallet

Tip examples:
  tip 2 USDC to @alice
  tip 0.01 avax to 0xabc123...`
  );
});

bot.command("address", async (ctx) => {
  const sa = await getUserSmartAccount(ctx.from);
  if (!sa) return ctx.reply("Could not resolve your smart account yet. Try again.");
  ctx.reply(`🪪 Your smart account (Fuji):\n${sa}`);
});

bot.command("deposit", async (ctx) => {
  const sa = await getUserSmartAccount(ctx.from);
  if (!sa) return ctx.reply("Could not resolve your smart account yet. Try again.");
  const usdc = getUsdcAddress();
  ctx.reply(`💳 Deposit to your smart account:\n${sa}\n\nUSDC (Fuji): ${usdc}`);
});

bot.command("register", async (ctx) => {
  const parts = (ctx.message.text || "").trim().split(/\s+/);
  if (parts.length < 2) return ctx.reply("❌ Usage: /register 0xYourWallet");
  const wallet = parts[1];
  if (!isEvmAddress(wallet)) return ctx.reply("❌ Invalid wallet address.");
  await UserWallet.findOneAndUpdate(
    { telegramId: String(ctx.from.id) },
    { telegramId: String(ctx.from.id), telegramUsername: ctx.from.username || "", wallet },
    { upsert: true }
  );
  ctx.reply(`✅ Registered receiver wallet: ${wallet}`);
});

bot.command("mywallet", async (ctx) => {
  const rec = await UserWallet.findOne({ telegramId: String(ctx.from.id) });
  if (!rec?.wallet) return ctx.reply("ℹ️ Not set. Use /register 0xYourWallet");
  ctx.reply(`👛 Your registered wallet: ${rec.wallet}`);
});

bot.command("unlink", async (ctx) => {
  await UserWallet.deleteOne({ telegramId: String(ctx.from.id) });
  ctx.reply("🗑️ Wallet unlinked.");
});

bot.command("history", async (ctx) => {
  const tips = await Tip.find({ senderId: String(ctx.from.id) }).sort({ timestamp: -1 }).limit(5);
  if (!tips.length) return ctx.reply("📭 No tips found.");
  let out = "📜 Your last tips:\n\n";
  for (const t of tips) {
    const who = t.receiverUsername ? `@${t.receiverUsername}` : t.receiverWallet;
    out += `➡️ ${t.amount} ${t.token} → ${who}\nTx: ${t.txHash}\n\n`;
  }
  ctx.reply(out);
});

bot.on("text", async (ctx) => {
  const parsed = parseTipMessage(ctx.message.text || "");
  if (!parsed) return;

  const { amount, token, recipient } = parsed;
  const symbol = normalizeSymbol(token);
  if (!SUPPORTED_TOKENS.includes(symbol)) {
    return ctx.reply(`❌ Unsupported token "${symbol}". Supported: ${SUPPORTED_TOKENS.join(", ")}`);
  }

  try {
  
    let recipientWallet = recipient;

    if (recipient.startsWith("@")) {
    
      const recUser = await UserAccount.findOne({ telegramUsername: recipient.slice(1) });
      if (recUser?.smartAccount) {
        recipientWallet = recUser.smartAccount;
      } else {
        const fallback = await UserWallet.findOne({ telegramUsername: recipient.slice(1) });
        if (!fallback?.wallet) {
          return ctx.reply(`❌ ${recipient} has no smart account yet and no registered wallet. Ask them to /start or /register 0xWallet`);
        }
        recipientWallet = fallback.wallet;
      }
    } else if (!isEvmAddress(recipient)) {
      return ctx.reply("❌ Invalid recipient. Use @username (who has /start'ed) or a 0x wallet address.");
    }

    const userRec = await ensureUserSmartAccount(ctx.from);

    const now = new Date();
    const sameDay = userRec.lastSponsorAt && now.toDateString() === new Date(userRec.lastSponsorAt).toDateString();
    const daily = sameDay ? (userRec.sponsoredDaily || 0) : 0;
    if (daily >= 10) return ctx.reply("⛔️ Daily gasless limit reached (10). Try tomorrow.");
    await UserAccount.updateOne(
      { _id: userRec._id },
      { $set: { lastSponsorAt: now, sponsoredDaily: daily + 1 }, $inc: { sponsoredCount: 1 } }
    );

    const { agent, config } = await buildUserAgent(userRec);

    let usdc = process.env.USDC_ADDRESS?.trim();
    if (symbol === "USDC") {
      if (!usdc) usdc = TOKEN_MAP.USDC?.[String(CHAIN_ID)];
      if (!usdc || !isEvmAddress(usdc)) {
        return ctx.reply("❌ USDC address not configured for this CHAIN_ID.");
      }
    }

    const who = recipient.startsWith("@") ? `${recipient} (${recipientWallet})` : recipientWallet;
    await ctx.reply(`⏳ Gasless: sending ${amount} ${symbol} from your smart account → ${who} ...`);

    const txHash = await runAgentForTransfer(agent, config, {
      amount,
      token: symbol === "ETH" ? "AVAX" : symbol, 
      recipientWallet,
      usdcAddress: usdc
    });

    await Tip.create({
      senderId: String(ctx.from.id),
      senderUsername: ctx.from.username || "",
      receiverId: recipient.startsWith("@") ? "" : "",
      receiverUsername: recipient.startsWith("@") ? recipient.slice(1) : "",
      receiverWallet: recipientWallet,
      token: symbol,
      amount: String(amount),
      txHash
    });

    await ctx.reply(`✅ Sent ${amount} ${symbol}\n➡️ ${who}\n🔗 Tx: ${txHash}`);
  } catch (e) {
    console.error(e);
    ctx.reply(`⚠️ Transaction failed: ${e.message}`);
  }
});

async function ensureUserRecord(u) {
  if (!u?.username) return;
  await UserWallet.updateMany(
    { telegramId: String(u.id), telegramUsername: { $ne: u.username } },
    { $set: { telegramUsername: u.username } }
  );
}

bot.launch().then(() => console.log("🚀 Telegram Gasless Tip Bot running (Fuji)"));
process.once("SIGINT", () => bot.stop("SIGINT"));
process.once("SIGTERM", () => bot.stop("SIGTERM"));
