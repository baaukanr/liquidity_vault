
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
  SystemProgram,
} = require("@solana/web3.js");

const {
  TOKEN_PROGRAM_ID,
  getAccount,
  getAssociatedTokenAddressSync,
} = require("@solana/spl-token");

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

const VAULT = pk(
  "FaAGnADqGuyuhPKevgczDhTz2nR4VnqqNatr1RxMNDDC"
);

const BAL_B = pk(
  "54KjKJL8nqtjFpU1sf7XoFqEEqVYb5t2sjgGWB9MNYU5"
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

const EXPECTED_WALLET =
  "G2LKe1sYWLqVYdxuyaJz9MSofZhsQdx5MvC3hdY8CZ7r";

const EXECUTE =
  process.env.WEEK13_REBALANCE_CLOSE_EXECUTE === "1";

function meta(pubkey, writable = false, signer = false) {
  return {
    pubkey,
    isWritable: writable,
    isSigner: signer,
  };
}

function loadWallet() {
  const filename = path.join(
    os.homedir(),
    ".config/solana/id.json"
  );

  return Keypair.fromSecretKey(
    Uint8Array.from(
      JSON.parse(fs.readFileSync(filename, "utf8"))
    )
  );
}

async function main() {
  console.log("===== WEEK 13 REBALANCE CLOSE =====");
  console.log(
    "MODE:",
    EXECUTE ? "REAL DEVNET" : "SIMULATION ONLY"
  );

  const wallet = loadWallet();

  if (wallet.publicKey.toBase58() !== EXPECTED_WALLET) {
    throw new Error("STOP: Unexpected wallet");
  }

  const genesis = await connection.getGenesisHash();

  if (!genesis.startsWith(
    "EtWTRABZaYq6iMfeYKouRu166VU2xqa1"
  )) {
    throw new Error("STOP: Only Devnet is allowed");
  }

  const derivedVault =
    PublicKey.findProgramAddressSync(
      [Buffer.from("vault"), BAL_B.toBuffer()],
      PROGRAM
    )[0];

  const derivedPosition =
    PublicKey.findProgramAddressSync(
      [Buffer.from("position"), NFT_MINT.toBuffer()],
      RAYDIUM
    )[0];

  const derivedNftAta =
    getAssociatedTokenAddressSync(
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

  console.log("===== VERIFY REBALANCE POSITION =====");

  const [positionInfo, nft, programInfo] =
    await Promise.all([
      connection.getAccountInfo(POSITION),
      getAccount(connection, NFT_ATA),
      connection.getAccountInfo(PROGRAM),
    ]);

  if (
    !positionInfo ||
    !positionInfo.owner.equals(RAYDIUM)
  ) {
    throw new Error(
      "STOP: Position is absent or already closed"
    );
  }

  if (
    !nft.owner.equals(VAULT) ||
    !nft.mint.equals(NFT_MINT) ||
    nft.amount !== 1n
  ) {
    throw new Error("NFT ownership verification failed");
  }

  if (!programInfo?.executable) {
    throw new Error("Vault program not executable");
  }

  console.log("POSITION EXISTS: YES");
  console.log("NFT OWNER: Vault PDA");
  console.log("NFT AMOUNT: 1");
  console.log("POSITION:", POSITION.toBase58());

  const idl = JSON.parse(
    fs.readFileSync(
      "target/idl/liquidity_vault.json",
      "utf8"
    )
  );

  const ix = idl.instructions.find(
    item => item.name === "close_clmm_position"
  );

  if (!ix || !Array.isArray(ix.discriminator)) {
    throw new Error("Missing close instruction in IDL");
  }

  const expectedAccounts = [
    "admin",
    "input_mint",
    "vault",
    "nft_mint",
    "nft_account",
    "personal_position",
    "clmm_program",
    "system_program",
    "token_program",
  ];

  if (
    JSON.stringify(ix.accounts.map(a => a.name)) !==
    JSON.stringify(expectedAccounts)
  ) {
    throw new Error("Unexpected IDL account order");
  }

  if (
    !ix.accounts.find(a => a.name === "vault")?.writable
  ) {
    throw new Error("Vault must be writable");
  }

  console.log("===== BUILD CLOSE INSTRUCTION =====");

  const instruction = new TransactionInstruction({
    programId: PROGRAM,
    keys: [
      meta(wallet.publicKey, false, true),
      meta(BAL_B),
      meta(VAULT, true),
      meta(NFT_MINT, true),
      meta(NFT_ATA, true),
      meta(POSITION, true),
      meta(RAYDIUM),
      meta(SystemProgram.programId),
      meta(TOKEN_PROGRAM_ID),
    ],
    data: Buffer.from(ix.discriminator),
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

  console.log("===== SIMULATE REBALANCE CLOSE =====");

  const result = await connection.simulateTransaction(tx);

  console.log(
    "Simulation error:",
    JSON.stringify(result.value.err)
  );

  console.log(
    "Compute units:",
    result.value.unitsConsumed ?? "unknown"
  );

  const logs = result.value.logs ?? [];

  for (const line of logs) {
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

    for (const line of logs) {
      console.log(line);
    }

    throw new Error("CLOSE SIMULATION FAILED");
  }

  if (
    !logs.some(line =>
      line.includes("Week 13: CLMM position closed")
    )
  ) {
    throw new Error("Expected close log missing");
  }

  console.log("REBALANCE CLOSE SIMULATION SUCCESS");

  if (!EXECUTE) {
    console.log("NO TRANSACTION SENT");
    console.log("NFT REMAINS UNCHANGED");
    return;
  }

  console.log("===== EXECUTE REAL CLOSE =====");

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

  const confirmation =
    await connection.confirmTransaction(
      {
        signature,
        blockhash: fresh.blockhash,
        lastValidBlockHeight: fresh.lastValidBlockHeight,
      },
      "confirmed"
    );

  if (confirmation.value.err) {
    throw new Error(
      "Close transaction failed: " +
      JSON.stringify(confirmation.value.err)
    );
  }

  console.log("===== VERIFY CLOSED POSITION =====");

  const [positionAfter, nftAfter] =
    await Promise.all([
      connection.getAccountInfo(POSITION),
      connection.getAccountInfo(NFT_ATA),
    ]);

  if (positionAfter !== null) {
    throw new Error(
      "Position account still exists after close"
    );
  }

  if (nftAfter !== null) {
    const token = await getAccount(
      connection,
      NFT_ATA
    );

    if (token.amount !== 0n) {
      throw new Error("NFT was not burned");
    }
  }

  console.log("POSITION ACCOUNT: CLOSED");
  console.log("NFT TOKEN: BURNED");
  console.log("REBALANCE POSITION CLOSED SUCCESSFULLY");
  console.log("DO NOT RUN THIS SCRIPT AGAIN");
}

main().catch(error => {
  console.error("ERROR:", error.message);
  process.exitCode = 1;
});
