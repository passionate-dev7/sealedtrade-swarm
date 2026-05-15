import { Indexer, MemData } from "@0glabs/0g-ts-sdk";
import { ethers } from "ethers";
import { createCipheriv, randomBytes } from "node:crypto";

const AES_ALGO = "aes-256-gcm";
const IV_BYTES = 12;

function getEncryptionKey(): Buffer {
  const hex = process.env.STORAGE_ENCRYPTION_KEY || randomBytes(32).toString("hex");
  return Buffer.from(hex, "hex");
}

export async function storeReasoningTrace(trace: string): Promise<string> {
  const key = getEncryptionKey();
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(AES_ALGO, key, iv);
  const encrypted = Buffer.concat([cipher.update(Buffer.from(trace, "utf-8")), cipher.final()]);
  const tag = cipher.getAuthTag();

  // Layout: [iv (12)] | [tag (16)] | [ciphertext]
  const payload = Buffer.concat([iv, tag, encrypted]);

  const provider = new ethers.JsonRpcProvider(process.env.ZG_RPC_URL);
  const signer = new ethers.Wallet(process.env.ZG_PRIVATE_KEY || "", provider);
  const indexer = new Indexer(process.env.ZG_STORAGE_INDEXER || "");
  const memData = new MemData(payload);

  const [, uploadErr] = await indexer.upload(
    memData,
    process.env.ZG_RPC_URL!,
    signer as any,
    { tags: "0x", finalityRequired: false, taskSize: 10, expectedReplica: 1, skipTx: false, fee: BigInt(0) }
  );

  if (uploadErr) throw new Error(`0G Storage upload failed: ${uploadErr.message}`);

  const [tree, treeErr] = await memData.merkleTree();
  if (treeErr) throw new Error(`Merkle tree error: ${treeErr.message}`);

  return tree!.rootHash() as string;
}
