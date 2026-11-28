use anchor_lang::prelude::*;
use anchor_spl::token::{self, Burn, Mint, MintTo, Token, TokenAccount, Transfer};

mod week12;
mod week13;
mod week13_management;

pub use week13_management::{
    CloseClmmPosition, ManageClmmPosition, __client_accounts_close_clmm_position,
    __client_accounts_manage_clmm_position,
};

pub use week12::{
    InitializeSwapTokenVault, SwapViaRaydium, __client_accounts_initialize_swap_token_vault,
    __client_accounts_swap_via_raydium,
};
pub use week13::{OpenClmmPosition, __client_accounts_open_clmm_position};

declare_id!("E5KN4Wa3tfyU1C1vQzAv4tEnGoNB9YmRSQNzKbzchLPL");

#[program]
pub mod liquidity_vault {
    use super::*;

    // WEEK 8: Initialize Vault.
    pub fn initialize_vault(ctx: Context<InitializeVault>) -> Result<()> {
        let vault = &mut ctx.accounts.vault;

        vault.admin = ctx.accounts.admin.key();
        vault.deposit_mint = ctx.accounts.deposit_mint.key();
        vault.share_mint = ctx.accounts.share_mint.key();
        vault.token_vault = ctx.accounts.token_vault.key();
        vault.total_deposits = 0;
        vault.total_shares = 0;
        vault.bump = ctx.bumps.vault;

        msg!("Liquidity Vault initialized");
        msg!("Vault: {}", vault.key());

        Ok(())
    }

    // WEEK 8: Create a user position.
    pub fn open_user_position(ctx: Context<OpenUserPosition>) -> Result<()> {
        let position = &mut ctx.accounts.user_position;

        position.owner = ctx.accounts.user.key();
        position.vault = ctx.accounts.vault.key();
        position.deposited_amount = 0;
        position.bump = ctx.bumps.user_position;

        msg!("User position created");
        msg!("Owner: {}", position.owner);

        Ok(())
    }

    // WEEK 9: Deposit SPL tokens and mint shares.
    pub fn deposit(ctx: Context<Deposit>, amount: u64) -> Result<()> {
        require!(amount > 0, VaultError::ZeroAmount);

        let vault_assets = ctx.accounts.token_vault.amount;
        let share_supply = ctx.accounts.share_mint.supply;

        let shares = if share_supply == 0 {
            require!(vault_assets == 0, VaultError::InvalidVaultState);
            amount
        } else {
            require!(vault_assets > 0, VaultError::InvalidVaultState);

            let calculated = (amount as u128)
                .checked_mul(share_supply as u128)
                .ok_or(VaultError::MathOverflow)?
                .checked_div(vault_assets as u128)
                .ok_or(VaultError::MathOverflow)?;

            u64::try_from(calculated).map_err(|_| VaultError::MathOverflow)?
        };

        require!(shares > 0, VaultError::ZeroShares);

        // CPI: User transfers tokens into the vault.
        let transfer_accounts = Transfer {
            from: ctx.accounts.user_token_account.to_account_info(),
            to: ctx.accounts.token_vault.to_account_info(),
            authority: ctx.accounts.user.to_account_info(),
        };

        token::transfer(
            CpiContext::new(ctx.accounts.token_program.key(), transfer_accounts),
            amount,
        )?;

        // CPI: Vault PDA signs the mint instruction.
        let deposit_mint_key = ctx.accounts.deposit_mint.key();
        let vault_bump = [ctx.accounts.vault.bump];

        let signer_seeds: &[&[u8]] = &[b"vault", deposit_mint_key.as_ref(), &vault_bump];

        let mint_accounts = MintTo {
            mint: ctx.accounts.share_mint.to_account_info(),
            to: ctx.accounts.user_share_account.to_account_info(),
            authority: ctx.accounts.vault.to_account_info(),
        };

        token::mint_to(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.key(),
                mint_accounts,
                &[signer_seeds],
            ),
            shares,
        )?;

        let vault = &mut ctx.accounts.vault;

        vault.total_deposits = vault
            .total_deposits
            .checked_add(amount)
            .ok_or(VaultError::MathOverflow)?;

        vault.total_shares = vault
            .total_shares
            .checked_add(shares)
            .ok_or(VaultError::MathOverflow)?;

        let position = &mut ctx.accounts.user_position;

        position.deposited_amount = position
            .deposited_amount
            .checked_add(amount)
            .ok_or(VaultError::MathOverflow)?;

        msg!("Deposit successful");
        msg!("Deposited base units: {}", amount);
        msg!("Shares minted base units: {}", shares);

        Ok(())
    }

    // WEEK 10: Burn shares and withdraw SPL tokens.
    pub fn withdraw(ctx: Context<Withdraw>, share_amount: u64) -> Result<()> {
        require!(share_amount > 0, VaultError::ZeroAmount);

        let total_shares = ctx.accounts.share_mint.supply;
        let total_assets = ctx.accounts.token_vault.amount;

        require!(
            total_shares > 0 && total_assets > 0,
            VaultError::InvalidVaultState
        );

        require!(
            ctx.accounts.user_share_account.amount >= share_amount,
            VaultError::InsufficientShares
        );

        // User receives a proportional share of vault assets.
        let calculated = (share_amount as u128)
            .checked_mul(total_assets as u128)
            .ok_or(VaultError::MathOverflow)?
            .checked_div(total_shares as u128)
            .ok_or(VaultError::MathOverflow)?;

        let amount = u64::try_from(calculated).map_err(|_| VaultError::MathOverflow)?;

        require!(amount > 0, VaultError::ZeroWithdrawal);

        // Week 10 accounting uses deposited_amount.
        // Transferred share tokens are not supported yet.
        require!(
            ctx.accounts.user_position.deposited_amount >= amount,
            VaultError::InsufficientPositionBalance
        );

        require!(
            ctx.accounts.vault.total_deposits >= amount,
            VaultError::InvalidVaultState
        );

        require!(
            ctx.accounts.vault.total_shares >= share_amount,
            VaultError::InvalidVaultState
        );

        // CPI 1: Burn user's share tokens.
        // The user signs this operation.
        let burn_accounts = Burn {
            mint: ctx.accounts.share_mint.to_account_info(),
            from: ctx.accounts.user_share_account.to_account_info(),
            authority: ctx.accounts.user.to_account_info(),
        };

        token::burn(
            CpiContext::new(ctx.accounts.token_program.key(), burn_accounts),
            share_amount,
        )?;

        // CPI 2: Transfer tokens out of the vault.
        // The Vault PDA signs using seeds and bump.
        let deposit_mint_key = ctx.accounts.deposit_mint.key();
        let vault_bump = [ctx.accounts.vault.bump];

        let signer_seeds: &[&[u8]] = &[b"vault", deposit_mint_key.as_ref(), &vault_bump];

        let transfer_accounts = Transfer {
            from: ctx.accounts.token_vault.to_account_info(),
            to: ctx.accounts.user_token_account.to_account_info(),
            authority: ctx.accounts.vault.to_account_info(),
        };

        token::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.key(),
                transfer_accounts,
                &[signer_seeds],
            ),
            amount,
        )?;

        // Update accounting after successful CPIs.
        let vault = &mut ctx.accounts.vault;

        vault.total_deposits = vault
            .total_deposits
            .checked_sub(amount)
            .ok_or(VaultError::MathOverflow)?;

        vault.total_shares = vault
            .total_shares
            .checked_sub(share_amount)
            .ok_or(VaultError::MathOverflow)?;

        let position = &mut ctx.accounts.user_position;

        position.deposited_amount = position
            .deposited_amount
            .checked_sub(amount)
            .ok_or(VaultError::MathOverflow)?;

        msg!("Withdrawal successful");
        msg!("Shares burned: {}", share_amount);
        msg!("Tokens returned: {}", amount);

        Ok(())
    }

    // WEEK 12: Initialize secondary token storage.
    pub fn initialize_swap_token_vault(ctx: Context<InitializeSwapTokenVault>) -> Result<()> {
        week12::initialize_swap_token_vault(ctx)
    }

    // WEEK 12: Swap through Raydium CLMM CPI.
    pub fn swap_via_raydium<'info>(
        ctx: Context<'info, SwapViaRaydium<'info>>,
        amount_in: u64,
        minimum_amount_out: u64,
    ) -> Result<()> {
        week12::swap_via_raydium(ctx, amount_in, minimum_amount_out)
    }

    // WEEK 13: Open a Raydium CLMM position.
    pub fn open_clmm_position<'info>(
        ctx: Context<'info, OpenClmmPosition<'info>>,
        tick_lower_index: i32,
        tick_upper_index: i32,
        tick_array_lower_start_index: i32,
        tick_array_upper_start_index: i32,
        liquidity: u128,
        amount_0_max: u64,
        amount_1_max: u64,
    ) -> Result<()> {
        week13::open_clmm_position(
            ctx,
            tick_lower_index,
            tick_upper_index,
            tick_array_lower_start_index,
            tick_array_upper_start_index,
            liquidity,
            amount_0_max,
            amount_1_max,
        )
    }

    // WEEK 13: Collect fees and decrease liquidity.
    pub fn decrease_clmm_liquidity<'info>(
        ctx: Context<'info, ManageClmmPosition<'info>>,
        liquidity: u128,
        amount_0_min: u64,
        amount_1_min: u64,
    ) -> Result<()> {
        week13_management::decrease_clmm_liquidity(ctx, liquidity, amount_0_min, amount_1_min)
    }

    // WEEK 13: Close an empty CLMM position.
    pub fn close_clmm_position<'info>(ctx: Context<'info, CloseClmmPosition<'info>>) -> Result<()> {
        week13_management::close_clmm_position(ctx)
    }
}

// ========================================
// WEEK 8: INITIALIZATION ACCOUNTS
// ========================================

#[derive(Accounts)]
pub struct InitializeVault<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    pub deposit_mint: Account<'info, Mint>,

    #[account(
        init,
        payer = admin,
        space = 8 + VaultState::INIT_SPACE,
        seeds = [
            b"vault",
            deposit_mint.key().as_ref()
        ],
        bump
    )]
    pub vault: Account<'info, VaultState>,

    #[account(
        init,
        payer = admin,
        mint::decimals = deposit_mint.decimals,
        mint::authority = vault,
        mint::freeze_authority = vault,
        seeds = [
            b"share_mint",
            vault.key().as_ref()
        ],
        bump
    )]
    pub share_mint: Account<'info, Mint>,

    #[account(
        init,
        payer = admin,
        token::mint = deposit_mint,
        token::authority = vault,
        seeds = [
            b"token_vault",
            vault.key().as_ref()
        ],
        bump
    )]
    pub token_vault: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
    pub rent: Sysvar<'info, Rent>,
}

#[derive(Accounts)]
pub struct OpenUserPosition<'info> {
    #[account(mut)]
    pub user: Signer<'info>,

    #[account(
        seeds = [
            b"vault",
            vault.deposit_mint.as_ref()
        ],
        bump = vault.bump
    )]
    pub vault: Account<'info, VaultState>,

    #[account(
        init,
        payer = user,
        space = 8 + UserPosition::INIT_SPACE,
        seeds = [
            b"position",
            vault.key().as_ref(),
            user.key().as_ref()
        ],
        bump
    )]
    pub user_position: Account<'info, UserPosition>,

    pub system_program: Program<'info, System>,
}

// ========================================
// WEEK 9: DEPOSIT ACCOUNTS
// ========================================

#[derive(Accounts)]
pub struct Deposit<'info> {
    #[account(mut)]
    pub user: Signer<'info>,

    pub deposit_mint: Account<'info, Mint>,

    #[account(
        mut,
        seeds = [
            b"vault",
            deposit_mint.key().as_ref()
        ],
        bump = vault.bump,
        constraint = vault.deposit_mint == deposit_mint.key(),
        constraint = vault.share_mint == share_mint.key(),
        constraint = vault.token_vault == token_vault.key()
    )]
    pub vault: Account<'info, VaultState>,

    #[account(
        mut,
        seeds = [
            b"position",
            vault.key().as_ref(),
            user.key().as_ref()
        ],
        bump = user_position.bump,
        constraint = user_position.owner == user.key(),
        constraint = user_position.vault == vault.key()
    )]
    pub user_position: Account<'info, UserPosition>,

    #[account(
        mut,
        token::mint = deposit_mint,
        token::authority = user
    )]
    pub user_token_account: Account<'info, TokenAccount>,

    #[account(
        mut,
        seeds = [
            b"token_vault",
            vault.key().as_ref()
        ],
        bump,
        token::mint = deposit_mint,
        token::authority = vault
    )]
    pub token_vault: Account<'info, TokenAccount>,

    #[account(
        mut,
        seeds = [
            b"share_mint",
            vault.key().as_ref()
        ],
        bump,
        mint::authority = vault,
        mint::decimals = deposit_mint.decimals
    )]
    pub share_mint: Account<'info, Mint>,

    #[account(
        mut,
        token::mint = share_mint,
        token::authority = user
    )]
    pub user_share_account: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
}

// ========================================
// WEEK 10: WITHDRAW ACCOUNTS
// ========================================

#[derive(Accounts)]
pub struct Withdraw<'info> {
    #[account(mut)]
    pub user: Signer<'info>,

    pub deposit_mint: Account<'info, Mint>,

    #[account(
        mut,
        seeds = [
            b"vault",
            deposit_mint.key().as_ref()
        ],
        bump = vault.bump,
        constraint = vault.deposit_mint == deposit_mint.key(),
        constraint = vault.share_mint == share_mint.key(),
        constraint = vault.token_vault == token_vault.key()
    )]
    pub vault: Account<'info, VaultState>,

    #[account(
        mut,
        seeds = [
            b"position",
            vault.key().as_ref(),
            user.key().as_ref()
        ],
        bump = user_position.bump,
        constraint = user_position.owner == user.key(),
        constraint = user_position.vault == vault.key()
    )]
    pub user_position: Account<'info, UserPosition>,

    #[account(
        mut,
        token::mint = deposit_mint,
        token::authority = user
    )]
    pub user_token_account: Account<'info, TokenAccount>,

    #[account(
        mut,
        seeds = [
            b"token_vault",
            vault.key().as_ref()
        ],
        bump,
        token::mint = deposit_mint,
        token::authority = vault
    )]
    pub token_vault: Account<'info, TokenAccount>,

    #[account(
        mut,
        seeds = [
            b"share_mint",
            vault.key().as_ref()
        ],
        bump,
        mint::authority = vault
    )]
    pub share_mint: Account<'info, Mint>,

    #[account(
        mut,
        token::mint = share_mint,
        token::authority = user
    )]
    pub user_share_account: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
}

// ========================================
// ON-CHAIN STATE - SAME AS WEEK 9
// ========================================

#[account]
#[derive(InitSpace)]
pub struct VaultState {
    pub admin: Pubkey,
    pub deposit_mint: Pubkey,
    pub share_mint: Pubkey,
    pub token_vault: Pubkey,
    pub total_deposits: u64,
    pub total_shares: u64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct UserPosition {
    pub owner: Pubkey,
    pub vault: Pubkey,
    pub deposited_amount: u64,
    pub bump: u8,
}

// ========================================
// ERRORS
// ========================================

#[error_code]
pub enum VaultError {
    #[msg("Deposit amount must be greater than zero")]
    ZeroAmount,

    #[msg("Arithmetic overflow")]
    MathOverflow,

    #[msg("Deposit would mint zero shares")]
    ZeroShares,

    #[msg("Vault accounting is in an invalid state")]
    InvalidVaultState,

    #[msg("Insufficient share token balance")]
    InsufficientShares,

    #[msg("Withdrawal would return zero tokens")]
    ZeroWithdrawal,

    #[msg("Insufficient balance in user position")]
    InsufficientPositionBalance,

    #[msg("Only vault admin can perform this action")]
    Unauthorized,

    #[msg("Invalid mint for this CLMM pool")]
    InvalidMint,

    #[msg("Invalid Raydium CLMM pool account")]
    InvalidPool,

    #[msg("Invalid account or program configuration")]
    InvalidConfiguration,

    #[msg("Swap amount must be greater than zero")]
    InvalidAmount,

    #[msg("Minimum output must be greater than zero")]
    InvalidThreshold,

    #[msg("Vault has outstanding user deposits or shares")]
    ActiveDeposits,

    #[msg("Vault input token balance is insufficient")]
    InsufficientBalance,

    #[msg("Raydium tick arrays are required")]
    MissingTickArrays,

    #[msg("Unexpected signer among remaining accounts")]
    InvalidRemainingAccount,
}
