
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

// Minimums from Week 13 quote: 1% slippage buffer.
const MIN_B = 494999n;
const MIN_A = 455988n;

const EXECUTE =
  process.env.WEEK13_WITHDRAW_EXECUTE === "1";

function u64(value) {
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64LE(value);
  return buffer;
}

function u128(value) {
  const buffer = Buffer.alloc(16);
  buffer.writeBigUInt64LE(
    value & ((1n << 64n) - 1n), 0
  );
  buffer.writeBigUInt64LE(value >> 64n, 8);
  return buffer;
}

function meta(pubkey, writable = false, signer = false) {
  return {
    pubkey,
    isWritable: writable,
    isSigner: signer,
  };
}

function format(value) {
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  return (
    (negative ? "-" : "") +
    (absolute / 1000000n).toString() +
    "." +
    (absolute % 1000000n)
      .toString().padStart(6, "0")
  );
}

function simulatedAmount(account) {
  if (!account ||
      account.owner !== TOKEN_PROGRAM_ID.toBase58() ||
      !Array.isArray(account.data)) {
    throw new Error("Invalid simulated token account");
  }

  const data = Buffer.from(account.data[0], "base64");

  if (data.length < 72) {
    throw new Error("Invalid token account data");
  }

  return data.readBigUInt64LE(64);
}

async function main() {
  console.log("===== WEEK 13 FULL WITHDRAWAL =====");
  console.log(
    "MODE:",
    EXECUTE ? "EXECUTE ON DEVNET" : "SIMULATION ONLY"
  );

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
    throw new Error("Not Devnet");
  }

  const idl = JSON.parse(
    fs.readFileSync(
      "target/idl/liquidity_vault.json", "utf8"
    )
  );

  const ix = idl.instructions.find(
    item => item.name === "decrease_clmm_liquidity"
  );

  if (!ix) {
    throw new Error("Missing decrease instruction");
  }

  const expectedNames = [
    "admin",
    "input_mint",
    "output_mint",
    "vault",
    "token_vault",
    "swap_token_vault",
    "nft_mint",
    "nft_account",
    "clmm_program",
    "token_program",
  ];

  if (
    JSON.stringify(ix.accounts.map(a => a.name)) !==
    JSON.stringify(expectedNames)
  ) {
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
    throw new Error("Position missing or invalid");
  }

  if (
    !nft.owner.equals(VAULT) ||
    !nft.mint.equals(NFT_MINT) ||
    nft.amount !== 1n
  ) {
    throw new Error("NFT not owned by Vault");
  }

  if (
    !beforeB.owner.equals(VAULT) ||
    !beforeA.owner.equals(VAULT) ||
    !beforeB.mint.equals(BAL_B) ||
    !beforeA.mint.equals(BAL_A)
  ) {
    throw new Error("Invalid Vault token storage");
  }

  console.log("===== BEFORE WITHDRAWAL =====");
  console.log("BAL-B:", format(beforeB.amount));
  console.log("BAL-A:", format(beforeA.amount));
  console.log("Liquidity:", LIQUIDITY.toString());
  console.log("Minimum BAL-B:", format(MIN_B));
  console.log("Minimum BAL-A:", format(MIN_A));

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

  const data = Buffer.concat([
    Buffer.from(ix.discriminator),
    u128(LIQUIDITY),
    u64(MIN_B),
    u64(MIN_A),
  ]);

  const transaction = new Transaction().add(
    ComputeBudgetProgram.setComputeUnitLimit({
      units: 700000,
    }),
    new TransactionInstruction({
      programId: PROGRAM,
      keys,
      data,
    })
  );

  const latest = await connection.getLatestBlockhash(
    "confirmed"
  );

  transaction.feePayer = wallet.publicKey;
  transaction.recentBlockhash = latest.blockhash;
  transaction.sign(wallet);

  console.log("===== SIMULATE WITH MINIMUM OUTPUTS =====");

  // Request token-account snapshots to verify the
  // simulated output before sending the transaction.
  const response = await fetch(
    "https://api.devnet.solana.com",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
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
    }
  );

  if (!response.ok) {
    throw new Error("RPC HTTP error: " + response.status);
  }

  const json = await response.json();

  if (json.error) {
    throw new Error(JSON.stringify(json.error));
  }

  const simulation = json.result.value;

  console.log(
    "Simulation error:",
    JSON.stringify(simulation.err)
  );

  console.log(
    "Compute units:",
    simulation.unitsConsumed ?? "unknown"
  );

  if (simulation.err) {
    for (const log of simulation.logs ?? []) {
      console.log(log);
    }
    throw new Error("Withdrawal simulation failed");
  }

  if (
    !simulation.accounts ||
    simulation.accounts.length !== 2
  ) {
    throw new Error("Missing simulated account data");
  }

  const expectedB =
    simulatedAmount(simulation.accounts[0]) -
    beforeB.amount;

  const expectedA =
    simulatedAmount(simulation.accounts[1]) -
    beforeA.amount;

  console.log("Expected BAL-B:", format(expectedB));
  console.log("Expected BAL-A:", format(expectedA));

  if (expectedB < MIN_B || expectedA < MIN_A) {
    throw new Error(
      "Simulated return is below minimum outputs"
    );
  }

  console.log("WITHDRAWAL SIMULATION SUCCESS");

  if (!EXECUTE) {
    console.log("NO TRANSACTION SENT");
    return;
  }

  console.log("===== SEND REAL WITHDRAWAL =====");

  // Only reach this point after the successful
  // simulation with both nonzero minimums.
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
        blockhash: latest.blockhash,
        lastValidBlockHeight: latest.lastValidBlockHeight,
      },
      "confirmed"
    );

  if (confirmation.value.err) {
    throw new Error(
      "Withdrawal failed: " +
      JSON.stringify(confirmation.value.err)
    );
  }

  console.log("===== VERIFY VAULT AFTER WITHDRAW =====");

  const [afterB, afterA, nftAfter, positionAfter] =
    await Promise.all([
      getAccount(connection, STORAGE_B),
      getAccount(connection, STORAGE_A),
      getAccount(connection, NFT_ATA),
      connection.getAccountInfo(POSITION),
    ]);

  const receivedB = afterB.amount - beforeB.amount;
  const receivedA = afterA.amount - beforeA.amount;

  console.log("BAL-B received:", format(receivedB));
  console.log("BAL-A received:", format(receivedA));

  console.log("Vault BAL-B:", format(afterB.amount));
  console.log("Vault BAL-A:", format(afterA.amount));

  if (
    receivedB < MIN_B ||
    receivedA < MIN_A
  ) {
    throw new Error(
      "Received amounts below required minimum"
    );
  }

  if (
    !positionAfter?.owner.equals(RAYDIUM) ||
    !nftAfter.owner.equals(VAULT) ||
    nftAfter.amount !== 1n
  ) {
    throw new Error(
      "Position or NFT ownership verification failed"
    );
  }

  console.log("NFT STILL OWNED BY VAULT: YES");
  console.log("FULL WITHDRAWAL TRANSACTION CONFIRMED");
  console.log("DO NOT RUN WITHDRAWAL AGAIN");
}

main().catch(error => {
  console.error("ERROR:", error.message);
  process.exitCode = 1;
});
