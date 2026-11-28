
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
  SystemProgram,
  SYSVAR_RENT_PUBKEY,
} = require("@solana/web3.js");

const {
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  ASSOCIATED_TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
  getAccount,
} = require("@solana/spl-token");

// ================================================
// CONFIGURATION
// ================================================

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

const POOL_VAULT_0 = pk(
  "2eJ6ZbPuzquteuCV77WvPcPmyDhF9a1s6KxE9CfETjhB"
);

const POOL_VAULT_1 = pk(
  "C4ojSG1CFeHAXrD6xNWPK4XvKz7zWFCE9p4xVnzprecy"
);

const METADATA_PROGRAM = pk(
  "metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s"
);

const EXPECTED_WALLET =
  "G2LKe1sYWLqVYdxuyaJz9MSofZhsQdx5MvC3hdY8CZ7r";

const EXPECTED_NFT =
  "91Rf9ogKjY2MpH9ec94E7thTo9ufoAdxKm5Uuqq3czEg";

const LOWER_TICK = -900;
const UPPER_TICK = 1100;

const LOWER_START = -1200;
const UPPER_START = 600;

const LIQUIDITY = 5000000n;

const AMOUNT_B_MAX = 800000n;
const AMOUNT_A_MAX = 800000n;

const EXECUTE =
  process.env.WEEK13_REBALANCE_EXECUTE === "1";

const walletPath = path.join(
  os.homedir(),
  ".config/solana/id.json"
);

const mintPath = path.join(
  os.homedir(),
  ".config/solana/week13-rebalance-mint.json"
);

// ================================================
// HELPERS
// ================================================

function loadKeypair(filename) {
  const bytes = JSON.parse(
    fs.readFileSync(filename, "utf8")
  );

  return Keypair.fromSecretKey(
    Uint8Array.from(bytes)
  );
}

function derive(seeds, program = RAYDIUM) {
  return PublicKey.findProgramAddressSync(
    seeds,
    program
  )[0];
}

function i32be(value) {
  const buffer = Buffer.alloc(4);
  buffer.writeInt32BE(value);
  return buffer;
}

function i32le(value) {
  const buffer = Buffer.alloc(4);
  buffer.writeInt32LE(value);
  return buffer;
}

function u64le(value) {
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64LE(value);
  return buffer;
}

function u128le(value) {
  const buffer = Buffer.alloc(16);

  buffer.writeBigUInt64LE(
    value & ((1n << 64n) - 1n),
    0
  );

  buffer.writeBigUInt64LE(
    value >> 64n,
    8
  );

  return buffer;
}

function discriminator(name) {
  return crypto
    .createHash("sha256")
    .update(`global:${name}`)
    .digest()
    .subarray(0, 8);
}

function meta(pubkey, writable = false, signer = false) {
  return {
    pubkey,
    isWritable: writable,
    isSigner: signer,
  };
}

function amount(value) {
  return (
    Number(value) / 1000000
  ).toFixed(6);
}

// ================================================
// MAIN
// ================================================

async function main() {
  console.log("===== WEEK 13 REBALANCE OPEN =====");

  console.log(
    "MODE:",
    EXECUTE ? "REAL DEVNET" : "SIMULATION ONLY"
  );

  const wallet = loadKeypair(walletPath);
  const nftKeypair = loadKeypair(mintPath);

  if (
    wallet.publicKey.toBase58() !== EXPECTED_WALLET
  ) {
    throw new Error("STOP: Wrong admin wallet");
  }

  if (
    nftKeypair.publicKey.toBase58() !== EXPECTED_NFT
  ) {
    throw new Error("STOP: Wrong rebalance NFT");
  }

  const genesis = await connection.getGenesisHash();

  if (!genesis.startsWith(
    "EtWTRABZaYq6iMfeYKouRu166VU2xqa1"
  )) {
    throw new Error("STOP: Only Devnet allowed");
  }

  console.log("===== VERIFY VAULT =====");

  const derivedVault = derive(
    [Buffer.from("vault"), BAL_B.toBuffer()],
    PROGRAM
  );

  if (!derivedVault.equals(VAULT)) {
    throw new Error("Vault PDA mismatch");
  }

  const [programInfo, poolInfo] =
    await connection.getMultipleAccountsInfo([
      PROGRAM,
      POOL,
    ]);

  if (!programInfo?.executable) {
    throw new Error("Vault program not executable");
  }

  if (!poolInfo?.owner.equals(RAYDIUM)) {
    throw new Error("Unexpected Raydium pool owner");
  }

  const [beforeB, beforeA] = await Promise.all([
    getAccount(connection, STORAGE_B),
    getAccount(connection, STORAGE_A),
  ]);

  if (
    !beforeB.owner.equals(VAULT) ||
    !beforeA.owner.equals(VAULT) ||
    !beforeB.mint.equals(BAL_B) ||
    !beforeA.mint.equals(BAL_A)
  ) {
    throw new Error("Vault storage verification failed");
  }

  if (
    beforeB.delegate !== null ||
    beforeA.delegate !== null
  ) {
    throw new Error(
      "Unexpected existing token delegate"
    );
  }

  console.log("Vault BAL-B:", amount(beforeB.amount));
  console.log("Vault BAL-A:", amount(beforeA.amount));

  if (
    beforeB.amount < AMOUNT_B_MAX ||
    beforeA.amount < AMOUNT_A_MAX
  ) {
    throw new Error(
      "Insufficient tokens for selected maximum amounts"
    );
  }

  console.log("===== DERIVE NEW POSITION =====");

  const nftMint = nftKeypair.publicKey;

  const nftAta = getAssociatedTokenAddressSync(
    nftMint,
    VAULT,
    true,
    TOKEN_PROGRAM_ID
  );

  const metadata = derive(
    [
      Buffer.from("metadata"),
      METADATA_PROGRAM.toBuffer(),
      nftMint.toBuffer(),
    ],
    METADATA_PROGRAM
  );

  const personalPosition = derive([
    Buffer.from("position"),
    nftMint.toBuffer(),
  ]);

  const protocolPosition = derive([
    Buffer.from("position"),
    POOL.toBuffer(),
    i32be(LOWER_TICK),
    i32be(UPPER_TICK),
  ]);

  const tickLower = derive([
    Buffer.from("tick_array"),
    POOL.toBuffer(),
    i32be(LOWER_START),
  ]);

  const tickUpper = derive([
    Buffer.from("tick_array"),
    POOL.toBuffer(),
    i32be(UPPER_START),
  ]);

  console.log("New NFT:", nftMint.toBase58());
  console.log("NFT ATA:", nftAta.toBase58());
  console.log(
    "Personal position:",
    personalPosition.toBase58()
  );

  if (
    personalPosition.toBase58() !==
    "CGBikwrN1TXeG71ur57Y6c4GPghsMCpfdX2AC6oY9pUW"
  ) {
    throw new Error("Personal position PDA mismatch");
  }

  console.log("Protocol position:",
    protocolPosition.toBase58()
  );

  console.log("Lower array:", tickLower.toBase58());
  console.log("Upper array:", tickUpper.toBase58());

  const nftAddresses = [
    ["NFT mint", nftMint],
    ["NFT account", nftAta],
    ["Personal position", personalPosition],
  ];

  for (const [label, address] of nftAddresses) {
    const info = await connection.getAccountInfo(address);

    if (info) {
      throw new Error(
        `STOP: ${label} already exists. Do not recreate.`
      );
    }
  }

  const expectedLower = pk(
    "DWVfgXZkf1rpPWsgMjbVFoMBxZi822CdSBC5UoxsoTsB"
  );

  const expectedUpper = pk(
    "CNrc4cRv9jwVtSwYeG8js4uwxBYMcKDG5WErPHDeiuWd"
  );

  if (
    !tickLower.equals(expectedLower) ||
    !tickUpper.equals(expectedUpper)
  ) {
    throw new Error("Unexpected tick array address");
  }

  for (const [label, address] of [
    ["Lower array", tickLower],
    ["Upper array", tickUpper],
  ]) {
    const info = await connection.getAccountInfo(address);

    if (!info || !info.owner.equals(RAYDIUM)) {
      throw new Error(`Invalid ${label}`);
    }
  }

  console.log("===== VERIFY PARAMETERS =====");

  if (
    LOWER_TICK >= UPPER_TICK ||
    LOWER_TICK % 10 !== 0 ||
    UPPER_TICK % 10 !== 0
  ) {
    throw new Error("Invalid tick range");
  }

  console.log("Lower tick:", LOWER_TICK);
  console.log("Upper tick:", UPPER_TICK);
  console.log("Liquidity:", LIQUIDITY.toString());
  console.log("Max BAL-B:", amount(AMOUNT_B_MAX));
  console.log("Max BAL-A:", amount(AMOUNT_A_MAX));

  // ================================================
  // BUILD ANCHOR INSTRUCTION
  // ================================================

  const data = Buffer.concat([
    discriminator("open_clmm_position"),
    i32le(LOWER_TICK),
    i32le(UPPER_TICK),
    i32le(LOWER_START),
    i32le(UPPER_START),
    u128le(LIQUIDITY),
    u64le(AMOUNT_B_MAX),
    u64le(AMOUNT_A_MAX),
  ]);

  const keys = [
    // Anchor accounts:
    meta(wallet.publicKey, true, true),
    meta(BAL_B),
    meta(BAL_A),
    meta(VAULT),
    meta(STORAGE_B, true),
    meta(STORAGE_A, true),
    meta(RAYDIUM),
    meta(POOL, true),
    meta(TOKEN_PROGRAM_ID),
    meta(TOKEN_2022_PROGRAM_ID),

    // Raydium remaining accounts:
    meta(nftMint, true, true),
    meta(nftAta, true),
    meta(metadata, true),
    meta(protocolPosition),
    meta(tickLower, true),
    meta(tickUpper, true),
    meta(personalPosition, true),
    meta(POOL_VAULT_0, true),
    meta(POOL_VAULT_1, true),
    meta(SYSVAR_RENT_PUBKEY),
    meta(SystemProgram.programId),
    meta(ASSOCIATED_TOKEN_PROGRAM_ID),
    meta(METADATA_PROGRAM),
  ];

  const instruction = new TransactionInstruction({
    programId: PROGRAM,
    keys,
    data,
  });

  const transaction = new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({
      units: 1200000,
    }),
    instruction
  );

  const latest = await connection.getLatestBlockhash(
    "confirmed"
  );

  transaction.recentBlockhash = latest.blockhash;
  transaction.feePayer = wallet.publicKey;

  transaction.sign(wallet, nftKeypair);

  // ================================================
  // SIMULATE
  // ================================================

  console.log("===== SIMULATE REBALANCE OPEN =====");

  const simulation =
    await connection.simulateTransaction(transaction);

  console.log(
    "Simulation error:",
    JSON.stringify(simulation.value.err)
  );

  console.log(
    "Compute units:",
    simulation.value.unitsConsumed ?? "unknown"
  );

  console.log("===== IMPORTANT LOGS =====");

  for (const line of simulation.value.logs ?? []) {
    if (
      line.includes("Instruction:") ||
      line.includes("Week 13:") ||
      line.includes("failed:") ||
      line.includes("Error") ||
      line.includes("successfully")
    ) {
      console.log(line);
    }
  }

  if (simulation.value.err) {
    console.log("===== FULL ERROR LOGS =====");

    for (const line of simulation.value.logs ?? []) {
      console.log(line);
    }

    throw new Error(
      "REBALANCE OPEN SIMULATION FAILED"
    );
  }

  if (
    !(simulation.value.logs ?? []).some(
      line => line.includes(
        "Week 13: CLMM position opened successfully"
      )
    )
  ) {
    throw new Error(
      "Expected CLMM success log missing"
    );
  }

  console.log("REBALANCE SIMULATION SUCCESS");

  if (!EXECUTE) {
    console.log("NO TRANSACTION SENT");
    console.log("NFT NOT CREATED ON CHAIN");
    return;
  }

  // ================================================
  // REAL DEVNET EXECUTION
  // ================================================

  console.log("===== EXECUTE REBALANCE =====");

  // Recheck to avoid creating the same position twice.
  const [existingNft, existingPosition] =
    await connection.getMultipleAccountsInfo([
      nftMint,
      personalPosition,
    ]);

  if (existingNft || existingPosition) {
    throw new Error(
      "STOP: NFT or position already created"
    );
  }

  const fresh = await connection.getLatestBlockhash(
    "confirmed"
  );

  transaction.recentBlockhash = fresh.blockhash;
  transaction.sign(wallet, nftKeypair);

  const signature = await connection.sendRawTransaction(
    transaction.serialize(),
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
        blockhash: fresh.blockhash,
        lastValidBlockHeight:
          fresh.lastValidBlockHeight,
      },
      "confirmed"
    );

  if (confirmation.value.err) {
    throw new Error(
      "Transaction failed: " +
      JSON.stringify(confirmation.value.err)
    );
  }

  console.log("===== VERIFY NEW POSITION =====");

  const positionInfo =
    await connection.getAccountInfo(personalPosition);

  const nftAccount =
    await getAccount(connection, nftAta);

  if (
    !positionInfo ||
    !positionInfo.owner.equals(RAYDIUM)
  ) {
    throw new Error("Position verification failed");
  }

  if (
    !nftAccount.owner.equals(VAULT) ||
    !nftAccount.mint.equals(nftMint) ||
    nftAccount.amount !== 1n
  ) {
    throw new Error("NFT ownership verification failed");
  }

  const [afterB, afterA] = await Promise.all([
    getAccount(connection, STORAGE_B),
    getAccount(connection, STORAGE_A),
  ]);

  if (
    afterB.delegate !== null ||
    afterA.delegate !== null
  ) {
    throw new Error(
      "Temporary token approval was not revoked"
    );
  }

  console.log("NEW NFT:", nftMint.toBase58());
  console.log(
    "NFT OWNER:",
    nftAccount.owner.toBase58()
  );
  console.log(
    "POSITION:",
    personalPosition.toBase58()
  );

  console.log("===== ACTUAL VAULT TOKEN USAGE =====");

  console.log(
    "BAL-B deposited:",
    amount(beforeB.amount - afterB.amount)
  );

  console.log(
    "BAL-A deposited:",
    amount(beforeA.amount - afterA.amount)
  );

  console.log("Vault BAL-B:", amount(afterB.amount));
  console.log("Vault BAL-A:", amount(afterA.amount));

  console.log("REBALANCE POSITION OPENED SUCCESSFULLY");
  console.log("DO NOT RUN THIS SCRIPT AGAIN");
}

main().catch(error => {
  console.error("ERROR:", error.message);
  process.exitCode = 1;
});
