
import * as anchor from "@anchor-lang/core";
import { Program } from "@anchor-lang/core";
import {
  PublicKey,
  SystemProgram,
} from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  getAccount,
  getMint,
} from "@solana/spl-token";
import { strict as assert } from "assert";

import { LiquidityVault } from "../target/types/liquidity_vault";

describe("Week 14 - BAL-A Demo Vault", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program =
    anchor.workspace.liquidityVault as Program<LiquidityVault>;

  const admin = provider.wallet.publicKey;

  const expectedAdmin = new PublicKey(
    "G2LKe1sYWLqVYdxuyaJz9MSofZhsQdx5MvC3hdY8CZ7r"
  );

  const expectedProgram = new PublicKey(
    "E5KN4Wa3tfyU1C1vQzAv4tEnGoNB9YmRSQNzKbzchLPL"
  );

  const depositMint = new PublicKey(
    "FehjRJt2G6z3Q5V3wtcd1J49JFe9cQxu936pQj5yFTB3"
  );

  const [vaultPda] = PublicKey.findProgramAddressSync(
    [
      Buffer.from("vault"),
      depositMint.toBuffer(),
    ],
    program.programId
  );

  const [shareMintPda] = PublicKey.findProgramAddressSync(
    [
      Buffer.from("share_mint"),
      vaultPda.toBuffer(),
    ],
    program.programId
  );

  const [tokenVaultPda] = PublicKey.findProgramAddressSync(
    [
      Buffer.from("token_vault"),
      vaultPda.toBuffer(),
    ],
    program.programId
  );

  const explorerUrl = (signature: string) =>
    `https://explorer.solana.com/tx/${signature}?cluster=devnet`;

  it("Initialize and verify BAL-A Demo Vault", async () => {
    console.log("\n===== WEEK 14 DEMO VAULT =====");

    assert.ok(
      program.programId.equals(expectedProgram),
      "Unexpected program ID"
    );

    assert.ok(
      admin.equals(expectedAdmin),
      "Unexpected admin wallet"
    );

    const mint = await getMint(
      provider.connection,
      depositMint
    );

    assert.equal(
      mint.decimals,
      6,
      "BAL-A must have 6 decimals"
    );

    console.log("Program:", program.programId.toBase58());
    console.log("Admin:", admin.toBase58());
    console.log("Deposit mint:", depositMint.toBase58());
    console.log("Vault PDA:", vaultPda.toBase58());
    console.log("Share mint:", shareMintPda.toBase58());
    console.log("Token vault:", tokenVaultPda.toBase58());

    const existing = await provider.connection.getAccountInfo(
      vaultPda
    );

    if (!existing) {
      const balance = await provider.connection.getBalance(
        admin
      );

      console.log(
        "Admin SOL:",
        balance / 1_000_000_000
      );

      assert.ok(
        balance >= 20_000_000,
        "Need at least 0.02 Devnet SOL before initialization"
      );

      console.log("Initializing new BAL-A Vault...");

      const signature = await program.methods
        .initializeVault()
        .accountsStrict({
          admin,
          depositMint,
          vault: vaultPda,
          shareMint: shareMintPda,
          tokenVault: tokenVaultPda,
          tokenProgram: TOKEN_PROGRAM_ID,
          systemProgram: SystemProgram.programId,
          rent: anchor.web3.SYSVAR_RENT_PUBKEY,
        })
        .rpc();

      console.log("INITIALIZATION SUCCESS");
      console.log("Transaction:", explorerUrl(signature));
    } else {
      console.log("Vault already exists; verifying safely.");
    }

    const state = await program.account.vaultState.fetch(
      vaultPda
    );

    assert.equal(
      state.admin.toBase58(),
      admin.toBase58()
    );

    assert.equal(
      state.depositMint.toBase58(),
      depositMint.toBase58()
    );

    assert.equal(
      state.shareMint.toBase58(),
      shareMintPda.toBase58()
    );

    assert.equal(
      state.tokenVault.toBase58(),
      tokenVaultPda.toBase58()
    );

    const shareMint = await getMint(
      provider.connection,
      shareMintPda
    );

    const storage = await getAccount(
      provider.connection,
      tokenVaultPda
    );

    assert.ok(
      storage.owner.equals(vaultPda),
      "Incorrect storage authority"
    );

    assert.ok(
      storage.mint.equals(depositMint),
      "Incorrect storage mint"
    );

    assert.equal(
      shareMint.decimals,
      mint.decimals
    );

    console.log(
      "Total deposits:",
      state.totalDeposits.toString()
    );

    console.log(
      "Total shares:",
      state.totalShares.toString()
    );

    console.log(
      "Share supply:",
      shareMint.supply.toString()
    );

    console.log(
      "Storage balance:",
      storage.amount.toString()
    );

    const isClean =
      state.totalDeposits.toString() === "0" &&
      state.totalShares.toString() === "0" &&
      shareMint.supply === 0n &&
      storage.amount === 0n;

    assert.ok(
      isClean,
      "Demo Vault is not empty; do not reuse automatically"
    );

    console.log("\n===== DEMO VAULT READY =====");
    console.log("Vault:", vaultPda.toBase58());
    console.log("Share mint:", shareMintPda.toBase58());
    console.log("Storage:", tokenVaultPda.toBase58());
    console.log("Network: Devnet");
    console.log("===========================\n");
  });
});
