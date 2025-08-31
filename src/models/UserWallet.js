import mongoose from "mongoose";

const UserWalletSchema = new mongoose.Schema({
  telegramId: String,
  telegramUsername: String,
  wallet: String
});

export default mongoose.model("UserWallet", UserWalletSchema);
