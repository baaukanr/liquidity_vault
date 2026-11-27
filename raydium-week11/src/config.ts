
import {
  Raydium,
  TxVersion,
  parseTokenAccountResp,
  DEV_API_URLS,
} from "@raydium-io/raydium-sdk-v2";

import {
  Connection,
  Keypair,
} from "@solana/web3.js";

import {
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
} from "@solana/spl-token";

import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const cluster = "devnet" as const;

const rpcUrl = "https://api.devnet.solana.com";

const walletPath = join(
  homedir(),
  ".config",
  "solana",
  "id.json"
);

// Read the existing local wallet.
// Never print or upload this secret key.
const secretKey = Uint8Array.from(
  JSON.parse(readFileSync(walletPath, "utf8"))
);

export const owner = Keypair.fromSecretKey(secretKey);

export const connection = new Connection(
  rpcUrl,
  "confirmed"
);

export const txVersion = TxVersion.V0;

let raydium: Raydium | undefined;

export const initSdk = async (
  params?: { loadToken?: boolean }
) => {
  if (raydium) return raydium;

  if (!connection.rpcEndpoint.includes("devnet")) {
    throw new Error("STOP: Devnet RPC required");
  }

  console.log("Network:", cluster);
  console.log("Wallet:", owner.publicKey.toBase58());

  raydium = await Raydium.load({
    owner,
    connection,
    cluster,
    disableFeatureCheck: true,
    disableLoadToken: !params?.loadToken,
    blockhashCommitment: "confirmed",
    urlConfigs: {
      ...DEV_API_URLS,
      BASE_HOST: "https://api-v3-devnet.raydium.io",
      OWNER_BASE_HOST:
        "https://owner-v1-devnet.raydium.io",
      SWAP_HOST:
        "https://transaction-v1-devnet.raydium.io",
      CPMM_LOCK:
        "https://dynamic-ipfs-devnet.raydium.io/lock/cpmm/position",
    },
  });

  return raydium;
};

export const fetchTokenAccountData = async () => {
  const solAccountResp =
    await connection.getAccountInfo(owner.publicKey);

  const tokenAccountResp =
    await connection.getTokenAccountsByOwner(
      owner.publicKey,
      { programId: TOKEN_PROGRAM_ID }
    );

  const token2022Resp =
    await connection.getTokenAccountsByOwner(
      owner.publicKey,
      { programId: TOKEN_2022_PROGRAM_ID }
    );

  return parseTokenAccountResp({
    owner: owner.publicKey,
    solAccountResp,
    tokenAccountResp: {
      context: tokenAccountResp.context,
      value: [
        ...tokenAccountResp.value,
        ...token2022Resp.value,
      ],
    },
  });
};

export const grpcUrl = "";
export const grpcToken = "";
