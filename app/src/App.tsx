
import { useCallback, useEffect, useState } from 'react'
import {
  useConnection,
  useWallet,
} from '@solana/wallet-adapter-react'
import {
  WalletMultiButton,
} from '@solana/wallet-adapter-react-ui'

import {
  ADMIN,
  PROGRAM,
  VAULTS,
  depositAllowed,
  executeVaultAction,
  explorerAddress,
  explorerTransaction,
  formatToken,
  parseToken,
  quoteWithdrawal,
  readVault,
} from './vault'

import type {
  VaultKind,
  VaultSnapshot,
} from './vault'

import './App.css'
import './vault-actions.css'

function shortAddress(address: string) {
  return `${address.slice(0, 5)}...${address.slice(-5)}`
}

export default function App() {
  const { connection } = useConnection()
  const wallet = useWallet()
  const { publicKey, connected } = wallet

  const [kind, setKind] = useState<VaultKind>('demo')
  const [snapshot, setSnapshot] =
    useState<VaultSnapshot | null>(null)

  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [lastSignature, setLastSignature] = useState('')
  const [depositAmount, setDepositAmount] = useState('')
  const [withdrawAmount, setWithdrawAmount] = useState('')
  const [updated, setUpdated] = useState('')

  const refresh = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      const data = await readVault(
        connection,
        publicKey,
        kind,
      )

      setSnapshot(data)
      setUpdated(new Date().toLocaleTimeString())
    } catch (err) {
      setSnapshot(null)
      setError(
        err instanceof Error
          ? err.message
          : 'Ошибка загрузки Vault.',
      )
    } finally {
      setLoading(false)
    }
  }, [connection, publicKey, kind])

  useEffect(() => {
    let cancelled = false

    setSnapshot(null)
    setLoading(true)
    setError('')
    setStatus('')
    setLastSignature('')

    readVault(connection, publicKey, kind)
      .then(data => {
        if (!cancelled) {
          setSnapshot(data)
          setUpdated(new Date().toLocaleTimeString())
        }
      })
      .catch(err => {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Ошибка загрузки.',
          )
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [connection, publicKey, kind])

  const isAdmin =
    publicKey?.toBase58() === ADMIN.toBase58()

  const current =
    snapshot?.kind === kind
      ? snapshot
      : null

  const blocked =
    current !== null &&
    !depositAllowed(current)

  const ready =
    connected &&
    current !== null &&
    !loading &&
    !busy

  let estimatedReturn = ''

  if (current && withdrawAmount.trim()) {
    try {
      const shares = parseToken(
        withdrawAmount,
        current.decimals,
      )

      estimatedReturn = formatToken(
        quoteWithdrawal(shares, current),
        current.decimals,
      )
    } catch {
      estimatedReturn = ''
    }
  }

  async function runAction(
    action: 'deposit' | 'withdraw',
  ) {
    if (!current || !publicKey) return

    const input =
      action === 'deposit'
        ? depositAmount
        : withdrawAmount

    setBusy(true)
    setError('')
    setStatus('')
    setLastSignature('')

    try {
      const signature = await executeVaultAction(
        connection,
        wallet,
        current,
        action,
        input,
        setStatus,
      )

      setLastSignature(signature)
      setStatus(
        action === 'deposit'
          ? 'Deposit подтверждён!'
          : 'Withdraw подтверждён!',
      )

      if (action === 'deposit') {
        setDepositAmount('')
      } else {
        setWithdrawAmount('')
      }

      try {
        const updatedData = await readVault(
          connection,
          publicKey,
          kind,
        )

        setSnapshot(updatedData)
        setUpdated(new Date().toLocaleTimeString())
      } catch (refreshError) {
        setError(
          'Транзакция подтверждена, но обновление баланса не удалось: ' +
          (refreshError instanceof Error
            ? refreshError.message
            : 'Неизвестная ошибка'),
        )
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Ошибка транзакции.',
      )
    } finally {
      setBusy(false)
    }
  }

  const symbol =
    current?.symbol ?? VAULTS[kind].symbol

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="/">
          <span className="brand-icon">◆</span>
          <span>
            LIQUIDITY
            <span className="brand-accent">VAULT</span>
          </span>
        </a>

        <div className="header-actions">
          <span className="network">
            <span className="network-dot" />
            Solana Devnet
          </span>

          <WalletMultiButton />
        </div>
      </header>

      <main className="container">
        <section className="hero">
          <div className="eyebrow">
            SOLANA DEFI · ALMAU IT STARTUP
          </div>

          <h1>
            Your liquidity.
            <br />
            <span>Under control.</span>
          </h1>

          <p>
            Управляй тестовыми токенами,
            отслеживай состояние Vault и
            взаимодействуй с Solana Devnet.
          </p>

          <div className="hero-actions">
            <button
              className="refresh-button"
              onClick={() => void refresh()}
              disabled={loading || busy}
            >
              {loading
                ? 'Загрузка...'
                : '↻ Обновить данные'}
            </button>

            {publicKey && (
              <span className="wallet-label">
                {shortAddress(publicKey.toBase58())}
              </span>
            )}
          </div>
        </section>

        <section className="section">
          <div className="section-heading">
            <div>
              <span className="eyebrow">
                SELECT VAULT
              </span>
              <h2>Vault Environment</h2>
            </div>
          </div>

          <div
            className="vault-switcher"
            role="group"
            aria-label="Выбор Vault"
          >
            <button
              className={
                kind === 'demo'
                  ? 'vault-switch active'
                  : 'vault-switch'
              }
              disabled={busy}
              onClick={() => {
                setKind('demo')
                setDepositAmount('')
                setWithdrawAmount('')
              }}
            >
              <strong>Demo Vault</strong>
              <small>BAL-A · Week 14</small>
            </button>

            <button
              className={
                kind === 'original'
                  ? 'vault-switch active'
                  : 'vault-switch'
              }
              disabled={busy}
              onClick={() => {
                setKind('original')
                setDepositAmount('')
                setWithdrawAmount('')
              }}
            >
              <strong>Original Vault</strong>
              <small>BAL-B · Weeks 8–13</small>
            </button>
          </div>

          <p className="transaction-help">
            Demo Vault используется для проверки
            Deposit/Withdraw. Original Vault сохранён
            для предыдущих этапов проекта.
          </p>
        </section>

        {error && (
          <div className="error-banner">
            {error}
          </div>
        )}

        {status && (
          <div
            className="transaction-status"
            role="status"
          >
            <strong>{status}</strong>

            {lastSignature && (
              <a
                href={explorerTransaction(lastSignature)}
                target="_blank"
                rel="noopener noreferrer"
              >
                Открыть транзакцию в Explorer ↗
              </a>
            )}
          </div>
        )}

        <section className="section">
          <div className="section-heading">
            <div>
              <span className="eyebrow">
                01 / OVERVIEW
              </span>
              <h2>Vault Overview</h2>
            </div>

            <span className="subtle">
              {updated
                ? `Обновлено: ${updated}`
                : 'Загрузка...'}
            </span>
          </div>

          <div className="stats-grid">
            <article className="stat-card">
              <span className="stat-label">
                Vault {symbol}
              </span>

              <strong>
                {current
                  ? formatToken(
                      current.assets,
                      current.decimals,
                    )
                  : '—'}
              </strong>

              <span className="stat-foot">
                Основное хранилище
              </span>
            </article>

            <article className="stat-card">
              <span className="stat-label">
                Share Supply
              </span>

              <strong>
                {current
                  ? formatToken(
                      current.shareSupply,
                      current.decimals,
                    )
                  : '—'}
              </strong>

              <span className="stat-foot">
                Выпущено share-токенов
              </span>
            </article>

            <article className="stat-card">
              <span className="stat-label">
                Total Deposits
              </span>

              <strong>
                {current
                  ? formatToken(
                      current.totalDeposits,
                      current.decimals,
                    )
                  : '—'}
              </strong>

              <span className="stat-foot">
                Учёт депозитов в программе
              </span>
            </article>
          </div>

          <div className="vault-metadata">
            <span>
              Total Shares:{' '}
              {current
                ? formatToken(
                    current.totalShares,
                    current.decimals,
                  )
                : '—'}
            </span>

            {current?.secondaryAssets !== null &&
              current?.secondaryAssets !== undefined && (
                <span>
                  Secondary BAL-A:{' '}
                  {formatToken(current.secondaryAssets)}
                </span>
              )}

            <span>
              Network: Devnet
            </span>
          </div>
        </section>

        <section className="section">
          <div className="section-heading">
            <div>
              <span className="eyebrow">
                02 / WALLET
              </span>
              <h2>My Wallet</h2>
            </div>
          </div>

          <div className="panel">
            {!connected ? (
              <div className="empty-state">
                <div className="empty-icon">◈</div>
                <h3>Подключи Phantom</h3>
                <p>
                  Используй тестовый кошелёк Devnet.
                </p>
                <WalletMultiButton />
              </div>
            ) : (
              <>
                <div className="wallet-details">
                  <span>Wallet</span>
                  <strong>
                    {publicKey
                      ? shortAddress(
                          publicKey.toBase58(),
                        )
                      : '—'}
                  </strong>
                </div>

                <div className="wallet-stats wallet-stats-four">
                  <div>
                    <span>SOL</span>
                    <strong>
                      {current
                        ? current.walletSol.toFixed(4)
                        : '—'}
                    </strong>
                  </div>

                  <div>
                    <span>{symbol}</span>
                    <strong>
                      {current
                        ? formatToken(
                            current.walletTokens,
                            current.decimals,
                          )
                        : '—'}
                    </strong>
                  </div>

                  <div>
                    <span>SHARES</span>
                    <strong>
                      {current
                        ? formatToken(
                            current.walletShares,
                            current.decimals,
                          )
                        : '—'}
                    </strong>
                  </div>

                  <div>
                    <span>USER POSITION</span>
                    <strong>
                      {current
                        ? current.positionExists
                          ? 'Active'
                          : 'Not created'
                        : '—'}
                    </strong>
                  </div>
                </div>

                <div className="position-info">
                  <span>
                    Учёт депозита:{' '}
                    {current
                      ? formatToken(
                          current.positionDeposited,
                          current.decimals,
                        )
                      : '—'}{' '}
                    {symbol}
                  </span>
                </div>
              </>
            )}
          </div>
        </section>

        <section className="section">
          <div className="section-heading">
            <div>
              <span className="eyebrow">
                03 / VAULT ACTIONS
              </span>
              <h2>Deposit & Withdraw</h2>
            </div>
          </div>

          {blocked && (
            <div className="vault-warning">
              <strong>
                Deposit сейчас недоступен.
              </strong>
              <p>
                Состояние выбранного Vault не допускает
                новые депозиты. Переключись на Demo Vault
                для тестирования.
              </p>
            </div>
          )}

          <div className="action-grid">
            <div className="panel action-panel">
              <span className="action-symbol">
                ↘
              </span>

              <h3>Deposit {symbol}</h3>

              <p>
                Внеси токены и получи share-токены.
                При необходимости UserPosition
                будет создан автоматически.
              </p>

              <label
                className="amount-label"
                htmlFor="deposit-amount"
              >
                Количество {symbol}
              </label>

              <input
                id="deposit-amount"
                className="amount-input"
                inputMode="decimal"
                placeholder="1.000000"
                value={depositAmount}
                onChange={event =>
                  setDepositAmount(event.target.value)
                }
                disabled={!ready}
              />

              <p className="available-balance">
                Доступно:{' '}
                {current
                  ? formatToken(
                      current.walletTokens,
                      current.decimals,
                    )
                  : '—'}{' '}
                {symbol}
              </p>

              <button
                className="action-submit"
                disabled={
                  !ready ||
                  blocked ||
                  !depositAmount.trim()
                }
                onClick={() =>
                  void runAction('deposit')
                }
              >
                {busy
                  ? 'Обработка...'
                  : 'Deposit'}
              </button>
            </div>

            <div className="panel action-panel">
              <span className="action-symbol">
                ↗
              </span>

              <h3>Withdraw Shares</h3>

              <p>
                Сожги share-токены и получи
                соответствующее количество {symbol}.
              </p>

              <label
                className="amount-label"
                htmlFor="withdraw-amount"
              >
                Количество shares
              </label>

              <input
                id="withdraw-amount"
                className="amount-input"
                inputMode="decimal"
                placeholder="1.000000"
                value={withdrawAmount}
                onChange={event =>
                  setWithdrawAmount(event.target.value)
                }
                disabled={!ready}
              />

              <p className="available-balance">
                Shares:{' '}
                {current
                  ? formatToken(
                      current.walletShares,
                      current.decimals,
                    )
                  : '—'}
              </p>

              <p className="withdraw-estimate">
                Расчётный возврат {symbol}:{' '}
                <strong>
                  {estimatedReturn || '—'}
                </strong>
              </p>

              <button
                className="action-submit"
                disabled={
                  !ready ||
                  !withdrawAmount.trim() ||
                  !current?.positionExists
                }
                onClick={() =>
                  void runAction('withdraw')
                }
              >
                {busy
                  ? 'Обработка...'
                  : 'Withdraw'}
              </button>
            </div>
          </div>

          <p className="transaction-help">
            Транзакции подписываются в Phantom,
            симулируются и отправляются в Solana Devnet.
            Используй только тестовые токены.
          </p>
        </section>

        <section className="section">
          <div className="section-heading">
            <div>
              <span className="eyebrow">
                04 / MANAGEMENT
              </span>

              <h2>Admin Dashboard</h2>
            </div>
          </div>

          <div className="panel">
            <div className="admin-row">
              <div>
                <h3>
                  {isAdmin
                    ? 'Admin connected'
                    : 'Administrative Operations'}
                </h3>

                <p>
                  Swap, открытие и закрытие CLMM-позиций,
                  сбор комиссий и управление ликвидностью.
                </p>
              </div>

              <span
                className={
                  isAdmin
                    ? 'access allowed'
                    : 'access'
                }
              >
                {isAdmin
                  ? 'Admin'
                  : 'Restricted'}
              </span>
            </div>

            <p className="admin-note">
              Административные транзакции подключаются
              отдельно. Права администратора
              окончательно проверяются on-chain.
            </p>
          </div>
        </section>

        <footer className="footer">
          <span>
            Liquidity Vault · AlmaU IT Startup
          </span>

          <a
            href={explorerAddress(
              PROGRAM.toBase58(),
            )}
            target="_blank"
            rel="noopener noreferrer"
          >
            View Program ↗
          </a>

          <a
            href={explorerAddress(
              VAULTS[kind].vault.toBase58(),
            )}
            target="_blank"
            rel="noopener noreferrer"
          >
            View Vault ↗
          </a>
        </footer>
      </main>
    </div>
  )
}
