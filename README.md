
# Liquidity Vault — Web UI (Week 14)

## О проекте

Liquidity Vault — учебное DeFi-приложение на Solana, разработанное в рамках дисциплины IT Startup в AlmaU.

На 14-й неделе создан веб-интерфейс на React, TypeScript и Vite для взаимодействия со смарт-контрактом Liquidity Vault в сети Solana Devnet.

## Основные возможности

### 1. Подключение кошелька

- Подключение Phantom через Solana Wallet Adapter.
- Отображение публичного адреса пользователя.
- Работа с тестовой сетью Solana Devnet.
- Отображение баланса SOL и SPL-токенов.

### 2. Выбор Vault

В приложении предусмотрены два хранилища:

**Original Vault (BAL-B)**

Использовался на предыдущих этапах проекта, включая интеграцию с Raydium CLMM.

**Demo Vault (BAL-A)**

Отдельное тестовое хранилище для демонстрации пользовательских операций Deposit и Withdraw.

### 3. Deposit

Пользователь может:

1. Подключить Phantom.
2. Ввести количество токенов.
3. Подтвердить транзакцию.
4. Получить share-токены.

При первом депозите программа автоматически создаёт UserPosition, если он ещё не существует.

### 4. Withdraw

Пользователь может:

1. Ввести количество share-токенов.
2. Подтвердить транзакцию в Phantom.
3. Сжечь share-токены.
4. Получить соответствующее количество токенов Vault.

### 5. Admin Dashboard

Административная панель отображает:

- Балансы Original Vault.
- Основное и дополнительное хранилище.
- Учёт депозитов.
- Доступные инструкции Raydium CLMM.
- Ссылки на Solana Explorer.

Реальные административные операции выполняются отдельными CLI-скриптами предыдущих недель.

Отправка административных транзакций непосредственно из Web UI пока не реализована.

## Используемые технологии

- Solana Devnet
- Anchor Framework
- Rust
- React
- TypeScript
- Vite
- Solana Web3.js
- SPL Token
- Solana Wallet Adapter
- Phantom Wallet
- Raydium CLMM

## Запуск приложения

### Требования

- Node.js и npm
- Google Chrome с расширением Phantom
- Тестовый кошелёк Solana Devnet

### Установка

Из корневой папки проекта:

```bash
cd app
npm install
```

### Запуск

```bash
npm run dev
```

После запуска открыть адрес, выведенный Vite, обычно:

http://127.0.0.1:5173/

### Проверка сборки

```bash
npm run build
```

## Адреса Solana Devnet

### Liquidity Vault Program

E5KN4Wa3tfyU1C1vQzAv4tEnGoNB9YmRSQNzKbzchLPL

### Original Vault

FaAGnADqGuyuhPKevgczDhTz2nR4VnqqNatr1RxMNDDC

### Original Deposit Mint (BAL-B)

54KjKJL8nqtjFpU1sf7XoFqEEqVYb5t2sjgGWB9MNYU5

### Demo Vault

7EkhM5iUGE7KZEuP9HiexvydqdrcaWfJrdzP9jk9bFzL

### Demo Deposit Mint (BAL-A)

FehjRJt2G6z3Q5V3wtcd1J49JFe9cQxu936pQj5yFTB3

### Demo Share Mint

38XX6cHmzGP9atMhGzxvZncB6o2kzK7MQn7CNGQc9RKi

### Demo Token Storage

Gb9n4M2Cq8NRBBYJvgqqsiLtXhzvpqCdFMeCUs7CrydJ

## Структура Web UI

```text
app/
├── src/
│   ├── App.tsx
│   ├── AdminDashboard.tsx
│   ├── vault.ts
│   ├── App.css
│   ├── vault-actions.css
│   ├── main.tsx
│   ├── index.css
│   └── idl/
│       └── liquidity_vault.json
├── package.json
└── README.md
```

## Проверка функциональности

### Deposit — успешно

Тестовый пользователь внёс 1 BAL-A в Demo Vault.

Результат:

- Баланс пользователя уменьшился с 5 до 4 BAL-A.
- Выпущен 1 share-токен.
- Создан UserPosition.
- Баланс Demo Vault увеличился до 1 BAL-A.

### Withdraw — успешно

Тестовый пользователь вывел 1 share-токен.

Результат:

- Пользователь получил обратно 1 BAL-A.
- Share-токен сожжён.
- Баланс Demo Vault вернулся к нулю.
- UserPosition сохранился.

Обе операции проверены через Phantom в Solana Devnet.

## Безопасность

- Приложение используется только в тестовой сети.
- Приватные ключи не сохраняются в исходном коде Web UI.
- Пользовательские транзакции требуют подписи кошелька.
- Административные транзакции не доступны обычному пользователю через интерфейс.
- Смарт-контракт самостоятельно проверяет полномочия администратора.
- Перед отправкой пользовательских транзакций выполняется предварительная симуляция.

## Ограничения

- Проект предназначен для учебной демонстрации.
- Веб-интерфейс запускается локально.
- Административные операции Raydium CLMM пока отображаются в режиме просмотра.
- Для реального использования необходимы дополнительный аудит, обработка ошибок и тестирование.

## Итоги Week 14

Создан веб-интерфейс Liquidity Vault, подключён Phantom и реализованы настоящие пользовательские операции Deposit и Withdraw.

Интерфейс позволяет просматривать два Vault и данные административной стратегии Raydium CLMM.

Следующий этап — подготовка финальной демонстрации проекта.

---

## Неделя 14 — Web UI и интеграция Phantom

На 14-й неделе разработан веб-интерфейс Liquidity Vault на React, TypeScript и Vite.

### Реализовано

- Подключение Phantom Wallet к Solana Devnet.
- Просмотр балансов SOL, SPL-токенов и share-токенов.
- Переключение между Original Vault (BAL-B) и Demo Vault (BAL-A).
- Настоящие Deposit и Withdraw с подписью через Phantom.
- Автоматическое создание UserPosition при первом депозите.
- Симуляция транзакций и ссылки на Solana Explorer.
- Admin Dashboard с балансами Original Vault и перечнем операций Raydium CLMM.
- Инструкция по запуску веб-приложения.

### Проверка транзакций

Успешно протестирован полный цикл:

1. Deposit 1 BAL-A.
2. Получение 1 share-токена.
3. Withdraw 1 share-токена.
4. Возврат 1 BAL-A пользователю.

Операции выполнены в Solana Devnet.

### Административные операции

Swap, открытие и закрытие CLMM-позиций, сбор комиссий и вывод ликвидности реализованы в предыдущих неделях через CLI-скрипты.

Admin Dashboard отображает информацию о них, но отправка административных транзакций через браузер пока не реализована.

### Запуск Web UI

Из корневой папки проекта:

```bash
cd app
npm install
npm run dev
```

Локальный адрес: http://127.0.0.1:5173/

Подробная документация: `app/README.md`.

### Итог

Веб-интерфейс работает с реальными Devnet-аккаунтами. Пользовательские операции Deposit и Withdraw успешно проверены через Phantom.
