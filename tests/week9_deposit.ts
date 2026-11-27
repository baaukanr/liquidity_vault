import * as anchor from "@anchor-lang/core";
import { Program } from "@anchor-lang/core";
import { strict as assert } from "assert";
import {
  PublicKey,
  SystemProgram,
} from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
  getAccount,
  getMint,
} from "@solana/spl-token";

import { LiquidityVault } from "../target/types/liquidity_vault";

describe("Liquidity Vault - Week 9", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program =
    anchor.workspace.liquidityVault as Program<LiquidityVault>;

  const user = provider.wallet.publicKey;

  const depositMint = new PublicKey(
    "9HShEJ5JG9J1XE9vrfL7wtFyYvLH3rpLeJK2vSMnf4Fe"
  );

  const [vaultPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("vault"), depositMint.toBuffer()],
    program.programId
  );

  const [shareMintPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("share_mint"), vaultPda.toBuffer()],
    program.programId
  );

  const [tokenVaultPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("token_vault"), vaultPda.toBuffer()],
    program.programId
  );

  const [userPositionPda] =
    PublicKey.findProgramAddressSync(
      [
        Buffer.from("position"),
        vaultPda.toBuffer(),
        user.toBuffer(),
      ],
      program.programId
    );

  const userTokenAccount =
    getAssociatedTokenAddressSync(depositMint, user);

  const userShareAccount =
    getAssociatedTokenAddressSync(shareMintPda, user);

  const accounts = {
    user,
    depositMint,
    vault: vaultPda,
    userPosition: userPositionPda,
    userTokenAccount,
    tokenVault: tokenVaultPda,
    shareMint: shareMintPda,
    userShareAccount,
    tokenProgram: TOKEN_PROGRAM_ID,
  };

  it("1. Rejects a zero deposit", async () => {
    let correctError = false;

    try {
      await program.methods
        .deposit(new anchor.BN(0))
        .accountsStrict(accounts)
        .rpc();
    } catch (error: any) {
      const details = [
        error?.message ?? "",
        ...(error?.logs ?? []),
        ...(error?.transactionLogs ?? []),
        error?.error?.errorCode?.code ?? "",
      ].join("\n");

      correctError =
        details.includes("ZeroAmount") ||
        details.includes(
          "Deposit amount must be greater than zero"
        );
    }

    assert.ok(
      correctError,
      "Expected the VaultError::ZeroAmount error"
    );

    console.log("ZeroAmount correctly rejected");
  });

  it("2. Deposits 100 tokens and mints shares", async () => {
    const amount = 100_000_000n;

    const beforeVault =
      await program.account.vaultState.fetch(vaultPda);

    const beforePosition =
      await program.account.userPosition.fetch(
        userPositionPda
      );

    const beforeMint =
      await getMint(provider.connection, shareMintPda);

    const beforeVaultTokens =
      await getAccount(provider.connection, tokenVaultPda);

    const beforeUserTokens =
      await getAccount(provider.connection, userTokenAccount);

    const beforeUserShares =
      await getAccount(provider.connection, userShareAccount);

    const assets = beforeVaultTokens.amount;
    const supply = beforeMint.supply;

    const expectedShares =
      supply === 0n
        ? amount
        : (amount * supply) / assets;

    assert.ok(expectedShares > 0n);

    const signature = await program.methods
      .deposit(new anchor.BN(amount.toString()))
      .accountsStrict(accounts)
      .rpc();

    console.log("Deposit transaction:");
    console.log(
      `https://explorer.solana.com/tx/${signature}?cluster=devnet`
    );

    const afterVault =
      await program.account.vaultState.fetch(vaultPda);

    const afterPosition =
      await program.account.userPosition.fetch(
        userPositionPda
      );

    const afterMint =
      await getMint(provider.connection, shareMintPda);

    const afterVaultTokens =
      await getAccount(provider.connection, tokenVaultPda);

    const afterUserTokens =
      await getAccount(provider.connection, userTokenAccount);

    const afterUserShares =
      await getAccount(provider.connection, userShareAccount);

    assert.equal(
      afterVaultTokens.amount,
      beforeVaultTokens.amount + amount
    );

    assert.equal(
      afterUserTokens.amount,
      beforeUserTokens.amount - amount
    );

    assert.equal(
      afterUserShares.amount,
      beforeUserShares.amount + expectedShares
    );

    assert.equal(
      afterMint.supply,
      beforeMint.supply + expectedShares
    );

    assert.equal(
      BigInt(afterVault.totalDeposits.toString()),
      BigInt(beforeVault.totalDeposits.toString()) + amount
    );

    assert.equal(
      BigInt(afterVault.totalShares.toString()),
      BigInt(beforeVault.totalShares.toString()) +
        expectedShares
    );

    assert.equal(
      BigInt(afterPosition.depositedAmount.toString()),
      BigInt(beforePosition.depositedAmount.toString()) +
        amount
    );

    console.log("Deposited: 100 tokens");
    console.log(
      "Shares minted:",
      Number(expectedShares) / 1_000_000
    );
    console.log("Deposit accounting verified");
  });
});