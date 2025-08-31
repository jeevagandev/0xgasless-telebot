import { HumanMessage } from "@langchain/core/messages";

export async function runAgentForTransfer(agent, config, { amount, token, recipientWallet, usdcAddress }) {
  let command;
  if (token === "AVAX") {
    command = `Send ${amount} AVAX to ${recipientWallet}`;
  } else if (token === "USDC") {
    command = `Send ${amount} USDC (contract ${usdcAddress}) to ${recipientWallet}`;
  } else {
    throw new Error(`Unsupported token: ${token}`);
  }

  const response = await agent.call({ messages: [new HumanMessage(command)] }, config);

  let last = "";
  if (response.output_text) {
    last = response.output_text;
  } else if (response.output?.[0]?.text) {
    last = response.output[0].text;
  } else {
    throw new Error("Agent returned no output text");
  }

  const m = last.match(/0x[a-fA-F0-9]{64}/);
  if (!m) throw new Error(`Could not extract txHash from agent response: "${last}"`);
  return m[0];
}
