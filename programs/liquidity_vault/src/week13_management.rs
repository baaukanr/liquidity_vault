use anchor_lang::prelude::*;
use anchor_lang::solana_program::{
    instruction::{AccountMeta, Instruction},
    program::invoke_signed,
};
use anchor_spl::token::{Mint, Token, TokenAccount};
use std::str::FromStr;

use crate::{VaultError, VaultState};

// -------------------------------------------------
// RAYDIUM DEVNET CONFIGURATION
// -------------------------------------------------

const RAYDIUM: &str = "DRayAUgENGQBKVaX8owNhgzkEDyoHTGVEGHVJT1E9pfH";

const POOL: &str = "A5ggkzE49XxD7m63bHEBMvby6wFB8AYp2FnEPv5St489";

const BAL_B: &str = "54KjKJL8nqtjFpU1sf7XoFqEEqVYb5t2sjgGWB9MNYU5";

const BAL_A: &str = "FehjRJt2G6z3Q5V3wtcd1J49JFe9cQxu936pQj5yFTB3";

const POOL_VAULT_0: &str = "2eJ6ZbPuzquteuCV77WvPcPmyDhF9a1s6KxE9CfETjhB";

const POOL_VAULT_1: &str = "C4ojSG1CFeHAXrD6xNWPK4XvKz7zWFCE9p4xVnzprecy";

// Both educational ranges use these tick arrays:
// Original range: -1060 ... 950
// Rebalance range: -900 ... 1100

const LOWER_ARRAY: &str = "DWVfgXZkf1rpPWsgMjbVFoMBxZi822CdSBC5UoxsoTsB";

const UPPER_ARRAY: &str = "CNrc4cRv9jwVtSwYeG8js4uwxBYMcKDG5WErPHDeiuWd";

const TOKEN_2022: &str = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

const MEMO: &str = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";

const DECREASE_DISCRIMINATOR: [u8; 8] = [0x3a, 0x7f, 0xbc, 0x3e, 0x4f, 0x52, 0xc4, 0x60];

const CLOSE_DISCRIMINATOR: [u8; 8] = [0x7b, 0x86, 0x51, 0x00, 0x31, 0x44, 0x62, 0x62];

// -------------------------------------------------
// VALIDATION HELPERS
// -------------------------------------------------

fn expected(value: &str) -> Result<Pubkey> {
    Pubkey::from_str(value).map_err(|_| error!(VaultError::InvalidConfiguration))
}

fn personal_position_address(nft_mint: &Pubkey) -> Result<Pubkey> {
    let raydium = expected(RAYDIUM)?;

    Ok(Pubkey::find_program_address(&[b"position", nft_mint.as_ref()], &raydium).0)
}

fn verify_extra(
    info: &AccountInfo,
    expected_address: Pubkey,
    writable: bool,
    expected_owner: Option<Pubkey>,
) -> Result<()> {
    require_keys_eq!(
        *info.key,
        expected_address,
        VaultError::InvalidConfiguration
    );

    require!(!info.is_signer, VaultError::InvalidRemainingAccount);

    if writable {
        require!(info.is_writable, VaultError::InvalidRemainingAccount);
    }

    if let Some(owner) = expected_owner {
        require_keys_eq!(*info.owner, owner, VaultError::InvalidConfiguration);
    }

    Ok(())
}

// -------------------------------------------------
// DECREASE LIQUIDITY / COLLECT FEES
// -------------------------------------------------

#[derive(Accounts)]
pub struct ManageClmmPosition<'info> {
    pub admin: Signer<'info>,

    #[account(
        constraint = input_mint.key() == expected(BAL_B)?
            @ VaultError::InvalidMint
    )]
    pub input_mint: Account<'info, Mint>,

    #[account(
        constraint = output_mint.key() == expected(BAL_A)?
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

    // NFT mint is no longer hardcoded.
    pub nft_mint: Account<'info, Mint>,

    #[account(
        constraint = nft_account.mint == nft_mint.key()
            @ VaultError::InvalidMint,
        constraint = nft_account.owner == vault.key()
            @ VaultError::Unauthorized,
        constraint = nft_account.amount == 1
            @ VaultError::InvalidConfiguration,
        constraint = nft_account.key() ==
            anchor_spl::associated_token::get_associated_token_address(
                &vault.key(),
                &nft_mint.key()
            )
            @ VaultError::InvalidConfiguration
    )]
    pub nft_account: Account<'info, TokenAccount>,

    /// CHECK: Raydium program ID and executable
    /// status are explicitly checked.
    #[account(
        constraint = clmm_program.key() == expected(RAYDIUM)?
            @ VaultError::InvalidConfiguration,
        constraint = clmm_program.executable
            @ VaultError::InvalidConfiguration
    )]
    pub clmm_program: UncheckedAccount<'info>,

    pub token_program: Program<'info, Token>,
}

pub fn decrease_clmm_liquidity<'info>(
    ctx: Context<'info, ManageClmmPosition<'info>>,
    liquidity: u128,
    amount_0_min: u64,
    amount_1_min: u64,
) -> Result<()> {
    let a = &ctx.accounts;

    require!(
        a.vault.total_shares == 0 && a.vault.total_deposits == 0,
        VaultError::ActiveDeposits
    );

    // Collect fees without removing liquidity.
    if liquidity == 0 {
        require!(
            amount_0_min == 0 && amount_1_min == 0,
            VaultError::InvalidThreshold
        );
    }

    // Raydium remaining account order:
    // 0 personal position
    // 1 pool state
    // 2 deprecated protocol position
    // 3 pool token vault 0
    // 4 pool token vault 1
    // 5 lower tick array
    // 6 upper tick array
    // 7 token 2022 program
    // 8 memo program
    // 9 optional bitmap extension

    let r = ctx.remaining_accounts;

    require!(
        r.len() == 9 || r.len() == 10,
        VaultError::InvalidRemainingAccount
    );

    let raydium = expected(RAYDIUM)?;
    let token = a.token_program.key();

    let position_pda = personal_position_address(&a.nft_mint.key())?;

    verify_extra(&r[0], position_pda, true, Some(raydium))?;

    verify_extra(&r[1], expected(POOL)?, true, Some(raydium))?;

    // Raydium marks protocol_position as deprecated.
    // It is not used as an authority.
    require!(!r[2].is_signer, VaultError::InvalidRemainingAccount);

    verify_extra(&r[3], expected(POOL_VAULT_0)?, true, Some(token))?;

    verify_extra(&r[4], expected(POOL_VAULT_1)?, true, Some(token))?;

    verify_extra(&r[5], expected(LOWER_ARRAY)?, true, Some(raydium))?;

    verify_extra(&r[6], expected(UPPER_ARRAY)?, true, Some(raydium))?;

    verify_extra(&r[7], expected(TOKEN_2022)?, false, None)?;

    verify_extra(&r[8], expected(MEMO)?, false, None)?;

    require!(
        r[7].executable && r[8].executable,
        VaultError::InvalidConfiguration
    );

    let mut data = DECREASE_DISCRIMINATOR.to_vec();

    data.extend_from_slice(&liquidity.to_le_bytes());

    data.extend_from_slice(&amount_0_min.to_le_bytes());

    data.extend_from_slice(&amount_1_min.to_le_bytes());

    let mut metas = vec![
        AccountMeta::new_readonly(a.vault.key(), true),
        AccountMeta::new_readonly(a.nft_account.key(), false),
        AccountMeta::new(*r[0].key, false),
        AccountMeta::new(*r[1].key, false),
        AccountMeta::new_readonly(*r[2].key, false),
        AccountMeta::new(*r[3].key, false),
        AccountMeta::new(*r[4].key, false),
        AccountMeta::new(*r[5].key, false),
        AccountMeta::new(*r[6].key, false),
        AccountMeta::new(a.token_vault.key(), false),
        AccountMeta::new(a.swap_token_vault.key(), false),
        AccountMeta::new_readonly(a.token_program.key(), false),
        AccountMeta::new_readonly(*r[7].key, false),
        AccountMeta::new_readonly(*r[8].key, false),
        AccountMeta::new_readonly(a.input_mint.key(), false),
        AccountMeta::new_readonly(a.output_mint.key(), false),
    ];

    let mut infos = vec![
        a.vault.to_account_info(),
        a.nft_account.to_account_info(),
        r[0].clone(),
        r[1].clone(),
        r[2].clone(),
        r[3].clone(),
        r[4].clone(),
        r[5].clone(),
        r[6].clone(),
        a.token_vault.to_account_info(),
        a.swap_token_vault.to_account_info(),
        a.token_program.to_account_info(),
        r[7].clone(),
        r[8].clone(),
        a.input_mint.to_account_info(),
        a.output_mint.to_account_info(),
    ];

    if r.len() == 10 {
        require!(
            !r[9].is_signer && r[9].is_writable,
            VaultError::InvalidRemainingAccount
        );

        metas.push(AccountMeta::new(*r[9].key, false));

        infos.push(r[9].clone());
    }

    let instruction = Instruction {
        program_id: a.clmm_program.key(),
        accounts: metas,
        data,
    };

    infos.push(a.clmm_program.to_account_info());

    let mint_key = a.input_mint.key();
    let bump = [a.vault.bump];

    let signer: &[&[u8]] = &[b"vault", mint_key.as_ref(), &bump];

    msg!("Week 13: decrease liquidity / collect fees");

    msg!("Position NFT: {}", a.nft_mint.key());

    msg!("Liquidity to remove: {}", liquidity);

    invoke_signed(&instruction, &infos, &[signer])?;

    msg!("Week 13: Raydium decrease completed");

    Ok(())
}

// -------------------------------------------------
// CLOSE AN EMPTY POSITION
// -------------------------------------------------

#[derive(Accounts)]
pub struct CloseClmmPosition<'info> {
    pub admin: Signer<'info>,

    #[account(
        constraint = input_mint.key() == expected(BAL_B)?
            @ VaultError::InvalidMint
    )]
    pub input_mint: Account<'info, Mint>,

    #[account(
        mut,
        seeds = [b"vault", input_mint.key().as_ref()],
        bump = vault.bump,
        constraint = vault.admin == admin.key()
            @ VaultError::Unauthorized,
        constraint = vault.deposit_mint == input_mint.key()
            @ VaultError::InvalidMint
    )]
    pub vault: Account<'info, VaultState>,

    #[account(mut)]
    pub nft_mint: Account<'info, Mint>,

    #[account(
        mut,
        constraint = nft_account.mint == nft_mint.key()
            @ VaultError::InvalidMint,
        constraint = nft_account.owner == vault.key()
            @ VaultError::Unauthorized,
        constraint = nft_account.amount == 1
            @ VaultError::InvalidConfiguration,
        constraint = nft_account.key() ==
            anchor_spl::associated_token::get_associated_token_address(
                &vault.key(),
                &nft_mint.key()
            )
            @ VaultError::InvalidConfiguration
    )]
    pub nft_account: Account<'info, TokenAccount>,

    /// CHECK: Personal position PDA and ownership
    /// are checked against the NFT mint and Raydium.
    #[account(
        mut,
        constraint = personal_position.key() ==
            personal_position_address(&nft_mint.key())?
            @ VaultError::InvalidConfiguration,
        constraint = personal_position.owner == &expected(RAYDIUM)?
            @ VaultError::InvalidConfiguration
    )]
    pub personal_position: UncheckedAccount<'info>,

    /// CHECK: Raydium program address and
    /// executable status are explicitly validated.
    #[account(
        constraint = clmm_program.key() == expected(RAYDIUM)?
            @ VaultError::InvalidConfiguration,
        constraint = clmm_program.executable
            @ VaultError::InvalidConfiguration
    )]
    pub clmm_program: UncheckedAccount<'info>,

    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
}

pub fn close_clmm_position<'info>(ctx: Context<'info, CloseClmmPosition<'info>>) -> Result<()> {
    let a = &ctx.accounts;

    require!(
        a.vault.total_shares == 0 && a.vault.total_deposits == 0,
        VaultError::ActiveDeposits
    );

    // Raydium rejects closing an active position
    // with liquidity greater than zero.

    let instruction = Instruction {
        program_id: a.clmm_program.key(),
        accounts: vec![
            AccountMeta::new(a.vault.key(), true),
            AccountMeta::new(a.nft_mint.key(), false),
            AccountMeta::new(a.nft_account.key(), false),
            AccountMeta::new(a.personal_position.key(), false),
            AccountMeta::new_readonly(a.system_program.key(), false),
            AccountMeta::new_readonly(a.token_program.key(), false),
        ],
        data: CLOSE_DISCRIMINATOR.to_vec(),
    };

    let infos = vec![
        a.vault.to_account_info(),
        a.nft_mint.to_account_info(),
        a.nft_account.to_account_info(),
        a.personal_position.to_account_info(),
        a.system_program.to_account_info(),
        a.token_program.to_account_info(),
        a.clmm_program.to_account_info(),
    ];

    let mint_key = a.input_mint.key();
    let bump = [a.vault.bump];

    let signer: &[&[u8]] = &[b"vault", mint_key.as_ref(), &bump];

    msg!("Week 13: closing empty CLMM position");

    msg!("Position NFT: {}", a.nft_mint.key());

    invoke_signed(&instruction, &infos, &[signer])?;

    msg!("Week 13: CLMM position closed");

    Ok(())
}
