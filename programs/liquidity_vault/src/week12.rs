use anchor_lang::prelude::*;
use anchor_lang::solana_program::{
    instruction::{AccountMeta, Instruction},
    program::invoke_signed,
};
use anchor_spl::token::{Mint, Token, TokenAccount};
use std::str::FromStr;

use crate::{VaultError, VaultState};

// Raydium CLMM on Solana Devnet.
const RAYDIUM_PROGRAM: &str = "DRayAUgENGQBKVaX8owNhgzkEDyoHTGVEGHVJT1E9pfH";

const POOL_ID: &str = "A5ggkzE49XxD7m63bHEBMvby6wFB8AYp2FnEPv5St489";

const CONFIG_ID: &str = "FZdkW5jiYsjTnCVqFqPrxrQisQkCYrohd7ArZhoKnM8q";

// The existing CLMM pool orders BAL-B before BAL-A.
const BAL_B_MINT: &str = "54KjKJL8nqtjFpU1sf7XoFqEEqVYb5t2sjgGWB9MNYU5";

const BAL_A_MINT: &str = "FehjRJt2G6z3Q5V3wtcd1J49JFe9cQxu936pQj5yFTB3";

const POOL_VAULT_A: &str = "2eJ6ZbPuzquteuCV77WvPcPmyDhF9a1s6KxE9CfETjhB";

const POOL_VAULT_B: &str = "C4ojSG1CFeHAXrD6xNWPK4XvKz7zWFCE9p4xVnzprecy";

const OBSERVATION_ID: &str = "FGwc5js3NipGp44UGH6CUMZQjacwNKxkbCzCXcoPgTZ5";

const TOKEN_2022_ID: &str = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

const MEMO_ID: &str = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";

fn expected_key(value: &str) -> Result<Pubkey> {
    Pubkey::from_str(value).map_err(|_| error!(VaultError::InvalidConfiguration))
}

pub fn initialize_swap_token_vault(ctx: Context<InitializeSwapTokenVault>) -> Result<()> {
    msg!("Week 12: secondary token vault initialized");
    msg!("Vault PDA: {}", ctx.accounts.vault.key());
    msg!("BAL-A storage: {}", ctx.accounts.swap_token_vault.key());
    Ok(())
}

#[derive(Accounts)]
pub struct InitializeSwapTokenVault<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    #[account(
        constraint = input_mint.key() ==
            expected_key(BAL_B_MINT)?
            @ VaultError::InvalidMint
    )]
    pub input_mint: Account<'info, Mint>,

    #[account(
        constraint = output_mint.key() ==
            expected_key(BAL_A_MINT)?
            @ VaultError::InvalidMint
    )]
    pub output_mint: Account<'info, Mint>,

    #[account(
        seeds = [b"vault", input_mint.key().as_ref()],
        bump = vault.bump,
        constraint = vault.admin == admin.key()
            @ VaultError::Unauthorized,
        constraint = vault.deposit_mint == input_mint.key()
            @ VaultError::InvalidMint
    )]
    pub vault: Account<'info, VaultState>,

    #[account(
        init,
        payer = admin,
        seeds = [
            b"swap_token_vault",
            vault.key().as_ref()
        ],
        bump,
        token::mint = output_mint,
        token::authority = vault
    )]
    pub swap_token_vault: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn swap_via_raydium<'info>(
    ctx: Context<'info, SwapViaRaydium<'info>>,
    amount_in: u64,
    minimum_amount_out: u64,
) -> Result<()> {
    require!(amount_in > 0, VaultError::InvalidAmount);
    require!(minimum_amount_out > 0, VaultError::InvalidThreshold);

    let accounts = &ctx.accounts;

    // Educational safety: no outstanding user shares.
    require!(
        accounts.vault.total_shares == 0 && accounts.vault.total_deposits == 0,
        VaultError::ActiveDeposits
    );

    require!(
        accounts.token_vault.amount >= amount_in,
        VaultError::InsufficientBalance
    );

    require_keys_eq!(
        accounts.clmm_program.key(),
        expected_key(RAYDIUM_PROGRAM)?,
        VaultError::InvalidConfiguration
    );

    require_keys_eq!(
        accounts.pool_state.key(),
        expected_key(POOL_ID)?,
        VaultError::InvalidPool
    );

    require_keys_eq!(
        accounts.amm_config.key(),
        expected_key(CONFIG_ID)?,
        VaultError::InvalidPool
    );

    require_keys_eq!(
        accounts.input_vault.key(),
        expected_key(POOL_VAULT_A)?,
        VaultError::InvalidPool
    );

    require_keys_eq!(
        accounts.output_vault.key(),
        expected_key(POOL_VAULT_B)?,
        VaultError::InvalidPool
    );

    require_keys_eq!(
        accounts.observation_state.key(),
        expected_key(OBSERVATION_ID)?,
        VaultError::InvalidPool
    );

    require_keys_eq!(
        accounts.token_program_2022.key(),
        expected_key(TOKEN_2022_ID)?,
        VaultError::InvalidConfiguration
    );

    require_keys_eq!(
        accounts.memo_program.key(),
        expected_key(MEMO_ID)?,
        VaultError::InvalidConfiguration
    );

    require!(
        !ctx.remaining_accounts.is_empty(),
        VaultError::MissingTickArrays
    );

    // Anchor discriminator: global:swap_v2
    let mut data = vec![0x2b, 0x04, 0xed, 0x0b, 0x1a, 0xc9, 0x1e, 0x62];

    // Exact-input swap.
    data.extend_from_slice(&amount_in.to_le_bytes());
    data.extend_from_slice(&minimum_amount_out.to_le_bytes());

    // 0 lets the CLMM program use its default
    // price bound for the swap direction.
    data.extend_from_slice(&0u128.to_le_bytes());

    // is_base_input = true
    data.push(1);

    let mut metas = vec![
        AccountMeta::new_readonly(accounts.vault.key(), true),
        AccountMeta::new_readonly(accounts.amm_config.key(), false),
        AccountMeta::new(accounts.pool_state.key(), false),
        AccountMeta::new(accounts.token_vault.key(), false),
        AccountMeta::new(accounts.swap_token_vault.key(), false),
        AccountMeta::new(accounts.input_vault.key(), false),
        AccountMeta::new(accounts.output_vault.key(), false),
        AccountMeta::new(accounts.observation_state.key(), false),
        AccountMeta::new_readonly(accounts.token_program.key(), false),
        AccountMeta::new_readonly(accounts.token_program_2022.key(), false),
        AccountMeta::new_readonly(accounts.memo_program.key(), false),
        AccountMeta::new_readonly(accounts.input_mint.key(), false),
        AccountMeta::new_readonly(accounts.output_mint.key(), false),
    ];

    let mut infos = vec![
        accounts.vault.to_account_info(),
        accounts.amm_config.to_account_info(),
        accounts.pool_state.to_account_info(),
        accounts.token_vault.to_account_info(),
        accounts.swap_token_vault.to_account_info(),
        accounts.input_vault.to_account_info(),
        accounts.output_vault.to_account_info(),
        accounts.observation_state.to_account_info(),
        accounts.token_program.to_account_info(),
        accounts.token_program_2022.to_account_info(),
        accounts.memo_program.to_account_info(),
        accounts.input_mint.to_account_info(),
        accounts.output_mint.to_account_info(),
    ];

    // Raydium consumes tick arrays as remaining accounts.
    for extra in ctx.remaining_accounts.iter() {
        require!(!extra.is_signer, VaultError::InvalidRemainingAccount);

        let meta = if extra.is_writable {
            AccountMeta::new(*extra.key, false)
        } else {
            AccountMeta::new_readonly(*extra.key, false)
        };

        metas.push(meta);
        infos.push(extra.clone());
    }

    let ix = Instruction {
        program_id: accounts.clmm_program.key(),
        accounts: metas,
        data,
    };

    infos.push(accounts.clmm_program.to_account_info());

    let mint_key = accounts.input_mint.key();
    let bump = [accounts.vault.bump];

    let signer_seeds: &[&[u8]] = &[b"vault", mint_key.as_ref(), &bump];

    msg!("Week 12: calling Raydium swap_v2");
    msg!("Input amount: {}", amount_in);
    msg!("Minimum output: {}", minimum_amount_out);

    invoke_signed(&ix, &infos, &[signer_seeds])?;

    msg!("Week 12: Raydium CPI swap successful");

    Ok(())
}

#[derive(Accounts)]
pub struct SwapViaRaydium<'info> {
    pub admin: Signer<'info>,

    #[account(
        constraint = input_mint.key() ==
            expected_key(BAL_B_MINT)?
            @ VaultError::InvalidMint
    )]
    pub input_mint: Account<'info, Mint>,

    #[account(
        constraint = output_mint.key() ==
            expected_key(BAL_A_MINT)?
            @ VaultError::InvalidMint
    )]
    pub output_mint: Account<'info, Mint>,

    #[account(
        seeds = [b"vault", input_mint.key().as_ref()],
        bump = vault.bump,
        constraint = vault.admin == admin.key()
            @ VaultError::Unauthorized,
        constraint = vault.deposit_mint == input_mint.key()
            @ VaultError::InvalidMint
    )]
    pub vault: Account<'info, VaultState>,

    #[account(
        mut,
        seeds = [b"token_vault", vault.key().as_ref()],
        bump,
        constraint = vault.token_vault == token_vault.key()
            @ VaultError::InvalidConfiguration,
        token::mint = input_mint,
        token::authority = vault
    )]
    pub token_vault: Account<'info, TokenAccount>,

    #[account(
        mut,
        seeds = [
            b"swap_token_vault",
            vault.key().as_ref()
        ],
        bump,
        token::mint = output_mint,
        token::authority = vault
    )]
    pub swap_token_vault: Account<'info, TokenAccount>,

    /// CHECK: Verified against the fixed Devnet program ID.
    #[account(executable)]
    pub clmm_program: UncheckedAccount<'info>,

    /// CHECK: Validated against the pool's fixed config ID.
    pub amm_config: UncheckedAccount<'info>,

    /// CHECK: Validated against the fixed pool ID.
    #[account(mut)]
    pub pool_state: UncheckedAccount<'info>,

    /// CHECK: Validated against fixed CLMM vault address.
    #[account(mut)]
    pub input_vault: UncheckedAccount<'info>,

    /// CHECK: Validated against fixed CLMM vault address.
    #[account(mut)]
    pub output_vault: UncheckedAccount<'info>,

    /// CHECK: Validated against fixed observation address.
    #[account(mut)]
    pub observation_state: UncheckedAccount<'info>,

    pub token_program: Program<'info, Token>,

    /// CHECK: Verified against Token-2022 program ID.
    pub token_program_2022: UncheckedAccount<'info>,

    /// CHECK: Verified against Memo program ID.
    pub memo_program: UncheckedAccount<'info>,
}
