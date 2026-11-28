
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
  "FwDQjNabxWf5fnUVhwwsALs8th3q83iWRw8WzYaawezu"
);

const NFT_ATA = pk(
  "Dnj1uvSp6gCBYkXP3BFkoNtH2xXTQ39Zv9Hmd25cUBcR"
);

const POSITION = pk(
  "j9PJHRABxsHcu3ADprqpVkXsJ5YAd1hXMgjViRn1yzN"
);

const EXECUTE =
  process.env.WEEK13_CLOSE_EXECUTE === "1";

function meta(pubkey, writable = false, signer = false) {
  return {
    pubkey,
    isWritable: writable,
    isSigner: signer,
  };
}

async function main() {
  console.log("===== WEEK 13 CLOSE POSITION =====");
  console.log(
    "MODE:",
    EXECUTE ? "REAL DEVNET TRANSACTION" : "SIMULATION ONLY"
  );

  const wallet = Keypair.fromSecretKey(
    Uint8Array.from(
      JSON.parse(
        fs.readFileSync(
          path.join(os.homedir(), ".config/solana/id.json"),
          "utf8"
        )
      )
    )
  );

  if (
    wallet.publicKey.toBase58() !==
    "G2LKe1sYWLqVYdxuyaJz9MSofZhsQdx5MvC3hdY8CZ7r"
  ) {
    throw new Error("Unexpected wallet");
  }

  const genesis = await connection.getGenesisHash();

  if (!genesis.startsWith(
    "EtWTRABZaYq6iMfeYKouRu166VU2xqa1"
  )) {
    throw new Error("Only Solana Devnet is allowed");
  }

  const derivedVault = PublicKey.findProgramAddressSync(
    [Buffer.from("vault"), BAL_B.toBuffer()],
    PROGRAM
  )[0];

  if (!derivedVault.equals(VAULT)) {
    throw new Error("Vault PDA mismatch");
  }

  const idl = JSON.parse(
    fs.readFileSync(
      "target/idl/liquidity_vault.json",
      "utf8"
    )
  );

  const ix = idl.instructions.find(
    item => item.name === "close_clmm_position"
  );

  if (!ix) {
    throw new Error("Close instruction missing from IDL");
  }

  const expectedNames = [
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
    JSON.stringify(expectedNames)
  ) {
    throw new Error("IDL account order mismatch");
  }

  if (
    !ix.accounts.find(a => a.name === "vault")?.writable
  ) {
    throw new Error("Vault must be writable");
  }

  console.log("===== VERIFY OPEN POSITION =====");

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
      "STOP: Position does not exist. Do not close twice."
    );
  }

  if (
    !nft.owner.equals(VAULT) ||
    !nft.mint.equals(NFT_MINT) ||
    nft.amount !== 1n
  ) {
    throw new Error("Vault NFT verification failed");
  }

  if (!programInfo?.executable) {
    throw new Error("Vault program not executable");
  }

  console.log("POSITION EXISTS: YES");
  console.log("NFT OWNER: Vault PDA");
  console.log("NFT AMOUNT: 1");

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

  console.log("===== SIMULATE CLOSE POSITION =====");

  const simulated = await connection.simulateTransaction(tx);

  console.log(
    "Simulation error:",
    JSON.stringify(simulated.value.err)
  );

  console.log(
    "Compute units:",
    simulated.value.unitsConsumed ?? "unknown"
  );

  const logs = simulated.value.logs ?? [];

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

  if (simulated.value.err) {
    throw new Error("Close position simulation failed");
  }

  if (
    !logs.some(
      line => line.includes(
        "Week 13: CLMM position closed"
      )
    )
  ) {
    throw new Error("Missing successful close log");
  }

  console.log("CLOSE POSITION SIMULATION SUCCESS");

  if (!EXECUTE) {
    console.log("NO TRANSACTION SENT");
    return;
  }

  console.log("===== EXECUTE REAL CLOSE POSITION =====");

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
      "Close transaction failed: " +
      JSON.stringify(confirmation.value.err)
    );
  }

  console.log("===== VERIFY CLOSED POSITION =====");

  const [positionAfter, nftAccountAfter] =
    await Promise.all([
      connection.getAccountInfo(POSITION),
      connection.getAccountInfo(NFT_ATA),
    ]);

  if (positionAfter !== null) {
    throw new Error(
      "Close transaction confirmed, but position account still exists"
    );
  }

  if (nftAccountAfter !== null) {
    const nftAfter = await getAccount(
      connection,
      NFT_ATA
    );

    if (nftAfter.amount !== 0n) {
      throw new Error(
        "NFT was not burned"
      );
    }
  }

  console.log("POSITION ACCOUNT: CLOSED");
  console.log("NFT TOKEN: BURNED");
  console.log("WEEK 13 POSITION CLOSED SUCCESSFULLY");
  console.log("DO NOT RUN THIS SCRIPT AGAIN");
}

main().catch(error => {
  console.error("ERROR:", error.message);
  process.exitCode = 1;
});
