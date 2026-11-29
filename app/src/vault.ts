
import { Buffer } from 'buffer'
import {
  Connection,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from '@solana/web3.js'
import type { WalletContextState } from '@solana/wallet-adapter-react'
import {
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  getAccount,
  getAssociatedTokenAddressSync,
  getMint,
} from '@solana/spl-token'
import idl from './idl/liquidity_vault.json'

export const PROGRAM = new PublicKey(
  'E5KN4Wa3tfyU1C1vQzAv4tEnGoNB9YmRSQNzKbzchLPL',
)

export const ADMIN = new PublicKey(
  'G2LKe1sYWLqVYdxuyaJz9MSofZhsQdx5MvC3hdY8CZ7r',
)

export type VaultKind = 'demo' | 'original'

const ORIGINAL_MINT = new PublicKey(
  '54KjKJL8nqtjFpU1sf7XoFqEEqVYb5t2sjgGWB9MNYU5',
)

const DEMO_MINT = new PublicKey(
  'FehjRJt2G6z3Q5V3wtcd1J49JFe9cQxu936pQj5yFTB3',
)

const ORIGINAL_SECONDARY = new PublicKey(
  '28S5YCYtP6zysCTSmDzYeAhgXKmCwhbsSKdyNG6yTjUi',
)

const MAX_U64 = 18446744073709551615n
const encoder = new TextEncoder()

function derive(
  seeds: Uint8Array[],
): PublicKey {
  return PublicKey.findProgramAddressSync(
    seeds,
    PROGRAM,
  )[0]
}

function textSeed(value: string) {
  return encoder.encode(value)
}

function createConfig(
  kind: VaultKind,
  mint: PublicKey,
  symbol: string,
) {
  const vault = derive([
    textSeed('vault'),
    mint.toBytes(),
  ])

  return {
    kind,
    symbol,
    mint,
    vault,
    shareMint: derive([
      textSeed('share_mint'),
      vault.toBytes(),
    ]),
    storage: derive([
      textSeed('token_vault'),
      vault.toBytes(),
    ]),
    secondary:
      kind === 'original'
        ? ORIGINAL_SECONDARY
        : null,
  }
}

export const VAULTS = {
  demo: createConfig('demo', DEMO_MINT, 'BAL-A'),
  original: createConfig(
    'original',
    ORIGINAL_MINT,
    'BAL-B',
  ),
}

export type VaultSnapshot = {
  kind: VaultKind
  symbol: string
  vault: string
  depositMint: string
  shareMint: string
  storage: string
  admin: string
  assets: bigint
  secondaryAssets: bigint | null
  shareSupply: bigint
  totalDeposits: bigint
  totalShares: bigint
  decimals: number
  walletAddress: string | null
  walletSol: number
  walletTokens: bigint
  walletShares: bigint
  positionExists: boolean
  positionDeposited: bigint
}

function readU64(
  data: Uint8Array,
  offset: number,
): bigint {
  if (data.length < offset + 8) {
    throw new Error('Данные аккаунта повреждены.')
  }

  return new DataView(
    data.buffer,
    data.byteOffset,
    data.byteLength,
  ).getBigUint64(offset, true)
}

function writeU64(value: bigint): Buffer {
  if (value <= 0n || value > MAX_U64) {
    throw new Error('Некорректная сумма.')
  }

  const bytes = Buffer.alloc(8)
  const view = new DataView(
    bytes.buffer,
    bytes.byteOffset,
    bytes.byteLength,
  )
  view.setBigUint64(0, value, true)
  return bytes
}

function discriminator(
  name: string,
  type: 'account' | 'instruction',
): Buffer {
  const items =
    type === 'account'
      ? idl.accounts
      : idl.instructions

  const found = items.find(
    item => item.name === name,
  )

  if (!found) {
    throw new Error(
      `IDL: ${name} не найден.`,
    )
  }

  return Buffer.from(found.discriminator)
}

function checkAccount(
  bytes: Uint8Array,
  name: string,
) {
  const expected = discriminator(name, 'account')

  if (
    !Buffer.from(
      bytes.subarray(0, expected.length),
    ).equals(expected)
  ) {
    throw new Error(
      `Неверный тип аккаунта: ${name}.`,
    )
  }
}

export function formatToken(
  amount: bigint,
  decimals = 6,
): string {
  const negative = amount < 0n
  const abs = negative ? -amount : amount
  const base = 10n ** BigInt(decimals)
  const whole = abs / base

  const fraction = (abs % base)
    .toString()
    .padStart(decimals, '0')

  return `${negative ? '-' : ''}${whole}.${fraction}`
}

export function parseToken(
  input: string,
  decimals = 6,
): bigint {
  const cleaned = input.trim()

  if (!/^\d+(\.\d+)?$/.test(cleaned)) {
    throw new Error('Введите корректную сумму.')
  }

  const [whole, fraction = ''] = cleaned.split('.')

  if (fraction.length > decimals) {
    throw new Error(
      `Максимум ${decimals} знаков после запятой.`,
    )
  }

  const amount =
    BigInt(whole) * 10n ** BigInt(decimals) +
    BigInt(fraction.padEnd(decimals, '0') || '0')

  if (amount <= 0n || amount > MAX_U64) {
    throw new Error('Сумма вне допустимого диапазона.')
  }

  return amount
}

function positionPda(
  vault: PublicKey,
  user: PublicKey,
): PublicKey {
  return derive([
    textSeed('position'),
    vault.toBytes(),
    user.toBytes(),
  ])
}

function ata(
  mint: PublicKey,
  user: PublicKey,
): PublicKey {
  return getAssociatedTokenAddressSync(
    mint,
    user,
  )
}

async function tokenBalance(
  connection: Connection,
  mint: PublicKey,
  user: PublicKey,
): Promise<bigint> {
  const accountAddress = ata(mint, user)

  const info = await connection.getAccountInfo(
    accountAddress,
    'confirmed',
  )

  if (!info) return 0n

  const account = await getAccount(
    connection,
    accountAddress,
    'confirmed',
  )

  if (
    !account.owner.equals(user) ||
    !account.mint.equals(mint)
  ) {
    throw new Error('Неверный токен-аккаунт.')
  }

  return account.amount
}

export async function readVault(
  connection: Connection,
  user: PublicKey | null,
  kind: VaultKind,
): Promise<VaultSnapshot> {
  const config = VAULTS[kind]

  const info = await connection.getAccountInfo(
    config.vault,
    'confirmed',
  )

  if (!info || !info.owner.equals(PROGRAM)) {
    throw new Error(
      `${config.symbol}: Vault не найден в Devnet.`,
    )
  }

  const bytes = new Uint8Array(info.data)
  checkAccount(bytes, 'VaultState')

  if (bytes.length < 153) {
    throw new Error('Неверный размер VaultState.')
  }

  const admin = new PublicKey(
    bytes.subarray(8, 40),
  )

  const depositMint = new PublicKey(
    bytes.subarray(40, 72),
  )

  const shareMint = new PublicKey(
    bytes.subarray(72, 104),
  )

  const storage = new PublicKey(
    bytes.subarray(104, 136),
  )

  if (
    !depositMint.equals(config.mint) ||
    !shareMint.equals(config.shareMint) ||
    !storage.equals(config.storage)
  ) {
    throw new Error(
      'Конфигурация Vault не совпадает с блокчейном.',
    )
  }

  const totalDeposits = readU64(bytes, 136)
  const totalShares = readU64(bytes, 144)

  const [storageAccount, shareMintInfo, mintInfo] =
    await Promise.all([
      getAccount(
        connection,
        config.storage,
        'confirmed',
      ),
      getMint(
        connection,
        config.shareMint,
        'confirmed',
      ),
      getMint(
        connection,
        config.mint,
        'confirmed',
      ),
    ])

  if (
    !storageAccount.owner.equals(config.vault) ||
    !storageAccount.mint.equals(config.mint)
  ) {
    throw new Error('Неверное хранилище Vault.')
  }

  if (
    shareMintInfo.decimals !== mintInfo.decimals ||
    !shareMintInfo.mintAuthority?.equals(config.vault)
  ) {
    throw new Error('Неверная конфигурация share mint.')
  }

  let secondaryAssets: bigint | null = null

  if (config.secondary) {
    const secondary = await getAccount(
      connection,
      config.secondary,
      'confirmed',
    )

    secondaryAssets = secondary.amount
  }

  let walletSol = 0
  let walletTokens = 0n
  let walletShares = 0n
  let positionExists = false
  let positionDeposited = 0n

  if (user) {
    const positionAddress = positionPda(
      config.vault,
      user,
    )

    const [
      lamports,
      tokens,
      shares,
      positionInfo,
    ] = await Promise.all([
      connection.getBalance(user, 'confirmed'),
      tokenBalance(connection, config.mint, user),
      tokenBalance(connection, config.shareMint, user),
      connection.getAccountInfo(
        positionAddress,
        'confirmed',
      ),
    ])

    walletSol = lamports / 1_000_000_000
    walletTokens = tokens
    walletShares = shares

    if (positionInfo) {
      if (!positionInfo.owner.equals(PROGRAM)) {
        throw new Error('Неверный владелец UserPosition.')
      }

      const data = new Uint8Array(positionInfo.data)
      checkAccount(data, 'UserPosition')

      if (
        data.length < 81 ||
        !new PublicKey(data.subarray(8, 40)).equals(user) ||
        !new PublicKey(data.subarray(40, 72)).equals(
          config.vault,
        )
      ) {
        throw new Error('Неверный UserPosition.')
      }

      positionDeposited = readU64(data, 72)
      positionExists = true
    }
  }

  return {
    kind,
    symbol: config.symbol,
    vault: config.vault.toBase58(),
    depositMint: config.mint.toBase58(),
    shareMint: config.shareMint.toBase58(),
    storage: config.storage.toBase58(),
    admin: admin.toBase58(),
    assets: storageAccount.amount,
    secondaryAssets,
    shareSupply: shareMintInfo.supply,
    totalDeposits,
    totalShares,
    decimals: mintInfo.decimals,
    walletAddress: user?.toBase58() ?? null,
    walletSol,
    walletTokens,
    walletShares,
    positionExists,
    positionDeposited,
  }
}

function buildInstruction(
  name: string,
  accounts: {
    name: string
    address: PublicKey
  }[],
  amount?: bigint,
): TransactionInstruction {
  const definition = idl.instructions.find(
    instruction => instruction.name === name,
  )

  if (!definition) {
    throw new Error(`IDL не содержит ${name}.`)
  }

  const expected = definition.accounts.map(
    account => account.name,
  )

  if (
    JSON.stringify(expected) !==
    JSON.stringify(accounts.map(account => account.name))
  ) {
    throw new Error(
      `Неверный порядок аккаунтов инструкции ${name}.`,
    )
  }

  const data = amount === undefined
    ? discriminator(name, 'instruction')
    : Buffer.concat([
        discriminator(name, 'instruction'),
        writeU64(amount),
      ])

  return new TransactionInstruction({
    programId: PROGRAM,
    data,
    keys: definition.accounts.map(
      (account, index) => ({
        pubkey: accounts[index].address,
        isSigner: Boolean(account.signer),
        isWritable: Boolean(account.writable),
      }),
    ),
  })
}

export function depositAllowed(
  snapshot: VaultSnapshot,
): boolean {
  if (snapshot.shareSupply === 0n) {
    return snapshot.assets === 0n
  }

  return snapshot.assets > 0n
}

export function quoteWithdrawal(
  shares: bigint,
  snapshot: VaultSnapshot,
): bigint {
  if (
    snapshot.shareSupply === 0n ||
    snapshot.assets === 0n
  ) {
    return 0n
  }

  return (
    shares * snapshot.assets /
    snapshot.shareSupply
  )
}

export async function executeVaultAction(
  connection: Connection,
  wallet: WalletContextState,
  snapshot: VaultSnapshot,
  action: 'deposit' | 'withdraw',
  input: string,
  onStatus: (status: string) => void,
): Promise<string> {
  if (!wallet.publicKey || !wallet.signTransaction) {
    throw new Error('Подключи Phantom.')
  }

  const user = wallet.publicKey
  const config = VAULTS[snapshot.kind]

  if (snapshot.walletAddress !== user.toBase58()) {
    throw new Error('Кошелёк изменился. Обнови данные.')
  }

  const amount = parseToken(input, snapshot.decimals)
  const position = positionPda(config.vault, user)
  const userToken = ata(config.mint, user)
  const userShare = ata(config.shareMint, user)
  const transaction = new Transaction()

  if (action === 'deposit') {
    if (!depositAllowed(snapshot)) {
      throw new Error(
        'Депозит запрещён текущим состоянием Vault.',
      )
    }

    if (amount > snapshot.walletTokens) {
      throw new Error(
        `Недостаточно ${snapshot.symbol}.`,
      )
    }

    const estimatedShares =
      snapshot.shareSupply === 0n
        ? amount
        : amount * snapshot.shareSupply / snapshot.assets

    if (estimatedShares <= 0n) {
      throw new Error('Депозит создаст ноль shares.')
    }

    if (!snapshot.positionExists) {
      transaction.add(
        buildInstruction('open_user_position', [
          { name: 'user', address: user },
          { name: 'vault', address: config.vault },
          { name: 'user_position', address: position },
          {
            name: 'system_program',
            address: SystemProgram.programId,
          },
        ]),
      )
    }

    transaction.add(
      createAssociatedTokenAccountIdempotentInstruction(
        user,
        userShare,
        user,
        config.shareMint,
      ),
    )
  } else {
    if (!snapshot.positionExists) {
      throw new Error('UserPosition не создан.')
    }

    if (amount > snapshot.walletShares) {
      throw new Error('Недостаточно share-токенов.')
    }

    const returned = quoteWithdrawal(amount, snapshot)

    if (returned === 0n) {
      throw new Error('Вывод вернёт ноль токенов.')
    }

    if (
      returned > snapshot.positionDeposited ||
      returned > snapshot.totalDeposits ||
      amount > snapshot.totalShares
    ) {
      throw new Error(
        'Сумма превышает доступный лимит позиции.',
      )
    }

    transaction.add(
      createAssociatedTokenAccountIdempotentInstruction(
        user,
        userToken,
        user,
        config.mint,
      ),
    )
  }

  transaction.add(
    buildInstruction(action, [
      { name: 'user', address: user },
      { name: 'deposit_mint', address: config.mint },
      { name: 'vault', address: config.vault },
      { name: 'user_position', address: position },
      { name: 'user_token_account', address: userToken },
      { name: 'token_vault', address: config.storage },
      { name: 'share_mint', address: config.shareMint },
      { name: 'user_share_account', address: userShare },
      {
        name: 'token_program',
        address: TOKEN_PROGRAM_ID,
      },
    ], amount),
  )

  onStatus('Проверяем актуальные балансы...')

  const current = await readVault(
    connection,
    user,
    snapshot.kind,
  )

  if (
    current.assets !== snapshot.assets ||
    current.shareSupply !== snapshot.shareSupply ||
    current.totalDeposits !== snapshot.totalDeposits ||
    current.totalShares !== snapshot.totalShares ||
    current.walletTokens !== snapshot.walletTokens ||
    current.walletShares !== snapshot.walletShares ||
    current.positionExists !== snapshot.positionExists ||
    current.positionDeposited !== snapshot.positionDeposited
  ) {
    throw new Error(
      'Данные изменились. Обнови страницу и повтори.',
    )
  }

  if (current.walletSol < 0.005) {
    throw new Error(
      'Недостаточно тестовых SOL для комиссии.',
    )
  }

  
  const latest = await connection.getLatestBlockhash(
    'confirmed',
  )

  transaction.feePayer = user
  transaction.recentBlockhash = latest.blockhash

  // Сначала проверяем транзакцию без подписи Phantom.
  onStatus('Проверяем транзакцию в Solana Devnet...')

  const simulation = await connection.simulateTransaction(
  transaction,
)

  if (simulation.value.err) {
    console.error('Deposit/Withdraw simulation failed', {
      error: simulation.value.err,
      logs: simulation.value.logs,
    })

    throw new Error(
      'Транзакция не прошла проверку Solana: ' +
      JSON.stringify(simulation.value.err) +
      '. Подробности в Chrome Console.',
    )
  }

  // Phantom открывается только после успешной симуляции.
  onStatus('Проверка успешна. Подпиши транзакцию в Phantom...')

  
  onStatus('Подтверди отправку транзакции в Phantom...')

  const signature = await wallet.sendTransaction(
    transaction,
    connection,
    {
      skipPreflight: false,
      maxRetries: 3,
    },
  )


  onStatus(`Отправлено: ${signature}`)

  const confirmation = await connection.confirmTransaction(
    {
      signature,
      blockhash: latest.blockhash,
      lastValidBlockHeight: latest.lastValidBlockHeight,
    },
    'confirmed',
  )

  if (confirmation.value.err) {
    throw new Error(
      `Транзакция завершилась с ошибкой: ${JSON.stringify(confirmation.value.err)}. ` +
      `Signature: ${signature}`,
    )
  }

  return signature
}

export function explorerTransaction(signature: string) {
  return `https://explorer.solana.com/tx/${signature}?cluster=devnet`
}

export function explorerAddress(address: string) {
  return `https://explorer.solana.com/address/${address}?cluster=devnet`
}
