
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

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
  AccountLayout,
  getAssociatedTokenAddressSync,
  getAccount,
} = require("@solana/spl-token");

// ================================================
// WEEK 13 — REBALANCE FULL WITHDRAWAL
// ================================================

const RPC = "https://api.devnet.solana.com";

const connection = new Connection(
  RPC,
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

const LIQUIDITY = 5000000n;

const EXECUTE =
  process.env.WEEK13_REBALANCE_WITHDRAW_EXECUTE === "1";

// ================================================
// HELPERS
// ================================================

function loadWallet() {
  const filename = path.join(
    os.homedir(),
    ".config/solana/id.json"
  );

  return Keypair.fromSecretKey(
    Uint8Array.from(
      JSON.parse(
        fs.readFileSync(filename, "utf8")
      )
    )
  );
}

function meta(pubkey, writable = false, signer = false) {
  return {
    pubkey,
    isWritable: writable,
    isSigner: signer,
  };
}

function u64le(value) {
  const result = Buffer.alloc(8);
  result.writeBigUInt64LE(value);
  return result;
}

function u128le(value) {
  const result = Buffer.alloc(16);

  result.writeBigUInt64LE(
    value & ((1n << 64n) - 1n),
    0
  );

  result.writeBigUInt64LE(
    value >> 64n,
    8
  );

  return result;
}

function formatAmount(raw) {
  const negative = raw < 0n;
  const absolute = negative ? -raw : raw;

  const whole = absolute / 1000000n;

  const fraction = (
    absolute % 1000000n
  ).toString().padStart(6, "0");

  return (
    (negative ? "-" : "") +
    whole.toString() +
    "." +
    fraction
  );
}

async function balances() {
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
    throw new Error("Invalid Vault storage");
  }

  return {
    b: b.amount,
    a: a.amount,
  };
}

function buildInstruction(
  wallet,
  discriminator,
  minB,
  minA
) {
  const data = Buffer.concat([
    Buffer.from(discriminator),
    u128le(LIQUIDITY),
    u64le(minB),
    u64le(minA),
  ]);

  return new TransactionInstruction({
    programId: PROGRAM,
    keys: [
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
    ],
    data,
  });
}

function buildTransaction(wallet, instruction) {
  return new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({
      units: 500000,
    }),
    instruction
  );
}

async function simulateWithBalances(
  transaction,
  wallet
) {
  const latest =
    await connection.getLatestBlockhash("confirmed");

  transaction.recentBlockhash = latest.blockhash;
  transaction.feePayer = wallet.publicKey;
  transaction.sign(wallet);

  const encoded = transaction.serialize().toString(
    "base64"
  );

  // Obtain simulated post-transaction token balances
  // directly from the RPC simulation response.

  const response = await fetch(RPC, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "simulateTransaction",
      params: [
        encoded,
        {
          encoding: "base64",
          sigVerify: true,
          commitment: "confirmed",
          accounts: {
            encoding: "base64",
            addresses: [
              STORAGE_B.toBase58(),
              STORAGE_A.toBase58(),
            ],
          },
        },
      ],
    }),
  });

  if (!response.ok) {
    throw new Error(
      "Simulation RPC HTTP error: " +
      response.status
    );
  }

  const result = await response.json();

  if (result.error) {
    throw new Error(
      "Simulation RPC error: " +
      JSON.stringify(result.error)
    );
  }

  const value = result.result?.value;

  if (!value) {
    throw new Error("Missing simulation result");
  }

  console.log(
    "Simulation error:",
    JSON.stringify(value.err)
  );

  console.log(
    "Compute units:",
    value.unitsConsumed ?? "unknown"
  );

  if (value.err) {
    console.log("===== ERROR LOGS =====");

    for (const line of value.logs ?? []) {
      console.log(line);
    }

    throw new Error("Withdrawal simulation failed");
  }

  const logs = value.logs ?? [];

  if (
    !logs.some(line =>
      line.includes(
        "Week 13: Raydium decrease completed"
      )
    )
  ) {
    throw new Error(
      "Expected Raydium completion log missing"
    );
  }

  const accounts = value.accounts;

  if (
    !Array.isArray(accounts) ||
    accounts.length !== 2 ||
    !accounts[0]?.data ||
    !accounts[1]?.data
  ) {
    throw new Error(
      "Simulation token account snapshots unavailable"
    );
  }

  function decodeTokenAmount(account, expectedMint) {
    if (
      account.owner !== TOKEN_PROGRAM_ID.toBase58()
    ) {
      throw new Error(
        "Unexpected token program in simulation"
      );
    }

    const data = Buffer.from(
      account.data[0],
      "base64"
    );

    const decoded = AccountLayout.decode(data);

    if (
      !new PublicKey(decoded.mint).equals(expectedMint)
    ) {
      throw new Error("Simulated token mint mismatch");
    }

    if (
      !new PublicKey(decoded.owner).equals(VAULT)
    ) {
      throw new Error("Simulated token owner mismatch");
    }

    return BigInt(decoded.amount);
  }

  return {
    afterB: decodeTokenAmount(accounts[0], BAL_B),
    afterA: decodeTokenAmount(accounts[1], BAL_A),
    transaction,
    latest,
  };
}

// ================================================
// MAIN
// ================================================

async function main() {
  console.log("===== WEEK 13 REBALANCE WITHDRAW =====");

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

  const genesis =
    await connection.getGenesisHash();

  if (
    !genesis.startsWith(
      "EtWTRABZaYq6iMfeYKouRu166VU2xqa1"
    )
  ) {
    throw new Error("Only Devnet allowed");
  }

  console.log("===== VERIFY ACTIVE POSITION =====");

  const derivedPosition =
    PublicKey.findProgramAddressSync(
      [Buffer.from("position"), NFT_MINT.toBuffer()],
      RAYDIUM
    )[0];

  const derivedVault =
    PublicKey.findProgramAddressSync(
      [Buffer.from("vault"), BAL_B.toBuffer()],
      PROGRAM
    )[0];

  const derivedNftAta =
    getAssociatedTokenAddressSync(
      NFT_MINT,
      VAULT,
      true,
      TOKEN_PROGRAM_ID
    );

  if (
    !derivedPosition.equals(POSITION) ||
    !derivedVault.equals(VAULT) ||
    !derivedNftAta.equals(NFT_ATA)
  ) {
    throw new Error("PDA verification failed");
  }

  const [positionInfo, nft] =
    await Promise.all([
      connection.getAccountInfo(POSITION),
      getAccount(connection, NFT_ATA),
    ]);

  if (
    !positionInfo ||
    !positionInfo.owner.equals(RAYDIUM)
  ) {
    throw new Error(
      "STOP: Position missing. Do not withdraw twice."
    );
  }

  if (
    !nft.owner.equals(VAULT) ||
    !nft.mint.equals(NFT_MINT) ||
    nft.amount !== 1n
  ) {
    throw new Error("NFT ownership verification failed");
  }

  const before = await balances();

  console.log(
    "Vault BAL-B:",
    formatAmount(before.b)
  );

  console.log(
    "Vault BAL-A:",
    formatAmount(before.a)
  );

  console.log(
    "Liquidity to withdraw:",
    LIQUIDITY.toString()
  );

  const idl = JSON.parse(
    fs.readFileSync(
      "target/idl/liquidity_vault.json",
      "utf8"
    )
  );

  const instructionInfo = idl.instructions.find(
    item => item.name === "decrease_clmm_liquidity"
  );

  if (
    !instructionInfo ||
    !Array.isArray(instructionInfo.discriminator)
  ) {
    throw new Error(
      "Missing decrease instruction in IDL"
    );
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

  if (
    JSON.stringify(
      instructionInfo.accounts.map(a => a.name)
    ) !== JSON.stringify(expectedNames)
  ) {
    throw new Error("Unexpected IDL account order");
  }

  // ================================================
  // 1. QUOTE USING ZERO MINIMUMS
  // ================================================

  console.log("===== SIMULATE WITH ZERO MINIMUMS =====");

  const quoteInstruction = buildInstruction(
    wallet,
    instructionInfo.discriminator,
    0n,
    0n
  );

  const quoteTx = buildTransaction(
    wallet,
    quoteInstruction
  );

  const quote = await simulateWithBalances(
    quoteTx,
    wallet
  );

  const expectedB = quote.afterB - before.b;
  const expectedA = quote.afterA - before.a;

  if (
    expectedB <= 0n ||
    expectedA <= 0n
  ) {
    throw new Error(
      "Expected positive output of both tokens"
    );
  }

  console.log("===== EXPECTED WITHDRAWAL =====");

  console.log(
    "BAL-B expected:",
    formatAmount(expectedB)
  );

  console.log(
    "BAL-A expected:",
    formatAmount(expectedA)
  );

  // ================================================
  // 2. SET MINIMUMS, 1% BUFFER
  // ================================================

  const minB = expectedB * 99n / 100n;
  const minA = expectedA * 99n / 100n;

  console.log("===== MINIMUM OUTPUTS (1%) =====");

  console.log(
    "BAL-B minimum:",
    formatAmount(minB)
  );

  console.log(
    "BAL-A minimum:",
    formatAmount(minA)
  );

  console.log(
    "BAL-B minimum raw:",
    minB.toString()
  );

  console.log(
    "BAL-A minimum raw:",
    minA.toString()
  );

  // ================================================
  // 3. SIMULATE WITH ACTUAL MINIMUMS
  // ================================================

  console.log("===== PROTECTED SIMULATION =====");

  const protectedInstruction = buildInstruction(
    wallet,
    instructionInfo.discriminator,
    minB,
    minA
  );

  const protectedTx = buildTransaction(
    wallet,
    protectedInstruction
  );

  const checked = await simulateWithBalances(
    protectedTx,
    wallet
  );

  const actualSimB = checked.afterB - before.b;
  const actualSimA = checked.afterA - before.a;

  if (
    actualSimB < minB ||
    actualSimA < minA
  ) {
    throw new Error(
      "Simulated returns below minimums"
    );
  }

  console.log(
    "Protected BAL-B:",
    formatAmount(actualSimB)
  );

  console.log(
    "Protected BAL-A:",
    formatAmount(actualSimA)
  );

  console.log("PROTECTED WITHDRAWAL SIMULATION SUCCESS");

  if (!EXECUTE) {
    console.log("NO TRANSACTION SENT");
    console.log("POSITION LIQUIDITY UNCHANGED");
    return;
  }

  // ================================================
  // 4. REAL EXECUTION
  // ================================================

  console.log("===== EXECUTE FULL WITHDRAWAL =====");

  // Transaction has already been successfully
  // simulated with its minimum-output protection.

  const signature = await connection.sendRawTransaction(
    checked.transaction.serialize(),
    {
      skipPreflight: false,
      maxRetries: 3,
    }
  );

  console.log("TRANSACTION SIGNATURE:", signature);

  console.log(
    `https://explorer.solana.com/tx/${signature}?cluster=devnet`
  );

  const confirmation =
    await connection.confirmTransaction(
      {
        signature,
        blockhash: checked.latest.blockhash,
        lastValidBlockHeight:
          checked.latest.lastValidBlockHeight,
      },
      "confirmed"
    );

  if (confirmation.value.err) {
    throw new Error(
      "Withdrawal failed: " +
      JSON.stringify(confirmation.value.err)
    );
  }

  console.log("===== VERIFY VAULT BALANCES =====");

  const after = await balances();

  const receivedB = after.b - before.b;
  const receivedA = after.a - before.a;

  console.log(
    "BAL-B received:",
    formatAmount(receivedB)
  );

  console.log(
    "BAL-A received:",
    formatAmount(receivedA)
  );

  console.log(
    "Vault BAL-B:",
    formatAmount(after.b)
  );

  console.log(
    "Vault BAL-A:",
    formatAmount(after.a)
  );

  if (
    receivedB < minB ||
    receivedA < minA
  ) {
    throw new Error(
      "Verified returns below protected minimums"
    );
  }

  const stillOpen =
    await connection.getAccountInfo(POSITION);

  if (
    !stillOpen ||
    !stillOpen.owner.equals(RAYDIUM)
  ) {
    throw new Error(
      "Unexpected position account state"
    );
  }

  console.log("POSITION NFT STILL EXISTS: YES");
  console.log("FULL REBALANCE WITHDRAWAL CONFIRMED");
  console.log("DO NOT RUN WITHDRAWAL AGAIN");
}

main().catch(error => {
  console.error("ERROR:", error.message);
  process.exitCode = 1;
});
