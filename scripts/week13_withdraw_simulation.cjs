
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  TransactionInstruction,
  ComputeBudgetProgram,
} = require("@solana/web3.js");

const {
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  getAccount,
} = require("@solana/spl-token");

const connection = new Connection(
  "https://api.devnet.solana.com",
  "confirmed"
);

const pk = (s) => new PublicKey(s);

const PROGRAM = pk(
  "E5KN4Wa3tfyU1C1vQzAv4tEnGoNB9YmRSQNzKbzchLPL"
);
const RAYDIUM = pk(
  "DRayAUgENGQBKVaX8owNhgzkEDyoHTGVEGHVJT1E9pfH"
);
const VAULT = pk(
  "FaAGnADqGuyuhPKevgczDhTz2nR4VnqqNatr1RxMNDDC"
);
const BAL_B = pk(
  "54KjKJL8nqtjFpU1sf7XoFqEEqVYb5t2sjgGWB9MNYU5"
);
const BAL_A = pk(
  "FehjRJt2G6z3Q5V3wtcd1J49JFe9cQxu936pQj5yFTB3"
);
const STORAGE_B = pk(
  "3V4EbuBCBTcY8dPvjpoUQ9PQpmMJWCt4tRWzEHBdhFum"
);
const STORAGE_A = pk(
  "28S5YCYtP6zysCTSmDzYeAhgXKmCwhbsSKdyNG6yTjUi"
);
const NFT_MINT = pk(
  "FwDQjNabxWf5fnUVhwwsALs8th3q83iWRw8WzYaawezu"
);
const NFT_ATA = pk(
  "Dnj1uvSp6gCBYkXP3BFkoNtH2xXTQ39Zv9Hmd25cUBcR"
);
const POSITION = pk(
  "j9PJHRABxsHcu3ADprqpVkXsJ5YAd1hXMgjViRn1yzN"
);
const POOL = pk(
  "A5ggkzE49XxD7m63bHEBMvby6wFB8AYp2FnEPv5St489"
);
const PROTOCOL_POSITION = pk(
  "DaYB1LozUAkxe5CwC6nPtLp9W84ZiNTAqU2c2WPRz2ww"
);
const POOL_VAULT_0 = pk(
  "2eJ6ZbPuzquteuCV77WvPcPmyDhF9a1s6KxE9CfETjhB"
);
const POOL_VAULT_1 = pk(
  "C4ojSG1CFeHAXrD6xNWPK4XvKz7zWFCE9p4xVnzprecy"
);
const LOWER_ARRAY = pk(
  "DWVfgXZkf1rpPWsgMjbVFoMBxZi822CdSBC5UoxsoTsB"
);
const UPPER_ARRAY = pk(
  "CNrc4cRv9jwVtSwYeG8js4uwxBYMcKDG5WErPHDeiuWd"
);
const MEMO = pk(
  "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"
);

const LIQUIDITY_TO_WITHDRAW = 9799373n;

// Simulation only. The real withdrawal must use
// appropriate nonzero minimum return amounts.
const MIN_BAL_B = 0n;
const MIN_BAL_A = 0n;

const wallet = Keypair.fromSecretKey(
  Uint8Array.from(
    JSON.parse(
      fs.readFileSync(
        path.join(
          os.homedir(),
          ".config/solana/id.json"
        ),
        "utf8"
      )
    )
  )
);

function meta(pubkey, writable = false, signer = false) {
  return {
    pubkey,
    isWritable: writable,
    isSigner: signer,
  };
}

function u64(value) {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(value);
  return b;
}

function u128(value) {
  const b = Buffer.alloc(16);
  b.writeBigUInt64LE(
    value & ((1n << 64n) - 1n),
    0
  );
  b.writeBigUInt64LE(value >> 64n, 8);
  return b;
}

async function main() {
  console.log("===== WEEK 13 - WITHDRAW SIMULATION =====");

  if (wallet.publicKey.toBase58() !==
      "G2LKe1sYWLqVYdxuyaJz9MSofZhsQdx5MvC3hdY8CZ7r") {
    throw new Error("Wrong wallet");
  }

  const genesis = await connection.getGenesisHash();
  if (!genesis.startsWith(
    "EtWTRABZaYq6iMfeYKouRu166VU2xqa1"
  )) {
    throw new Error("Only Solana Devnet is allowed");
  }

  const idl = JSON.parse(
    fs.readFileSync(
      "target/idl/liquidity_vault.json",
      "utf8"
    )
  );

  const ix = idl.instructions.find(
    i => i.name === "decrease_clmm_liquidity"
  );

  if (!ix) {
    throw new Error("Missing decrease instruction");
  }

  const expectedNames = [
    "admin",
    "input_mint",
    "output_mint",
    "vault",
    "token_vault",
    "swap_token_vault",
    "nft_mint",
    "nft_account",
    "clmm_program",
    "token_program",
  ];

  if (JSON.stringify(ix.accounts.map(a => a.name)) !==
      JSON.stringify(expectedNames)) {
    throw new Error("Unexpected IDL account order");
  }

  const [positionInfo, nft, beforeB, beforeA] =
    await Promise.all([
      connection.getAccountInfo(POSITION),
      getAccount(connection, NFT_ATA),
      getAccount(connection, STORAGE_B),
      getAccount(connection, STORAGE_A),
    ]);

  if (!positionInfo?.owner.equals(RAYDIUM)) {
    throw new Error("Raydium position missing");
  }

  if (!nft.owner.equals(VAULT) ||
      !nft.mint.equals(NFT_MINT) ||
      nft.amount !== 1n) {
    throw new Error("Vault NFT verification failed");
  }

  if (!beforeB.owner.equals(VAULT) ||
      !beforeA.owner.equals(VAULT) ||
      !beforeB.mint.equals(BAL_B) ||
      !beforeA.mint.equals(BAL_A)) {
    throw new Error("Vault storage verification failed");
  }

  console.log("NFT OWNER: Vault PDA");
  console.log("Position exists: YES");
  console.log(
    "Vault BAL-B before:",
    Number(beforeB.amount) / 1e6
  );
  console.log(
    "Vault BAL-A before:",
    Number(beforeA.amount) / 1e6
  );

  const data = Buffer.concat([
    Buffer.from(ix.discriminator),
    u128(LIQUIDITY_TO_WITHDRAW),
    u64(MIN_BAL_B),
    u64(MIN_BAL_A),
  ]);

  const keys = [
    meta(wallet.publicKey, false, true),
    meta(BAL_B),
    meta(BAL_A),
    meta(VAULT),
    meta(STORAGE_B, true),
    meta(STORAGE_A, true),
    meta(NFT_MINT),
    meta(NFT_ATA),
    meta(RAYDIUM),
    meta(TOKEN_PROGRAM_ID),

    meta(POSITION, true),
    meta(POOL, true),
    meta(PROTOCOL_POSITION),
    meta(POOL_VAULT_0, true),
    meta(POOL_VAULT_1, true),
    meta(LOWER_ARRAY, true),
    meta(UPPER_ARRAY, true),
    meta(TOKEN_2022_PROGRAM_ID),
    meta(MEMO),
  ];

  const tx = new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({
      units: 700000,
    }),
    new TransactionInstruction({
      programId: PROGRAM,
      keys,
      data,
    })
  );

  const blockhash = await connection.getLatestBlockhash(
    "confirmed"
  );

  tx.recentBlockhash = blockhash.blockhash;
  tx.feePayer = wallet.publicKey;
  tx.sign(wallet);

  console.log("===== SIMULATING FULL WITHDRAWAL =====");
  console.log(
    "Liquidity requested:",
    LIQUIDITY_TO_WITHDRAW.toString()
  );
  console.log("Minimum outputs: 0 (SIMULATION ONLY)");

  const result = await connection.simulateTransaction(tx);

  console.log("===== SIMULATION RESULT =====");
  console.log("Error:", JSON.stringify(result.value.err));
  console.log(
    "Compute units:",
    result.value.unitsConsumed ?? "unknown"
  );

  for (const line of result.value.logs ?? []) {
    if (
      line.includes("Instruction:") ||
      line.includes("Week 13:") ||
      line.includes("failed:") ||
      line.includes("Error:")
    ) {
      console.log(line);
    }
  }

  if (result.value.err) {
    console.log("===== FULL ERROR LOGS =====");
    for (const line of result.value.logs ?? []) {
      console.log(line);
    }
    throw new Error("Withdrawal simulation failed");
  }

  console.log("FULL WITHDRAWAL SIMULATION SUCCESS");
  console.log("NO TRANSACTION SENT");
  console.log("NFT AND POSITION REMAIN UNCHANGED");
}

main().catch(error => {
  console.error("ERROR:", error.message);
  process.exitCode = 1;
});
