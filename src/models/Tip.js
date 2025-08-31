import mongoose from "mongoose";

const TipSchema = new mongoose.Schema({
  senderId: String,
  senderUsername: String,
  receiverUsername: String,
  receiverWallet: String,
  token: String,
  amount: String,
  txHash: String,
  timestamp: { type: Date, default: Date.now },
});

export default mongoose.model("Tip", TipSchema);
