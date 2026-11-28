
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

const pk = (value) => new PublicKey(value);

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

const idl = JSON.parse(
  fs.readFileSync(
    "target/idl/liquidity_vault.json",
    "utf8"
  )
);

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
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64LE(BigInt(value));
  return buffer;
}

function u128(value) {
  const buffer = Buffer.alloc(16);
  const number = BigInt(value);

  buffer.writeBigUInt64LE(
    number & ((1n << 64n) - 1n),
    0
  );

  buffer.writeBigUInt64LE(
    number >> 64n,
    8
  );

  return buffer;
}

async function main() {
  console.log("===== WEEK 13: COLLECT FEES =====");
  console.log("MODE: SIMULATION ONLY");

  if (
    wallet.publicKey.toBase58() !==
    "G2LKe1sYWLqVYdxuyaJz9MSofZhsQdx5MvC3hdY8CZ7r"
  ) {
    throw new Error("Unexpected wallet");
  }

  const genesis = await connection.getGenesisHash();

  if (
    !genesis.startsWith(
      "EtWTRABZaYq6iMfeYKouRu166VU2xqa1"
    )
  ) {
    throw new Error("Not Solana Devnet");
  }

  const instructionIdl = idl.instructions.find(
    (item) =>
      item.name === "decrease_clmm_liquidity"
  );

  if (!instructionIdl) {
    throw new Error("Missing management instruction");
  }

  const accountNames = [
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

  const actualNames = instructionIdl.accounts.map(
    (account) => account.name
  );

  if (
    JSON.stringify(accountNames) !==
    JSON.stringify(actualNames)
  ) {
    throw new Error(
      "IDL account order mismatch: " +
      actualNames.join(", ")
    );
  }

  const [positionInfo, programInfo] =
    await connection.getMultipleAccountsInfo([
      POSITION,
      PROGRAM,
    ]);

  if (
    !positionInfo ||
    !positionInfo.owner.equals(RAYDIUM)
  ) {
    throw new Error("Raydium position not found");
  }

  if (!programInfo?.executable) {
    throw new Error("Vault program not executable");
  }

  const [nft, beforeB, beforeA] =
    await Promise.all([
      getAccount(connection, NFT_ATA),
      getAccount(connection, STORAGE_B),
      getAccount(connection, STORAGE_A),
    ]);

  if (
    !nft.owner.equals(VAULT) ||
    !nft.mint.equals(NFT_MINT) ||
    nft.amount !== 1n
  ) {
    throw new Error("Invalid Vault-owned NFT");
  }

  if (
    !beforeB.owner.equals(VAULT) ||
    !beforeB.mint.equals(BAL_B) ||
    !beforeA.owner.equals(VAULT) ||
    !beforeA.mint.equals(BAL_A)
  ) {
    throw new Error("Invalid Vault storage");
  }

  console.log(
    "Vault BAL-B:",
    Number(beforeB.amount) / 1e6
  );

  console.log(
    "Vault BAL-A:",
    Number(beforeA.amount) / 1e6
  );

  console.log(
    "NFT owner:",
    nft.owner.toBase58()
  );

  const data = Buffer.concat([
    Buffer.from(instructionIdl.discriminator),
    u128(0),
    u64(0),
    u64(0),
  ]);

  // First ten accounts: ManageClmmPosition.
  // Remaining nine accounts: Raydium CPI accounts.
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

  const instruction = new TransactionInstruction({
    programId: PROGRAM,
    keys,
    data,
  });

  const transaction = new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({
      units: 700000,
    }),
    instruction
  );

  transaction.feePayer = wallet.publicKey;

  const latest = await connection.getLatestBlockhash(
    "confirmed"
  );

  transaction.recentBlockhash = latest.blockhash;
  transaction.sign(wallet);

  console.log("===== SIMULATE COLLECT FEES =====");
  console.log("Liquidity decrease: 0");
  console.log("Minimum BAL-B: 0");
  console.log("Minimum BAL-A: 0");

  const simulation =
    await connection.simulateTransaction(transaction);

  console.log("===== SIMULATION RESULT =====");

  console.log(
    "Error:",
    JSON.stringify(simulation.value.err)
  );

  console.log(
    "Compute units:",
    simulation.value.unitsConsumed ?? "unknown"
  );

  console.log("===== RAYDIUM LOGS =====");

  const logs = simulation.value.logs ?? [];

  for (const line of logs) {
    if (
      line.includes("Instruction:") ||
      line.includes("Week 13:") ||
      line.includes("Error") ||
      line.includes("failed:") ||
      line.includes("success")
    ) {
      console.log(line);
    }
  }

  if (simulation.value.err) {
    console.log("===== FULL ERROR LOGS =====");

    for (const line of logs) {
      console.log(line);
    }

    throw new Error("COLLECT FEES SIMULATION FAILED");
  }

  
  console.log("COLLECT FEES SIMULATION SUCCESS");

  // By default, the script only simulates.
  if (process.env.WEEK13_COLLECT_EXECUTE !== "1") {
    console.log("NO TRANSACTION SENT");
    return;
  }

  const raydiumSucceeded = logs.some(
    line =>
      line.includes(
        "Week 13: Raydium decrease completed"
      )
  );

  if (!raydiumSucceeded) {
    throw new Error(
      "Raydium success message missing"
    );
  }

  console.log("===== SEND REAL FEE COLLECTION =====");

  const fresh = await connection.getLatestBlockhash(
    "confirmed"
  );

  transaction.recentBlockhash = fresh.blockhash;
  transaction.sign(wallet);

  const signature = await connection.sendRawTransaction(
    transaction.serialize(),
    {
      skipPreflight: false,
      maxRetries: 3,
    }
  );

  console.log("Transaction signature:", signature);
  console.log(
    `https://explorer.solana.com/tx/${signature}?cluster=devnet`
  );

  const confirmation = await connection.confirmTransaction(
    {
      signature,
      blockhash: fresh.blockhash,
      lastValidBlockHeight: fresh.lastValidBlockHeight,
    },
    "confirmed"
  );

  if (confirmation.value.err) {
    throw new Error(
      "Collection transaction failed: " +
      JSON.stringify(confirmation.value.err)
    );
  }

  console.log("===== VERIFY POSITION AND BALANCES =====");

  const [positionAfter, afterB, afterA, nftAfter] =
    await Promise.all([
      connection.getAccountInfo(POSITION),
      getAccount(connection, STORAGE_B),
      getAccount(connection, STORAGE_A),
      getAccount(connection, NFT_ATA),
    ]);

  if (
    !positionAfter ||
    !positionAfter.owner.equals(RAYDIUM) ||
    !nftAfter.owner.equals(VAULT) ||
    nftAfter.amount !== 1n
  ) {
    throw new Error(
      "Position or Vault NFT verification failed"
    );
  }

  const collectedB = afterB.amount - beforeB.amount;
  const collectedA = afterA.amount - beforeA.amount;

  console.log("===== COLLECTION RESULT =====");
  console.log(
    "BAL-B received:",
    Number(collectedB) / 1e6
  );
  console.log(
    "BAL-A received:",
    Number(collectedA) / 1e6
  );
  console.log(
    "Vault BAL-B after:",
    Number(afterB.amount) / 1e6
  );
  console.log(
    "Vault BAL-A after:",
    Number(afterA.amount) / 1e6
  );

  console.log("NFT STILL OWNED BY VAULT: YES");
  console.log("FEE COLLECTION TRANSACTION CONFIRMED");
}

main().catch((error) => {
  console.error("ERROR:", error.message);
  process.exitCode = 1;
});
