
import {
  DEVNET_PROGRAM_ID,
  ApiV3Token,
} from "@raydium-io/raydium-sdk-v2";

import {
  PublicKey,
} from "@solana/web3.js";

import {
  getMint,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";

import Decimal from "decimal.js";

import {
  connection,
  initSdk,
  owner,
  txVersion,
} from "../config";

// Our own Week 11 SPL tokens.
const TOKEN_A = new PublicKey(
  "FehjRJt2G6z3Q5V3wtcd1J49JFe9cQxu936pQj5yFTB3"
);

const TOKEN_B = new PublicKey(
  "54KjKJL8nqtjFpU1sf7XoFqEEqVYb5t2sjgGWB9MNYU5"
);

const CLMM_PROGRAM =
  DEVNET_PROGRAM_ID.CLMM_PROGRAM_ID;

const INITIAL_PRICE = new Decimal(1);

// Safety: preparation mode.
// No transaction is sent when false.
const EXECUTE = false;

async function main() {
  console.log("===== WEEK 11 - MY CLMM POOL =====");

  if (
    !connection.rpcEndpoint.includes(
      "devnet.solana.com"
    )
  ) {
    throw new Error("STOP: Devnet RPC required");
  }

  console.log("Wallet:", owner.publicKey.toBase58());
  console.log("Network: Devnet");
  console.log(
    "CLMM Program:",
    CLMM_PROGRAM.toBase58()
  );

  if (
    CLMM_PROGRAM.toBase58() !==
    "DRayAUgENGQBKVaX8owNhgzkEDyoHTGVEGHVJT1E9pfH"
  ) {
    throw new Error("Unexpected CLMM Program ID");
  }

  // Read token information directly from Devnet.
  const mintA = await getMint(
    connection,
    TOKEN_A
  );

  const mintB = await getMint(
    connection,
    TOKEN_B
  );

  if (
    mintA.decimals !== 6 ||
    mintB.decimals !== 6
  ) {
    throw new Error("Unexpected token decimals");
  }

  const tokenInfo = (
    address: PublicKey,
    symbol: string,
    decimals: number
  ): ApiV3Token => ({
    chainId: 101,
    address: address.toBase58(),
    programId: TOKEN_PROGRAM_ID.toBase58(),
    logoURI: "",
    symbol,
    name: symbol,
    decimals,
    tags: [],
    extensions: {},
  });

  const tokenAInfo = tokenInfo(
    TOKEN_A,
    "BAL-A",
    mintA.decimals
  );

  const tokenBInfo = tokenInfo(
    TOKEN_B,
    "BAL-B",
    mintB.decimals
  );

  console.log(
    "Token A:",
    tokenAInfo.address
  );

  console.log(
    "Token B:",
    tokenBInfo.address
  );

  const raydium = await initSdk();

  if (raydium.cluster !== "devnet") {
    throw new Error("STOP: Raydium is not on Devnet");
  }

  // Load available Devnet CLMM configurations.
  const configs =
    await raydium.api.getClmmConfigs();

  if (!configs.length) {
    throw new Error(
      "No Devnet CLMM configurations returned"
    );
  }

  console.log("Available CLMM configurations:");

  for (const config of configs) {
    console.log({
      id: config.id,
      tickSpacing: config.tickSpacing,
      tradeFeeRate: config.tradeFeeRate,
    });
  }

  // Prefer a relatively fine tick spacing.
  const selectedConfig =
    configs.find((c) => c.tickSpacing === 10) ??
    configs[0];

  const configAddress = new PublicKey(
    selectedConfig.id
  );

  // Verify that this configuration belongs
  // to the expected Devnet CLMM program.
  const configAccount =
    await connection.getAccountInfo(configAddress);

  if (!configAccount) {
    throw new Error(
      "CLMM configuration account not found"
    );
  }

  if (!configAccount.owner.equals(CLMM_PROGRAM)) {
    throw new Error(
      "CLMM configuration belongs to another program"
    );
  }

  console.log("Selected configuration:", {
    id: selectedConfig.id,
    tickSpacing: selectedConfig.tickSpacing,
    tradeFeeRate: selectedConfig.tradeFeeRate,
  });

  console.log(
    "Initial price:",
    INITIAL_PRICE.toString()
  );

  if (!EXECUTE) {
    console.log(
      "PREFLIGHT SUCCESS - NO TRANSACTION SENT"
    );
    return;
  }

  const {
    execute,
    extInfo,
  } = await raydium.clmm.createPool({
    programId: CLMM_PROGRAM,
    mint1: tokenAInfo,
    mint2: tokenBInfo,
    ammConfig: {
      ...selectedConfig,
      id: configAddress,
      fundOwner: "",
      description: "",
    },
    initialPrice: INITIAL_PRICE,
    txVersion,
  });


  const poolId = extInfo.address.id;

  console.log("===== CHECK POOL BEFORE CREATION =====");
  console.log("Pool ID:", poolId);

  const existingPool = await connection.getAccountInfo(
    new PublicKey(poolId)
  );

  if (existingPool) {
    console.log("POOL ALREADY EXISTS");
    console.log("Pool ID:", poolId);
    console.log("No transaction sent");
    return;
  }

  console.log("POOL DOES NOT EXIST - CREATING");

  const { txId } = await execute({
    sendAndConfirm: true,
  });


  console.log("===== POOL CREATED =====");
  console.log("Transaction:", txId);
  console.log(
    "Explorer:",
    `https://explorer.solana.com/tx/${txId}?cluster=devnet`
  );
  console.log("Pool details:", extInfo);
}

main().catch((error) => {
  console.error("CLMM pool error:", error);
  process.exitCode = 1;
});
