
const {
  Connection,
  PublicKey,
  Keypair,
} = require("@solana/web3.js");

const {
  getAssociatedTokenAddressSync,
  TOKEN_PROGRAM_ID,
} = require("@solana/spl-token");

const connection = new Connection(
  "https://api.devnet.solana.com",
  "confirmed"
);

const pk = (address) => new PublicKey(address);

const CLMM = pk(
  "DRayAUgENGQBKVaX8owNhgzkEDyoHTGVEGHVJT1E9pfH"
);

const POOL = pk(
  "A5ggkzE49XxD7m63bHEBMvby6wFB8AYp2FnEPv5St489"
);

const VAULT = pk(
  "FaAGnADqGuyuhPKevgczDhTz2nR4VnqqNatr1RxMNDDC"
);

const METADATA_PROGRAM = pk(
  "metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s"
);

const LOWER_TICK = -1060;
const UPPER_TICK = 950;
const TICK_SPACING = 10;
const TICKS_PER_ARRAY = 60;

function tickStart(tick) {
  return (
    Math.floor(
      tick / (TICK_SPACING * TICKS_PER_ARRAY)
    ) *
    TICK_SPACING *
    TICKS_PER_ARRAY
  );
}

function i32be(value) {
  const buffer = Buffer.alloc(4);
  buffer.writeInt32BE(value);
  return buffer;
}

function pda(seeds, program = CLMM) {
  return PublicKey.findProgramAddressSync(
    seeds,
    program
  )[0];
}

async function main() {
  console.log("===== WEEK 13 - POSITION ACCOUNTS =====");

  const genesis = await connection.getGenesisHash();

  if (!genesis.startsWith(
    "EtWTRABZaYq6iMfeYKouRu166VU2xqa1"
  )) {
    throw new Error("STOP: Network is not Devnet");
  }

  // Temporary public-key candidate for preparation.
  // No mint account or transaction is created.
  const positionMint = Keypair.generate().publicKey;

  const lowerStart = tickStart(LOWER_TICK);
  const upperStart = tickStart(UPPER_TICK);

  const tickLower = pda([
    Buffer.from("tick_array"),
    POOL.toBuffer(),
    i32be(lowerStart),
  ]);

  const tickUpper = pda([
    Buffer.from("tick_array"),
    POOL.toBuffer(),
    i32be(upperStart),
  ]);

  const personalPosition = pda([
    Buffer.from("position"),
    positionMint.toBuffer(),
  ]);

  const protocolPosition = pda([
    Buffer.from("position"),
    POOL.toBuffer(),
    i32be(LOWER_TICK),
    i32be(UPPER_TICK),
  ]);

  const nftAccount = getAssociatedTokenAddressSync(
    positionMint,
    VAULT,
    true,
    TOKEN_PROGRAM_ID
  );

  const metadata = pda(
    [
      Buffer.from("metadata"),
      METADATA_PROGRAM.toBuffer(),
      positionMint.toBuffer(),
    ],
    METADATA_PROGRAM
  );

  console.log("===== SELECTED POSITION =====");
  console.log("Lower tick:", LOWER_TICK);
  console.log("Upper tick:", UPPER_TICK);
  console.log("Lower array start:", lowerStart);
  console.log("Upper array start:", upperStart);
  console.log("Liquidity:", "9799373");
  console.log("Maximum BAL-B:", "0.505");
  console.log("Maximum BAL-A:", "0.4652");

  console.log("===== NFT AND PDA ADDRESSES =====");
  console.log("NFT owner:", VAULT.toBase58());
  console.log("Sample NFT mint:", positionMint.toBase58());
  console.log("Sample NFT ATA:", nftAccount.toBase58());
  console.log("Sample metadata:", metadata.toBase58());
  console.log("Sample personal position:", personalPosition.toBase58());
  console.log("Protocol position:", protocolPosition.toBase58());
  console.log("Lower tick array:", tickLower.toBase58());
  console.log("Upper tick array:", tickUpper.toBase58());

  console.log("===== VERIFY ON-CHAIN ACCOUNTS =====");

  for (const [label, address] of [
    ["Pool", POOL],
    ["Lower tick array", tickLower],
    ["Upper tick array", tickUpper],
  ]) {
    const info = await connection.getAccountInfo(address);

    console.log(
      label + ":",
      info ? "EXISTS" : "NOT CREATED"
    );

    if (!info || !info.owner.equals(CLMM)) {
      throw new Error(
        label + " is missing or has incorrect owner"
      );
    }
  }

  const protocolInfo =
    await connection.getAccountInfo(protocolPosition);

  console.log(
    "Protocol position:",
    protocolInfo ? "EXISTS" : "NOT CREATED"
  );

  if (
    protocolInfo &&
    !protocolInfo.owner.equals(CLMM)
  ) {
    throw new Error("Unexpected protocol position owner");
  }

  console.log("===== RESULT =====");
  console.log("POSITION ACCOUNTS PREFLIGHT SUCCESS");
  console.log("NO TRANSACTION SENT");
  console.log("NO NFT MINT CREATED");
}

main().catch((error) => {
  console.error("PREFLIGHT ERROR:", error);
  process.exitCode = 1;
});
