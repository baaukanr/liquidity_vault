
import { useCallback, useEffect, useState } from 'react'
import { useConnection, useWallet } from '@solana/wallet-adapter-react'
import {
  ADMIN,
  PROGRAM,
  VAULTS,
  explorerAddress,
  formatToken,
  readVault,
} from './vault'
import type { VaultSnapshot } from './vault'

const ADMIN_SCRIPTS = [
  {
    title: 'Swap via Raydium',
    description: 'Обмен токенов через Raydium CLMM',
    file: 'scripts/week12_swap_preflight.cjs',
    instruction: 'swap_via_raydium',
  },
  {
    title: 'Open CLMM Position',
    description: 'Открытие новой позиции ликвидности',
    file: 'scripts/week13_rebalance_open.cjs',
    instruction: 'open_clmm_position',
  },
  {
    title: 'Collect Fees',
    description: 'Сбор накопленных комиссий позиции',
    file: 'scripts/week13_rebalance_collect.cjs',
    instruction: 'decrease_clmm_liquidity',
  },
  {
    title: 'Withdraw Liquidity',
    description: 'Уменьшение ликвидности позиции',
    file: 'scripts/week13_rebalance_withdraw.cjs',
    instruction: 'decrease_clmm_liquidity',
  },
  {
    title: 'Close CLMM Position',
    description: 'Закрытие пустой позиции',
    file: 'scripts/week13_rebalance_close.cjs',
    instruction: 'close_clmm_position',
  },
]

export default function AdminDashboard() {
  const { connection } = useConnection()
  const { publicKey } = useWallet()

  const [original, setOriginal] =
    useState<VaultSnapshot | null>(null)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const isAdmin =
    publicKey?.equals(ADMIN) ?? false

  const refresh = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      const data = await readVault(
        connection,
        null,
        'original',
      )

      setOriginal(data)
    } catch (err) {
      setOriginal(null)
      setError(
        err instanceof Error
          ? err.message
          : 'Не удалось загрузить Original Vault.',
      )
    } finally {
      setLoading(false)
    }
  }, [connection])

  useEffect(() => {
    void refresh()
  }, [refresh])

  return (
    <div
      style={{
        display: 'grid',
        gap: 18,
      }}
    >
      <div className="panel">
        <div className="admin-row">
          <div>
            <h3>Original Vault — Raydium CLMM</h3>
            <p>
              Административная стратегия использует
              Original Vault BAL-B из недель 12–13.
              Demo Vault BAL-A предназначен для
              пользовательского тестирования.
            </p>
          </div>

          <span
            className={
              isAdmin ? 'access allowed' : 'access'
            }
          >
            {isAdmin
              ? 'Admin connected'
              : 'Read-only'}
          </span>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns:
              'repeat(auto-fit, minmax(160px, 1fr))',
            gap: 14,
            marginTop: 20,
          }}
        >
          <div className="stat-card">
            <span className="stat-label">
              Original BAL-B
            </span>
            <strong>
              {original
                ? formatToken(original.assets)
                : '—'}
            </strong>
          </div>

          <div className="stat-card">
            <span className="stat-label">
              Secondary BAL-A
            </span>
            <strong>
              {original?.secondaryAssets !== null &&
              original?.secondaryAssets !== undefined
                ? formatToken(original.secondaryAssets)
                : '—'}
            </strong>
          </div>

          <div className="stat-card">
            <span className="stat-label">
              Active Deposits
            </span>
            <strong>
              {original
                ? formatToken(original.totalDeposits)
                : '—'}
            </strong>
          </div>
        </div>

        {error && (
          <p style={{ color: '#ffb9a7' }}>
            {error}
          </p>
        )}

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 12,
            alignItems: 'center',
            marginTop: 20,
          }}
        >
          <button
            className="refresh-button"
            onClick={() => void refresh()}
            disabled={loading}
          >
            {loading
              ? 'Загрузка...'
              : '↻ Обновить состояние'}
          </button>

          <a
            href={explorerAddress(
              VAULTS.original.vault.toBase58(),
            )}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: '#a2ff74' }}
          >
            Original Vault в Explorer ↗
          </a>
        </div>
      </div>

      <div className="panel">
        <h3>Raydium CLMM Operations</h3>

        <p className="admin-note">
          Эти операции реализованы в программе и
          соответствующих CLI-скриптах. Здесь показан
          список функций для демонстрации. Отправка
          административных транзакций из браузера
          не включена.
        </p>

        <div
          style={{
            display: 'grid',
            gap: 12,
            marginTop: 20,
          }}
        >
          {ADMIN_SCRIPTS.map(item => (
            <div
              key={item.title}
              style={{
                padding: '17px',
                border: '1px solid #334537',
                borderRadius: 12,
                background: '#111b14',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  flexWrap: 'wrap',
                  gap: 12,
                }}
              >
                <div>
                  <strong>{item.title}</strong>
                  <p
                    style={{
                      color: '#a6b4a9',
                      fontSize: 13,
                      margin: '7px 0',
                    }}
                  >
                    {item.description}
                  </p>
                </div>

                <span
                  style={{
                    color: '#cbd7cc',
                    fontSize: 12,
                  }}
                >
                  CLI
                </span>
              </div>

              <code
                style={{
                  color: '#a2ff74',
                  fontSize: 12,
                  overflowWrap: 'anywhere',
                }}
              >
                {item.instruction}
              </code>

              <p
                style={{
                  color: '#839586',
                  fontSize: 12,
                  marginBottom: 0,
                  overflowWrap: 'anywhere',
                }}
              >
                {item.file}
              </p>
            </div>
          ))}
        </div>
      </div>

      <div className="panel">
        <h3>Security & Access</h3>

        <p className="admin-note">
          Административный кошелёк хранится
          локально в Solana CLI. Приватный ключ
          не передаётся в Web UI.
        </p>

        <p className="admin-note">
          Подключённый Phantom:{' '}
          {publicKey
            ? `${publicKey.toBase58().slice(0, 6)}...`
            : 'Not connected'}
        </p>

        <p className="admin-note">
          Полномочия администратора проверяются
          смарт-контрактом при выполнении операций.
        </p>

        <a
          href={explorerAddress(PROGRAM.toBase58())}
          target="_blank"
          rel="noopener noreferrer"
          style={{ color: '#a2ff74' }}
        >
          Программа Liquidity Vault в Explorer ↗
        </a>
      </div>
    </div>
  )
}
