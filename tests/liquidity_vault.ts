
import * as anchor from "@anchor-lang/core";
import { Program } from "@anchor-lang/core";
import { PublicKey, SystemProgram } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { strict as assert } from "assert";

import { LiquidityVault } from "../target/types/liquidity_vault";

describe("Liquidity Vault - Week 8", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program =
    anchor.workspace.liquidityVault as Program<LiquidityVault>;

  const admin = provider.wallet.publicKey;

  const depositMint = new PublicKey(
    "9HShEJ5JG9J1XE9vrfL7wtFyYvLH3rpLeJK2vSMnf4Fe"
  );

  const [vaultPda] =
    PublicKey.findProgramAddressSync(
      [
        Buffer.from("vault"),
        depositMint.toBuffer(),
      ],
      program.programId
    );

  const [shareMintPda] =
    PublicKey.findProgramAddressSync(
      [
        Buffer.from("share_mint"),
        vaultPda.toBuffer(),
      ],
      program.programId
    );

  const [tokenVaultPda] =
    PublicKey.findProgramAddressSync(
      [
        Buffer.from("token_vault"),
        vaultPda.toBuffer(),
      ],
      program.programId
    );

  const [userPositionPda] =
    PublicKey.findProgramAddressSync(
      [
        Buffer.from("position"),
        vaultPda.toBuffer(),
        admin.toBuffer(),
      ],
      program.programId
    );

  const explorerUrl = (signature: string) =>
    `https://explorer.solana.com/tx/${signature}?cluster=devnet`;

  it("1. Initializes Vault", async () => {
    const existing =
      await provider.connection.getAccountInfo(vaultPda);

    if (!existing) {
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

      console.log("Vault initialization:");
      console.log(explorerUrl(signature));
    } else {
      console.log("Vault already initialized");
    }

    const vault =
      await program.account.vaultState.fetch(vaultPda);

    assert.equal(vault.admin.toBase58(), admin.toBase58());

    assert.equal(
      vault.depositMint.toBase58(),
      depositMint.toBase58()
    );

    assert.equal(
      vault.shareMint.toBase58(),
      shareMintPda.toBase58()
    );

    assert.equal(
      vault.tokenVault.toBase58(),
      tokenVaultPda.toBase58()
    );

    assert.equal(vault.totalDeposits.toString(), "0");
    assert.equal(vault.totalShares.toString(), "0");

    console.log("Vault PDA:", vaultPda.toBase58());
    console.log("Share mint:", shareMintPda.toBase58());
    console.log("Token vault:", tokenVaultPda.toBase58());
  });

  it("2. Verifies token authorities", async () => {
    const shareMint =
      await provider.connection.getParsedAccountInfo(
        shareMintPda
      );

    assert.ok(shareMint.value, "Share mint not found");

    const mintData = (shareMint.value.data as any).parsed.info;

    assert.equal(
      mintData.mintAuthority,
      vaultPda.toBase58()
    );

    assert.equal(mintData.decimals, 6);

    const vaultAccount =
      await provider.connection.getParsedAccountInfo(
        tokenVaultPda
      );

    assert.ok(
      vaultAccount.value,
      "Token vault account not found"
    );

    const tokenData =
      (vaultAccount.value.data as any).parsed.info;

    assert.equal(
      tokenData.owner,
      vaultPda.toBase58()
    );

    assert.equal(
      tokenData.mint,
      depositMint.toBase58()
    );

    console.log("Token authorities verified");
  });

  it("3. Opens user position", async () => {
    const existing =
      await provider.connection.getAccountInfo(
        userPositionPda
      );

    if (!existing) {
      const signature = await program.methods
        .openUserPosition()
        .accountsStrict({
          user: admin,
          vault: vaultPda,
          userPosition: userPositionPda,
          systemProgram: SystemProgram.programId,
        })
        .rpc();

      console.log("Position initialization:");
      console.log(explorerUrl(signature));
    } else {
      console.log("User position already exists");
    }

    const position =
      await program.account.userPosition.fetch(
        userPositionPda
      );

    assert.equal(
      position.owner.toBase58(),
      admin.toBase58()
    );

    assert.equal(
      position.vault.toBase58(),
      vaultPda.toBase58()
    );

    assert.equal(
      position.depositedAmount.toString(),
      "0"
    );

    console.log(
      "User position PDA:",
      userPositionPda.toBase58()
    );
  });
});
