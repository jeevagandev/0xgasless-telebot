import mongoose from "mongoose";

const UserAccountSchema = new mongoose.Schema({
  telegramId: String,
  telegramUsername: String,
  eoaPrivEncrypted: String,
  eoaAddress: String,
  smartAccount: String,
  lastSponsorAt: Date,
  sponsoredDaily: Number,
  sponsoredCount: Number,
});

export default mongoose.model("UserAccount", UserAccountSchema);
