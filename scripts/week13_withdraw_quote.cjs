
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
  getAccount,
} = require("@solana/spl-token");

const RPC = "https://api.devnet.solana.com";
const connection = new Connection(RPC, "confirmed");
const pk = (s) => new PublicKey(s);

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
  "FwDQjNabxWf5fnUVhwwsALs8th3q83iWRw8WzYaawezu"
);
const NFT_ATA = pk(
  "Dnj1uvSp6gCBYkXP3BFkoNtH2xXTQ39Zv9Hmd25cUBcR"
);
const POSITION = pk(
  "j9PJHRABxsHcu3ADprqpVkXsJ5YAd1hXMgjViRn1yzN"
);
const POOL = pk(
  "A5ggkzE49XxD7m63bHEBMvby6wFB8AYp2FnEPv5St489"
);
const PROTOCOL_POSITION = pk(
  "DaYB1LozUAkxe5CwC6nPtLp9W84ZiNTAqU2c2WPRz2ww"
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

const LIQUIDITY = 9799373n;
const SLIPPAGE_BPS = 100n; // 1 percent

function u64(value) {
  const result = Buffer.alloc(8);
  result.writeBigUInt64LE(value);
  return result;
}

function u128(value) {
  const result = Buffer.alloc(16);
  result.writeBigUInt64LE(
    value & ((1n << 64n) - 1n), 0
  );
  result.writeBigUInt64LE(value >> 64n, 8);
  return result;
}

function meta(pubkey, writable = false, signer = false) {
  return {
    pubkey,
    isWritable: writable,
    isSigner: signer,
  };
}

function format(raw) {
  const sign = raw < 0n ? "-" : "";
  const absolute = raw < 0n ? -raw : raw;
  return sign +
    (absolute / 1000000n).toString() +
    "." +
    (absolute % 1000000n)
      .toString()
      .padStart(6, "0");
}

function readTokenAmount(account) {
  if (!account || !Array.isArray(account.data)) {
    throw new Error("Missing simulated token account");
  }

  if (account.owner !== TOKEN_PROGRAM_ID.toBase58()) {
    throw new Error("Unexpected token account program");
  }

  const data = Buffer.from(account.data[0], "base64");

  if (data.length < 72) {
    throw new Error("Invalid token account data length");
  }

  return data.readBigUInt64LE(64);
}

async function simulateWithAccounts(transaction) {
  const response = await fetch(RPC, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "simulateTransaction",
      params: [
        transaction.serialize().toString("base64"),
        {
          encoding: "base64",
          commitment: "confirmed",
          sigVerify: true,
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
      "RPC HTTP error: " + response.status
    );
  }

  const json = await response.json();

  if (json.error) {
    throw new Error(JSON.stringify(json.error));
  }

  return json.result.value;
}

async function main() {
  console.log("===== WEEK 13 WITHDRAW QUOTE =====");
  console.log("MODE: SIMULATION ONLY");

  const wallet = Keypair.fromSecretKey(
    Uint8Array.from(
      JSON.parse(
        fs.readFileSync(
          path.join(
            os.homedir(),
            ".config/solana/id.json"
          ),
          "utf8"
        )
      )
    )
  );

  if (wallet.publicKey.toBase58() !==
      "G2LKe1sYWLqVYdxuyaJz9MSofZhsQdx5MvC3hdY8CZ7r") {
    throw new Error("Unexpected wallet");
  }

  const genesis = await connection.getGenesisHash();

  if (!genesis.startsWith(
    "EtWTRABZaYq6iMfeYKouRu166VU2xqa1"
  )) {
    throw new Error("Only Devnet allowed");
  }

  const idl = JSON.parse(
    fs.readFileSync(
      "target/idl/liquidity_vault.json",
      "utf8"
    )
  );

  const ix = idl.instructions.find(
    x => x.name === "decrease_clmm_liquidity"
  );

  if (!ix) {
    throw new Error("Missing IDL instruction");
  }

  const names = [
    "admin", "input_mint", "output_mint",
    "vault", "token_vault", "swap_token_vault",
    "nft_mint", "nft_account", "clmm_program",
    "token_program",
  ];

  if (JSON.stringify(ix.accounts.map(x => x.name)) !==
      JSON.stringify(names)) {
    throw new Error("IDL account order mismatch");
  }

  const [position, nft, beforeB, beforeA] =
    await Promise.all([
      connection.getAccountInfo(POSITION),
      getAccount(connection, NFT_ATA),
      getAccount(connection, STORAGE_B),
      getAccount(connection, STORAGE_A),
    ]);

  if (!position?.owner.equals(RAYDIUM)) {
    throw new Error("Missing Raydium position");
  }

  if (
    !nft.owner.equals(VAULT) ||
    !nft.mint.equals(NFT_MINT) ||
    nft.amount !== 1n
  ) {
    throw new Error("Vault NFT mismatch");
  }

  if (
    !beforeB.owner.equals(VAULT) ||
    !beforeA.owner.equals(VAULT) ||
    !beforeB.mint.equals(BAL_B) ||
    !beforeA.mint.equals(BAL_A)
  ) {
    throw new Error("Vault storage mismatch");
  }

  const data = Buffer.concat([
    Buffer.from(ix.discriminator),
    u128(LIQUIDITY),
    u64(0n),
    u64(0n),
  ]);

  const keys = [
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

    meta(POSITION, true),
    meta(POOL, true),
    meta(PROTOCOL_POSITION),
    meta(POOL_VAULT_0, true),
    meta(POOL_VAULT_1, true),
    meta(LOWER_ARRAY, true),
    meta(UPPER_ARRAY, true),
    meta(TOKEN_2022_PROGRAM_ID),
    meta(MEMO),
  ];

  const tx = new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({
      units: 700000,
    }),
    new TransactionInstruction({
      programId: PROGRAM,
      keys,
      data,
    })
  );

  const blockhash = await connection.getLatestBlockhash(
    "confirmed"
  );

  tx.recentBlockhash = blockhash.blockhash;
  tx.feePayer = wallet.publicKey;
  tx.sign(wallet);

  console.log("===== CURRENT VAULT BALANCES =====");
  console.log("BAL-B:", format(beforeB.amount));
  console.log("BAL-A:", format(beforeA.amount));

  console.log("===== SIMULATE WITH ACCOUNT SNAPSHOTS =====");

  const result = await simulateWithAccounts(tx);

  console.log("Simulation error:",
    JSON.stringify(result.err));

  console.log("Compute units:",
    result.unitsConsumed ?? "unknown");

  if (result.err) {
    for (const line of result.logs ?? []) {
      console.log(line);
    }
    throw new Error("Withdrawal simulation failed");
  }

  if (!result.accounts ||
      result.accounts.length !== 2) {
    throw new Error(
      "RPC did not return two account snapshots"
    );
  }

  const afterB = readTokenAmount(result.accounts[0]);
  const afterA = readTokenAmount(result.accounts[1]);

  const receivedB = afterB - beforeB.amount;
  const receivedA = afterA - beforeA.amount;

  if (receivedB < 0n || receivedA < 0n) {
    throw new Error(
      "Unexpected decrease in Vault token balances"
    );
  }

  const minimumB =
    receivedB * (10000n - SLIPPAGE_BPS) / 10000n;
  const minimumA =
    receivedA * (10000n - SLIPPAGE_BPS) / 10000n;

  console.log("===== EXPECTED WITHDRAWAL =====");
  console.log("BAL-B to receive:", format(receivedB));
  console.log("BAL-A to receive:", format(receivedA));

  console.log("===== MINIMUM OUTPUTS (1% BUFFER) =====");
  console.log("BAL-B minimum:", format(minimumB));
  console.log("BAL-A minimum:", format(minimumA));
  console.log("BAL-B minimum raw:", minimumB.toString());
  console.log("BAL-A minimum raw:", minimumA.toString());

  console.log("===== RESULT =====");
  console.log("WITHDRAW QUOTE SUCCESS");
  console.log("NO TRANSACTION SENT");
}

main().catch(error => {
  console.error("ERROR:", error.message);
  process.exitCode = 1;
});
