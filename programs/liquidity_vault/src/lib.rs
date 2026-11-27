use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};

declare_id!("E5KN4Wa3tfyU1C1vQzAv4tEnGoNB9YmRSQNzKbzchLPL");

#[program]
pub mod liquidity_vault {
    use super::*;

    // Week 8: create the vault and its accounts.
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
        msg!("Admin: {}", vault.admin);
        msg!("Deposit mint: {}", vault.deposit_mint);
        msg!("Share mint: {}", vault.share_mint);
        msg!("Token vault: {}", vault.token_vault);

        Ok(())
    }

    // Week 8: create a user's position PDA.
    pub fn open_user_position(ctx: Context<OpenUserPosition>) -> Result<()> {
        let position = &mut ctx.accounts.user_position;

        position.owner = ctx.accounts.user.key();
        position.vault = ctx.accounts.vault.key();
        position.deposited_amount = 0;
        position.bump = ctx.bumps.user_position;

        msg!("User position created");
        msg!("Owner: {}", position.owner);
        msg!("Vault: {}", position.vault);

        Ok(())
    }
}

#[derive(Accounts)]
pub struct InitializeVault<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    // Existing SPL token that the vault accepts.
    pub deposit_mint: Account<'info, Mint>,

    // Vault settings are stored in a PDA.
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

    // Only the vault PDA controls share issuance.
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

    // Deposit tokens will be stored here.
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

// Persistent vault configuration.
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

// Persistent per-user accounting.
#[account]
#[derive(InitSpace)]
pub struct UserPosition {
    pub owner: Pubkey,
    pub vault: Pubkey,
    pub deposited_amount: u64,
    pub bump: u8,
}
