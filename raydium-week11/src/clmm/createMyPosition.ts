
import {
  ApiV3PoolInfoConcentratedItem,
  ClmmKeys,
  TickUtil,
  LiquidityMathUtil,
  getTransferAmountFeeV2,
  DEVNET_PROGRAM_ID,
} from "@raydium-io/raydium-sdk-v2";

import BN from "bn.js";
import Decimal from "decimal.js";
import { PublicKey } from "@solana/web3.js";

import {
  getAccount,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";

import {
  initSdk,
  connection,
  owner,
  txVersion,
} from "../config";

import { applyEmptyTickArraysFix } from "./emptyTickArraysFix";

// Our own Raydium CLMM pool.
const POOL_ID =
  "A5ggkzE49XxD7m63bHEBMvby6wFB8AYp2FnEPv5St489";

// Selected price range.
const LOWER_PRICE = new Decimal("0.90");
const UPPER_PRICE = new Decimal("1.10");

// Amount of pool Mint A (BAL-B).
const INPUT_AMOUNT = new Decimal("10");

// 1% tolerance for the other token.
const SLIPPAGE_BPS = 100;

// Safety mode. No transaction yet.
const EXECUTE = false;

async function main() {
  console.log("===== WEEK 11 - CLMM POSITION =====");

  if (
    !connection.rpcEndpoint.includes("devnet")
  ) {
    throw new Error("Devnet RPC required");
  }

  const raydium = await initSdk();

  if (raydium.cluster !== "devnet") {
    throw new Error("Devnet cluster required");
  }

  console.log("Pool:", POOL_ID);
  console.log("Wallet:", owner.publicKey.toBase58());

  // Fetch pool data directly from Solana.

  // Compatibility fix for newly created Devnet pools.
  applyEmptyTickArraysFix();

  const data =
    await raydium.clmm.getPoolInfoFromRpc(POOL_ID);


  const poolInfo:
    ApiV3PoolInfoConcentratedItem = data.poolInfo;

  const poolKeys: ClmmKeys = data.poolKeys;

  if (
    poolInfo.programId !==
    DEVNET_PROGRAM_ID.CLMM_PROGRAM_ID.toBase58()
  ) {
    throw new Error("Unexpected CLMM program");
  }

  const mintA = new PublicKey(
    poolInfo.mintA.address
  );

  const mintB = new PublicKey(
    poolInfo.mintB.address
  );

  // Verify that the pool contains our tokens.
  if (
    mintA.toBase58() !==
      "54KjKJL8nqtjFpU1sf7XoFqEEqVYb5t2sjgGWB9MNYU5" ||
    mintB.toBase58() !==
      "FehjRJt2G6z3Q5V3wtcd1J49JFe9cQxu936pQj5yFTB3"
  ) {
    throw new Error("Unexpected pool tokens");
  }

  console.log("Mint A:", mintA.toBase58());
  console.log("Mint B:", mintB.toBase58());
  console.log("Current price:", poolInfo.price);
  console.log(
    "Tick spacing:",
    poolInfo.config.tickSpacing
  );

  const lowerTick = TickUtil.toTickIndex(
    TickUtil.priceToTick(
      LOWER_PRICE,
      poolInfo.mintA.decimals,
      poolInfo.mintB.decimals
    ),
    poolInfo.config.tickSpacing
  );

  const upperTick = TickUtil.toTickIndex(
    TickUtil.priceToTick(
      UPPER_PRICE,
      poolInfo.mintA.decimals,
      poolInfo.mintB.decimals
    ),
    poolInfo.config.tickSpacing
  );

  const tickLower = Math.min(
    lowerTick,
    upperTick
  );

  const tickUpper = Math.max(
    lowerTick,
    upperTick
  );

  if (tickLower >= tickUpper) {
    throw new Error("Invalid tick range");
  }

  console.log("Lower tick:", tickLower);
  console.log("Upper tick:", tickUpper);

  console.log(
    "Actual lower price:",
    TickUtil.tickToPrice(
      tickLower,
      poolInfo.mintA.decimals,
      poolInfo.mintB.decimals
    ).toString()
  );

  console.log(
    "Actual upper price:",
    TickUtil.tickToPrice(
      tickUpper,
      poolInfo.mintA.decimals,
      poolInfo.mintB.decimals
    ).toString()
  );

  const currentPrice = new Decimal(
    poolInfo.price
  );

  if (
    !currentPrice.isFinite() ||
    currentPrice.lte(0) ||
    currentPrice.lte(LOWER_PRICE) ||
    currentPrice.gte(UPPER_PRICE)
  ) {
    throw new Error(
      "Current price is outside target range"
    );
  }

  const decimals = poolInfo.mintA.decimals;

  const baseAmount = new BN(
    INPUT_AMOUNT.mul(
      new Decimal(10).pow(decimals)
    ).toFixed(0)
  );

  // Calculate liquidity following the
  // official Raydium CLMM example.
  const sqrtPriceCurrentX64 =
    TickUtil.priceToSqrtPriceX64(
      currentPrice,
      poolInfo.mintA.decimals,
      poolInfo.mintB.decimals
    );

  const sqrtPriceLowerX64 =
    TickUtil.getSqrtPriceAtTick(tickLower);

  const sqrtPriceUpperX64 =
    TickUtil.getSqrtPriceAtTick(tickUpper);

  const { fee = new BN(0) } =
    getTransferAmountFeeV2(
      baseAmount,
      poolInfo.mintA.extensions.feeConfig,
      await raydium.fetchEpochInfo(),
      false
    );

  const calculatedLiquidity =
    LiquidityMathUtil.getLiquidityAndAmountsFromAmount({
      sqrtPriceCurrentX64,
      sqrtPriceLowerX64,
      sqrtPriceUpperX64,
      amountInfo: {
        type: "amountA",
        amount: baseAmount.sub(fee),
      },
    });

  const amounts =
    LiquidityMathUtil.getAmountsForLiquidity(
      sqrtPriceCurrentX64,
      sqrtPriceLowerX64,
      sqrtPriceUpperX64,
      calculatedLiquidity.liquidity,
      true
    );

  const otherAmountMax = amounts.amountB
    .muln(10000 + SLIPPAGE_BPS)
    .divn(10000);

  console.log(
    "Base amount (raw):",
    baseAmount.toString()
  );

  console.log(
    "Other token maximum (raw):",
    otherAmountMax.toString()
  );

  const ataA = getAssociatedTokenAddressSync(
    mintA,
    owner.publicKey
  );

  const ataB = getAssociatedTokenAddressSync(
    mintB,
    owner.publicKey
  );

  const balanceA = await getAccount(
    connection,
    ataA
  );

  const balanceB = await getAccount(
    connection,
    ataB
  );

  console.log(
    "Wallet Mint A balance:",
    balanceA.amount.toString()
  );

  console.log(
    "Wallet Mint B balance:",
    balanceB.amount.toString()
  );

  if (
    balanceA.amount < BigInt(baseAmount.toString()) ||
    balanceB.amount <
      BigInt(otherAmountMax.toString())
  ) {
    throw new Error(
      "Insufficient token balance"
    );
  }

  if (!EXECUTE) {
    console.log(
      "POSITION PREFLIGHT SUCCESS"
    );
    console.log("NO TRANSACTION SENT");
    return;
  }

  const { execute, extInfo } =
    await raydium.clmm.openPositionFromBase({
      poolInfo,
      poolKeys,
      tickLower,
      tickUpper,
      base: "MintA",
      ownerInfo: {
        useSOLBalance: true,
      },
      liquidity: new BN(0),
      baseAmount,
      otherAmountMax,
      nft2022: true,
      txVersion,
      computeBudgetConfig: {
        units: 600000,
        microLamports: 100000,
      },
    });

  const { txId } = await execute({
    sendAndConfirm: true,
  });

  console.log("===== POSITION OPENED =====");
  console.log("Transaction:", txId);
  console.log(
    "Position NFT:",
    extInfo.nftMint.toBase58()
  );
  console.log(
    "Explorer:",
    `https://explorer.solana.com/tx/${txId}?cluster=devnet`
  );
}

main().catch((error) => {
  console.error("Position error:", error);
  process.exitCode = 1;
});
