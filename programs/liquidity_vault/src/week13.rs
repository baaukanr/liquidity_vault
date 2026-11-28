use anchor_lang::prelude::*;
use anchor_lang::solana_program::{
    instruction::{AccountMeta, Instruction},
    program::invoke_signed,
};
use anchor_spl::token::{self, Approve, Mint, Revoke, Token, TokenAccount};
use std::str::FromStr;

use crate::{VaultError, VaultState};

const RAYDIUM_PROGRAM: &str = "DRayAUgENGQBKVaX8owNhgzkEDyoHTGVEGHVJT1E9pfH";

const POOL_ID: &str = "A5ggkzE49XxD7m63bHEBMvby6wFB8AYp2FnEPv5St489";

const BAL_B_MINT: &str = "54KjKJL8nqtjFpU1sf7XoFqEEqVYb5t2sjgGWB9MNYU5";

const BAL_A_MINT: &str = "FehjRJt2G6z3Q5V3wtcd1J49JFe9cQxu936pQj5yFTB3";

const POOL_VAULT_A: &str = "2eJ6ZbPuzquteuCV77WvPcPmyDhF9a1s6KxE9CfETjhB";

const POOL_VAULT_B: &str = "C4ojSG1CFeHAXrD6xNWPK4XvKz7zWFCE9p4xVnzprecy";

const TOKEN_2022_PROGRAM: &str = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

const METADATA_PROGRAM: &str = "metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s";

fn address(value: &str) -> Result<Pubkey> {
    Pubkey::from_str(value).map_err(|_| error!(VaultError::InvalidConfiguration))
}

fn extra_info<'info>(remaining: &[AccountInfo<'info>], index: usize) -> Result<AccountInfo<'info>> {
    remaining
        .get(index)
        .cloned()
        .ok_or_else(|| error!(VaultError::InvalidRemainingAccount))
}

fn add_extra<'info>(
    remaining: &[AccountInfo<'info>],
    index: usize,
    writable: bool,
    signer: bool,
    metas: &mut Vec<AccountMeta>,
    infos: &mut Vec<AccountInfo<'info>>,
) -> Result<()> {
    let info = extra_info(remaining, index)?;

    if signer {
        require!(info.is_signer, VaultError::InvalidRemainingAccount);
    } else {
        require!(!info.is_signer, VaultError::InvalidRemainingAccount);
    }

    if writable {
        require!(info.is_writable, VaultError::InvalidRemainingAccount);
        metas.push(AccountMeta::new(*info.key, signer));
    } else {
        metas.push(AccountMeta::new_readonly(*info.key, signer));
    }

    infos.push(info);
    Ok(())
}

#[derive(Accounts)]
pub struct OpenClmmPosition<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    #[account(
        constraint = input_mint.key() == address(BAL_B_MINT)?
            @ VaultError::InvalidMint
    )]
    pub input_mint: Account<'info, Mint>,

    #[account(
        constraint = output_mint.key() == address(BAL_A_MINT)?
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
        seeds = [b"swap_token_vault", vault.key().as_ref()],
        bump,
        token::mint = output_mint,
        token::authority = vault
    )]
    pub swap_token_vault: Account<'info, TokenAccount>,

    /// CHECK: Verified against Raydium Devnet program ID.
    #[account(executable)]
    pub clmm_program: UncheckedAccount<'info>,

    /// CHECK: Verified against the existing Raydium pool.
    #[account(mut)]
    pub pool_state: UncheckedAccount<'info>,

    pub token_program: Program<'info, Token>,

    /// CHECK: Verified against Token-2022 program ID.
    #[account(executable)]
    pub token_program_2022: UncheckedAccount<'info>,
}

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
    let accounts = &ctx.accounts;

    // Educational safeguard: do not manage funds
    // while users have outstanding shares.
    require!(
        accounts.vault.total_shares == 0 && accounts.vault.total_deposits == 0,
        VaultError::ActiveDeposits
    );

    require!(
        tick_lower_index < tick_upper_index,
        VaultError::InvalidAmount
    );

    require!(liquidity > 0, VaultError::InvalidAmount);

    require!(
        amount_0_max > 0 && amount_1_max > 0,
        VaultError::InvalidAmount
    );

    require!(
        accounts.token_vault.amount >= amount_0_max,
        VaultError::InsufficientBalance
    );

    require!(
        accounts.swap_token_vault.amount >= amount_1_max,
        VaultError::InsufficientBalance
    );

    require_keys_eq!(
        accounts.clmm_program.key(),
        address(RAYDIUM_PROGRAM)?,
        VaultError::InvalidConfiguration
    );

    require_keys_eq!(
        accounts.pool_state.key(),
        address(POOL_ID)?,
        VaultError::InvalidPool
    );

    require_keys_eq!(
        accounts.token_program_2022.key(),
        address(TOKEN_2022_PROGRAM)?,
        VaultError::InvalidConfiguration
    );

    // Expected remaining accounts, in Raydium order:
    //
    //  0  position_nft_mint (external signer)
    //  1  position_nft_account
    //  2  metadata_account
    //  3  protocol_position
    //  4  tick_array_lower
    //  5  tick_array_upper
    //  6  personal_position
    //  7  pool_token_vault_0
    //  8  pool_token_vault_1
    //  9  rent
    // 10  system_program
    // 11  associated_token_program
    // 12  metadata_program
    // 13  optional bitmap extension

    require!(
        ctx.remaining_accounts.len() == 13 || ctx.remaining_accounts.len() == 14,
        VaultError::InvalidRemainingAccount
    );

    let extras = ctx.remaining_accounts;

    require_keys_eq!(
        *extras[7].key,
        address(POOL_VAULT_A)?,
        VaultError::InvalidPool
    );

    require_keys_eq!(
        *extras[8].key,
        address(POOL_VAULT_B)?,
        VaultError::InvalidPool
    );

    require_keys_eq!(
        *extras[12].key,
        address(METADATA_PROGRAM)?,
        VaultError::InvalidConfiguration
    );

    require_keys_eq!(
        *extras[9].key,
        anchor_lang::prelude::rent::ID,
        VaultError::InvalidConfiguration
    );

    require_keys_eq!(
        *extras[10].key,
        anchor_lang::solana_program::system_program::ID,
        VaultError::InvalidConfiguration
    );

    require_keys_eq!(
        *extras[11].key,
        anchor_spl::associated_token::ID,
        VaultError::InvalidConfiguration
    );

    require!(
        extras[11].executable && extras[12].executable,
        VaultError::InvalidConfiguration
    );

    // Raydium open_position_v2 instruction discriminator.
    // SHA-256("global:open_position_v2")[0..8]
    let mut data = vec![0x4d, 0xb8, 0x4a, 0xd6, 0x70, 0x56, 0xf1, 0xc7];

    data.extend_from_slice(&tick_lower_index.to_le_bytes());
    data.extend_from_slice(&tick_upper_index.to_le_bytes());
    data.extend_from_slice(&tick_array_lower_start_index.to_le_bytes());
    data.extend_from_slice(&tick_array_upper_start_index.to_le_bytes());
    data.extend_from_slice(&liquidity.to_le_bytes());
    data.extend_from_slice(&amount_0_max.to_le_bytes());
    data.extend_from_slice(&amount_1_max.to_le_bytes());

    // with_metadata = true
    data.push(1);

    // base_flag: Option<bool> = None
    data.push(0);

    let mut metas = vec![
        // Raydium payer
        AccountMeta::new(accounts.admin.key(), true),
        // NFT owner is the Vault PDA.
        AccountMeta::new_readonly(accounts.vault.key(), false),
    ];

    let mut infos = vec![
        accounts.admin.to_account_info(),
        accounts.vault.to_account_info(),
    ];

    // NFT mint, NFT ATA, metadata.
    add_extra(extras, 0, true, true, &mut metas, &mut infos)?;
    add_extra(extras, 1, true, false, &mut metas, &mut infos)?;
    add_extra(extras, 2, true, false, &mut metas, &mut infos)?;

    // Raydium pool.
    metas.push(AccountMeta::new(accounts.pool_state.key(), false));
    infos.push(accounts.pool_state.to_account_info());

    // Protocol position, lower/upper tick arrays,
    // personal position.
    add_extra(extras, 3, false, false, &mut metas, &mut infos)?;
    add_extra(extras, 4, true, false, &mut metas, &mut infos)?;
    add_extra(extras, 5, true, false, &mut metas, &mut infos)?;
    add_extra(extras, 6, true, false, &mut metas, &mut infos)?;

    // Tokens must come from the Vault itself.
    metas.push(AccountMeta::new(accounts.token_vault.key(), false));
    infos.push(accounts.token_vault.to_account_info());

    metas.push(AccountMeta::new(accounts.swap_token_vault.key(), false));
    infos.push(accounts.swap_token_vault.to_account_info());

    // Raydium pool token vaults.
    add_extra(extras, 7, true, false, &mut metas, &mut infos)?;
    add_extra(extras, 8, true, false, &mut metas, &mut infos)?;

    // Required programs and sysvar.
    add_extra(extras, 9, false, false, &mut metas, &mut infos)?;
    add_extra(extras, 10, false, false, &mut metas, &mut infos)?;

    metas.push(AccountMeta::new_readonly(
        accounts.token_program.key(),
        false,
    ));
    infos.push(accounts.token_program.to_account_info());

    add_extra(extras, 11, false, false, &mut metas, &mut infos)?;
    add_extra(extras, 12, false, false, &mut metas, &mut infos)?;

    metas.push(AccountMeta::new_readonly(
        accounts.token_program_2022.key(),
        false,
    ));
    infos.push(accounts.token_program_2022.to_account_info());

    metas.push(AccountMeta::new_readonly(accounts.input_mint.key(), false));
    infos.push(accounts.input_mint.to_account_info());

    metas.push(AccountMeta::new_readonly(accounts.output_mint.key(), false));
    infos.push(accounts.output_mint.to_account_info());

    if extras.len() == 14 {
        add_extra(extras, 13, true, false, &mut metas, &mut infos)?;
    }

    let instruction = Instruction {
        program_id: accounts.clmm_program.key(),
        accounts: metas,
        data,
    };

    infos.push(accounts.clmm_program.to_account_info());

    let mint_key = accounts.input_mint.key();
    let bump = [accounts.vault.bump];

    let signer_seeds: &[&[u8]] = &[b"vault", mint_key.as_ref(), &bump];

    // WEEK 13: Allow the admin to spend only the
    // specified maximum amounts during this CPI.
    // The source token accounts remain Vault-owned.

    let approve_b = Approve {
        to: accounts.token_vault.to_account_info(),
        delegate: accounts.admin.to_account_info(),
        authority: accounts.vault.to_account_info(),
    };

    token::approve(
        CpiContext::new_with_signer(accounts.token_program.key(), approve_b, &[signer_seeds]),
        amount_0_max,
    )?;

    let approve_a = Approve {
        to: accounts.swap_token_vault.to_account_info(),
        delegate: accounts.admin.to_account_info(),
        authority: accounts.vault.to_account_info(),
    };

    token::approve(
        CpiContext::new_with_signer(accounts.token_program.key(), approve_a, &[signer_seeds]),
        amount_1_max,
    )?;

    msg!("Week 13: temporary token delegates approved");
    msg!("Week 13: opening Raydium CLMM position");
    msg!("NFT owner (Vault PDA): {}", accounts.vault.key());
    msg!("Lower tick: {}", tick_lower_index);
    msg!("Upper tick: {}", tick_upper_index);
    msg!("Liquidity: {}", liquidity);

    invoke_signed(&instruction, &infos, &[signer_seeds])?;

    // Remove temporary delegate permissions immediately
    // after Raydium returns successfully.

    let revoke_b = Revoke {
        source: accounts.token_vault.to_account_info(),
        authority: accounts.vault.to_account_info(),
    };

    token::revoke(CpiContext::new_with_signer(
        accounts.token_program.key(),
        revoke_b,
        &[signer_seeds],
    ))?;

    let revoke_a = Revoke {
        source: accounts.swap_token_vault.to_account_info(),
        authority: accounts.vault.to_account_info(),
    };

    token::revoke(CpiContext::new_with_signer(
        accounts.token_program.key(),
        revoke_a,
        &[signer_seeds],
    ))?;

    msg!("Week 13: temporary delegates revoked");
    msg!("Week 13: CLMM position opened successfully");

    Ok(())
}
