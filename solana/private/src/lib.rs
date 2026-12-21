#![allow(unexpected_cfgs)]
//! Independent, unranked private room using one protected PDA per player.
//! Commit after reveal only. There is no transfer, claim or stake instruction.
use anchor_lang::prelude::*;
use anchor_lang::system_program::{transfer, Transfer};
use ephemeral_rollups_sdk::{
    access_control::{
        instructions::{CreateEphemeralPermissionCpi, UpdateEphemeralPermissionCpi},
        structs::{EphemeralMembersArgs, EphemeralPermission, Member, TX_LOGS_FLAG},
    },
    anchor::{commit, delegate, ephemeral},
    consts::{EPHEMERAL_VAULT_ID, MAGIC_PROGRAM_ID, PERMISSION_PROGRAM_ID},
    cpi::DelegateConfig,
    ephem::MagicIntentBundleBuilder,
};

declare_id!("DsTrEQR8TANCSVnfyg3aiwKPXaa4wgrbcnFonoeZf7CS");
pub const TEE: Pubkey = pubkey!("MTEWGuqxUpYZGFJQcp8tLN7x5v9BSeoFHYWQQ3n3xzo");
pub const SEED: &[u8] = b"mirage-hidden-v1";

#[ephemeral]
#[program]
pub mod mirage_private {
    use super::*;

    pub fn open(ctx: Context<Open>, id: [u8; 16], other: Pubkey) -> Result<()> {
        let owner = ctx.accounts.host.key();
        require!(
            owner != other && other.is_on_curve() && other != Pubkey::default(),
            Fault::Seat
        );
        let end = Clock::get()?
            .unix_timestamp
            .checked_add(300)
            .ok_or(Fault::Time)?;
        for (seat, card) in [&mut ctx.accounts.a, &mut ctx.accounts.b]
            .into_iter()
            .enumerate()
        {
            **card = Card {
                id,
                owner: if seat == 0 { owner } else { other },
                deadline: end,
                seat: seat as u8,
                ..Default::default()
            };
            transfer(
                CpiContext::new(
                    ctx.accounts.system_program.key(),
                    Transfer {
                        from: ctx.accounts.host.to_account_info(),
                        to: card.to_account_info(),
                    },
                ),
                ephemeral_rollups_sdk::ephemeral_accounts::rent(
                    EphemeralPermission::size_of(1) as u32
                ),
            )?;
        }
        Ok(())
    }

    pub fn route(ctx: Context<Route>, id: [u8; 16], seat: u8) -> Result<()> {
        require_keys_eq!(*ctx.accounts.card.owner, crate::ID, Fault::Access);
        let address = Pubkey::find_program_address(&[SEED, &id, &[seat]], &crate::ID).0;
        require_keys_eq!(ctx.accounts.card.key(), address, Fault::Seat);
        let card = Card::try_deserialize(&mut &ctx.accounts.card.try_borrow_data()?[..])?;
        require!(
            seat <= 1 && card.phase == 0 && card.id == id && card.seat == seat,
            Fault::Seat
        );
        ctx.accounts.delegate_card(
            &ctx.accounts.payer,
            &[SEED, &id, &[seat]],
            DelegateConfig {
                validator: Some(TEE),
                ..Default::default()
            },
        )?;
        Ok(())
    }

    pub fn protect(ctx: Context<Protect>) -> Result<()> {
        let card = &mut ctx.accounts.card;
        require!(card.phase == 0, Fault::Sealed);
        require_keys_eq!(
            ctx.accounts.permission.key(),
            EphemeralPermission::find_pda(&card.key()).0,
            Fault::Access
        );
        let info = card.to_account_info();
        CreateEphemeralPermissionCpi {
            payer: info.clone(),
            permissioned_account: info,
            permission: ctx.accounts.permission.to_account_info(),
            vault: ctx.accounts.vault.to_account_info(),
            magic_program: ctx.accounts.magic_program.to_account_info(),
            permission_program: ctx.accounts.permission_program.to_account_info(),
            args: EphemeralMembersArgs {
                is_private: true,
                members: vec![Member {
                    flags: TX_LOGS_FLAG,
                    pubkey: card.owner,
                }],
            },
        }
        .invoke_signed(&[&[SEED, &card.id, &[card.seat], &[ctx.bumps.card]]])?;
        card.phase = 1;
        Ok(())
    }

    pub fn pick(ctx: Context<Pick>, strategy: u8) -> Result<()> {
        let card = &mut ctx.accounts.card;
        let permission = &ctx.accounts.permission;
        require_keys_eq!(
            permission.key(),
            EphemeralPermission::find_pda(&card.key()).0,
            Fault::Access
        );
        let data = permission.try_borrow_data()?;
        let acl = EphemeralPermission::from_bytes(&data)?;
        let address = card.key();
        require!(
            acl.private
                && acl.permissioned_account == address
                && acl
                    .members
                    .iter()
                    .any(|m| m.pubkey == card.owner && m.flags == TX_LOGS_FLAG)
                // A private ER permission includes the owning program as
                // its zero-flag default member. It has no user privileges.
                && acl.members.len() == 2
                && acl
                    .members
                    .iter()
                    .any(|m| m.pubkey == crate::ID && m.flags == 0),
            Fault::Access
        );
        card.lock(
            ctx.accounts.owner.key(),
            strategy,
            Clock::get()?.unix_timestamp,
        )
    }

    pub fn reveal(ctx: Context<Reveal>) -> Result<()> {
        let a = &mut ctx.accounts.a;
        let b = &mut ctx.accounts.b;
        require_keys_eq!(
            ctx.accounts.permission_a.key(),
            EphemeralPermission::find_pda(&a.key()).0,
            Fault::Access
        );
        require_keys_eq!(
            ctx.accounts.permission_b.key(),
            EphemeralPermission::find_pda(&b.key()).0,
            Fault::Access
        );
        finish(a, b, Clock::get()?.unix_timestamp)?;
        for (card, permission, bump) in [
            (a, &ctx.accounts.permission_a, ctx.bumps.a),
            (b, &ctx.accounts.permission_b, ctx.bumps.b),
        ] {
            UpdateEphemeralPermissionCpi {
                payer: card.to_account_info(),
                permissioned_account: card.to_account_info(),
                permission: permission.to_account_info(),
                vault: ctx.accounts.vault.to_account_info(),
                magic_program: ctx.accounts.magic_program.to_account_info(),
                permission_program: ctx.accounts.permission_program.to_account_info(),
                authority: card.to_account_info(),
                authority_is_signer: false,
                args: EphemeralMembersArgs {
                    is_private: false,
                    members: vec![],
                },
            }
            .invoke_signed(&[&[SEED, &card.id, &[card.seat], &[bump]]])?;
        }
        Ok(())
    }

    pub fn publish(ctx: Context<Publish>) -> Result<()> {
        let a = &ctx.accounts.a;
        let b = &ctx.accounts.b;
        require!(
            a.phase >= 3 && b.phase == a.phase && a.id == b.id,
            Fault::Sealed
        );
        MagicIntentBundleBuilder::new(
            ctx.accounts.payer.to_account_info(),
            ctx.accounts.magic_context.to_account_info(),
            ctx.accounts.magic_program.to_account_info(),
        )
        .commit_and_undelegate(&[a.to_account_info(), b.to_account_info()])
        .build_and_invoke()?;
        Ok(())
    }
}

#[account]
#[derive(InitSpace, Default)]
pub struct Card {
    pub id: [u8; 16],
    pub owner: Pubkey,
    pub deadline: i64,
    pub seat: u8,
    pub phase: u8, // 0 created, 1 protected, 2 sealed, 3 public, 4 expired
    pub strategy: u8,
    pub rank: u8,
    pub net: i64,
}

impl Card {
    fn lock(&mut self, who: Pubkey, strategy: u8, now: i64) -> Result<()> {
        require!(self.owner == who && matches!(strategy, 1 | 2), Fault::Seat);
        require!(self.phase == 1, Fault::Sealed);
        require!(now < self.deadline, Fault::Time);
        self.strategy = strategy;
        self.phase = 2;
        Ok(())
    }
}

fn finish(a: &mut Card, b: &mut Card, now: i64) -> Result<()> {
    require!(
        a.seat == 0
            && b.seat == 1
            && a.id == b.id
            && a.owner != b.owner
            && a.deadline == b.deadline,
        Fault::Seat
    );
    require!(
        (1..=2).contains(&a.phase) && (1..=2).contains(&b.phase),
        Fault::Sealed
    );
    if a.phase != 2 || b.phase != 2 {
        require!(now >= a.deadline, Fault::Time);
        for c in [a, b] {
            c.strategy = 0;
            c.phase = 4;
        }
    } else {
        let first = a.strategy;
        for c in [a, b] {
            let flash = c.strategy == 1;
            let first_rank = if flash { 8 } else { 1 };
            c.rank = first_rank + u8::from(c.seat == 1 && c.strategy == first);
            let entry = if flash && c.rank > 8 { 10100 } else { 10000 };
            let exit = if flash { 10050 } else { 10020 };
            c.net = exit - entry;
            c.phase = 3;
        }
    }
    Ok(())
}

#[derive(Accounts)]
#[instruction(id:[u8;16])]
pub struct Open<'info> {
    #[account(mut)]
    pub host: Signer<'info>,
    #[account(init,payer=host,space=8+Card::INIT_SPACE,seeds=[SEED,id.as_ref(),&[0]],bump)]
    pub a: Account<'info, Card>,
    #[account(init,payer=host,space=8+Card::INIT_SPACE,seeds=[SEED,id.as_ref(),&[1]],bump)]
    pub b: Account<'info, Card>,
    pub system_program: Program<'info, System>,
}
#[delegate]
#[derive(Accounts)]
pub struct Route<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    /// CHECK: deserialized and checked before delegation
    #[account(mut, del)]
    pub card: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct Protect<'info> {
    #[account(mut,seeds=[SEED,card.id.as_ref(),&[card.seat]],bump)]
    pub card: Account<'info, Card>,
    /// CHECK: verified by permission program
    #[account(mut)]
    pub permission: UncheckedAccount<'info>,
    /// CHECK: fixed address
    #[account(address=PERMISSION_PROGRAM_ID)]
    pub permission_program: UncheckedAccount<'info>,
    /// CHECK: fixed address
    #[account(mut,address=EPHEMERAL_VAULT_ID)]
    pub vault: UncheckedAccount<'info>,
    /// CHECK: fixed address
    #[account(address=MAGIC_PROGRAM_ID,executable)]
    pub magic_program: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct Pick<'info> {
    pub owner: Signer<'info>,
    #[account(mut,seeds=[SEED,card.id.as_ref(),&[card.seat]],bump)]
    pub card: Account<'info, Card>,
    /// CHECK: permission PDA and all members checked before accepting a choice
    #[account(owner=PERMISSION_PROGRAM_ID)]
    pub permission: UncheckedAccount<'info>,
    /// CHECK: ER only
    #[account(address=MAGIC_PROGRAM_ID,executable)]
    pub magic_program: UncheckedAccount<'info>,
}
#[derive(Accounts)]
pub struct Reveal<'info> {
    #[account(mut,seeds=[SEED,a.id.as_ref(),&[0]],bump)]
    pub a: Account<'info, Card>,
    #[account(mut,seeds=[SEED,a.id.as_ref(),&[1]],bump)]
    pub b: Account<'info, Card>,
    /// CHECK: permission program enforces pair binding
    #[account(mut)]
    pub permission_a: UncheckedAccount<'info>,
    /// CHECK: permission program enforces pair binding
    #[account(mut)]
    pub permission_b: UncheckedAccount<'info>,
    /// CHECK: fixed address
    #[account(address=PERMISSION_PROGRAM_ID)]
    pub permission_program: UncheckedAccount<'info>,
    /// CHECK: fixed address
    #[account(mut,address=EPHEMERAL_VAULT_ID)]
    pub vault: UncheckedAccount<'info>,
    /// CHECK: fixed address
    #[account(address=MAGIC_PROGRAM_ID,executable)]
    pub magic_program: UncheckedAccount<'info>,
}
#[commit]
#[derive(Accounts)]
pub struct Publish<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(mut,seeds=[SEED,a.id.as_ref(),&[0]],bump)]
    pub a: Account<'info, Card>,
    #[account(mut,seeds=[SEED,a.id.as_ref(),&[1]],bump)]
    pub b: Account<'info, Card>,
}

#[error_code]
pub enum Fault {
    Seat,
    Time,
    Sealed,
    Access,
}

#[cfg(test)]
mod tests {
    use super::*;
    fn pair() -> (Card, Card) {
        let card = |seat| Card {
            owner: Pubkey::new_unique(),
            seat,
            deadline: 30,
            phase: 1,
            ..Default::default()
        };
        (card(0), card(1))
    }
    #[test]
    fn seat_binding_and_no_early_reveal() {
        let (mut a, mut b) = pair();
        assert!(a.lock(b.owner, 1, 10).is_err());
        a.lock(a.owner, 1, 10).unwrap();
        assert!(a.lock(a.owner, 2, 11).is_err());
        assert!(finish(&mut a, &mut b, 29).is_err());
        assert!(b.lock(b.owner, 1, 30).is_err());
        finish(&mut a, &mut b, 30).unwrap();
        assert_eq!((a.strategy, a.phase, b.strategy, b.phase), (0, 4, 0, 4));
    }
    #[test]
    fn reveal_after_both_sealed() {
        let (mut a, mut b) = pair();
        b.lock(b.owner, 1, 10).unwrap();
        a.lock(a.owner, 1, 11).unwrap();
        finish(&mut a, &mut b, 20).unwrap();
        assert_eq!((a.rank, a.net, b.rank, b.net), (8, 50, 9, -50));
        assert!(finish(&mut a, &mut b, 21).is_err());
    }
}
