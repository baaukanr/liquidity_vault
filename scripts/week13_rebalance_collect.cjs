
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");

const {
  Connection,
  PublicKey,
  Keypair,
  Transaction,
  TransactionInstruction,
  ComputeBudgetProgram,
} = require("@solana/web3.js");

const {
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  getAssociatedTokenAddressSync,
  getAccount,
} = require("@solana/spl-token");

// ==================================================
// WEEK 13 — REBALANCE FEE COLLECTION
// ==================================================

const connection = new Connection(
  "https://api.devnet.solana.com",
  "confirmed"
);

const pk = value => new PublicKey(value);

const PROGRAM = pk(
  "E5KN4Wa3tfyU1C1vQzAv4tEnGoNB9YmRSQNzKbzchLPL"
);

const RAYDIUM = pk(
  "DRayAUgENGQBKVaX8owNhgzkEDyoHTGVEGHVJT1E9pfH"
);

const POOL = pk(
  "A5ggkzE49XxD7m63bHEBMvby6wFB8AYp2FnEPv5St489"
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
  "91Rf9ogKjY2MpH9ec94E7thTo9ufoAdxKm5Uuqq3czEg"
);

const NFT_ATA = pk(
  "58R93uK5rcJdUWindTo12bmXoXzuVHAzskxj1uv4GNqc"
);

const POSITION = pk(
  "CGBikwrN1TXeG71ur57Y6c4GPghsMCpfdX2AC6oY9pUW"
);

const PROTOCOL_POSITION = pk(
  "EuBmvvQ93sK1ScrqpTWVGh6mPbt94sVkq7xubFfYoRbV"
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

const EXPECTED_WALLET =
  "G2LKe1sYWLqVYdxuyaJz9MSofZhsQdx5MvC3hdY8CZ7r";

const EXECUTE =
  process.env.WEEK13_REBALANCE_COLLECT_EXECUTE === "1";

function meta(pubkey, writable = false, signer = false) {
  return {
    pubkey,
    isWritable: writable,
    isSigner: signer,
  };
}

function discriminator(name) {
  return crypto
    .createHash("sha256")
    .update(`global:${name}`)
    .digest()
    .subarray(0, 8);
}

function formatAmount(raw) {
  const negative = raw < 0n;
  const absolute = negative ? -raw : raw;

  const whole = absolute / 1000000n;
  const fraction = (absolute % 1000000n)
    .toString()
    .padStart(6, "0");

  return `${negative ? "-" : ""}${whole}.${fraction}`;
}

function loadWallet() {
  const file = path.join(
    os.homedir(),
    ".config/solana/id.json"
  );

  return Keypair.fromSecretKey(
    Uint8Array.from(
      JSON.parse(fs.readFileSync(file, "utf8"))
    )
  );
}

async function getBalances() {
  const [b, a] = await Promise.all([
    getAccount(connection, STORAGE_B),
    getAccount(connection, STORAGE_A),
  ]);

  if (
    !b.owner.equals(VAULT) ||
    !a.owner.equals(VAULT) ||
    !b.mint.equals(BAL_B) ||
    !a.mint.equals(BAL_A)
  ) {
    throw new Error("Vault storage verification failed");
  }

  return {
    b: b.amount,
    a: a.amount,
  };
}

async function main() {
  console.log("===== WEEK 13 REBALANCE FEES =====");

  console.log(
    "MODE:",
    EXECUTE ? "REAL DEVNET" : "SIMULATION ONLY"
  );

  const wallet = loadWallet();

  if (
    wallet.publicKey.toBase58() !== EXPECTED_WALLET
  ) {
    throw new Error("Unexpected admin wallet");
  }

  const genesis = await connection.getGenesisHash();

  if (!genesis.startsWith(
    "EtWTRABZaYq6iMfeYKouRu166VU2xqa1"
  )) {
    throw new Error("Only Devnet allowed");
  }

  const derivedVault = PublicKey.findProgramAddressSync(
    [Buffer.from("vault"), BAL_B.toBuffer()],
    PROGRAM
  )[0];

  const derivedPosition =
    PublicKey.findProgramAddressSync(
      [Buffer.from("position"), NFT_MINT.toBuffer()],
      RAYDIUM
    )[0];

  const derivedNftAta = getAssociatedTokenAddressSync(
    NFT_MINT,
    VAULT,
    true,
    TOKEN_PROGRAM_ID
  );

  if (
    !derivedVault.equals(VAULT) ||
    !derivedPosition.equals(POSITION) ||
    !derivedNftAta.equals(NFT_ATA)
  ) {
    throw new Error("PDA verification failed");
  }

  console.log("===== VERIFY ACTIVE POSITION =====");

  const [positionInfo, poolInfo, nft, balances] =
    await Promise.all([
      connection.getAccountInfo(POSITION),
      connection.getAccountInfo(POOL),
      getAccount(connection, NFT_ATA),
      getBalances(),
    ]);

  if (
    !positionInfo ||
    !positionInfo.owner.equals(RAYDIUM)
  ) {
    throw new Error("New CLMM position does not exist");
  }

  if (!poolInfo || !poolInfo.owner.equals(RAYDIUM)) {
    throw new Error("Invalid Raydium pool");
  }

  if (
    !nft.owner.equals(VAULT) ||
    !nft.mint.equals(NFT_MINT) ||
    nft.amount !== 1n
  ) {
    throw new Error("NFT is not owned by Vault");
  }

  console.log("POSITION EXISTS: YES");
  console.log("NFT OWNER: VAULT PDA");
  console.log("NFT AMOUNT: 1");
  console.log("POSITION:", POSITION.toBase58());

  console.log("===== BEFORE COLLECT =====");
  console.log("BAL-B:", formatAmount(balances.b));
  console.log("BAL-A:", formatAmount(balances.a));

  // ==================================================
  // BUILD DECREASE_LIQUIDITY WITH ZERO LIQUIDITY
  // ==================================================

  const idl = JSON.parse(
    fs.readFileSync(
      "target/idl/liquidity_vault.json",
      "utf8"
    )
  );

  const instructionInfo = idl.instructions.find(
    item => item.name === "decrease_clmm_liquidity"
  );

  if (!instructionInfo) {
    throw new Error("Missing decrease_clmm_liquidity IDL");
  }

  const expectedAccounts = [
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

  if (
    JSON.stringify(
      instructionInfo.accounts.map(a => a.name)
    ) !== JSON.stringify(expectedAccounts)
  ) {
    throw new Error("Unexpected IDL account order");
  }

  const data = Buffer.concat([
    discriminator("decrease_clmm_liquidity"),
    Buffer.alloc(16), // liquidity = 0
    Buffer.alloc(8),  // amount_0_min = 0
    Buffer.alloc(8),  // amount_1_min = 0
  ]);

  const keys = [
    // Anchor fixed accounts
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

    // Raydium remaining accounts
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

  const tx = new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({
      units: 500000,
    }),
    instruction
  );

  const latest = await connection.getLatestBlockhash(
    "confirmed"
  );

  tx.feePayer = wallet.publicKey;
  tx.recentBlockhash = latest.blockhash;
  tx.sign(wallet);

  console.log("===== SIMULATE FEE COLLECTION =====");

  const simulation = await connection.simulateTransaction(
    tx
  );

  console.log(
    "Simulation error:",
    JSON.stringify(simulation.value.err)
  );

  console.log(
    "Compute units:",
    simulation.value.unitsConsumed ?? "unknown"
  );

  const logs = simulation.value.logs ?? [];

  for (const line of logs) {
    if (
      line.includes("Instruction:") ||
      line.includes("Week 13:") ||
      line.includes("failed:")
    ) {
      console.log(line);
    }
  }

  if (simulation.value.err) {
    console.log("===== FULL ERROR LOGS =====");

    for (const line of logs) {
      console.log(line);
    }

    throw new Error("FEE COLLECTION SIMULATION FAILED");
  }

  if (
    !logs.some(line =>
      line.includes("Week 13: Raydium decrease completed")
    )
  ) {
    throw new Error("Missing successful Raydium CPI log");
  }

  console.log("FEE COLLECTION SIMULATION SUCCESS");

  if (!EXECUTE) {
    console.log("NO TRANSACTION SENT");
    return;
  }

  console.log("===== SEND REAL FEE COLLECTION =====");

  const fresh = await connection.getLatestBlockhash(
    "confirmed"
  );

  tx.recentBlockhash = fresh.blockhash;
  tx.sign(wallet);

  const signature = await connection.sendRawTransaction(
    tx.serialize(),
    {
      skipPreflight: false,
      maxRetries: 3,
    }
  );

  console.log("TRANSACTION SIGNATURE:", signature);

  console.log(
    `https://explorer.solana.com/tx/${signature}?cluster=devnet`
  );

  const confirmed = await connection.confirmTransaction(
    {
      signature,
      blockhash: fresh.blockhash,
      lastValidBlockHeight: fresh.lastValidBlockHeight,
    },
    "confirmed"
  );

  if (confirmed.value.err) {
    throw new Error(
      "Transaction failed: " +
      JSON.stringify(confirmed.value.err)
    );
  }

  console.log("===== VERIFY COLLECTION =====");

  const after = await getBalances();

  console.log(
    "BAL-B fees received:",
    formatAmount(after.b - balances.b)
  );

  console.log(
    "BAL-A fees received:",
    formatAmount(after.a - balances.a)
  );

  console.log(
    "Vault BAL-B:",
    formatAmount(after.b)
  );

  console.log(
    "Vault BAL-A:",
    formatAmount(after.a)
  );

  const stillOpen = await connection.getAccountInfo(
    POSITION
  );

  if (!stillOpen || !stillOpen.owner.equals(RAYDIUM)) {
    throw new Error("Position disappeared unexpectedly");
  }

  console.log("POSITION REMAINS OPEN: YES");
  console.log("REBALANCE FEE COLLECTION CONFIRMED");
}

main().catch(error => {
  console.error("ERROR:", error.message);
  process.exitCode = 1;
});
