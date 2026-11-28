
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");

const {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  TransactionInstruction,
  SystemProgram,
  SYSVAR_RENT_PUBKEY,
  sendAndConfirmTransaction,
} = require("@solana/web3.js");

const {
  TOKEN_PROGRAM_ID,
  getMint,
  getAccount,
  getAssociatedTokenAddressSync,
  createTransferInstruction,
} = require("@solana/spl-token");

const RPC = "https://api.devnet.solana.com";
const connection = new Connection(RPC, "confirmed");

const PROGRAM_ID = new PublicKey(
  "E5KN4Wa3tfyU1C1vQzAv4tEnGoNB9YmRSQNzKbzchLPL"
);

// Pool Mint A = BAL-B, the Vault's deposit token.
const BAL_B = new PublicKey(
  "54KjKJL8nqtjFpU1sf7XoFqEEqVYb5t2sjgGWB9MNYU5"
);

// Pool Mint B = BAL-A, the swap output.
const BAL_A = new PublicKey(
  "FehjRJt2G6z3Q5V3wtcd1J49JFe9cQxu936pQj5yFTB3"
);

const EXPECTED_WALLET =
  "G2LKe1sYWLqVYdxuyaJz9MSofZhsQdx5MvC3hdY8CZ7r";

const FUNDING_AMOUNT = 20_000_000n; // 20 BAL-B
const EXECUTE = process.env.WEEK12_EXECUTE === "1";

const walletFile = path.join(
  os.homedir(),
  ".config",
  "solana",
  "id.json"
);

const wallet = Keypair.fromSecretKey(
  Uint8Array.from(
    JSON.parse(fs.readFileSync(walletFile, "utf8"))
  )
);

function derive(seeds) {
  return PublicKey.findProgramAddressSync(
    seeds,
    PROGRAM_ID
  )[0];
}

function discriminator(name) {
  return crypto
    .createHash("sha256")
    .update(`global:${name}`)
    .digest()
    .subarray(0, 8);
}

async function sendInstruction(instruction, label) {
  const transaction = new Transaction().add(instruction);

  const signature = await sendAndConfirmTransaction(
    connection,
    transaction,
    [wallet],
    { commitment: "confirmed" }
  );

  console.log(`${label} SUCCESS`);
  console.log(
    `https://explorer.solana.com/tx/${signature}?cluster=devnet`
  );
}

async function main() {
  console.log("===== WEEK 12 - VAULT SETUP =====");
  console.log("Mode:", EXECUTE ? "EXECUTE" : "PREFLIGHT");
  console.log("Wallet:", wallet.publicKey.toBase58());

  if (wallet.publicKey.toBase58() !== EXPECTED_WALLET) {
    throw new Error("STOP: Unexpected wallet");
  }

  const genesis = await connection.getGenesisHash();
  const expectedGenesis =
    "EtWTRABZaYq6iMfeYKouRu166VU2xqa1";

  if (!genesis.startsWith(expectedGenesis)) {
    throw new Error("STOP: Unexpected Solana network");
  }

  console.log("Network: Devnet");

  const program = await connection.getAccountInfo(
    PROGRAM_ID
  );

  if (!program || !program.executable) {
    throw new Error("Vault program not deployed");
  }

  const mintB = await getMint(connection, BAL_B);
  const mintA = await getMint(connection, BAL_A);

  if (mintB.decimals !== 6 || mintA.decimals !== 6) {
    throw new Error("Unexpected token decimals");
  }

  const vault = derive([
    Buffer.from("vault"),
    BAL_B.toBuffer(),
  ]);

  const shareMint = derive([
    Buffer.from("share_mint"),
    vault.toBuffer(),
  ]);

  const tokenVault = derive([
    Buffer.from("token_vault"),
    vault.toBuffer(),
  ]);

  const swapTokenVault = derive([
    Buffer.from("swap_token_vault"),
    vault.toBuffer(),
  ]);

  const userTokenAccount =
    getAssociatedTokenAddressSync(
      BAL_B,
      wallet.publicKey
    );

  console.log("===== DERIVED ADDRESSES =====");
  console.log("Vault PDA:", vault.toBase58());
  console.log("Share mint:", shareMint.toBase58());
  console.log("BAL-B storage:", tokenVault.toBase58());
  console.log(
    "BAL-A storage:",
    swapTokenVault.toBase58()
  );
  console.log(
    "Personal BAL-B account:",
    userTokenAccount.toBase58()
  );

  const vaultInfo = await connection.getAccountInfo(vault);
  const swapInfo =
    await connection.getAccountInfo(swapTokenVault);

  console.log(
    "Primary Vault:",
    vaultInfo ? "EXISTS" : "NOT CREATED"
  );

  console.log(
    "Secondary token storage:",
    swapInfo ? "EXISTS" : "NOT CREATED"
  );

  if (vaultInfo && !vaultInfo.owner.equals(PROGRAM_ID)) {
    throw new Error("Unexpected Vault account owner");
  }

  if (swapInfo) {
    const swapAccount = await getAccount(
      connection,
      swapTokenVault
    );

    if (
      !swapAccount.mint.equals(BAL_A) ||
      !swapAccount.owner.equals(vault)
    ) {
      throw new Error("Invalid secondary token storage");
    }
  }

  const personalBalance = await getAccount(
    connection,
    userTokenAccount
  );

  let currentVaultAmount = 0n;

  if (vaultInfo) {
    const account = await getAccount(
      connection,
      tokenVault
    );

    if (
      !account.mint.equals(BAL_B) ||
      !account.owner.equals(vault)
    ) {
      throw new Error("Invalid primary token storage");
    }

    currentVaultAmount = account.amount;
  }

  const amountToTransfer =
    FUNDING_AMOUNT > currentVaultAmount
      ? FUNDING_AMOUNT - currentVaultAmount
      : 0n;

  console.log(
    "Personal BAL-B:",
    Number(personalBalance.amount) / 1e6
  );

  console.log(
    "Vault BAL-B:",
    Number(currentVaultAmount) / 1e6
  );

  console.log(
    "BAL-B to transfer:",
    Number(amountToTransfer) / 1e6
  );

  if (personalBalance.amount < amountToTransfer) {
    throw new Error("Insufficient BAL-B");
  }

  const solBalance = await connection.getBalance(
    wallet.publicKey
  );

  console.log("SOL:", solBalance / 1e9);

  if (!EXECUTE) {
    console.log("SETUP PREFLIGHT SUCCESS");
    console.log("NO TRANSACTIONS SENT");
    return;
  }

  if (!vaultInfo) {
    console.log("===== INITIALIZE BAL-B VAULT =====");

    const instruction = new TransactionInstruction({
      programId: PROGRAM_ID,
      keys: [
        { pubkey: wallet.publicKey, isSigner: true, isWritable: true },
        { pubkey: BAL_B, isSigner: false, isWritable: false },
        { pubkey: vault, isSigner: false, isWritable: true },
        { pubkey: shareMint, isSigner: false, isWritable: true },
        { pubkey: tokenVault, isSigner: false, isWritable: true },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
        { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
      ],
      data: discriminator("initialize_vault"),
    });

    await sendInstruction(instruction, "VAULT INITIALIZATION");
  }

  if (!swapInfo) {
    console.log("===== INITIALIZE BAL-A STORAGE =====");

    const instruction = new TransactionInstruction({
      programId: PROGRAM_ID,
      keys: [
        { pubkey: wallet.publicKey, isSigner: true, isWritable: true },
        { pubkey: BAL_B, isSigner: false, isWritable: false },
        { pubkey: BAL_A, isSigner: false, isWritable: false },
        { pubkey: vault, isSigner: false, isWritable: false },
        { pubkey: swapTokenVault, isSigner: false, isWritable: true },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      ],
      data: discriminator("initialize_swap_token_vault"),
    });

    await sendInstruction(instruction, "SECONDARY STORAGE");
  }

  if (amountToTransfer > 0n) {
    console.log("===== FUND VAULT WITH BAL-B =====");

    const instruction = createTransferInstruction(
      userTokenAccount,
      tokenVault,
      wallet.publicKey,
      amountToTransfer
    );

    await sendInstruction(instruction, "VAULT FUNDING");
  }

  const finalPrimary = await getAccount(
    connection,
    tokenVault
  );

  const finalSecondary = await getAccount(
    connection,
    swapTokenVault
  );

  console.log("===== FINAL BALANCES =====");
  console.log(
    "Vault BAL-B:",
    Number(finalPrimary.amount) / 1e6
  );
  console.log(
    "Vault BAL-A:",
    Number(finalSecondary.amount) / 1e6
  );

  console.log("WEEK 12 SETUP FINISHED");
}

main().catch((error) => {
  console.error("SETUP ERROR:", error);
  process.exitCode = 1;
});
