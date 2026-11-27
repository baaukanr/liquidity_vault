
import * as anchor from "@anchor-lang/core";
import { Program } from "@anchor-lang/core";
import { strict as assert } from "assert";
import { PublicKey } from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
  getAccount,
  getMint,
} from "@solana/spl-token";

import { LiquidityVault } from "../target/types/liquidity_vault";

describe("Liquidity Vault - Week 10", () => {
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

  const [userPositionPda] = PublicKey.findProgramAddressSync(
    [
      Buffer.from("position"),
      vaultPda.toBuffer(),
      user.toBuffer(),
    ],
    program.programId
  );

  const userTokenAccount = getAssociatedTokenAddressSync(
    depositMint,
    user
  );

  const userShareAccount = getAssociatedTokenAddressSync(
    shareMintPda,
    user
  );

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

  async function expectVaultError(
    amount: anchor.BN,
    expectedCode: string
  ) {
    let rejectedCorrectly = false;

    try {
      await program.methods
        .withdraw(amount)
        .accountsStrict(accounts)
        .rpc();
    } catch (error: any) {
      const details = [
        error?.message ?? "",
        error?.error?.errorCode?.code ?? "",
        ...(error?.logs ?? []),
        ...(error?.transactionLogs ?? []),
      ].join("\n");

      rejectedCorrectly = details.includes(expectedCode);

      if (!rejectedCorrectly) {
        console.log("Unexpected error:", details);
      }
    }

    assert.ok(
      rejectedCorrectly,
      `Expected Vault error ${expectedCode}`
    );
  }

  it("1. Rejects zero withdrawal", async () => {
    await expectVaultError(new anchor.BN(0), "ZeroAmount");
    console.log("Zero withdrawal correctly rejected");
  });

  it("2. Rejects insufficient shares", async () => {
    const tooManyShares = new anchor.BN("10000000000");

    await expectVaultError(
      tooManyShares,
      "InsufficientShares"
    );

    console.log("Insufficient shares correctly rejected");
  });

  it("3. Withdraws 40 shares via CPI", async () => {
    const sharesToBurn = 40_000_000n;

    const beforeUserTokens = await getAccount(
      provider.connection,
      userTokenAccount
    );

    const beforeUserShares = await getAccount(
      provider.connection,
      userShareAccount
    );

    const beforeVaultTokens = await getAccount(
      provider.connection,
      tokenVaultPda
    );

    const beforeShareMint = await getMint(
      provider.connection,
      shareMintPda
    );

    const beforeVault = await program.account.vaultState.fetch(
      vaultPda
    );

    const beforePosition =
      await program.account.userPosition.fetch(
        userPositionPda
      );

    // Prevent accidental repeated withdrawals.
    assert.equal(beforeVaultTokens.amount, 100_000_000n);
    assert.equal(beforeUserShares.amount, 100_000_000n);
    assert.equal(beforeShareMint.supply, 100_000_000n);

    const expectedAmount =
      (sharesToBurn * beforeVaultTokens.amount) /
      beforeShareMint.supply;

    const signature = await program.methods
      .withdraw(new anchor.BN(sharesToBurn.toString()))
      .accountsStrict(accounts)
      .rpc();

    console.log("Withdrawal transaction:");
    console.log(
      `https://explorer.solana.com/tx/${signature}?cluster=devnet`
    );

    const afterUserTokens = await getAccount(
      provider.connection,
      userTokenAccount
    );

    const afterUserShares = await getAccount(
      provider.connection,
      userShareAccount
    );

    const afterVaultTokens = await getAccount(
      provider.connection,
      tokenVaultPda
    );

    const afterShareMint = await getMint(
      provider.connection,
      shareMintPda
    );

    const afterVault = await program.account.vaultState.fetch(
      vaultPda
    );

    const afterPosition =
      await program.account.userPosition.fetch(
        userPositionPda
      );

    assert.equal(
      afterUserTokens.amount,
      beforeUserTokens.amount + expectedAmount
    );

    assert.equal(
      afterVaultTokens.amount,
      beforeVaultTokens.amount - expectedAmount
    );

    assert.equal(
      afterUserShares.amount,
      beforeUserShares.amount - sharesToBurn
    );

    assert.equal(
      afterShareMint.supply,
      beforeShareMint.supply - sharesToBurn
    );

    assert.equal(
      BigInt(afterVault.totalDeposits.toString()),
      BigInt(beforeVault.totalDeposits.toString()) -
        expectedAmount
    );

    assert.equal(
      BigInt(afterVault.totalShares.toString()),
      BigInt(beforeVault.totalShares.toString()) -
        sharesToBurn
    );

    assert.equal(
      BigInt(afterPosition.depositedAmount.toString()),
      BigInt(beforePosition.depositedAmount.toString()) -
        expectedAmount
    );

    console.log("Shares burned: 40");
    console.log(
      "Tokens returned:",
      Number(expectedAmount) / 1_000_000
    );
    console.log(
      "Remaining Vault tokens:",
      Number(afterVaultTokens.amount) / 1_000_000
    );
    console.log("Withdrawal accounting verified");
  });
});
