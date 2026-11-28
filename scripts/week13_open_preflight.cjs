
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

const POOL_VAULT_A = pk(
  "2eJ6ZbPuzquteuCV77WvPcPmyDhF9a1s6KxE9CfETjhB"
);

const POOL_VAULT_B = pk(
  "C4ojSG1CFeHAXrD6xNWPK4XvKz7zWFCE9p4xVnzprecy"
);

const METADATA_PROGRAM = pk(
  "metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s"
);

const LOWER_TICK = -1060;
const UPPER_TICK = 950;
const LOWER_START = -1200;
const UPPER_START = 600;

const LIQUIDITY = 9799373n;

const AMOUNT_B_MAX = 505000n;
const AMOUNT_A_MAX = 465200n;

const walletFile = path.join(
  os.homedir(),
  ".config/solana/id.json"
);

const mintFile = path.join(
  os.homedir(),
  ".config/solana/week13-position-mint.json"
);

const wallet = Keypair.fromSecretKey(
  Uint8Array.from(
    JSON.parse(fs.readFileSync(walletFile, "utf8"))
  )
);

const positionMintKeypair = Keypair.fromSecretKey(
  Uint8Array.from(
    JSON.parse(fs.readFileSync(mintFile, "utf8"))
  )
);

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
  buffer.writeBigUInt64LE(value >> 64n, 8);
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

async function main() {
  console.log("===== WEEK 13 - OPEN POSITION PREFLIGHT =====");

  if (
    wallet.publicKey.toBase58() !==
    "G2LKe1sYWLqVYdxuyaJz9MSofZhsQdx5MvC3hdY8CZ7r"
  ) {
    throw new Error("STOP: Unexpected wallet");
  }

  const genesis = await connection.getGenesisHash();

  if (!genesis.startsWith(
    "EtWTRABZaYq6iMfeYKouRu166VU2xqa1"
  )) {
    throw new Error("STOP: Not Devnet");
  }

  const [derivedVault] =
    PublicKey.findProgramAddressSync(
      [Buffer.from("vault"), BAL_B.toBuffer()],
      PROGRAM
    );

  if (!derivedVault.equals(VAULT)) {
    throw new Error("Vault PDA mismatch");
  }

  const [programInfo, poolInfo] =
    await connection.getMultipleAccountsInfo([
      PROGRAM, POOL
    ]);

  if (
    !programInfo?.executable ||
    !poolInfo?.owner.equals(RAYDIUM)
  ) {
    throw new Error("Incorrect Vault or Raydium program");
  }

  const tokenB = await getAccount(connection, STORAGE_B);
  const tokenA = await getAccount(connection, STORAGE_A);

  if (
    !tokenB.owner.equals(VAULT) ||
    !tokenA.owner.equals(VAULT) ||
    !tokenB.mint.equals(BAL_B) ||
    !tokenA.mint.equals(BAL_A)
  ) {
    throw new Error("Invalid Vault storage");
  }

  console.log(
    "Vault BAL-B:",
    Number(tokenB.amount) / 1e6
  );

  console.log(
    "Vault BAL-A:",
    Number(tokenA.amount) / 1e6
  );

  if (
    tokenB.amount < AMOUNT_B_MAX ||
    tokenA.amount < AMOUNT_A_MAX
  ) {
    throw new Error("Insufficient Vault liquidity");
  }

  const nftMint = positionMintKeypair.publicKey;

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

  console.log("===== NFT AND POSITION =====");
  console.log("NFT mint:", nftMint.toBase58());
  console.log("NFT owner:", VAULT.toBase58());
  console.log("NFT ATA:", nftAta.toBase58());
  console.log(
    "Personal position:",
    personalPosition.toBase58()
  );
  console.log(
    "Protocol position:",
    protocolPosition.toBase58()
  );

  for (const [label, address] of [
    ["NFT mint", nftMint],
    ["NFT ATA", nftAta],
    ["Personal position", personalPosition],
  ]) {
    const info = await connection.getAccountInfo(address);

    if (info) {
      throw new Error(
        `STOP: ${label} already exists; do not recreate it`
      );
    }
  }

  for (const [label, address] of [
    ["Lower tick array", tickLower],
    ["Upper tick array", tickUpper],
  ]) {
    const info = await connection.getAccountInfo(address);

    if (!info || !info.owner.equals(RAYDIUM)) {
      throw new Error(`Invalid ${label}`);
    }
  }

  console.log("===== BUILD INSTRUCTION =====");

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

  // First seven accounts belong to our Vault program.
  // The following thirteen are Raydium remaining accounts.
  const keys = [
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

    meta(nftMint, true, true),
    meta(nftAta, true),
    meta(metadata, true),
    meta(protocolPosition),
    meta(tickLower, true),
    meta(tickUpper, true),
    meta(personalPosition, true),
    meta(POOL_VAULT_A, true),
    meta(POOL_VAULT_B, true),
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

  const latest = await connection.getLatestBlockhash();

  transaction.recentBlockhash = latest.blockhash;
  transaction.feePayer = wallet.publicKey;

  // Simulated NFT mint creation requires both signatures.
  transaction.sign(wallet, positionMintKeypair);

  console.log("===== SIMULATE OPEN POSITION CPI =====");
  console.log("Lower tick:", LOWER_TICK);
  console.log("Upper tick:", UPPER_TICK);
  console.log("Liquidity:", LIQUIDITY.toString());
  console.log("Maximum BAL-B:", Number(AMOUNT_B_MAX) / 1e6);
  console.log("Maximum BAL-A:", Number(AMOUNT_A_MAX) / 1e6);
  console.log("NO TRANSACTION WILL BE SENT");

  const result = await connection.simulateTransaction(
    transaction
  );

  console.log("===== SIMULATION RESULT =====");
  console.log(
    "Error:",
    JSON.stringify(result.value.err)
  );

  console.log(
    "Compute units:",
    result.value.unitsConsumed ?? "unknown"
  );

  console.log("===== TRANSACTION LOGS =====");

  for (const line of result.value.logs ?? []) {
    console.log(line);
  }

  if (result.value.err) {
    console.log("OPEN POSITION SIMULATION FAILED");
    process.exitCode = 1;
    return;
  }

  
  console.log("OPEN POSITION SIMULATION SUCCESS");

  // Safe mode: simulation only, unless explicitly enabled.
  if (process.env.WEEK13_EXECUTE !== "1") {
    console.log("NO TRANSACTION SENT");
    return;
  }

  // A position must not be created twice.
  const existingPosition = await connection.getAccountInfo(
    personalPosition
  );

  const existingMint = await connection.getAccountInfo(
    nftMint
  );

  if (existingPosition || existingMint) {
    throw new Error(
      "STOP: Position or NFT already exists. Do not repeat."
    );
  }

  // Ensure Raydium succeeded inside the simulation.
  const logs = result.value.logs ?? [];

  if (
    !logs.some(line =>
      line.includes("Raydium CPI") ||
      line.includes("CLMM position opened successfully")
    )
  ) {
    throw new Error("STOP: Raydium success log missing");
  }

  console.log("===== SEND REAL CLMM POSITION =====");

  // Refresh blockhash before submitting.
  const fresh = await connection.getLatestBlockhash(
    "confirmed"
  );

  transaction.recentBlockhash = fresh.blockhash;
  transaction.sign(wallet, positionMintKeypair);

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
      "Transaction failed: " +
      JSON.stringify(confirmation.value.err)
    );
  }

  console.log("===== VERIFY CREATED POSITION =====");

  const positionInfo = await connection.getAccountInfo(
    personalPosition
  );

  const nftTokenAccount = await getAccount(
    connection,
    nftAta
  );

  if (!positionInfo || !positionInfo.owner.equals(RAYDIUM)) {
    throw new Error("Position account verification failed");
  }

  if (
    !nftTokenAccount.owner.equals(VAULT) ||
    !nftTokenAccount.mint.equals(nftMint) ||
    nftTokenAccount.amount !== 1n
  ) {
    throw new Error("NFT ownership verification failed");
  }

  const afterB = await getAccount(connection, STORAGE_B);
  const afterA = await getAccount(connection, STORAGE_A);

  if (
    afterB.delegate !== null ||
    afterA.delegate !== null
  ) {
    throw new Error(
      "STOP: Temporary token delegate still exists"
    );
  }

  console.log("NFT mint:", nftMint.toBase58());
  console.log("NFT owner:", nftTokenAccount.owner.toBase58());
  console.log("Personal position:", personalPosition.toBase58());

  console.log("===== VAULT BALANCES AFTER OPEN =====");
  console.log("BAL-B:", Number(afterB.amount) / 1e6);
  console.log("BAL-A:", Number(afterA.amount) / 1e6);

  console.log(
    "BAL-B deposited:",
    Number(tokenB.amount - afterB.amount) / 1e6
  );

  console.log(
    "BAL-A deposited:",
    Number(tokenA.amount - afterA.amount) / 1e6
  );

  console.log("WEEK 13 POSITION OPENED SUCCESSFULLY");

}

main().catch((error) => {
  console.error("PREFLIGHT ERROR:", error);
  process.exitCode = 1;
});
