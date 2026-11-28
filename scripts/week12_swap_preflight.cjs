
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
  sendAndConfirmTransaction,
  SystemProgram,
} = require("@solana/web3.js");

const {
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  getAccount,
} = require("@solana/spl-token");

const RPC = "https://api.devnet.solana.com";
const connection = new Connection(RPC, "confirmed");

const pk = (address) => new PublicKey(address);

const PROGRAM = pk(
  "E5KN4Wa3tfyU1C1vQzAv4tEnGoNB9YmRSQNzKbzchLPL"
);

const RAYDIUM = pk(
  "DRayAUgENGQBKVaX8owNhgzkEDyoHTGVEGHVJT1E9pfH"
);

const POOL = pk(
  "A5ggkzE49XxD7m63bHEBMvby6wFB8AYp2FnEPv5St489"
);

const CONFIG = pk(
  "FZdkW5jiYsjTnCVqFqPrxrQisQkCYrohd7ArZhoKnM8q"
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

const POOL_VAULT_A = pk(
  "2eJ6ZbPuzquteuCV77WvPcPmyDhF9a1s6KxE9CfETjhB"
);

const POOL_VAULT_B = pk(
  "C4ojSG1CFeHAXrD6xNWPK4XvKz7zWFCE9p4xVnzprecy"
);

const OBSERVATION = pk(
  "FGwc5js3NipGp44UGH6CUMZQjacwNKxkbCzCXcoPgTZ5"
);

const MEMO = pk(
  "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"
);

const TICK_ARRAYS = [
  pk("CNrc4cRv9jwVtSwYeG8js4uwxBYMcKDG5WErPHDeiuWd"),
  pk("DWVfgXZkf1rpPWsgMjbVFoMBxZi822CdSBC5UoxsoTsB"),
];

// Values from the successful Week 12 quote.
// These are used for simulation, not a live swap.
const AMOUNT_IN = 1_000_000n;
const MINIMUM_OUT =
  process.env.WEEK12_TEST_SLIPPAGE === "1"
    ? 100_000_000n
    : 984_938n;

const walletPath = path.join(
  os.homedir(),
  ".config",
  "solana",
  "id.json"
);

const wallet = Keypair.fromSecretKey(
  Uint8Array.from(
    JSON.parse(fs.readFileSync(walletPath, "utf8"))
  )
);

const meta = (pubkey, writable = false, signer = false) => ({
  pubkey,
  isWritable: writable,
  isSigner: signer,
});

function discriminator(name) {
  return crypto
    .createHash("sha256")
    .update(`global:${name}`)
    .digest()
    .subarray(0, 8);
}

async function main() {
    if (
    process.env.WEEK12_TEST_SLIPPAGE === "1" &&
    process.env.WEEK12_EXECUTE === "1"
  ) {
    throw new Error(
      "STOP: Slippage test must never send a real transaction"
    );
  }
  console.log("===== WEEK 12 - CPI PREFLIGHT =====");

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
    throw new Error("STOP: Not Devnet");
  }

  console.log("Network: Devnet");
  console.log("Wallet:", wallet.publicKey.toBase58());

  const [derivedVault] =
    PublicKey.findProgramAddressSync(
      [Buffer.from("vault"), BAL_B.toBuffer()],
      PROGRAM
    );

  if (!derivedVault.equals(VAULT)) {
    throw new Error("Vault PDA mismatch");
  }

  const primary = await getAccount(connection, STORAGE_B);
  const secondary = await getAccount(connection, STORAGE_A);

  if (
    !primary.owner.equals(VAULT) ||
    !secondary.owner.equals(VAULT) ||
    !primary.mint.equals(BAL_B) ||
    !secondary.mint.equals(BAL_A)
  ) {
    throw new Error("Invalid vault token accounts");
  }

  if (primary.amount < AMOUNT_IN) {
    throw new Error("Insufficient Vault BAL-B");
  }

  console.log(
    "Vault BAL-B:",
    Number(primary.amount) / 1e6
  );

  console.log(
    "Vault BAL-A:",
    Number(secondary.amount) / 1e6
  );

  console.log("===== VERIFY TICK ARRAYS =====");

  for (const address of TICK_ARRAYS) {
    const info = await connection.getAccountInfo(address);

    if (!info) {
      throw new Error(
        `Missing tick array: ${address.toBase58()}`
      );
    }

    if (!info.owner.equals(RAYDIUM)) {
      throw new Error(
        `Unexpected tick array owner: ${address.toBase58()}`
      );
    }

    console.log(
      "Tick array:",
      address.toBase58(),
      "bytes:",
      info.data.length
    );
  }

  const data = Buffer.concat([
    discriminator("swap_via_raydium"),
    Buffer.from(
      Uint8Array.from(
        Array.from({ length: 8 }, (_, i) =>
          Number(
            (AMOUNT_IN >> BigInt(8 * i)) & 255n
          )
        )
      )
    ),
    Buffer.from(
      Uint8Array.from(
        Array.from({ length: 8 }, (_, i) =>
          Number(
            (MINIMUM_OUT >> BigInt(8 * i)) & 255n
          )
        )
      )
    ),
  ]);

  const instruction = new TransactionInstruction({
    programId: PROGRAM,
    keys: [
      meta(wallet.publicKey, false, true),
      meta(BAL_B),
      meta(BAL_A),
      meta(VAULT),
      meta(STORAGE_B, true),
      meta(STORAGE_A, true),
      meta(RAYDIUM),
      meta(CONFIG),
      meta(POOL, true),
      meta(POOL_VAULT_A, true),
      meta(POOL_VAULT_B, true),
      meta(OBSERVATION, true),
      meta(TOKEN_PROGRAM_ID),
      meta(TOKEN_2022_PROGRAM_ID),
      meta(MEMO),
      ...TICK_ARRAYS.map((address) =>
        meta(address, true)
      ),
    ],
    data,
  });

  const transaction = new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({
      units: 800000,
    }),
    instruction
  );

  transaction.feePayer = wallet.publicKey;

  const latest = await connection.getLatestBlockhash();
  transaction.recentBlockhash = latest.blockhash;

  console.log("===== SIMULATE CPI SWAP =====");
  console.log("Input: 1 BAL-B");
  console.log("Minimum: 0.984938 BAL-A");
  console.log("No transaction will be sent");

  const result = await connection.simulateTransaction(
    transaction,
    undefined,
    false
  );

  console.log("===== SIMULATION RESULT =====");
  console.log("Error:", JSON.stringify(result.value.err));

  console.log(
    "Compute units:",
    result.value.unitsConsumed ?? "unknown"
  );

  console.log("===== TRANSACTION LOGS =====");

  for (const line of result.value.logs ?? []) {
    console.log(line);
  }

  if (result.value.err) {
    console.log("CPI SIMULATION FAILED");
    process.exitCode = 1;
    return;
  }


  console.log("CPI SIMULATION SUCCESS");

  if (process.env.WEEK12_EXECUTE !== "1") {
    console.log("NO TRANSACTION SENT");
    return;
  }

  console.log("===== SEND REAL CPI SWAP =====");
  console.log("Input: 1 BAL-B");
  console.log("Minimum output: 0.984938 BAL-A");

  const signature = await sendAndConfirmTransaction(
    connection,
    transaction,
    [wallet],
    {
      commitment: "confirmed",
      skipPreflight: false,
      maxRetries: 3,
    }
  );

  console.log("===== SWAP TRANSACTION SUCCESS =====");
  console.log(
    `https://explorer.solana.com/tx/${signature}?cluster=devnet`
  );

  const afterB = await getAccount(
    connection,
    STORAGE_B
  );

  const afterA = await getAccount(
    connection,
    STORAGE_A
  );

  console.log("===== BALANCES AFTER SWAP =====");
  console.log(
    "BAL-B:",
    Number(afterB.amount) / 1e6
  );
  console.log(
    "BAL-A:",
    Number(afterA.amount) / 1e6
  );

  console.log("===== ACTUAL SWAP RESULT =====");
  console.log(
    "BAL-B spent:",
    Number(primary.amount - afterB.amount) / 1e6
  );
  console.log(
    "BAL-A received:",
    Number(afterA.amount - secondary.amount) / 1e6
  );

  console.log("WEEK 12 REAL CPI SWAP SUCCESS");

}

main().catch((error) => {
  console.error("PREFLIGHT ERROR:", error);
  process.exitCode = 1;
});
