
# Liquidity Vault — AlmaU Solana Project

## Неделя 8. Каркас Liquidity Vault

Проект разработан в рамках дисциплины
«IT Startup» в Almaty Management University.

Сеть: Solana Devnet

Технологии:
- Rust
- Anchor Framework 1.2
- Solana CLI
- SPL Token
- TypeScript
- Node.js

## Описание проекта

Liquidity Vault — учебная DeFi-программа на Solana.

Пользователи смогут вносить токены в общее
хранилище и получать share-токены,
отражающие их долю.

На 8-й неделе реализован каркас программы.
Депозит, вывод и взаимодействие с Raydium
будут добавлены на следующих неделях.

## Реализованный функционал

1. Initialize Vault
   - Создание настроек Vault
   - Назначение администратора
   - Создание share mint
   - Создание токенового хранилища

2. Open User Position
   - Создание PDA пользователя
   - Сохранение адреса владельца
   - Инициализация учёта депозитов

3. Контроль доступа
   - Share mint управляется Vault PDA
   - Token Vault управляется Vault PDA

## Архитектура аккаунтов

Admin Wallet
    |
    v
Vault PDA
    |
    |--- VaultState
    |      admin
    |      deposit_mint
    |      share_mint
    |      token_vault
    |      total_deposits
    |      total_shares
    |
    |--- Share Mint PDA
    |
    |--- Token Vault PDA
    |
    |--- User Position PDA

Vault PDA контролируется программой.

User Position PDA создаётся отдельно
для каждого пользователя и Vault.

## Адреса Devnet

Program ID:
E5KN4Wa3tfyU1C1vQzAv4tEnGoNB9YmRSQNzKbzchLPL

Deposit Mint:
9HShEJ5JG9J1XE9vrfL7wtFyYvLH3rpLeJK2vSMnf4Fe

Vault PDA:
FvX3xs4wHXey6Ao9ju7pjmRSHL2jCiFGkMRtP6KyJPWa

Share Mint PDA:
EPP93i8UMxYsApeyvdCijL167GjPKn1JzzbGpK1xnLvP

Token Vault PDA:
GjrsMJUtWTYB4LcLpJTuUySaZdCZ527EfLLQqu6ntdfT

User Position PDA:
6oHMnG2nnmRrE2jhomEYtY3ayg3MJx5b7jwQnYBDDmrL

## Solana Explorer

Программа:
https://explorer.solana.com/address/E5KN4Wa3tfyU1C1vQzAv4tEnGoNB9YmRSQNzKbzchLPL?cluster=devnet

Vault PDA:
https://explorer.solana.com/address/FvX3xs4wHXey6Ao9ju7pjmRSHL2jCiFGkMRtP6KyJPWa?cluster=devnet

Share Mint:
https://explorer.solana.com/address/EPP93i8UMxYsApeyvdCijL167GjPKn1JzzbGpK1xnLvP?cluster=devnet

Token Vault:
https://explorer.solana.com/address/GjrsMJUtWTYB4LcLpJTuUySaZdCZ527EfLLQqu6ntdfT?cluster=devnet

User Position:
https://explorer.solana.com/address/6oHMnG2nnmRrE2jhomEYtY3ayg3MJx5b7jwQnYBDDmrL?cluster=devnet

Транзакция Initialize Vault:
https://explorer.solana.com/tx/5uYP386ovz86S8cnZESrCYLsPkZCmykM3fh22XjE552L3iA5XYA1ECiSnyiruNv9c4M1whFRvUywi9ASay5aNfLH?cluster=devnet

Транзакция Open User Position:
https://explorer.solana.com/tx/5nFC84p5ziCujoEYCSvU28obYU8f5T8Rj3UDA2q4vUeGZ7iKjR5mhU3L3cKtu9btgZ2AXsEju8EJhGahL4SdoRQd?cluster=devnet

## Результаты тестирования

Liquidity Vault - Week 8

- Initializes Vault — PASS
- Verifies token authorities — PASS
- Opens user position — PASS

Итого: 3 passing.

## Как запустить

1. Установить Rust, Solana CLI,
   Anchor CLI, Node.js и npm.

2. Установить зависимости:

   npm install

3. Настроить Solana Devnet:

   solana config set --url devnet

4. Собрать программу:

   anchor build

5. Настроить переменные окружения:

   export ANCHOR_PROVIDER_URL=https://api.devnet.solana.com

   export ANCHOR_WALLET=$HOME/.config/solana/id.json

6. Запустить тесты:

   npx ts-mocha -p ./tsconfig.json -t 1000000 "tests/**/*.ts"

Для повторного запуска тестов используется
уже развёрнутая программа Devnet.

## Следующие этапы

Week 9 — Deposit and Share Tokens
Week 10 — CPI and Withdraw
Week 11 — Raydium CLMM Pool
Week 12 — Swap via Raydium
Week 13 — CLMM Position Management
Week 14 — Web Interface
Week 15 — Demo Day

## Безопасность

Проект предназначен для образовательных целей.
Используется только Solana Devnet.

Приватные ключи и seed-фразы
не публикуются в репозитории.


---

## Неделя 9 — Deposit and Share Tokens

### Реализовано

- Инструкция deposit(amount)
- Перевод SPL-токенов через CPI Token Program
- Выпуск share-токенов от имени Vault PDA
- Пропорциональный расчёт долей
- Обновление учёта Vault и User Position
- Защита от нулевого депозита
- Проверка принадлежности токеновых аккаунтов

### Формула расчёта долей

Первый депозит:

shares = deposit_amount

Последующие депозиты:

shares = deposit_amount × total_shares / vault_assets

Расчёты выполняются в минимальных единицах
токена с защитой от переполнения.

### Результаты Devnet

Внесено: 100 токенов

Получено: 100 share-токенов

Остаток пользователя: 900 токенов

Баланс Vault: 100 токенов

### Транзакция депозита

https://explorer.solana.com/tx/4BhgmhWdqz6eJibuYFgHh16ad4t2yPsU4eSWpGjt1xY4xgGReZ9VNGYS16qQWce8g7Xie3Ytz4Dgtk6mvZGzkpdc?cluster=devnet

### Тестирование

- Отклонение нулевого депозита
- Успешный депозит 100 токенов
- Проверка выпуска share-токенов
- Проверка обновления балансов
- Проверка учёта позиции пользователя

Проверка депозита: 2 passing.

### Используемые технологии

Rust, Anchor Framework, SPL Token,
TypeScript, Solana Devnet.

### Следующий этап

Week 10 — CPI and Withdraw.

---

## Неделя 10 — CPI and Withdraw

### Цель

Реализовать вывод SPL-токенов из Liquidity Vault
путём сжигания share-токенов пользователя.

### Реализованные функции

- Инструкция withdraw(share_amount)
- Расчёт пропорционального количества токенов
- CPI Burn для сжигания share-токенов
- CPI Transfer для возврата токенов из Vault
- Подпись операции перевода через Vault PDA
- Обновление VaultState и UserPosition
- Проверка нулевого вывода
- Проверка недостаточного количества share-токенов

### Формула вывода

withdraw_amount =
  share_amount × vault_assets / total_share_supply

Расчёт выполняется в минимальных единицах токенов
с использованием u128 и проверок арифметических ошибок.

### Проверка Devnet

Начальное состояние:
- Баланс пользователя: 900 токенов
- Баланс Vault: 100 токенов
- Share-токены пользователя: 100

Операция:
- Сожжено 40 share-токенов
- Пользователю возвращено 40 токенов

Итоговое состояние:
- Баланс пользователя: 940 токенов
- Баланс Vault: 60 токенов
- Share-токены пользователя: 60
- Общий выпуск share-токенов: 60

### Транзакции

Обновление программы Week 10:

https://explorer.solana.com/tx/511i4ryjfHARpnXKDNShyBqvQa9mored3F6ieLhKQxRyp4CEX9qEf7Ygzfm97BFTnZ1U6SNAbf2dV1KLSdkEyzcc?cluster=devnet

Успешный Withdraw:

https://explorer.solana.com/tx/hYaG1PY32aAFRhqFtjiGJrRL6yUuUzBB1EfTeYFvUDpBmEkGtUqVNnJCUbRLMrN37D3nWZjjtc8rGyN936g7g3W?cluster=devnet

### Автоматическое тестирование

Файл: tests/week10_withdraw.ts

Успешно пройдены 3 теста:

1. Rejects zero withdrawal
2. Rejects insufficient shares
3. Withdraws 40 shares via CPI

Результат: 3 passing (4s).

### Ограничения текущей реализации

Вывод проверяется относительно учтённого
депозита пользователя. Передача share-токенов
между пользователями и полноценный учёт доходности
CLMM пока не реализованы.

Неделя 12 — Интеграция Swap через Raydium CLMM

Цель работы

Реализовать обмен SPL-токенов через Raydium CLMM из программы Liquidity Vault с использованием Cross-Program Invocation (CPI), подписи Program Derived Address (PDA) и ограничения slippage.

Реализованная функциональность

* Добавлен модуль programs/liquidity_vault/src/week12.rs.
* Реализована инструкция initialize_swap_token_vault для создания второго токен-хранилища.
* Реализована инструкция swap_via_raydium для обмена токенов через CPI к Raydium swap_v2.
* Добавлены проверки администратора, адресов токенов, пула, конфигурации и доступного баланса.
* Для подписания CPI используется Vault PDA через invoke_signed.
* Реализована защита через minimum_amount_out, ограничивающая проскальзывание.
* Созданы скрипты предварительной настройки и проверки обмена в scripts/.

Используемые токены и пул

Сеть: Solana Devnet

Liquidity Vault Program ID:
E5KN4Wa3tfyU1C1vQzAv4tEnGoNB9YmRSQNzKbzchLPL

Raydium CLMM Pool:
A5ggkzE49XxD7m63bHEBMvby6wFB8AYp2FnEPv5St489

Vault PDA для BAL-B:
FaAGnADqGuyuhPKevgczDhTz2nR4VnqqNatr1RxMNDDC

BAL-B mint:
54KjKJL8nqtjFpU1sf7XoFqEEqVYb5t2sjgGWB9MNYU5

BAL-A mint:
FehjRJt2G6z3Q5V3wtcd1J49JFe9cQxu936pQj5yFTB3

Проверка реального обмена

Для тестирования в новый Vault было переведено 20 BAL-B.

Выполнен реальный обмен через Raydium CPI:

Параметр	Значение
Направление	BAL-B → BAL-A
Входное количество	1 BAL-B
Ожидаемый выход	0,994887 BAL-A
Slippage	1%
Минимальный выход	0,984938 BAL-A
Фактически получено	0,994887 BAL-A
Результат	Успешно

Транзакция успешного CPI swap:

https://explorer.solana.com/tx/ztjudKnWqAvjS38RVP7wgTgaZsvWbvKtNctPBj8tHpyoZErKJBoY3hhbEvVmWZfkkLzo9Bg1kQvV13CctB74PaR?cluster=devnet

Проверка защиты от slippage

Дополнительно проведена отрицательная симуляция с завышенным минимальным выходом:

* Вход: 1 BAL-B.
* Требуемый минимум: 100 BAL-A.
* Расчётный выход при проверке: 0,985746 BAL-A.
* Получена ошибка Raydium 6018 — TooLittleOutputReceived.

Таким образом, Raydium отклонил обмен, когда рассчитанное количество выходных токенов оказалось меньше установленного минимума.

Отрицательный тест выполнялся только в режиме симуляции. Реальная транзакция не отправлялась.

Итоговые балансы Vault

Токен	До обмена	После обмена
BAL-B	20	19
BAL-A	0	0,994887

Итоговые балансы повторно считаны из Solana Devnet и подтверждены.

Результат

Интеграция Liquidity Vault с Raydium CLMM для обмена токенов успешно реализована и проверена в Devnet.

Подтверждены работа CPI, подпись Vault PDA, реальный обмен токенов и отклонение операции при нарушении ограничения slippage.

Следующий этап проекта — работа с CLMM-позициями в рамках 13-й недели.
Неделя 13 — Управление ликвидностью Raydium CLMM и ребалансировка

Цель работы

Реализовать управление позициями концентрированной ликвидности Raydium CLMM через собственную программу Liquidity Vault на Solana Devnet. Продемонстрировать открытие позиции, владение NFT через Vault PDA, сбор комиссий, вывод ликвидности, закрытие позиции и ребалансировку.

Реализованный функционал

* open_clmm_position — открытие CLMM-позиции с заданным диапазоном ticks и максимальными суммами токенов.
* decrease_clmm_liquidity — частичный или полный вывод ликвидности; при liquidity = 0 выполняется сбор накопленных комиссий.
* close_clmm_position — закрытие пустой позиции с погашением NFT.
* Поддержка разных NFT-позиций через проверку PDA, вычисляемого из NFT mint.
* Проверка полномочий администратора и принадлежности токенов Vault PDA.
* Временное разрешение на использование токенов при открытии позиции с последующим отзывом.
* Симуляция транзакций перед выполнением и защита вывода минимальными суммами токенов.

Используемая инфраструктура

* Сеть: Solana Devnet.
* Программа: E5KN4Wa3tfyU1C1vQzAv4tEnGoNB9YmRSQNzKbzchLPL.
* Raydium CLMM pool: A5ggkzE49XxD7m63bHEBMvby6wFB8AYp2FnEPv5St489.
* Vault PDA: FaAGnADqGuyuhPKevgczDhTz2nR4VnqqNatr1RxMNDDC.
* Токены: BAL-B и BAL-A.

Первая CLMM-позиция

Диапазон ticks: от −1060 до 950.

Ликвидность: 9 799 373.

Внесено:

* BAL-B: 0,500000.
* BAL-A: 0,460595.

Проведён сбор комиссий через Raydium CPI. Начисленные комиссии составили 0 токенов.

В результате полного вывода возвращено:

* BAL-B: 0,499999.
* BAL-A: 0,460594.

После вывода позиция закрыта, а NFT погашен.

Ребалансировка

Для демонстрации ребалансировки создана вторая CLMM-позиция с новым NFT, принадлежащим Vault PDA.

Новый диапазон ticks: от −900 до 1100.

Ликвидность: 5 000 000.

Внесено:

* BAL-B: 0,290744.
* BAL-A: 0,196927.

Сбор комиссий успешно выполнен через decrease_clmm_liquidity с нулевой ликвидностью. Начисленные комиссии составили 0 токенов.

Полный вывод выполнен с защитой минимальных сумм (буфер 1%).

Возвращено:

* BAL-B: 0,290743.
* BAL-A: 0,196926.

Вторая позиция успешно закрыта. NFT погашен.

Итоговые балансы Vault

После завершения обоих циклов:

Токен	Баланс
BAL-B	18,999998
BAL-A	0,994885

Разница в одну минимальную единицу каждого токена при каждом цикле связана с округлением расчётов CLMM.

Подтверждение транзакций

* Открытие первой позиции: Solana Explorer
* Вывод первой позиции: Solana Explorer
* Закрытие первой позиции: Solana Explorer
* Открытие новой позиции: Solana Explorer
* Сбор комиссий второй позиции: Solana Explorer
* Вывод второй позиции: Solana Explorer
* Закрытие второй позиции: Solana Explorer

Результат

Разработан и протестирован полный цикл управления концентрированной ликвидностью через Vault PDA. Подтверждена возможность изменять диапазон размещения ликвидности, используя новый NFT, и безопасно возвращать токены в хранилище Vault.

Все реальные операции выполнялись в Solana Devnet. Решение является учебным прототипом, не предназначенным для использования с реальными средствами без дополнительного аудита безопасности.